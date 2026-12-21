import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Release A: subject discovery and catch-up parity. The Discussions route and
 * the phone header, one create control on signed-in phones, the unread lens and
 * row cues, j/k stepping, empty-state recovery, contrast, and the catch-up loop.
 * E2E_LAYOUT_BROWSER=webkit runs it in WebKit. The journeys at the end change the
 * fixture's reading state, so they stay last.
 */
const ROOT = path.resolve(__dirname, '../..');
const ENGINE = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const EVIDENCE = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/subject-discovery-release-a');
const OUT = path.join(EVIDENCE, ENGINE);
test.use({ browserName: ENGINE });
test.describe.configure({ mode: 'serial' });

type Topic = { id: number; slug: string; title: string };
type TopicKey = 'new' | 'replied' | 'marked' | 'read' | 'private' | 'anonymous';
type Fixture = {
  subject: string; facet: string; other: string;
  members: { default: string; large: string };
  topics: Record<TopicKey, Topic>;
};
let data: Fixture;

function fixture(command: 'setup' | 'cleanup'): string {
  return execFileSync(process.env.PHP_BINARY ?? 'php', [path.join(__dirname, 'subject-discovery-release-a-fixture.php'), command], {
    cwd: ROOT, env: process.env, encoding: 'utf8',
  });
}
/** Run PHP against the private browser database, with $db in scope. */
function php(code: string): string {
  if (!/^retroboards_e2e(_[a-z0-9_]+)?$/.test(process.env.DB_DATABASE ?? '')) {
    throw new Error('Use an explicit private retroboards_e2e_* database for the Release A fixture.');
  }
  return execFileSync(process.env.PHP_BINARY ?? 'php', ['-r', `require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd().'/.env'); $config=\\App\\Core\\Config::fromFile(getcwd().'/config/config.php');
if (!preg_match('/^retroboards_e2e(_[a-z0-9_]+)?$/D',$config->get('db.database'))) throw new RuntimeException('Use a private browser database.');
$db=new \\App\\Core\\Database($config->get('db')); ${code}`], { cwd: ROOT, env: process.env }).toString().trim();
}
function theming(script: 'theming-remediation-fixture.php' | 'branding-identity-fixture.php') {
  execFileSync(process.env.PHP_BINARY ?? 'php', [path.join(__dirname, script), 'reset'], { cwd: ROOT, env: process.env, encoding: 'utf8' });
}

test.beforeAll(() => { data = JSON.parse(fixture('setup')); });
test.afterAll(() => { fixture('cleanup'); });

// One sign-in per account per run: login is rate-limited per account.
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
async function signInAs(page: Page, username: string) {
  const email = `${username}@retro.test`;
  const cached = sessions.get(email);
  if (cached) { await page.context().addCookies(cached); return; }
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.locator('form[action="/login"] button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  sessions.set(email, await page.context().cookies());
}
/** Every matched box is a 44 × 44 target. */
async function targets(locator: Locator) {
  expect(await locator.count()).toBeGreaterThan(0);
  for (const target of await locator.all()) {
    const box = (await target.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}
async function capture(page: Page, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}-${test.info().project.name}.png`), animations: 'disabled' });
}
async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'));
}

type Box = { left: number; right: number; top: number; bottom: number };
function toBox(box: { x: number; y: number; width: number; height: number }): Box {
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}
/** Every unordered pair of the items. */
function pairs<T>(items: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) out.push([items[i], items[j]]);
  return out;
}
/** True when two boxes overlap by more than 0.5 px. */
function intersects(a: Box, b: Box) {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
}

/** The widest counts the bar can show: the poll's answer (scripts on), then the server's counts written directly. */
async function widestCounts(page: Page) {
  await page.route('**/notifications/bell?format=json', (route) => route.fulfill({ json: { unread: 105, dm_unread: 105, items: [] } }));
}
async function widestInbox(page: Page, js: boolean) {
  // Only the script poll writes the bell's count; page.evaluate works with scripts off.
  if (js) await expect(page.locator('.forum-bar [data-bell] [data-notification-count]')).toHaveText('99+');
  await page.evaluate(() => {
    let count = document.querySelector('.forum-bar [data-inbox-unread-count]');
    const inbox = document.querySelector('.forum-bar [data-primary-route="inbox"]');
    if (!count && inbox) {
      count = document.createElement('span');
      count.className = 'forum-bar-count';
      count.setAttribute('data-inbox-unread-count', '105');
      count.setAttribute('aria-hidden', 'true');
      inbox.appendChild(count);
    }
    if (count) count.textContent = '99+';
    const messages = document.querySelector<HTMLElement>('.forum-bar [data-dm-unread-count]');
    if (messages) { messages.hidden = false; messages.textContent = '99+'; }
  });
}
/** The header's routes (with their label text bounds), the bar, the --topbar-h token and any sideways overflow. */
async function headerFacts(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('header.forum-bar')!;
    const root = document.documentElement;
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const routes = Array.from(header.querySelectorAll('.forum-bar-surface')).filter(shown).map((el) => {
      const r = el.getBoundingClientRect();
      const node = Array.from(el.childNodes).find((child) => child.nodeType === Node.TEXT_NODE && child.textContent!.trim())!;
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      return {
        label: node.textContent!.trim(), top: r.top, bottom: r.bottom, left: r.left, right: r.right,
        width: r.width, height: r.height, textLeft: text.left, textRight: text.right,
      };
    });
    const h = header.getBoundingClientRect();
    const brand = header.querySelector('.forum-bar-brand')!.getBoundingClientRect();
    return {
      routes,
      header: { top: h.top, bottom: h.bottom, left: h.left, right: h.right, height: h.height },
      firstRowBottom: brand.bottom,
      token: parseFloat(getComputedStyle(root).getPropertyValue('--topbar-h')),
      overflow: root.scrollWidth - root.clientWidth,
      viewport: root.clientWidth,
    };
  });
}

// ---- One create control for signed-in members on phones (Task 2) ----------------

for (const width of [320, 390]) {
  test(`signed-in phone at ${width} px keeps the context-row plus as its only create control`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signInAs(page, data.members.default);
    for (const route of ['/discussions', `/tags/${data.subject}`]) {
      await page.goto(route);
      const direct = page.locator('.discussion-create');
      await expect(direct).toBeHidden();
      await expect(page.locator('.discussion-view > .discussion-heading')).toBeHidden();   // no empty wrapper; absent on tag pages
      await targets(page.locator('[data-subheader] [data-create-trigger]'));
      await expect(page.locator('[data-subheader] [data-create-menu] a').first()).toHaveAttribute('href', (await direct.getAttribute('href'))!);
      await expect(page.locator('[data-subheader] [data-new-message]')).toHaveCount(1);
    }
    await capture(page, `create-${width}`);
  });
}
test('desktop members and phone guests keep the in-page New topic button', async ({ browser, page, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, data.members.default);
  await page.goto('/discussions');
  await targets(page.locator('.discussion-create'));
  // A context made by hand does not inherit the project's `use` options, so pass baseURL.
  const guest = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await guest.goto('/discussions');
    await targets(guest.locator('.discussion-create'));
  } finally { await guest.close(); }
});

// ---- Header budgets for four routes (Task 3) ---------------------------------------

// Step 1's measurement (header-widths.json): at 390 px with default text the four
// routes need 362 px. WebKit's row has 366 px, but Chromium's, beside a classic
// scrollbar, has 356, so the bar may wrap there and the test does not require one
// line (Decision 8). From a 440 px row the routes keep one line: 480 px pins that.
const fitsAt390 = false;
const memberCases: { width: number; member: 'default' | 'large'; oneRow: boolean }[] = [
  { width: 390, member: 'default', oneRow: fitsAt390 }, { width: 390, member: 'large', oneRow: false },
  { width: 320, member: 'default', oneRow: false }, { width: 320, member: 'large', oneRow: false },
  { width: 480, member: 'default', oneRow: true },
];
for (const js of [true, false]) {
  for (const c of memberCases) {
    test(`member header ${c.width} px, ${c.member} text, JavaScript ${js ? 'on' : 'off'}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, viewport: { width: c.width, height: 844 }, javaScriptEnabled: js });
      try {
        const page = await context.newPage();
        await signInAs(page, data.members[c.member]);
        if (js) await widestCounts(page);
        await page.goto('/discussions');
        await widestInbox(page, js);   // both counts at 99+
        if (js) await expect.poll(async () => { const f = await headerFacts(page); return f.token === Math.ceil(f.header.height); }).toBe(true);
        const m = await headerFacts(page);
        expect(m.overflow).toBeLessThanOrEqual(0);
        expect(m.routes.map((r) => r.label)).toEqual(['Discussions', 'Boards', 'Inbox', 'Messages']);
        for (const r of m.routes) {
          expect(r.height).toBeGreaterThanOrEqual(44);
          expect(r.width).toBeGreaterThanOrEqual(44);
          expect(r.textLeft).toBeGreaterThanOrEqual(r.left);
          expect(r.textRight).toBeLessThanOrEqual(r.right);
          expect(r.right).toBeLessThanOrEqual(m.viewport);
        }
        if (c.oneRow) expect(new Set(m.routes.map((r) => Math.round(r.top))).size).toBe(1);
        for (const [a, b] of pairs(m.routes)) expect(intersects(a, b)).toBe(false);
        if (js) expect(m.token).toBe(Math.ceil(m.header.height));
        else expect(m.token).toBeGreaterThanOrEqual(m.header.height);
        await page.evaluate((id) => { location.hash = id; }, `discussion-${data.topics.new.id}`);
        expect((await page.locator(`#discussion-${data.topics.new.id}`).boundingBox())!.y).toBeGreaterThanOrEqual(m.header.bottom);
        await capture(page, `header-${c.width}-${c.member}-${js ? 'js' : 'nojs'}`);
      } finally { await context.close(); }
    });
  }
}
test('a three-route member bar at 320 px with Large text keeps sticky offsets without JavaScript', async ({ browser, baseURL }) => {
  const saved = Buffer.from(php(`echo json_encode((new \\App\\Repository\\SettingRepository($db))->get('features', []));`)).toString('base64');
  try {
    php(`$s=new \\App\\Repository\\SettingRepository($db); $f=$s->get('features',[]); if (!is_array($f)) $f=[]; $f['dms']=false; $s->set('features',$f);`);
    const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 844 }, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await signInAs(page, data.members.large);
      await page.goto('/discussions');
      await widestInbox(page, false);
      const m = await headerFacts(page);
      expect(m.routes.map((r) => r.label)).toEqual(['Discussions', 'Boards', 'Inbox']);
      expect(m.token).toBeGreaterThanOrEqual(m.header.height);
      expect((await page.locator('.discussion-title').first().boundingBox())!.y).toBeGreaterThanOrEqual(m.header.bottom);
      await capture(page, 'header-320-large-three-routes-nojs');
    } finally { await context.close(); }
  } finally {
    php(`(new \\App\\Repository\\SettingRepository($db))->set('features', json_decode(base64_decode('${saved}'), true) ?: []);`);
  }
});
for (const js of [true, false]) {
  for (const width of [320, 390]) {
    for (const large of [false, true]) {
      test(`guest header ${width} px, ${large ? 'large' : 'default'} text, JavaScript ${js ? 'on' : 'off'}`, async ({ browser, baseURL }) => {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 844 }, javaScriptEnabled: js });
        try {
          const page = await context.newPage();
          for (const [route, first] of [['/discussions', '.discussion-title'], ['/?pane=boards', '.subject-entry']] as const) {
            await page.goto(route);
            if (large) await page.evaluate(() => document.documentElement.setAttribute('data-font-size', 'large'));
            if (js) await expect.poll(async () => { const f = await headerFacts(page); return f.token >= f.header.height; }).toBe(true);
            const m = await headerFacts(page);
            // Discussions and Boards both sit below the first row with the drawer closed.
            expect(m.routes.map((r) => r.label)).toEqual(['Discussions', 'Boards']);
            for (const r of m.routes) {
              expect(r.top).toBeGreaterThanOrEqual(m.firstRowBottom - 0.5);
              expect(r.height).toBeGreaterThanOrEqual(44);
            }
            expect(m.token).toBeGreaterThanOrEqual(m.header.height);
            expect((await page.locator(first).first().boundingBox())!.y).toBeGreaterThanOrEqual(m.header.bottom);
          }
          await capture(page, `header-guest-${width}-${large ? 'large' : 'default'}-${js ? 'js' : 'nojs'}`);
        } finally { await context.close(); }
      });
    }
  }
}
// 861 px is the narrowest desktop bar and 901 px the one header-hardening treats as
// the narrowest desktop; the Large text member checks the route sizing there.
// Where Large text would run that row past the window, the routes take a second
// row under the controls instead (ADR 0073); default text and guests keep one row.
for (const [width, height] of [[861, 800], [901, 800], [1024, 800], [1280, 800], [1440, 900]] as const) {
  test(`desktop header ${width} px keeps complete routes and every control on one row`, async ({ browser, baseURL }) => {
    for (const who of ['default', 'large', 'guest'] as const) {
      const member = who !== 'guest';
      const context = await browser.newContext({ baseURL, viewport: { width, height } });
      try {
        const page = await context.newPage();
        if (who !== 'guest') { await signInAs(page, data.members[who]); await widestCounts(page); }
        await page.goto('/discussions');
        if (member) await widestInbox(page, true);
        // The bar restacks on the frame after its counts change.
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const m = await headerFacts(page);
        expect(m.overflow).toBeLessThanOrEqual(0);
        expect(m.routes.map((r) => r.label)).toEqual(member ? ['Discussions', 'Boards', 'Inbox', 'Messages'] : ['Discussions', 'Boards']);
        expect(new Set(m.routes.map((r) => Math.round(r.top))).size).toBe(1);
        const clipped = await page.locator('.forum-bar-surface').evaluateAll((links) => links.map((link) => link.scrollWidth - link.clientWidth));
        for (const overflow of clipped) expect(overflow).toBeLessThanOrEqual(0);
        const stacked = await page.locator('header.forum-bar').evaluate((el) => el.hasAttribute('data-bar-stacked'));
        if (who !== 'large') expect(stacked).toBe(false);
        if (stacked) expect(m.token).toBeGreaterThanOrEqual(m.header.height);
        const band = { top: Math.min(...m.routes.map((r) => r.top)), bottom: Math.max(...m.routes.map((r) => r.bottom)) };
        for (const control of await page.locator('.forum-bar-search, .forum-bar [data-create-trigger], [data-panel-form="rail"] button, .forum-bar [data-bell], .identity-menu > summary').all()) {
          if (!(await control.isVisible())) continue;
          const box = (await control.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          if (stacked) {
            // Stacked, the controls keep the first row and the routes sit under it.
            expect(box.y + box.height / 2).toBeLessThan(band.top);
            continue;
          }
          // The bar keeps a single row: every control shares the routes' band.
          expect(box.y + box.height / 2).toBeGreaterThan(band.top);
          expect(box.y + box.height / 2).toBeLessThan(band.bottom);
        }
        await capture(page, `header-desktop-${width}-${who === 'guest' ? 'guest' : who === 'large' ? 'member-large' : 'member'}`);
      } finally { await context.close(); }
    }
  });
}

// ---- Unread rows (Task 6) ----------------------------------------------------------

for (const width of [320, 390, 800, 1280]) {
  test(`unread rows at ${width} px share one title edge and keep their targets apart`, async ({ page, browser, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await signInAs(page, data.members.default);
    await page.goto(`/tags/${data.subject}`);
    const row = (topic: Topic) => page.locator(`li[data-discussion-id="${topic.id}"]`);
    const title = (topic: Topic) => row(topic).locator('.discussion-title');
    const [unreadTitle, readTitle] = [(await title(data.topics.new).boundingBox())!, (await title(data.topics.read).boundingBox())!];
    expect(Math.abs(unreadTitle.x - readTitle.x)).toBeLessThanOrEqual(1);
    await expect(title(data.topics.new)).toHaveCSS('font-weight', '700');
    await expect(title(data.topics.read)).toHaveCSS('font-weight', '600');
    const dot = await row(data.topics.new).locator('.unread-dot').evaluate((el) => {
      const d = el.getBoundingClientRect();
      const t = el.parentElement!.querySelector('.discussion-title')!.getClientRects()[0];
      return { width: d.width, height: d.height, centre: d.top + d.height / 2, right: d.right, titleCentre: t.top + t.height / 2, titleLeft: t.left };
    });
    expect([dot.width, dot.height]).toEqual([8, 8]);
    expect(Math.abs(dot.centre - dot.titleCentre)).toBeLessThanOrEqual(2);
    expect(dot.right).toBeLessThanOrEqual(dot.titleLeft);
    for (const link of await page.locator('.discussion-lens a').all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (width <= 860) {
      // A phone row's links keep the 24 px floor rather than 44 px boxes, so the
      // row stays short; from 768 px to 860 px they keep 44 px boxes (ADR 0072).
      const floor = width < 768 ? 24 : 44;
      const boxes: Box[] = [];
      for (const target of [row(data.topics.new).locator('.discussion-unread-jump'), row(data.topics.new).locator('.discussion-board'), row(data.topics.new).locator('.discussion-tag').first()]) {
        const box = (await target.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(floor);
        expect(box.height).toBeGreaterThanOrEqual(floor);
        if (width < 768) expect(box.height).toBeLessThan(44);
        boxes.push(toBox(box));
      }
      for (const [a, b] of pairs([...boxes, toBox(unreadTitle)])) expect(intersects(a, b)).toBe(false);
    }
    if (width === 800) {
      // From 768 px the jump link takes its own line under the count, inside the Replies column.
      const placement = await row(data.topics.new).evaluate((li) => {
        const cell = li.querySelector('.discussion-replies')!;
        const jump = cell.querySelector('.discussion-unread-jump')!.getBoundingClientRect();
        // The count is the replies mark and the number (ADR 0072); measure it, not the cell's first node.
        const count = cell.querySelector('.row-count')!.getBoundingClientRect();
        const box = cell.getBoundingClientRect();
        const rowBox = li.getBoundingClientRect();
        return { jump: { left: jump.left, right: jump.right, top: jump.top, bottom: jump.bottom }, countBottom: count.bottom,
          cell: { left: box.left, right: box.right }, row: { bottom: rowBox.bottom } };
      });
      expect(placement.jump.top).toBeGreaterThanOrEqual(placement.countBottom - 1);
      expect(placement.jump.left).toBeGreaterThanOrEqual(placement.cell.left - 0.5);
      expect(placement.jump.right).toBeLessThanOrEqual(placement.cell.right + 0.5);
      expect(placement.jump.bottom).toBeLessThanOrEqual(placement.row.bottom + 0.5);
    }
    await capture(page, `rows-${width}`);
    // A guest's titles are semibold, with no gutter or unread cue.
    const guest = await browser.newPage({ baseURL, viewport: { width, height: 900 } });
    try {
      await guest.goto(`/tags/${data.subject}`);
      await expect(guest.locator('.discussion-row.has-unread-gutter')).toHaveCount(0);
      await expect(guest.locator('.discussion-title').first()).toHaveCSS('font-weight', '600');
    } finally { await guest.close(); }
    if (ENGINE === 'chromium') {
      // Playwright emulates forced colours only in Chromium.
      await page.emulateMedia({ forcedColors: 'active' });
      const forced = await page.evaluate((id) => {
        const li = document.querySelector(`li[data-discussion-id="${id}"]`)!;
        const dotStyle = getComputedStyle(li.querySelector('.unread-dot')!);
        const chip = li.querySelector('.chip-new');
        return { dot: dotStyle.backgroundColor, chipBorder: chip ? parseFloat(getComputedStyle(chip).borderTopWidth) : 0 };
      }, data.topics.new.id);
      expect(forced.dot).not.toBe('rgba(0, 0, 0, 0)');
      expect(forced.dot).not.toBe('transparent');
      expect(forced.chipBorder).toBeGreaterThanOrEqual(1);
      await page.emulateMedia({ forcedColors: 'none' });
    }
  });
}

// ---- Row keys and focus for a returning row (Task 7) -------------------------------

test('j and k step between topic titles and leave form fields alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, data.members.default);
  await page.goto(`/tags/${data.subject}`);
  const titles = page.locator('.discussion-list .discussion-title');
  await titles.nth(0).focus();
  await page.keyboard.press('j');
  await expect(titles.nth(1)).toBeFocused();
  await page.keyboard.press('k');
  await expect(titles.nth(0)).toBeFocused();
  await page.locator('.discussion-list .discussion-tag').first().focus();   // a link inside the first row
  await page.keyboard.press('j');
  await expect(titles.nth(1)).toBeFocused();
  await page.keyboard.press('Control+j');                                    // Cmd/Ctrl+J stays the reading-pane shortcut
  await expect(titles.nth(1)).toBeFocused();
  await page.locator('.discussion-control').last().locator('summary').click();
  await page.locator('#discussion-tag').focus();
  await page.keyboard.press('j');
  // j must not move focus to a title. With touch emulation the key can open the
  // native picker, which takes focus from the page, so only a pointer device
  // also checks that the select keeps it.
  const active = await page.evaluate(() => ({ id: document.activeElement?.id ?? '', title: !!document.activeElement?.matches('.discussion-title') }));
  expect(active.title).toBe(false);
  if (!test.info().project.use.hasTouch) expect(active.id).toBe('discussion-tag');
});
test('a return to a listed row focuses its title', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/tags/${data.subject}#discussion-${data.topics.read.id}`);
  await expect(page.locator(`#discussion-${data.topics.read.id}`)).toBeFocused();
});

// ---- Empty states (Task 9) ---------------------------------------------------------

test('an empty intersection offers each subject, the filters and a way to start', async ({ browser, baseURL, page }) => {
  // TagFilter canonicalises the list in slug order.
  const recovery = `/discussions?tags=${[data.facet, data.other].sort().join(',')}`;
  const guest = await browser.newContext({ baseURL, viewport: { width: 320, height: 844 }, javaScriptEnabled: false });
  try {
    const gp = await guest.newPage();
    await gp.goto(recovery);
    const panel = gp.locator('.discussion-empty-recovery');
    await expect(panel).toBeVisible();
    await targets(panel.locator('li a'));
    await targets(panel.getByRole('link', { name: 'Clear all filters', exact: true }));
    await targets(panel.getByRole('link', { name: 'Start a topic with these tags', exact: true }));
    expect(await gp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await capture(gp, 'recovery-320');
  } finally { await guest.close(); }
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, data.members.default);
  await page.goto(`${recovery}&unread=1`);
  await expect(page.locator('.discussion-empty-recovery')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Show all topics', exact: true })).toHaveAttribute('href', recovery);
  await capture(page, 'recovery-unread-390');
});

// ---- Contrast (Task 10) ------------------------------------------------------------

/** WCAG contrast of each cue against the nearest opaque background, measured in the page. */
async function contrast(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const channels = (value: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    };
    const over = (fg: number[], bg: number[]) => fg.slice(0, 3).map((v, i) => Math.round(v * (fg[3] / 255) + bg[i] * (1 - fg[3] / 255)));
    // The colour actually behind an element: every semi-transparent layer from
    // it up to the nearest opaque ancestor, composited from the outside in.
    const background = (el: Element | null): number[] => {
      const layers: number[][] = [];
      let base = [255, 255, 255];
      for (let node = el; node; node = node.parentElement) {
        const c = channels(getComputedStyle(node).backgroundColor);
        if (c[3] === 255) { base = c.slice(0, 3); break; }
        if (c[3] > 0) layers.push(c);
      }
      for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
      return [...base, 255];
    };
    const luminance = (rgb: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
    };
    const checks: [string, string, 'text' | 'mark', number][] = [
      ['unread title', '.discussion-row.is-unread .discussion-title', 'text', 4.5],
      ['read title', '.discussion-row:not(.is-unread) .discussion-title', 'text', 4.5],
      ['unread jump', '.discussion-unread-jump', 'text', 4.5],
      ['new topic chip', '.chip-new', 'text', 4.5],
      ['read filter link', '.discussion-lens a', 'text', 4.5],
      ['recovery link', '.discussion-empty-recovery a', 'text', 4.5],
      ['unread dot', '.discussion-row .unread-dot', 'mark', 3],
    ];
    const pairs: { name: string; minimum: number; ratio: number; foreground: number[]; background: number[] }[] = [];
    for (const [name, selector, kind, minimum] of checks) {
      for (const el of Array.from(document.querySelectorAll(selector))) {
        const style = getComputedStyle(el);
        const bg = background(kind === 'mark' ? el.parentElement : el);
        const fg = over(channels(kind === 'mark' ? style.backgroundColor : style.color), bg);
        pairs.push({ name, minimum, ratio: ratio(fg, bg), foreground: fg, background: bg.slice(0, 3) });
      }
    }
    return pairs;
  });
}
async function activatePackage(page: Page) {
  await page.goto('/admin/themes');
  const row = page.locator('tbody tr').filter({ has: page.locator('code', { hasText: /^acme\/theme-evidence$/ }) });
  await row.locator('[name="current_password"]').fill('password123');
  await row.locator('form[action$="/activate"]').evaluate(async (form) => {
    await Promise.all(form.getAnimations().map((animation) => animation.finished));
  });
  await row.getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Theme activated.');
}
async function publishPrimary(page: Page, colour: string) {
  await page.goto('/admin/branding');
  await page.locator('[name="color_primary"]').fill(colour);
  const publish = page.getByRole('button', { name: 'Publish branding', exact: true });
  await publish.click();
  await page.waitForLoadState('load');
  if (await page.locator('.branding-contrast-warning').count() > 0) {
    await page.locator('[name="contrast_ack"]').check();
    await page.getByRole('button', { name: 'Publish branding', exact: true }).click();
    await page.waitForLoadState('load');
  }
}
async function measureAppearance(browser: Browser, baseURL: string | undefined, appearance: string, colorScheme: 'light' | 'dark', explicitDark: boolean) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 }, colorScheme });
  try {
    const page = await context.newPage();
    await signInAs(page, data.members.default);
    const results: Awaited<ReturnType<typeof contrast>> = [];
    for (const route of [`/tags/${data.subject}`, `/discussions?tags=${data.facet},${data.other}`]) {
      await page.goto(route);
      if (explicitDark) await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await settled(page);
      results.push(...await contrast(page));
    }
    return results.map((pair) => ({ appearance, ...pair }));
  } finally { await context.close(); }
}
test('every unread cue and recovery link keeps its contrast in each appearance', async ({ browser, baseURL }) => {
  test.setTimeout(180000);
  const all = [
    ...await measureAppearance(browser, baseURL, 'light', 'light', false),
    ...await measureAppearance(browser, baseURL, 'explicit dark', 'light', true),
    ...await measureAppearance(browser, baseURL, 'system dark', 'dark', false),
  ];
  // An active package with operator branding, as branding-palettes.spec.ts sets it up.
  const admin = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  try {
    const ap = await admin.newPage();
    await signInAs(ap, 'admin');
    await activatePackage(ap);
    await publishPrimary(ap, '#005fcc');
    all.push(...await measureAppearance(browser, baseURL, 'package and branding', 'light', false));
  } finally {
    await admin.close();
    theming('theming-remediation-fixture.php');
    theming('branding-identity-fixture.php');
  }
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE, `contrast-${ENGINE}.json`), JSON.stringify(all, null, 2) + '\n');
  for (const appearance of ['light', 'explicit dark', 'system dark', 'package and branding']) {
    const measured = new Set(all.filter((pair) => pair.appearance === appearance).map((pair) => pair.name));
    for (const name of ['unread title', 'read title', 'unread jump', 'new topic chip', 'read filter link', 'recovery link', 'unread dot']) {
      expect(measured.has(name), `${appearance}: ${name} was measured`).toBe(true);
    }
  }
  for (const pair of all) {
    expect(pair.ratio, `${pair.appearance}: ${pair.name} ${pair.foreground} on ${pair.background}`).toBeGreaterThanOrEqual(pair.minimum);
  }
});

// ---- The catch-up loop (Task 10). These change the fixture's reading state, so they run last. ----

test('catching up on a subject returns to its unread lens after a reply', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, data.members.default);
  const list = `/tags/${data.subject}?unread=1`;
  const id = data.topics.replied.id;
  await page.goto(list);
  await page.locator(`li[data-discussion-id="${id}"] .discussion-unread-jump`).click();
  await expect(page).toHaveURL(/#first-unread$/);
  const back = page.getByRole('link', { name: 'Back to tag', exact: true });
  await expect(back).toHaveAttribute('href', `${list}#discussion-${id}`);
  const form = page.locator('form.composer[data-composer-context=reply]').first();
  await form.locator('textarea.composer-input').fill('Caught up, thanks.');
  await form.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('return=' + encodeURIComponent(list).replace(/[.?]/g, '\\$&')));
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/tags/${data.subject}\\?unread=1#discussion-${id}$`));
  await expect(page.locator(`li[data-discussion-id="${id}"]`)).toHaveCount(0);   // read now, so it leaves the lens
  await expect(page.locator('li.discussion-row.is-unread').first()).toBeVisible();
  await capture(page, 'catch-up-return-390');
});
test('returning to the All lens lands on the row below the sticky bar with focus', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/t/${data.topics.read.id}-${data.topics.read.slug}?return=${encodeURIComponent(`/tags/${data.subject}`)}`);
  await page.getByRole('link', { name: 'Back to tag', exact: true }).click();
  const title = page.locator(`#discussion-${data.topics.read.id}`);
  await expect(title).toBeFocused();
  const bar = (await page.locator('header.forum-bar').boundingBox())!;
  expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
});

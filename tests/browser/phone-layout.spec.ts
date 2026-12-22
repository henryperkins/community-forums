import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { emulateSoftwareKeyboard } from './composer-discussion-helpers';
import { setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * The phone layout (ADR 0077).
 *
 * At 860px and narrower the header is one slim row above the four sections, and
 * only the sections stay when the page scrolls. The older header specs keep the
 * details this one does not repeat: counts, long names, logos, enlarged text,
 * no-JavaScript heights and the drawer's focus order.
 */

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/slimmer-phone-layout');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', reducedMotion: 'reduce' });

/** The row that scrolls away, and the row that stays under it with its rule. */
const NAME_ROW = 48;
const SECTIONS_ROW = 45;
const PHONES = [430, 390, 360, 320];

async function shot(page: Page, name: string, fullPage = false) {
  const dir = path.join(OUT, test.info().project.name);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage, animations: 'disabled' });
}

// One sign-in per account per run: login is rate-limited per account.
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
async function signInAs(page: Page, email: string) {
  const cached = sessions.get(email);
  if (cached) { await page.context().addCookies(cached); return; }
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.count()) { await skip.first().click(); await expect(skip.first()).toBeHidden(); }
  sessions.set(email, await page.context().cookies());
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
}

/** Tap where the control is drawn. Locator taps scroll it into view first, which hides a header that is not where it should be. */
async function tapAt(page: Page, selector: string) {
  const at = await page.locator(selector).evaluate((el) => {
    const { left, top, width, height, bottom } = el.getBoundingClientRect();
    const x = left + width / 2, y = (Math.max(top, 0) + bottom) / 2;
    return { x, y, exposed: height > 0 && el.contains(document.elementFromPoint(x, y)) };
  });
  expect(at.exposed, `${selector} is under a finger at ${at.x}, ${at.y}`).toBe(true);
  await page.touchscreen.tap(at.x, at.y);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

type Box = { name: string; left: number; right: number; top: number; bottom: number; width: number; height: number };

/** The first row's controls in drawn order, the sections, and the header itself, in viewport pixels. */
async function header(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.forum-bar')!;
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const box = (name: string, el: Element): Box => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { name, left, right, top, bottom, width, height };
    };
    const names: Array<[string, string]> = [
      ['opener', ':scope > .nav-toggle'], ['name', '.forum-bar-brand'], ['search', '.forum-bar-search'],
      ['new', '[data-create-trigger]'], ['bell', '[data-bell]'], ['account', '.forum-bar-user'],
      ['sign up', '.forum-bar-signup'], ['log in', '.forum-bar-signin'],
    ];
    const outer = bar.getBoundingClientRect();
    return {
      top: outer.top, bottom: outer.bottom, height: outer.height,
      first: names.flatMap(([name, selector]) => Array.from(bar.querySelectorAll(selector)).filter(shown).map((el) => box(name, el)))
        .sort((a, b) => a.left - b.left),
      sections: Array.from(bar.querySelectorAll('.forum-bar-surface')).filter(shown).map((el) => ({
        ...box(el.getAttribute('data-primary-route')!, el), font: parseFloat(getComputedStyle(el).fontSize),
      })),
      token: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
    };
  });
}

test.describe('the header', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  test('is one slim row above the four sections, and only the sections stay', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    for (const width of [860, 768, ...PHONES]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/discussions');
      const where = `${width}px`;
      const at = await header(page);
      expect(at.height, `${where}: two rows and a rule`).toBe(NAME_ROW + SECTIONS_ROW);
      expect(at.token, `${where}: the measured height`).toBe(`${NAME_ROW + SECTIONS_ROW}px`);
      expect(at.first.map((box) => box.name), where).toEqual(['opener', 'name', 'search', 'new', 'bell', 'account']);
      for (const box of at.first) {
        expect(box.width, `${where}: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${where}: ${box.name} height`).toBeGreaterThanOrEqual(44);
        expect(box.bottom, `${where}: ${box.name} in the first row`).toBeLessThanOrEqual(NAME_ROW);
      }
      expect(at.sections.map((box) => box.name), where).toEqual(['discussions', 'boards', 'inbox', 'messages']);
      for (const box of at.sections) {
        expect(box.top, `${where}: ${box.name} in the second row`).toBe(NAME_ROW);
        expect(box.height, `${where}: ${box.name} height`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${where}: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.font, `${where}: ${box.name} type`).toBeGreaterThanOrEqual(14);
        expect(box.right, `${where}: ${box.name} inside the screen`).toBeLessThanOrEqual(width);
      }
      expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);

      await scrollTo(page, 600);
      const pinned = await header(page);
      expect(pinned.top, `${where}: the name's row has gone`).toBe(-NAME_ROW);
      expect(pinned.bottom, `${where}: the sections stay`).toBe(SECTIONS_ROW);
      expect(pinned.sections[0].top, where).toBe(0);
    }
  });

  test('keeps the sections in place when counts arrive', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    let counts = { unread: 0, dm_unread: 0 };
    await page.route('**/notifications/bell?format=json', (route) => route.fulfill({ json: { ...counts, items: [] } }));
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      const places = async () => page.locator('.forum-bar-surface').evaluateAll((links) => links.map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link.firstChild!);
        const text = range.getBoundingClientRect(), target = link.getBoundingClientRect();
        return [text.left, text.top, target.left, target.right].map((n) => Math.round(n * 10) / 10);
      }));
      counts = { unread: 0, dm_unread: 0 };
      await page.goto('/discussions');
      await page.evaluate(() => document.querySelector('.forum-bar [data-inbox-unread-count]')?.remove());
      await expect(page.locator('.forum-bar [data-dm-unread-count]')).toBeHidden();
      const before = await places();

      counts = { unread: 105, dm_unread: 105 };
      await page.goto('/discussions');
      await expect(page.locator('.forum-bar [data-dm-unread-count]')).toHaveText('99+');
      await page.evaluate(() => {
        const link = document.querySelector('.forum-bar [data-primary-route="inbox"]')!;
        const count = link.querySelector('[data-inbox-unread-count]') ?? link.appendChild(Object.assign(document.createElement('span'), { className: 'forum-bar-count' }));
        count.setAttribute('data-inbox-unread-count', '105');
        count.textContent = '99+';
      });
      expect(await places(), `${width}px: labels and targets`).toEqual(before);

      // Each count is whole, beside or under its own label, and clear of the next one.
      const drawn = await page.evaluate(() => {
        const text = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
        return Array.from(document.querySelectorAll('.forum-bar-surface')).flatMap((link) => [link.firstChild!, ...Array.from(link.querySelectorAll('.forum-bar-count:not([hidden])'))])
          .map((node) => { const { left, right, top, bottom } = text(node); return { text: node.textContent!.trim(), left, right, top, bottom }; });
      });
      expect(drawn).toHaveLength(6);
      for (const [i, a] of drawn.entries()) {
        expect(a.right, `${width}px: ${a.text} inside the screen`).toBeLessThanOrEqual(width);
        for (const b of drawn.slice(i + 1)) {
          const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 3 || b.bottom <= a.top + 3;
          expect(apart, `${width}px: ${a.text} and ${b.text}`).toBe(true);
        }
      }
      await page.screenshot({ path: path.join(OUT, `header-counts-${width}.png`), clip: { x: 0, y: 0, width, height: NAME_ROW + SECTIONS_ROW } });
    }
  });

  test('brings the first row back for a keyboard reader', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.goto('/discussions');
    await scrollTo(page, 600);
    await page.locator('.forum-bar-surface').first().focus();
    expect((await header(page)).top).toBe(-NAME_ROW);
    expect(await page.evaluate(() => window.scrollY), 'focus in the header leaves the page where it was').toBe(600);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('.forum-bar-user')).toBeFocused();
    const shown = await header(page);
    expect(shown.top, 'the account control is on screen').toBe(0);
    expect(shown.first.at(-1)!.top).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Tab');
    await expect(page.locator('.forum-bar-surface').first()).toBeFocused();
    expect((await header(page)).top, 'the sections alone again').toBe(-NAME_ROW);
    expect(await page.evaluate(() => window.scrollY)).toBe(600);
  });

  test('stays whole while the drawer or a menu in it is open', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.goto('/discussions');
    await scrollTo(page, 30);
    expect((await header(page)).top).toBe(-30);
    await tapAt(page, '[data-nav-toggle]');
    await expect(page.locator('body')).toHaveClass(/nav-open/);
    await expect.poll(async () => (await header(page)).top).toBe(0);
    const edges = await page.evaluate(() => ['.app-shell > .board-rail', '[data-nav-scrim]'].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
    expect(edges, 'the drawer and its scrim start at the header').toEqual([NAME_ROW + SECTIONS_ROW, NAME_ROW + SECTIONS_ROW]);
    await expect.poll(() => page.locator('.app-shell > .board-rail').evaluate((rail) => Math.round(rail.getBoundingClientRect().left))).toBe(0);
    await tapAt(page, '[data-nav-close]');
    await expect(page.locator('body')).not.toHaveClass(/nav-open/);
    await expect.poll(async () => (await header(page)).top).toBe(-30);
    await scrollTo(page, 400);
    expect((await header(page)).top, 'a tap leaves the opener free to scroll away').toBe(-NAME_ROW);

    // A keyboard reader opens the drawer from anywhere and returns to its opener.
    await scrollTo(page, 600);
    await page.locator('.forum-bar-surface').first().focus();
    for (let i = 0; i < 12 && !(await page.locator('[data-nav-toggle]').evaluate((el) => el === document.activeElement)); i++) { await page.keyboard.press('Shift+Tab'); }
    await expect(page.locator('[data-nav-toggle]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('body')).toHaveClass(/nav-open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-nav-toggle]')).toBeFocused();
    expect((await header(page)).top, 'the opener is on screen').toBe(0);

    await scrollTo(page, 20);
    await tapAt(page, '.forum-bar-user');
    await expect(page.locator('.identity-menu')).toHaveAttribute('open', '');
    await expect.poll(async () => (await header(page)).top).toBe(0);
  });

  test('stands while the tour points at it', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'bob@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/notifications');
    // Far enough down that bringing the target into view does not reach the top.
    await scrollTo(page, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(600);
    expect((await header(page)).top).toBe(-NAME_ROW);
    await page.locator('[data-tour-replay]').first().evaluate((button) => (button as HTMLElement).click());
    const card = page.getByRole('dialog', { name: 'Welcome' });
    await expect(card).toBeVisible();
    for (const [step, target] of [['Welcome', '.forum-bar-brand'], ['Search', '.forum-bar-search'], ['Notifications', '[data-bell]']]) {
      await expect(page.locator('.tour-popover h3')).toHaveText(step);
      await expect(page.locator(target)).toHaveClass(/tour-highlight/);
      expect((await header(page)).top, step).toBe(0);
      await expect(page.locator(target), step).toBeInViewport({ ratio: 1 });
      await page.locator('.tour-popover').getByRole('button', { name: 'Next' }).click();
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.tour-popover')).toHaveCount(0);
    expect((await header(page)).top).toBe(-NAME_ROW);
  });

  test('pins nothing on a short screen', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/discussions');
    expect((await header(page)).top).toBe(0);
    await scrollTo(page, 300);
    expect((await header(page)).bottom).toBeLessThanOrEqual(0);
  });

  test('starts at the margin where there is no drawer to open', async ({ page }) => {
    await page.goto('/no-such-page');
    const { first } = await header(page);
    expect(first[0].name).toBe('name');
    const start = () => page.locator('.forum-bar-wordmark').evaluate((el) => el.getBoundingClientRect().left);
    expect(await start()).toBe(16);
    await page.goto('/discussions');
    expect(await start(), 'beside the drawer’s mark, which has its own room').toBe(50);
  });

  test('gives a guest the name, search and both account links on one row', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/discussions');
      const at = await header(page);
      expect(at.height).toBe(NAME_ROW + SECTIONS_ROW);
      expect(at.first.map((box) => box.name)).toEqual(['opener', 'name', 'search', 'sign up', 'log in']);
      for (const box of at.first) {
        expect(box.width, `${width}px: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${width}px: ${box.name} height`).toBeGreaterThanOrEqual(44);
      }
      expect(at.first.at(-1)!.right).toBeLessThanOrEqual(width);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    }
  });
});

/** Where each list keeps the same facts. The Inbox keeps 36px more at the end for its row menu. */
const LISTS = {
  discussions: { url: '/discussions', row: '.discussion-row', title: '.discussion-title', status: '.discussion-headline .chip:not(.chip-new)', subject: '.discussion-tag', author: '.discussion-author', board: '.discussion-board', end: 16 },
  board: { url: '/c/phone-rows', row: '.thread-row-board', title: '.thread-title', status: '.thread-row-status .chip', subject: '.board-topic-tags a', author: '.thread-meta-author', board: 'none', end: 16 },
  inbox: { url: '/inbox?scope=all&order=active', row: '.thread-row-inbox', title: '.thread-title', status: '.thread-row-chips .chip', subject: 'none', author: '.thread-meta-author', board: '.thread-meta-board', end: 52 },
};

/** Every row's parts as they are drawn, in viewport pixels. */
async function rows(page: Page, list: keyof typeof LISTS) {
  return page.evaluate((at) => {
    const shown = (el: Element | null): el is HTMLElement => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const text = (el: Element) => {
      const range = document.createRange(); range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      const last = rects.reduce((low, r) => (r.top > low.top ? r : low));
      return { left, right, top, bottom, first: { left: rects[0].left, top: rects[0].top, bottom: rects[0].bottom }, last: { top: last.top } };
    };
    return Array.from(document.querySelectorAll(at.row)).map((row) => {
      const box = row.getBoundingClientRect();
      const pick = (selector: string) => (selector === 'none' ? [] : Array.from(row.querySelectorAll(selector)).filter(shown));
      const facts = (['status', 'subject', 'author', 'board'] as const).flatMap((name) => pick(at[name]).map((el) => ({ name, el })))
        .concat(pick('.row-count-n').map((el) => ({ name: 'count' as never, el })));
      const small = Array.from(row.querySelectorAll('*')).filter((el) => shown(el) && Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim() !== ''))
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; });
      return {
        name: row.querySelector(at.title)!.textContent!.trim(),
        left: box.left, right: box.right, top: box.top, bottom: box.bottom,
        title: text(row.querySelector(at.title)!),
        time: text(pick('.row-time > [aria-hidden]')[0]),
        facts: facts.map(({ name, el }) => {
          const style = getComputedStyle(el), target = el.getBoundingClientRect();
          return { name: name as string, ...text(el), link: el.tagName === 'A' ? target.height : null, boxed: style.borderTopWidth !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)' };
        }),
        marks: Array.from(row.querySelectorAll('.thread-mark, .thread-star-mark')).filter(shown).map((el) => {
          const icon = el.querySelector('svg')!.getBoundingClientRect();
          return { name: el.getAttribute('aria-label')!, top: icon.top, right: icon.right };
        }),
        smallest: Math.min(...small.map((el) => parseFloat(getComputedStyle(el).fontSize))),
        sideways: row.scrollWidth - row.clientWidth,
      };
    });
  }, LISTS[list]);
}

/** The board whose topics hold every fact a row can print. */
type Fixture = { board: string; topics: number; locked: string; solved: string; mine: string };
function fixture(command: 'setup' | 'cleanup'): Fixture {
  const said = execFileSync('php', [path.join(__dirname, 'phone-layout-fixture.php'), command], { encoding: 'utf8' });
  return command === 'setup' ? JSON.parse(said) as Fixture : { board: '', topics: 0, locked: '', solved: '', mine: '' };
}

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };

/** Where each of these is drawn, in viewport pixels; one that is hidden or absent is left out. */
async function drawn<Name extends string>(page: Page, parts: Record<Name, string>) {
  return page.evaluate((all) => Object.fromEntries(Object.entries(all).flatMap(([name, selector]) => {
    const el = document.querySelector(selector as string);
    if (!el || getComputedStyle(el).visibility === 'hidden') { return []; }
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 ? [[name, { left, right, top, bottom, width, height }]] : [];
  })), parts) as Promise<Partial<Record<Name, Rect>>>;
}

/** The smallest text a reader can see in this part of the page. */
const smallestText = (page: Page, selector: string) => page.locator(selector).evaluate((root) => Math.min(...Array.from(root.querySelectorAll('*')).filter((el) => {
  const box = el.getBoundingClientRect();
  // The initials in a member's picture are part of the picture.
  return box.width > 1 && box.height > 1 && !el.matches('.monogram') && Array.from(el.childNodes).some((node) => node.nodeType === 3 && node.textContent!.trim() !== '');
}).map((el) => parseFloat(getComputedStyle(el).fontSize))));

/** Text whose lines are closer together than the text is high, as a line height in pixels leaves them when text is enlarged. */
const crushedLines = (page: Page, selector: string) => page.locator(selector).evaluate((root) => Array.from(root.querySelectorAll('*')).filter((el) => {
  const box = el.getBoundingClientRect(), style = getComputedStyle(el);
  return box.width > 1 && box.height > 1 && parseFloat(style.lineHeight) < parseFloat(style.fontSize)
    && Array.from(el.childNodes).some((node) => node.nodeType === 3 && node.textContent!.trim() !== '');
}).map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.textContent!.trim().slice(0, 40)}`));

/** What stays on screen while the page scrolls, besides the header. */
const pinnedInPage = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('.main *'))
  .filter((el) => /^(sticky|fixed)$/.test(getComputedStyle(el).position) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
  .map((el) => el.className));

const middle = (box: Rect) => (box.top + box.bottom) / 2;

/** The buttons at the foot of a writing form, as they are drawn, line by line. */
const writerButtons = (page: Page, form: string) => page.locator(`${form} .composer-actions-bar`).evaluate((bar) => Array.from(bar.querySelectorAll('button')).flatMap((el) => {
  const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
  return width > 1 && height > 1 && getComputedStyle(el).visibility !== 'hidden'
    ? [{ name: (el.getAttribute('aria-label') ?? el.textContent!).trim(), left, right, top, bottom, width, height }] : [];
}).sort((a, b) => a.top - b.top || a.left - b.left));

/** The pairs that are drawn over each other. */
const overlaps = (boxes: Box[]) => boxes.flatMap((a, i) => boxes.slice(i + 1)
  .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
  .map((b) => `${a.name} and ${b.name}`));

test.describe('a board', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });

  const PARTS = {
    back: '.board-identity .phone-back', name: '.board-identity h1', follow: '[data-follow-board]', about: '.board-identity-description',
    count: '.board-topics-heading h2', order: '.board-topics-order', unread: '[data-board-unread]', read: '[data-mark-board-read]',
    info: '.board-details > summary', panel: '.board-details-panel', facts: '.board-identity-facts', first: '.board-topics-list .thread-title',
  };

  test('puts its way back, its name and Follow on one line, and its topics right under', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/c/phone-rows');
      const where = `${width}px`;
      const at = await drawn(page, PARTS);
      for (const name of ['back', 'follow', 'info', 'read'] as const) {
        expect(at[name]!.width, `${where}: ${name} width`).toBeGreaterThanOrEqual(44);
        expect(at[name]!.height, `${where}: ${name} height`).toBeGreaterThanOrEqual(44);
      }
      expect(at.back!.left, where).toBeGreaterThanOrEqual(0);
      expect(Math.abs(middle(at.back!) - middle(at.follow!)), `${where}: back and Follow share a line`).toBeLessThanOrEqual(1);
      expect(Math.abs(middle(at.back!) - middle(at.name!)), `${where}: and the name is on it`).toBeLessThanOrEqual(1);
      expect(at.name!.right, where).toBeLessThanOrEqual(at.follow!.left);
      expect(await page.locator(PARTS.follow).evaluate((el) => el.clientHeight - 2 * parseFloat(getComputedStyle(el, '::after').top)), `${where}: Follow is drawn 32px high`).toBe(32);
      // One line of heading, then what the board is for, how many topics there are, and the first of them.
      expect(at.about!.top - (NAME_ROW + SECTIONS_ROW), where).toBeLessThanOrEqual(52);
      expect(at.first!.top - at.about!.bottom, `${where}: one line between the description and the topics`).toBeLessThanOrEqual(60);
      expect(await smallestText(page, '.board-view'), `${where}: no text under 14px`).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
    await expect(page.locator('.board-topics-heading h2')).toHaveText(/14 topics/);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/c/phone-rows');
    await shot(page, 'board');
    await page.getByRole('link', { name: 'Back to Boards' }).tap();
    await expect(page).toHaveURL(/\/\?pane=boards$/);
  });

  test('pins nothing of its own and leaves New to the header', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    await expect(page.locator('[data-create-trigger]')).toBeVisible();
    await expect(page.locator('.main').getByRole('link', { name: /new topic/i })).toHaveCount(0);
    await scrollTo(page, 400);
    expect((await header(page)).bottom).toBe(SECTIONS_ROW);
    expect(await pinnedInPage(page)).toEqual([]);
  });

  test('says the rest behind one mark', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    const mark = page.locator('.board-details > summary'), panel = page.locator('.board-details-panel');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/c/phone-rows');
      await expect(mark).toHaveAccessibleName('Board details');
      await expect(panel).toBeHidden();
      const before = await drawn(page, PARTS);
      await mark.tap();
      await expect(panel).toContainText('Public board in Phone layout');
      await expect(panel).toContainText(/\d posts/);
      await expect(panel).toContainText('Following affects your discovery feed');
      const open = await drawn(page, PARTS);
      expect(open.panel!.left).toBeGreaterThanOrEqual(16);
      expect(open.panel!.right).toBeLessThanOrEqual(width - 16);
      expect(open.first!.top, 'the topics stay where they were').toBe(before.first!.top);
      if (width === 390) { await shot(page, 'board-details'); }
      await page.locator('.board-identity-description').tap();
      await expect(panel).toBeHidden();
      await mark.press('Enter');
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(mark).toBeFocused();
    }
  });

  test('prints what is out of the ordinary and what a reader can do about it', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-attic');
    await expect(page.locator(PARTS.facts)).toContainText('Private');
    await expect(page.locator(PARTS.facts)).toContainText('Archived');
    expect((await drawn(page, PARTS)).facts!.height, 'on one line').toBeLessThanOrEqual(32);
    await expect(page.locator('[data-archived-banner]')).toBeVisible();
    await shot(page, 'board-archived');

    await page.goto('/c/phone-rows');
    const usual = await drawn(page, PARTS);
    expect(usual.facts, 'a public board does not print that it is one').toBeUndefined();
    expect(usual.order, 'what is new takes the place of the order').toBeUndefined();
    await expect(page.locator(PARTS.unread)).toHaveText('4 unread');
    await page.getByRole('button', { name: 'Mark all read' }).tap();
    await expect(page.locator(PARTS.unread)).toHaveCount(0);
    await expect(page.locator('.unread-toggle:visible')).toHaveCount(0);
    expect((await drawn(page, PARTS)).order, 'and gives it back').toBeDefined();

    const follow = page.locator(PARTS.follow);
    await expect(follow).toHaveText('Following');
    await follow.tap();
    await expect(page.getByRole('button', { name: 'Follow board', exact: true })).toBeVisible();
    await follow.tap();
    await expect(follow).toHaveText('Following');
  });

  test('tells a guest how to join in without a box', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await page.goto('/c/phone-rows');
    const line = page.locator('.board-view .joinbar');
    await expect(line.getByRole('link', { name: 'log in' })).toBeVisible();
    expect(await line.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.backgroundColor, s.fontSize]; })).toEqual(['0px', 'rgba(0, 0, 0, 0)', '14px']);
    await expect(page.locator(PARTS.follow)).toHaveCount(0);
  });

  test('keeps its own heading on a computer', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the computer layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/c/phone-rows');
      const at = await drawn(page, PARTS);
      expect(at.back, `${width}px: the breadcrumb is the way back`).toBeUndefined();
      expect(at.facts, `${width}px: the register is printed`).toBeDefined();
      await expect(page.locator('.board-view').getByRole('link', { name: 'New topic' }).first()).toBeVisible();
      await expect(page.locator('.board-topics-heading h2')).toHaveText(/^Topics 14/);
      const details = page.locator('.board-details');
      await details.locator('summary').click();
      await expect(details.locator('.board-details-access')).toBeHidden();
      await page.locator('.board-topics-heading h2').click();
      await expect(details, `${width}px: in the page's flow it stays open`).toHaveAttribute('open', '');
    }
  });
});

test.describe('a topic', () => {
  let at: Fixture;
  test.beforeAll(() => { at = fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });

  const PARTS = {
    back: '.thread-head .phone-back', star: '.thread-head .star-btn', watch: '.thread-watch-open', tools: 'button.topic-tools-open',
    title: '.thread-study-title', status: '.thread-status-chip', answer: '.thread-answer-link', byline: '.thread-byline', people: '.thread-participants-rule > summary',
    head: '.thread-study-head', words: '.post-op .post-body p', dock: '.thread-dock', box: '.thread-dock .composer-box', panel: '.thread-watch-panel',
  };

  test('starts with its way back and three marks on one line, then the title, the facts and the first post', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const where = `${width}px`;
      const on = await drawn(page, PARTS);
      const line = (['back', 'star', 'watch', 'tools'] as const).map((name) => ({ name, box: on[name]! }));
      for (const { name, box } of line) {
        expect(box.width, `${where}: ${name} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${where}: ${name} height`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(middle(box) - middle(on.back!)), `${where}: ${name} is on the first line`).toBeLessThanOrEqual(1);
        expect(box.right, `${where}: ${name} inside the screen`).toBeLessThanOrEqual(width);
      }
      expect(line.map(({ box }) => box.left), `${where}: in this order`).toEqual(line.map(({ box }) => box.left).sort((a, b) => a - b));
      for (const name of ['star', 'watch', 'tools'] as const) { expect(on[name]!.width, `${where}: ${name} is its mark`).toBe(44); }
      expect(on.back!.top - (NAME_ROW + SECTIONS_ROW), `${where}: right under the header`).toBeLessThanOrEqual(1);

      expect(await page.locator(PARTS.title).evaluate((el) => getComputedStyle(el).fontSize), where).toBe('22px');
      expect(on.title!.top - on.back!.bottom, `${where}: the title follows`).toBeLessThanOrEqual(1);
      expect(on.title!.right - on.title!.left, `${where}: across the page`).toBe(width - 32);
      expect(on.status!.top, `${where}: its state is under it`).toBeGreaterThanOrEqual(on.title!.bottom);
      expect(Math.abs(middle(on.status!) - (on.answer!.bottom - 12)), `${where}: beside the way to the answer`).toBeLessThanOrEqual(2);
      expect(on.byline!.top, `${where}: who and when come next`).toBeGreaterThanOrEqual(on.status!.bottom - 1);
      for (const name of ['answer', 'people'] as const) {
        expect(on[name]!.height, `${where}: ${name} target`).toBeGreaterThanOrEqual(44);
      }
      expect(on.words!.top, `${where}: the first words`).toBeLessThanOrEqual(width >= 390 ? 320 : 350);
      expect(await smallestText(page, '.thread-scroll'), `${where}: no text under 14px`).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
    // The marks keep their words for whoever cannot see them.
    await expect(page.getByRole('link', { name: 'Back to Field notes', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Starred', exact: true })).toBeVisible();
    await expect(page.locator(PARTS.watch)).toHaveAccessibleName('Not watching');
    await expect(page.getByRole('button', { name: 'Topic tools', exact: true })).toBeVisible();
    await expect(page.locator(PARTS.byline)).toHaveText(/^Opened by Wren · /);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.solved);
    await shot(page, 'topic');
    await shot(page, 'topic-whole', true);
    await page.locator(PARTS.answer).tap();
    await expect(page).toHaveURL(/#p\d+$/);
    // Between what stays at the top of the screen and the reply box.
    await expect.poll(async () => {
      const { flag, dock } = await drawn(page, { flag: '.post-accepted .accepted-flag', dock: '.thread-dock' });
      return flag!.top >= SECTIONS_ROW && flag!.bottom <= dock!.top;
    }).toBe(true);
  });

  test('prints a post across the page, under two quiet lines about its author', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(at.solved);
      const where = `${width}px`;
      const posts = await page.evaluate(() => Array.from(document.querySelectorAll('.post-stream > .post')).map((post) => {
        const style = getComputedStyle(post), body = post.querySelector<HTMLElement>('.post-body')!;
        const box = (selector: string) => {
          const el = post.querySelector(selector);
          if (!el) { return null; }
          const { left, right, top, bottom, width: w, height } = el.getBoundingClientRect();
          return w > 1 && height > 1 ? { left, right, top, bottom, width: w, height } : null;
        };
        return {
          top: post.getBoundingClientRect().top, grouped: post.classList.contains('post-grouped'),
          drawn: [style.borderLeftWidth, style.borderRightWidth, style.backgroundColor], rule: style.borderTopWidth,
          type: [getComputedStyle(body).fontSize, getComputedStyle(body).lineHeight],
          body: box('.post-body')!, name: box('.post-author'), time: box('.post-time')!, standing: box('.post-standing'), menu: box('.post-menu > summary')!,
          stamp: post.querySelector<HTMLElement>('.post-time .phone-label')!.innerText, says: post.querySelector<HTMLElement>('.post-standing')?.innerText ?? '',
        };
      }));
      expect(posts, where).toHaveLength(4);
      for (const [i, post] of posts.entries()) {
        const which = `${where}, post ${i + 1}`;
        expect(post.drawn, `${which}: no box`).toEqual(['0px', '0px', 'rgba(0, 0, 0, 0)']);
        expect([post.body.left, post.body.right], `${which}: across the page`).toEqual([16, width - 16]);
        expect(post.type, which).toEqual(['17px', '25.5px']);
        expect(post.stamp, `${which}: a short time`).toMatch(/^(now|\d+[mhd]|[A-Z][a-z]{2} \d{1,2}(, \d{4})?)$/);
        expect(post.menu.width, `${which}: menu width`).toBeGreaterThanOrEqual(44);
        expect(post.menu.height, `${which}: menu height`).toBeGreaterThanOrEqual(44);
        expect(post.menu.right, `${which}: menu inside the screen`).toBeLessThanOrEqual(width);
        expect(Math.abs(middle(post.menu) - middle(post.time)), `${which}: the menu is level with the time`).toBeLessThanOrEqual(2);
        expect(post.time.right, `${which}: the time ends beside it`).toBeLessThanOrEqual(post.menu.left + 12);
        if (post.grouped) {
          expect(post.name, `${which}: goes on from the reply above`).toBeNull();
          expect(post.rule, `${which}: without a rule`).toBe('0px');
          expect(post.body.top - post.top, which).toBeLessThanOrEqual(36);
        } else {
          expect(post.name!.left, `${which}: the name is beside the picture`).toBe(62);
          expect(post.says, which).toBe('Newcomer · 0 reputation');
          expect(post.standing!.top, `${which}: under the name`).toBeGreaterThanOrEqual(post.name!.bottom - 4);
          expect(post.body.top - post.standing!.bottom, which).toBeLessThanOrEqual(10);
        }
      }
      expect(posts.map((post) => post.grouped), where).toEqual([false, false, true, false]);
    }
    await expect(page.locator('.post-op .post-time-link')).toHaveAccessibleName(/^[A-Z][a-z]{2} \d+ at \d\d:\d\d$/);
    await expect(page.locator('.accepted-flag')).toHaveText('Marked as the answer');
  });

  test('draws a reaction 32px high in a 44px target', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const chips = page.locator('.post-op .reactions button.reaction');
    await expect(chips).toHaveCount(2);
    for (const chip of await chips.all()) {
      const box = (await chip.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(await chip.evaluate((el) => el.clientHeight - 2 * parseFloat(getComputedStyle(el, '::before').top)), 'as drawn').toBe(32);
    }
    await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await chips.nth(1).tap();
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.nth(1).locator('.reaction-n')).toHaveText('2');
    await chips.nth(1).tap();
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');
  });

  test('opens what Watch sets inside the screen, and puts it away', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    const mark = page.locator(PARTS.watch), panel = page.locator(PARTS.panel);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const before = await drawn(page, PARTS);
      await mark.tap();
      await expect(panel).toBeVisible();
      const open = await drawn(page, PARTS);
      expect(open.panel!.left).toBeGreaterThanOrEqual(16);
      expect(open.panel!.right).toBeLessThanOrEqual(width - 16);
      expect(open.panel!.top - open.watch!.bottom, 'right under the marks').toBeLessThanOrEqual(8);
      expect(open.words!.top, 'the page stays where it was').toBe(before.words!.top);
      if (width === 390) { await shot(page, 'topic-watch'); }
      await page.locator('.post').nth(1).locator('.post-body').tap();
      await expect(panel).toBeHidden();
      await mark.press('Enter');
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(mark).toBeFocused();
    }
  });

  test('keeps one line for the reply until it is used', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const on = await drawn(page, { ...PARTS, face: '.thread-dock .writing-rest-avatar' });
      expect(on.box!.height, `${width}px: the field`).toBe(44);
      expect(on.dock!.height, `${width}px: and little around it`).toBeLessThanOrEqual(58);
      expect([on.dock!.left, on.dock!.right, on.dock!.bottom], `${width}px: at the foot of the screen`).toEqual([0, width, 664]);
      expect(on.face, `${width}px: without a picture`).toBeUndefined();
    }
    const field = page.locator('.thread-dock [contenteditable="true"], .thread-dock textarea.composer-input:visible').first();
    await field.tap();
    await page.keyboard.type('See you on Monday.');
    await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
    expect((await drawn(page, PARTS)).box!.height).toBeGreaterThan(80);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('leads back to where the reader came from, and names the board when that is elsewhere', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    const title = 'Moving the weekly digest to Monday mornings', back = page.locator(PARTS.back);
    const board = page.locator(PARTS.byline).getByRole('link', { name: 'Field notes' });
    for (const [from, name, elsewhere] of [['/discussions', 'Discussions', true], ['/c/phone-rows', 'Field notes', false], ['/tags/phone-ideas', 'Ideas', true]] as const) {
      await page.goto(from);
      await page.getByRole('link', { name: title }).first().tap();
      await expect(back, from).toHaveAccessibleName(`Back to ${name}`);
      await expect(back, from).toBeVisible();
      await expect(board, from).toHaveCount(elsewhere ? 1 : 0);
      if (elsewhere) { await expect(board, from).toBeVisible(); }
      if (from === '/discussions') { await shot(page, 'topic-from-discussions'); }
      await back.tap();
      await expect(page, from).toHaveURL((url) => url.pathname === from);
      await expect(page.getByRole('link', { name: title }).first(), `${from}: at the same row`).toBeInViewport();
    }
  });

  test('says once that it is locked', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.locked);
    await expect(page.locator('.thread-head > .thread-lock-notice')).toBeVisible();
    await expect(page.locator('.thread-state-chip.is-locked')).toBeHidden();
    await expect(page.locator('.thread-state-chip.is-pinned')).toBeVisible();
    await expect(page.locator(PARTS.status)).toHaveText('Decision made');
    await shot(page, 'topic-locked');
  });

  test('gives a curator one line for a brief that is not there yet', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'admin@retro.test');
    await page.goto(at.solved);
    const line = page.locator('.living-brief-empty > summary'), copy = page.locator('.living-brief-empty-copy');
    await expect(line).toHaveText('No brief yet');
    expect((await drawn(page, { slot: '.thread-memory-slot' })).slot!.height).toBeLessThanOrEqual(45);
    await expect(copy).toBeHidden();
    await line.tap();
    await expect(copy).toBeVisible();
    await expect(page.locator('.living-brief-curator')).toBeVisible();
    await expect(page.locator('.living-brief-empty-eyebrow')).toBeHidden();

    // Topic tools leads to the same panel, also where the browser would not open
    // a closed disclosure around a link's target by itself.
    for (const native of [true, false]) {
      await page.goto(at.solved);
      if (!native) { await page.evaluate(() => window.addEventListener('click', (event) => { if ((event.target as Element).closest('a')) { event.preventDefault(); } })); }
      await page.getByRole('button', { name: 'Topic tools', exact: true }).tap();
      await page.locator('[data-topic-tools-section="memory"] > summary').tap();
      await page.getByRole('link', { name: "Go to the brief's curator tools" }).tap();
      await expect(page.locator('[data-topic-tools]')).toBeHidden();
      await expect(page.locator('.living-brief-curator')).toBeVisible();
      if (native) { await expect(page.locator('.living-brief-curator')).toBeInViewport(); }
    }
  });

  test('gives a guest the same page, without room for tools they do not have', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const on = await drawn(page, { ...PARTS, time: '.post-op .post-time', body: '.post-op .post-body', join: '.thread-guest-reply .btn', dock: '.thread-dock' });
      expect([on.star, on.watch, on.tools, on.dock], `${width}px`).toEqual([undefined, undefined, undefined, undefined]);
      expect(on.time!.right, `${width}px: the time ends where the text does`).toBeCloseTo(on.body!.right, 0);
      expect(on.join!.height, `${width}px`).toBeGreaterThanOrEqual(44);
      expect(await smallestText(page, '.thread-scroll'), `${width}px: no text under 14px`).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
    }
    await shot(page, 'topic-guest');
  });

  test('keeps its own head on a computer', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the computer layout');
    await signInAs(page, 'admin@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${at.solved}?return=/discussions`);
      const on = await drawn(page, { ...PARTS, standing: '.post-standing', word: '.regard-label', trail: '.breadcrumb-board', briefLine: '.living-brief-empty > summary', briefCopy: '.living-brief-empty-copy', stamp: '.post-op .post-time .wide-word' });
      expect(on.back, `${width}px: the breadcrumb is the way back`).toBeUndefined();
      expect(on.trail, width.toString()).toBeDefined();
      expect(on.watch!.width, `${width}px: Watch keeps its words`).toBeGreaterThan(80);
      expect(on.tools!.width, `${width}px: and so do Topic tools`).toBeGreaterThan(80);
      expect(on.standing, width.toString()).toBeUndefined();
      expect(on.word, `${width}px: the reputation is under the picture`).toBeDefined();
      expect(on.stamp, `${width}px: with the time of day`).toBeDefined();
      expect(on.briefLine, `${width}px: the brief's panel is open`).toBeUndefined();
      expect(on.briefCopy, width.toString()).toBeDefined();
      await expect(page.locator(PARTS.byline).getByRole('link')).toHaveCount(0);
    }
  });
});

test.describe('writing', () => {
  let at: Fixture;
  // Members get the rich editor; the seed turns it off for the specs that start in source mode.
  test.beforeAll(() => { at = fixture('setup'); setWysiwygComposer(true); });
  test.afterAll(() => { fixture('cleanup'); setWysiwygComposer(false); });

  const WRITER = {
    fold: '#reply [data-composer-minimize]', label: '#reply .writing-inline-label', who: '#reply .writing-identity', expand: '[data-reply-expand-disclosure] > summary',
    text: '#reply .composer-input-wrap', dock: '.thread-dock',
  };

  test('writes a reply under one line, over one line of buttons', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const where = `${width}px`;
      await page.locator('#reply .ProseMirror').tap();
      // The draft is kept, so every later width opens with it.
      if (width === PHONES[0]) { await page.keyboard.type('See you on Monday.'); }
      await expect(page.locator('#reply .ProseMirror')).toHaveText('See you on Monday.');
      await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
      await expect(page.locator('.thread-dock').getByText('Your reply', { exact: true }).filter({ visible: true }), `${where}: says so once`).toHaveCount(1);
      const on = await drawn(page, WRITER);
      const line = [on.fold!, on.label!, on.who!, on.expand!];
      for (const [i, part] of line.entries()) {
        expect(Math.abs(middle(part) - middle(on.fold!)), `${where}: ${Object.keys(WRITER)[i]} on the first line`).toBeLessThanOrEqual(1);
        if (i > 0) { expect(part.left, `${where}: ${Object.keys(WRITER)[i]} after the one before`).toBeGreaterThanOrEqual(line[i - 1].right - 0.5); }
      }
      for (const target of [on.fold!, on.expand!]) { expect(Math.min(target.width, target.height), where).toBeGreaterThanOrEqual(44); }
      expect(on.who!.height, where).toBeGreaterThanOrEqual(44);
      expect(on.expand!.right, `${where}: inside the screen`).toBeLessThanOrEqual(width);
      expect(on.text!.top - on.dock!.top, `${where}: the text starts right under that line`).toBeLessThanOrEqual(54);
      const foot = await writerButtons(page, '#reply');
      expect(foot.map((button) => button.name), where).toEqual(['Format', 'Insert', 'Preview', 'Reply']);
      for (const button of foot) {
        expect(Math.abs(middle(button) - middle(foot[0])), `${where}: ${button.name} on the same line`).toBeLessThanOrEqual(1);
        expect(button.height, `${where}: ${button.name}`).toBeGreaterThanOrEqual(44);
        expect(button.right, `${where}: ${button.name} inside the box`).toBeLessThanOrEqual(width - 16);
      }
      expect(overlaps(foot), where).toEqual([]);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
      await shot(page, `topic-reply-${width}`);
    }
    // The editor's mode is with the rest of the formatting, so it needs no line of its own.
    await expect(page.locator('#reply .wysiwyg-source-toggle')).toBeHidden();
    await page.locator('#reply').getByRole('button', { name: 'Format', exact: true }).tap();
    await page.locator('#reply').getByRole('group', { name: 'Format', exact: true }).getByRole('button', { name: 'Source', exact: true }).tap();
    await expect(page.locator('#reply textarea.composer-input')).toHaveValue('See you on Monday.');
  });

  test('keeps a long name on that line, and gives it a line of its own under large text', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'bartholomew@retro.test');
    for (const width of PHONES) {
      for (const root of [0, 32]) {
        await page.setViewportSize({ width, height: 664 });
        await page.goto(at.solved);
        if (root) { await page.evaluate((px) => document.documentElement.style.setProperty('font-size', `${px}px`, 'important'), root); }
        const where = `${width}px${root ? ' at 200% text' : ''}`;
        await page.locator('#reply .ProseMirror').tap();
        await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
        const on = await drawn(page, WRITER);
        const name = await page.locator('#reply .composer-identity-copy').evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth, width: el.clientWidth, lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight) || 1) }));
        expect(name.cut, `${where}: the name ends in an ellipsis`).toBe(true);
        expect(name.width, `${where}: with enough of it to know`).toBeGreaterThanOrEqual(root ? 120 : 36);
        for (const part of [on.label!, on.expand!]) { expect(Math.abs(middle(part) - middle(on.fold!)), `${where}: on the first line`).toBeLessThanOrEqual(root ? 4 : 1); }
        if (root) { expect(on.who!.top, `${where}: the name is under it`).toBeGreaterThanOrEqual(on.fold!.bottom - 0.5); }
        else { expect(Math.abs(middle(on.who!) - middle(on.fold!)), `${where}: the name is on it`).toBeLessThanOrEqual(1); }
        expect(on.who!.right, `${where}: inside the screen`).toBeLessThanOrEqual(width);
        expect(on.text!.height, `${where}: room to write`).toBeGreaterThanOrEqual(44);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
      }
    }
  });

  test('gives the space above the keyboard to the reply', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await emulateSoftwareKeyboard(page, 300);
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.solved);
      const where = `${width}px`;
      await page.locator('#reply .ProseMirror').tap();
      await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
      const on = await drawn(page, WRITER);
      expect(on.fold!.top, `${where}: one line at the top`).toBeLessThanOrEqual(4);
      for (const part of [on.label!, on.who!, on.expand!]) { expect(Math.abs(middle(part) - middle(on.fold!)), where).toBeLessThanOrEqual(1); }
      expect(overlaps([{ name: 'fold', ...on.fold! }, { name: 'label', ...on.label! }, { name: 'who', ...on.who! }, { name: 'expand', ...on.expand! }]), where).toEqual([]);
      await expect(page.locator('#reply .writing-inline-label'), `${where}: names the topic, which it covers`).toContainText('Moving the weekly digest');
      expect(on.text!.height, `${where}: most of what is left`).toBeGreaterThanOrEqual(150);
      const foot = await writerButtons(page, '#reply');
      expect(foot.map((button) => button.name), where).toEqual(['Format', 'Insert', 'Preview', 'Reply']);
      expect(overlaps(foot), where).toEqual([]);
      expect(Math.max(...foot.map((button) => button.bottom)), `${where}: above the keyboard`).toBeLessThanOrEqual(364);
      await shot(page, `topic-reply-keyboard-${width}`);
    }
  });

  test('corrects a post without drawing one button over another', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(at.mine);
      const where = `${width}px`;
      const form = '.post-edit[open] .writing-form';
      await page.locator('.post-op .post-menu > summary').tap();
      await page.locator('.post-op .post-menu').getByRole('button', { name: 'Edit', exact: true }).tap();
      await expect(page.locator(`${form} .ProseMirror`)).toBeVisible();
      const head = await drawn(page, { title: `${form} .post-edit-title`, expand: `${form} .writing-edit-view > summary` });
      expect(Math.abs(middle(head.title!) - middle(head.expand!)), `${where}: its name and Expand on one line`).toBeLessThanOrEqual(1);
      expect(Math.min(head.expand!.width, head.expand!.height), where).toBeGreaterThanOrEqual(44);
      const foot = await writerButtons(page, form);
      expect(foot.map((button) => button.name), where).toEqual(['Format', 'Insert', 'Preview', 'Cancel', 'Save changes']);
      expect(overlaps(foot), where).toEqual([]);
      for (const button of foot) {
        expect(button.height, `${where}: ${button.name}`).toBeGreaterThanOrEqual(44);
        expect(button.left, `${where}: ${button.name} inside the page`).toBeGreaterThanOrEqual(16);
        expect(button.right, `${where}: ${button.name} inside the page`).toBeLessThanOrEqual(width - 16);
      }
      await page.locator(form).scrollIntoViewIfNeeded();
      await shot(page, `topic-edit-${width}`);
      await page.locator(`${form} .writing-edit-view > summary`).tap();
      await expect(page.locator(`${form} .writing-edit-view`)).toHaveJSProperty('open', true);
      const whole = await writerButtons(page, form);
      expect(whole.map((button) => button.name), `${where}: on its own page`).toEqual(['Format', 'Insert', 'Preview', 'Cancel']);
      expect(overlaps(whole), `${where}: on its own page`).toEqual([]);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
      await shot(page, `topic-edit-page-${width}`);
    }
  });
});

test.describe('topic rows', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }) => { await signInAs(page, 'perry@retro.test'); });

  test('read the same on Discussions, a board and in the Inbox', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    for (const list of ['discussions', 'board', 'inbox'] as const) {
      await page.goto(LISTS[list].url);
      for (const width of PHONES) {
        await page.setViewportSize({ width, height: 844 });
        const drawn = await rows(page, list);
        expect(drawn.length, `${list}: has rows`).toBeGreaterThan(0);
        for (const row of drawn) {
          const where = `${list} ${width}px: ${row.name.slice(0, 40)}`;
          expect(row.left, `${where}: runs edge to edge`).toBe(0);
          expect(row.right, where).toBe(width);
          expect(row.sideways, `${where}: nothing past the row`).toBeLessThanOrEqual(0);
          expect(row.title.first.left, `${where}: the title starts at the gutter`).toBeCloseTo(16, 0);
          const end = width - LISTS[list].end;
          expect(row.time.right, `${where}: the time ends the title's line`).toBeCloseTo(end, 0);
          expect(row.time.left, `${where}: the title stops before it`).toBeGreaterThanOrEqual(row.title.right);
          expect(Math.abs((row.time.top + row.time.bottom) - (row.title.first.top + row.title.first.bottom)) / 2, `${where}: on one line`).toBeLessThanOrEqual(3);
          // One order: what state it is in, what it is about, who, where, and how many replies.
          expect(row.facts.map((fact) => fact.name).filter((name, i, all) => name !== all[i - 1]), where)
            .toEqual(['status', 'subject', 'author', 'board', 'count'].filter((name) => row.facts.some((fact) => fact.name === name)));
          for (const [i, fact] of row.facts.entries()) {
            expect(fact.top, `${where}: ${fact.name} under the title`).toBeGreaterThanOrEqual(row.title.bottom - 4);
            expect(fact.boxed, `${where}: ${fact.name} has no box`).toBe(false);
            expect(fact.right, `${where}: ${fact.name} inside the row`).toBeLessThanOrEqual(end + 1);
            if (fact.link !== null) { expect(fact.link, `${where}: ${fact.name} target`).toBeGreaterThanOrEqual(24); }
            const next = row.facts[i + 1];
            if (next) { expect(next.first.top >= fact.first.bottom - 4 || next.first.left >= fact.first.left, `${where}: ${next.name} follows ${fact.name}`).toBe(true); }
          }
          expect(row.facts.at(-1)!.right, `${where}: the count ends the row under the time`).toBeCloseTo(end, 0);
          expect(row.facts.at(-1)!.top, `${where}: the count is never alone on a line`).toBeLessThan(row.facts.at(-2)!.bottom);
          for (const mark of row.marks) { expect(mark.top, `${where}: ${mark.name} stays on the title's last line`).toBeGreaterThanOrEqual(row.title.last.top - 4); expect(mark.right, where).toBeLessThanOrEqual(row.time.left); }
          expect(row.smallest, `${where}: no text under 14px`).toBeGreaterThanOrEqual(14);
        }
        expect(await sideways(page), `${list} ${width}px`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 390, height: 664 });
      await shot(page, `rows-${list}`);
    }
  });

  // Before this layout the first title stood 491px down Discussions, and one whole topic fitted a phone's screen.
  test('start right under the header and its line of tools', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await page.setViewportSize({ width: 390, height: 664 });
    for (const [list, first] of [['discussions', 150], ['inbox', 150]] as const) {
      await page.goto(LISTS[list].url);
      const drawn = await rows(page, list);
      expect(drawn[0].title.top, `${list}: the first title`).toBeLessThanOrEqual(first);
      expect(drawn.filter((row) => row.bottom <= 664).length, `${list}: whole topics on the first screen`).toBeGreaterThanOrEqual(4);
    }
  });

  test('open the topic from anywhere in the row, and keep their own links', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    const row = (title: string) => page.locator('li').filter({ has: page.getByRole('link', { name: title, exact: true }) });
    /** Tap an empty part of the row: the end of its second line, before the count. */
    const tapRow = async (title: string) => {
      await row(title).scrollIntoViewIfNeeded();
      const box = (await row(title).boundingBox())!;
      await page.touchscreen.tap(box.x + box.width - 90, box.y + box.height - 6);
    };
    const digest = 'Moving the weekly digest to Monday mornings';
    for (const list of ['discussions', 'board'] as const) {
      await page.goto(LISTS[list].url);
      await tapRow(digest);
      await expect(page.getByRole('heading', { level: 1, name: digest }), list).toBeVisible();
      await page.goto(LISTS[list].url);
      await row(digest).getByRole('link', { name: 'Ideas' }).tap();
      await expect(page, `${list}: the subject`).toHaveURL(/\/tags\/phone-ideas/);
    }
    await page.goto(LISTS.discussions.url);
    await row(digest).getByRole('link', { name: 'Field notes' }).tap();
    await expect(page).toHaveURL(/\/c\/phone-rows/);

    // On its board the unread dot is the control that clears it, and only an unread row has one.
    const mention = 'Which night suits the most people for the winter walk?';
    await page.goto(LISTS.board.url);
    await expect(row(digest).getByRole('button')).toHaveCount(0);
    const dot = row(mention).getByRole('button', { name: 'Unread. Mark as read.' });
    const target = (await dot.boundingBox())!;
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.width).toBeGreaterThanOrEqual(28);
    await dot.tap();
    await expect(page).toHaveURL(/\/c\/phone-rows/);
    await expect(row(mention).getByRole('button')).toHaveCount(0);
  });

  test('keep the Inbox star in the row menu and its checkboxes behind Select', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await page.goto('/inbox?scope=all&order=active');
    const names = page.locator('[data-inbox-row]');
    const row = names.filter({ has: page.getByRole('link', { name: 'Read this first: how we write up a trip', exact: true }) });
    await expect(page.getByRole('button', { name: /^Star / })).toHaveCount(0);
    await expect(row.getByRole('img', { name: 'Starred' })).toHaveCount(0);
    await row.getByLabel(/^More actions for/).tap();
    await row.getByRole('button', { name: 'Star', exact: true }).tap();
    await expect(row.getByRole('img', { name: 'Starred' })).toBeVisible();
    await row.getByLabel(/^More actions for/).tap();
    await row.getByRole('button', { name: 'Unstar', exact: true }).tap();
    await expect(row.getByRole('img', { name: 'Starred' })).toHaveCount(0);

    const boxes = page.locator('[data-inbox-select]');
    const select = page.getByRole('checkbox', { name: 'Select', exact: true });
    await expect(boxes.first()).toBeHidden();
    const before = (await row.locator('.thread-title').boundingBox())!;
    await select.check();
    await expect(boxes.first()).toBeVisible();
    const target = (await row.locator('.thread-row-select').boundingBox())!;
    expect([target.width, target.height]).toEqual([44, 44]);
    expect((await row.locator('.thread-title').boundingBox())!.x - before.x, 'the row makes room for its box').toBe(32);
    await row.locator('.thread-row-select').tap();
    await expect(page.locator('[data-inbox-selection-label]')).toHaveText('1 selected');
    await shot(page, 'inbox-select');
    await select.uncheck();
    await expect(boxes.first()).toBeHidden();
    await expect(page.locator('[data-inbox-select]:checked')).toHaveCount(0);
    await expect(page.locator('[data-inbox-sweep]')).toBeHidden();
  });

  test('keep the star button and the checkboxes on a computer', async ({ page }) => {
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(LISTS.inbox.url);
      const row = page.locator('[data-inbox-row]').filter({ has: page.getByRole('link', { name: 'Moving the weekly digest to Monday mornings', exact: true }) });
      await expect(row.getByRole('button', { name: /^Star /, pressed: true })).toBeVisible();
      await expect(row.getByRole('checkbox')).toBeVisible();
      await expect(page.locator('.inbox-select-mode')).toBeHidden();
      await expect(row.locator('.thread-star-mark')).toBeHidden();
      await row.getByLabel(/^More actions for/).click();
      await expect(row.getByRole('button', { name: 'Mark unread' })).toBeVisible();
      await expect(row.locator('.thread-row-menu-star')).toBeHidden();
      await page.goto(LISTS.discussions.url);
      await expect(page.locator('.discussion-columns')).toBeVisible();
      await expect(page.getByText('Filter by tag')).toBeVisible();
      await expect(page.locator('.subject-shortcuts')).toBeHidden();
    }
  });
});

/** Each board of the directory as it is drawn, with the words that are in sight. */
const directory = (page: Page) => page.evaluate(() => {
  const box = (el: Element) => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
  const clipped = (el: Element | null): boolean => !!el && el !== document.body && ((el.getBoundingClientRect().width <= 1 && el.getBoundingClientRect().height <= 1) || clipped(el.parentElement));
  /** The text in sight, and the box around it. */
  const seen = (el: Element | null) => {
    if (!el) { return null; }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = []; let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent!.trim() === '' || clipped(node.parentElement)) { continue; }
      const range = document.createRange(); range.selectNodeContents(node);
      const drawn = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      if (drawn.length) { rects.push(...drawn); text += node.textContent; }
    }
    if (!rects.length) { return null; }
    const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top)), bottom = Math.max(...rects.map((r) => r.bottom));
    return { text: text.replace(/\s+/g, ' ').trim(), left, right, top, bottom, width: right - left, height: bottom - top };
  };
  /** What is read out: a short form drawn in place of the words is not. */
  const said = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((drawnOnly) => drawnOnly.remove());
    return copy.textContent!.replace(/\s+/g, ' ').trim();
  };
  return Array.from(document.querySelectorAll('[data-directory-board]')).map((board) => {
    const link = board.querySelector('[data-brow] > a')!;
    return {
      name: board.getAttribute('data-directory-board')!, link: box(link), says: said(link),
      title: seen(link.querySelector('.forum-directory__board-name'))!, about: seen(link.querySelector('.forum-directory__board-description')), facts: seen(link.querySelector('.forum-directory__board-facts'))!,
      topics: Array.from(board.querySelectorAll('[data-directory-topic]')).map((topic) => {
        const to = topic.querySelector('a')!, shown = seen(to)!, frame = box(to);
        return { row: box(topic), link: frame, title: { ...shown, right: Math.min(shown.right, frame.right) }, aside: seen(topic.querySelector(':scope > span:last-child')), says: said(topic.querySelector(':scope > span:last-child')!) };
      }),
    };
  });
});

test.describe('the Boards page', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  const HOME = '/?pane=boards&sort=category&peek=3';
  const control = '[data-directory-view-sheet] > summary';

  // Before this layout a member's first topic stood 541px down the page, under a title bar, an introduction and a box.
  test('starts with its name and its order on one line, then each board and its topics', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.goto(HOME);
    for (const width of [860, 768, ...PHONES]) {
      await page.setViewportSize({ width, height: 844 });
      const where = `${width}px`;
      const at = await drawn(page, { name: 'h1', control, category: '.forum-directory__group > h2', welcome: '.forum-directory__hero', bar: '.directory-viewbar', about: '.forum-directory__about' });
      expect([at.welcome, at.bar], `${where}: neither the introduction nor the computer's controls come first`).toEqual([undefined, undefined]);
      expect(at.name!.left, where).toBeCloseTo(16, 0);
      expect(at.name!.top, `${where}: right under the header`).toBeLessThanOrEqual(NAME_ROW + SECTIONS_ROW + 12);
      await expect(page.locator('h1')).toHaveCSS('font-size', '22px');
      expect(at.control!.height, `${where}: the control`).toBeGreaterThanOrEqual(44);
      expect(at.control!.width, `${where}: the control`).toBeGreaterThanOrEqual(44);
      expect(at.control!.left, `${where}: beside the name`).toBeGreaterThanOrEqual(at.name!.right);
      expect(at.control!.top, `${where}: on its line`).toBeLessThan(at.name!.bottom);
      expect(at.category!.top - Math.max(at.name!.bottom, at.control!.bottom), `${where}: the first category is right under`).toBeLessThanOrEqual(12);

      const boards = await directory(page);
      expect(boards.map((board) => board.name), where).toEqual(['announcements', 'general', 'feedback', 'ti-briefs', 'phone-rows', 'phone-attic']);
      for (const board of boards) {
        const which = `${where}: ${board.name}`;
        expect(board.title.left, which).toBeCloseTo(16, 0);
        expect(board.facts.text, `${which}: how many topics`).toMatch(/^\d+ topics?$/);
        expect(board.says, `${which}: the rest is still read out`).toMatch(/\d+ topics? · \d+ posts?$/);
        expect(board.facts.right, `${which}: at the end of the line`).toBeCloseTo(width - 16, 0);
        expect(Math.abs(middle(board.facts) - middle(board.title)), `${which}: on the name's line`).toBeLessThanOrEqual(3);
        if (board.about) { expect(board.about.top, `${which}: what it is for goes under both`).toBeGreaterThanOrEqual(board.title.bottom - 4); }
        expect(board.link.height, `${which}: the target`).toBeGreaterThanOrEqual(44);
        expect([board.link.left, board.link.right], `${which}: the target runs across`).toEqual([16, width - 16]);
        for (const topic of board.topics) {
          const line = `${which}: ${topic.title.text.slice(0, 30)}`;
          expect(topic.row.height, `${line}: one line`).toBeCloseTo(44, 0);
          expect(topic.title.left, line).toBeCloseTo(16, 0);
          expect(topic.aside!.text, `${line}: a short time`).toMatch(/^(now|yest\.?|\d+(m|h|d|w|mo|y)|[A-Z][a-z]{2} \d+.*)$/);
          expect(topic.aside!.right, line).toBeCloseTo(width - 16, 0);
          expect(topic.title.right, `${line}: the title stops before the time`).toBeLessThanOrEqual(topic.aside!.left);
          expect(topic.says, `${line}: who opened it is read out`).toMatch(/^\S.* · .*(ago|now|yesterday)/i);
        }
      }
      expect(boards.at(-1)!.topics, 'a board without topics').toEqual([]);

      // What a member has read before comes after the boards.
      expect(at.about!.top, where).toBeGreaterThanOrEqual(boards.at(-1)!.link.bottom);
      expect(await smallestText(page, '.main'), `${where}: no text under 14px`).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    const about = page.locator('.forum-directory__about');
    await expect(about.getByRole('link', { name: 'inbox' })).toHaveAttribute('href', '/inbox');
    await expect(about).toContainText('6 boards');
    const subjects = (await about.getByRole('link', { name: 'Browse by subject' }).boundingBox())!;
    expect(subjects.height).toBeGreaterThanOrEqual(44);

    await page.setViewportSize({ width: 390, height: 664 });
    const boards = await directory(page);
    expect(boards[0].topics[0].title.top, 'the first topic').toBeLessThanOrEqual(240);
    expect(boards.flatMap((board) => board.topics).filter((topic) => topic.row.bottom <= 664).length, 'whole topics on the first screen').toBeGreaterThanOrEqual(4);
    await shot(page, 'boards');
    await shot(page, 'boards-whole', true);
  });

  test('opens a topic from anywhere on its line and a board from anywhere on its name', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [part, address] of [['topics', /\/t\/\d+/], ['facts', /\/c\/general$/]] as const) {
      await page.goto(HOME);
      const general = (await directory(page)).find((board) => board.name === 'general')!;
      const aside = part === 'topics' ? general.topics[0].aside! : general.facts;
      await page.touchscreen.tap((aside.left + aside.right) / 2, middle(aside));
      await expect(page).toHaveURL(address);
    }
  });

  // Before this layout, choosing here left the page unable to scroll and the header unable to answer.
  test('opens its choices from the bottom of the screen, saves one, and gives the page back', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 820]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(HOME);
      const summary = page.locator(control);
      await expect(summary).toHaveAccessibleName('Viewing By category · 3 previews');
      for (const [order, name, note] of [['active', 'Active', 'Ranked by last reply'], ['unanswered', 'Unanswered', 'Boards with the most unanswered topics first']]) {
        await summary.tap();
        const dialog = page.getByRole('dialog', { name: 'Board view' });
        await expect(dialog).toBeVisible();
        const open = await drawn(page, { control, panel: '.directory-viewbar-mobile-panel' });
        expect(open.panel!.bottom, `${width}px: at the bottom of the screen`).toBeCloseTo(664, 0);
        expect([open.panel!.left, open.panel!.right]).toEqual([0, width]);
        expect(open.control!.bottom, 'what is open is named above it').toBeCloseTo(open.panel!.top, 0);
        if (order === 'active' && width === 390) { await shot(page, 'boards-order'); }
        await dialog.getByRole('button', { name, exact: true }).tap();

        await expect(page.locator('[data-directory-sort]')).toHaveAttribute('data-directory-sort', order);
        await expect(dialog).toHaveCount(0);
        await expect(page.locator('[inert]')).toHaveCount(0);
        await expect(page.locator('body')).not.toHaveClass(/directory-view-open/);
        await expect(summary).toHaveAccessibleName(`Viewing ${name} · 3 previews`);
        await expect(summary).toBeFocused();
        await expect(page.getByText(note)).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`sort=${order}`));
        await scrollTo(page, 200);
        await scrollTo(page, 0);
      }
      // Each choice starts from what is chosen now.
      await summary.tap();
      await page.getByRole('button', { name: 'Off', exact: true }).tap();
      await expect(page.locator('[data-directory-sort="unanswered"][data-directory-peek="0"]')).toBeVisible();
      await expect(summary).toHaveAccessibleName('Viewing Unanswered · no previews');
      expect((await directory(page)).flatMap((board) => board.topics)).toEqual([]);
      await page.locator('.forum-bar').getByRole('link', { name: 'Search' }).tap();
      await expect(page).toHaveURL(/\/search/);
    }
    await page.goto('/?pane=boards&sort=category&peek=3');
  });

  test('says at the end of each line what the boards are ranked by', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 844 });
    const time = '(now|yest\\.?|\\d+(m|h|d|w|mo|y)|[A-Z][a-z]{2} \\d+.*)';
    for (const [order, board, topic, topicSays] of [
      ['active', new RegExp(`^${time}$`), new RegExp(`^${time}$`), / · /],
      ['newest', new RegExp(`^${time}$`), new RegExp(`^${time}$`), / · opened /],
      ['unanswered', /^\d+ unanswered$/, new RegExp(`^${time}$`), / · opened .* · no answer$/],
      ['top', /^\d+ commends?$/, /^\d+$/, / · \d+ commends?$/],
      ['solved', /^\d+ settled$/, new RegExp(`^${time}$`), / · (solved|decision) · /],
    ] as const) {
      await page.goto(`/?pane=boards&sort=${order}&peek=3`);
      const boards = await directory(page);
      expect(boards.some((one) => one.topics.length > 0), order).toBe(true);
      for (const one of boards) {
        // A board with nothing to rank says how many topics it has.
        expect(one.facts.text, `${order}: ${one.name}`).toMatch(one.topics.length > 0 ? board : /^\d+ (topic|commend)s?$/);
        expect(one.says, `${order}: ${one.name}: read out whole`).toMatch(/\d+ topics? · \d+ posts?$/);
        for (const line of one.topics) {
          expect(line.aside!.text, `${order}: ${line.title.text}`).toMatch(topic);
          expect(line.says, `${order}: ${line.title.text}`).toMatch(topicSays);
          expect(line.row.height).toBeCloseTo(44, 0);
        }
      }
      expect(await sideways(page), order).toBeLessThanOrEqual(0);
      await shot(page, `boards-${order}`);
    }
  });

  test('gives a visitor the introduction first', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await page.goto(HOME);
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      const where = `${width}px`;
      const at = await drawn(page, { name: 'h1', control, words: '.forum-directory__hero > p:not(.forum-directory__stats)', subjects: '.subject-entry', totals: '.forum-directory__stats', category: '.forum-directory__group > h2', about: '.forum-directory__about', note: '.forum-directory > .directory-guest-note' });
      expect([at.about, at.note], `${where}: said once`).toEqual([undefined, undefined]);
      expect(at.name!.left).toBeCloseTo(16, 0);
      expect(at.control!.top, `${where}: the order is on the name's line`).toBeLessThan(at.name!.bottom);
      expect(at.words!.top, where).toBeGreaterThanOrEqual(at.name!.bottom - 12);
      expect(at.totals!.top, where).toBeGreaterThanOrEqual(at.words!.bottom);
      expect(at.subjects!.height, `${where}: Browse by subject`).toBeGreaterThanOrEqual(44);
      if (at.subjects!.left >= at.totals!.right) {
        expect(Math.abs(middle(at.subjects!) - middle(at.totals!)), `${where}: beside the totals`).toBeLessThanOrEqual(3);
      } else {
        expect([at.subjects!.left, at.subjects!.top >= at.totals!.bottom], `${where}: or under them`).toEqual([16, true]);
      }
      expect(at.category!.top, `${where}: then the boards`).toBeGreaterThanOrEqual(at.subjects!.bottom);
      expect(at.category!.top, `${where}: on the first screen`).toBeLessThanOrEqual(330);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 390, height: 664 });
    await shot(page, 'boards-guest');
    await page.locator(control).tap();
    await expect(page.getByRole('dialog', { name: 'Board view' }).getByText('to save this view')).toBeVisible();
  });

  test('lets long names and enlarged text wrap instead of cutting them', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(HOME);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
      document.querySelector('.forum-directory__board-name')!.textContent = 'Community projects, events, and introductions from around the valley';
    });
    const [first, ...rest] = await directory(page);
    expect(first.facts.top, 'a long name keeps its line').toBeGreaterThanOrEqual(first.title.top);
    for (const topic of rest.flatMap((board) => board.topics)) {
      expect(topic.title.width, `${topic.title.text.slice(0, 30)}: whole`).toBeLessThanOrEqual(topic.link.width + 1);
      expect(topic.row.height, topic.title.text.slice(0, 30)).toBeGreaterThanOrEqual(topic.title.height);
    }
    expect(await page.locator('.forum-directory__peek a').evaluateAll((links) => links.filter((link) => link.scrollWidth > link.clientWidth + 1).map((link) => link.textContent))).toEqual([]);
    expect(await crushedLines(page, '.main'), 'lines that touch').toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('keeps its own layout on a computer', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the computer layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(HOME);
      const at = await drawn(page, { control, welcome: '.forum-directory__hero', bar: '.directory-viewbar', about: '.forum-directory__about', subjects: '.subject-entry' });
      expect(Object.keys(at).sort(), `${width}px`).toEqual(['bar', 'welcome']);
      const general = (await directory(page)).find((board) => board.name === 'general')!;
      expect(general.facts.text).toMatch(/^\d+ topics · \d+ posts$/);
      expect(general.topics[0].aside!.text).toMatch(/^\S.* · .*(ago|now|yesterday)$/i);
      await page.locator('.directory-viewbar').getByRole('button', { name: 'Active', exact: true }).click();
      await expect(page.locator('[data-directory-sort]')).toHaveAttribute('data-directory-sort', 'active');
      await expect(page.locator('.directory-viewbar').getByRole('button', { name: 'Active', exact: true }), 'the choice keeps the focus').toBeFocused();
    }
    await page.goto(HOME);
  });
});

test('the New control is printed once, in the header, on every page and at every width', async ({ page }) => {
  await signInAs(page, 'alice@retro.test');
  for (const url of ['/discussions', '/?pane=boards', '/c/ti-briefs', '/t/7', '/inbox', '/messages', '/notifications', '/feed', '/search', '/leaderboard']) {
    await page.goto(url);
    await expect(page.locator('[data-create-trigger]'), url).toHaveCount(1);
    await expect(page.locator('.forum-bar [data-create-trigger]'), url).toBeVisible();
  }
});

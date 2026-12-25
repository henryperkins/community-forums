import { test, expect, Browser, Page, Locator, TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Marks beside the labels of navigation and menus (ADR 0072), release 2.
 *
 * Every row of the board rail and its phone drawer, the New menu, the Inbox's
 * view, row, Actions and More menus and the profile tabs leads with one mark
 * beside its label, and a private or hidden board is told by a named lock or
 * eye-off instead of a word pill. This spec measures the marks at both icon
 * sizes, the rows' 44 px floor, a long board name beside its mark, the named
 * marks' contrast in both registers, where each menu's labels start, the
 * Inbox menus with and without JavaScript, the read toggle after a preview,
 * the profile strip, whose tabs are words alone on one row on a phone (ADR
 * 0077), and the settings rail's Boards.
 * Runs against the design's dataset (tests/browser/forum-inbox-fixture.php)
 * and tests/browser/nav-marks-fixture.php, which it takes away afterwards.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test nav-marks.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-in-place-of-text-release-2');

type Box = { x: number; y: number; width: number; height: number };
type Contract = {
  member: string; folder: string; feed: string;
  private: { slug: string; name: string };
  hidden: { slug: string; name: string };
  long: { slug: string; name: string; topic: number };
};
type Lead = { text: string; lead: boolean; icon: string | null; width: number; named: string | null };

const fixtureEnv = () => ({ ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' });
const navFixture = (command: 'setup' | 'cleanup') => execFileSync(
  'php', ['tests/browser/nav-marks-fixture.php', command], { cwd: repoRoot, env: fixtureEnv() },
).toString();

let contract: Contract;

// One member's appearance is changed and restored, so the tests run in order.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  execFileSync('php', ['tests/browser/forum-inbox-fixture.php'], { cwd: repoRoot, env: fixtureEnv(), stdio: 'inherit' });
  contract = JSON.parse(navFixture('setup')) as Contract;
});

test.afterAll(async ({ browser }) => {
  // Leave the fixture member on standard icons and the dataset as it was.
  const page = await browser.newPage();
  await signIn(page);
  await setAppearance(page, 'icon_size', 'standard');
  await page.close();
  navFixture('cleanup');
});

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${name}.png`);
}

const isPhone = (info: TestInfo) => info.project.name === 'mobile';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('input[name="email"]', 'erestor@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('form.auth-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function setAppearance(page: Page, field: 'theme' | 'density' | 'icon_size', value: string) {
  await page.goto('/settings/appearance');
  await page.locator(`input[name="${field}"][value="${value}"]`).check({ force: true });
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await page.waitForURL((u) => u.pathname === '/settings/appearance');
}

/** The register every measurement assumes: comfortable density, the OS theme, standard icons. */
async function ready(page: Page) {
  await signIn(page);
  await setAppearance(page, 'density', 'comfortable');
  await setAppearance(page, 'theme', 'system');
  await setAppearance(page, 'icon_size', 'standard');
}

/** The case's width: the phone project's 390 px, or a 1440 px desktop. */
async function width(page: Page, info: TestInfo): Promise<number> {
  if (isPhone(info)) return 390;
  await page.setViewportSize({ width: 1440, height: 900 });
  return 1440;
}

/** A context of the project's own kind, with or without JavaScript. */
async function contextFor(browser: Browser, info: TestInfo, javaScriptEnabled: boolean) {
  const phone = isPhone(info);
  return browser.newContext({
    baseURL: info.project.use.baseURL, javaScriptEnabled,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone,
  });
}

/** The board rail, opened as the phone's drawer where the viewport needs one. */
async function openRail(page: Page, info: TestInfo): Promise<Locator> {
  const rail = page.locator('[data-sidebar]');
  if (isPhone(info)) await page.getByRole('button', { name: 'Open board rail', exact: true }).click();
  await expect(rail).toBeVisible();
  return rail;
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'the element is laid out').not.toBeNull();
  return b!;
}

async function noSidewaysScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** An item's first shown child: is it a mark, which artwork, how wide, and its name if it stands for a word. */
async function leadOf(item: Locator): Promise<Lead> {
  return item.evaluate((el) => {
    const first = Array.from(el.children).find((child) => !(child as HTMLElement).hidden && getComputedStyle(child).display !== 'none');
    const svg = first ? (first.matches('svg') ? first : first.querySelector(':scope > svg')) : null;
    return {
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      lead: !!first && first.classList.contains('label-mark'),
      icon: svg ? Array.from(svg.classList).find((name) => name.startsWith('icon-')) ?? null : null,
      width: svg ? svg.getBoundingClientRect().width : 0,
      named: first && first.getAttribute('role') === 'img' ? first.getAttribute('aria-label') : null,
    };
  });
}

/** Where an item's label starts: the left edge of its first shown character. */
async function labelStart(item: Locator): Promise<number> {
  return item.evaluate((el) => {
    // No filter callback: a page without JavaScript cannot run one.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node && (!(node.textContent ?? '').trim() || node.parentElement?.closest('[hidden], .inbox-menu-note, .inbox-choice-state'))) {
      node = walker.nextNode();
    }
    if (!node) return Number.NaN;
    const offset = (node.textContent ?? '').search(/\S/);
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + 1);
    return range.getBoundingClientRect().left;
  });
}

/** Each item leads with a mark of the given width; in a menu (a column) every label starts at one offset. */
async function expectMarkedItems(items: Locator, label: string, column = true): Promise<Lead[]> {
  const markWidth = 16;
  const count = await items.count();
  expect(count, `${label} has items`).toBeGreaterThan(0);
  const leads: Lead[] = [];
  const starts: number[] = [];
  for (let i = 0; i < count; i++) {
    const lead = await leadOf(items.nth(i));
    expect(lead.lead, `${label}: "${lead.text}" leads with its mark`).toBe(true);
    expect(lead.width, `${label}: "${lead.text}" draws its mark at ${markWidth} px`).toBe(markWidth);
    leads.push(lead);
    starts.push(await labelStart(items.nth(i)));
  }
  if (column) {
    expect(Math.max(...starts) - Math.min(...starts), `${label}: every label starts at one offset (${starts.join(', ')})`).toBeLessThanOrEqual(0.5);
  }
  return leads;
}

/** WCAG contrast of an element's ink against what is painted behind it, translucent washes included. */
async function inkContrast(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    };
    const layers: number[][] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const value = rgba(getComputedStyle(node).backgroundColor);
      if (value[3] > 0) layers.push(value);
      if (value[3] === 255) break;
    }
    const over = (top: number[], under: number[]) => {
      const a = top[3] / 255;
      return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
    };
    let ground = [255, 255, 255];
    for (const layer of layers.reverse()) ground = over(layer, ground);
    const ink = over(rgba(getComputedStyle(el).color), ground);
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [a, b] = [lum(ink), lum(ground)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

/** The Inbox's view menu: the scope menu where it shows, the combined one where the bar is narrow. */
async function viewMenu(page: Page): Promise<{ menu: Locator; combined: boolean }> {
  const combined = await page.locator('.inbox-compact-menu > summary').isVisible();
  return { menu: page.locator(combined ? '.inbox-compact-menu' : '.inbox-scope-menu'), combined };
}

const ICON_SIZES = [['standard', 16], ['large', 20]] as const;

test('every rail row leads with its mark at either icon size and keeps its 44 px row', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  for (const [setting, size] of ICON_SIZES) {
    await setAppearance(page, 'icon_size', setting);
    await page.goto('/inbox');
    const rail = await openRail(page, info);
    const rows = await rail.locator('.board-rail-item').evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).map((el) => {
      const first = el.firstElementChild;
      const svg = first ? (first.matches('svg') ? first : first.querySelector(':scope > svg')) : null;
      return {
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
        lead: !!first && (first.classList.contains('label-mark') || first.classList.contains('primary-tag-dot')),
        dot: !!first && (first.classList.contains('primary-tag-dot') || first.classList.contains('presence-dot')),
        height: el.getBoundingClientRect().height,
        mark: svg ? svg.getBoundingClientRect().width : 0,
      };
    }));
    // Explore, a primary tag or two, the followed tag, the folder, the feed and the categories. A phone's
    // drawer leaves Discussions and Boards to the header and ends with who is online (ADR 0077).
    expect(rows.length).toBeGreaterThan(isPhone(info) ? 13 : 15);
    for (const row of rows) {
      expect(row.lead, `"${row.text}" leads with its mark`).toBe(true);
      expect(row.height, `"${row.text}" keeps its row at ${setting} icons`).toBeGreaterThanOrEqual(43.5);
      if (!row.dot) expect(row.mark, `"${row.text}" draws its mark at ${setting} icons`).toBe(size);
    }
    // The folder and the category each list the private board; only the folder lists the hidden one.
    await expect(rail.getByRole('img', { name: 'Private', exact: true })).toHaveCount(2);
    await expect(rail.getByRole('img', { name: 'Hidden', exact: true })).toHaveCount(1);
    await expect(rail.getByText(/^(private|hidden)$/i)).toHaveCount(0);
    const links = [['discussions', 'discussions'], ['boards', 'boards'], ['tags', 'tag'], ['connections', 'users']];
    for (const [link, icon] of isPhone(info) ? links.slice(2) : links) {
      const row = rail.locator(isPhone(info) ? `[data-menu-link="${link}"]` : `[data-directory-link="${link}"]`);
      await expect(row, link).toBeVisible();
      const lead = await leadOf(row);
      expect([lead.lead, lead.icon], link).toEqual([true, `icon-${icon}`]);
    }
    for (const link of isPhone(info) ? ['discussions', 'boards'] : []) await expect(rail.locator(`[data-directory-link="${link}"]`)).toBeHidden();
    const feed = await leadOf(rail.locator('.board-rail-item', { hasText: contract.feed }));
    expect([feed.lead, feed.icon]).toEqual([true, 'icon-saved-feed']);
    await noSidewaysScroll(page, `the rail at ${px} px with ${setting} icons`);
  }
  await setAppearance(page, 'icon_size', 'standard');
});

test('a long board name wraps beside its mark and keeps its unread count in the row', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  for (const [setting, size] of ICON_SIZES) {
    await setAppearance(page, 'icon_size', setting);
    await page.goto('/inbox');
    const rail = await openRail(page, info);
    const row = rail.locator(`.board-rail-item[data-board-slug="${contract.long.slug}"]`);
    await expect(row).toHaveCount(1);
    await row.scrollIntoViewIfNeeded();
    const m = await row.evaluate((el) => {
      const rect = (node: Element | null) => (node ? node.getBoundingClientRect().toJSON() as DOMRect : null);
      const name = el.querySelector(':scope > .board-rail-name')!;
      const range = document.createRange();
      range.selectNodeContents(name);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      const count = el.querySelector(':scope > .board-rail-unread');
      return {
        row: rect(el)!, mark: rect(el.querySelector(':scope > .label-mark'))!, first: lines[0].toJSON() as DOMRect,
        lines: new Set(lines.map((r) => Math.round(r.top))).size, count: rect(count), countText: count?.textContent?.trim(),
      };
    });
    const label = `${px} px, ${setting} icons`;
    expect(m.lines, `${label}: the name wraps`).toBeGreaterThanOrEqual(2);
    expect(m.mark.width, `${label}: the mark keeps its size`).toBe(size);
    expect(m.mark.right, `${label}: the mark stands before the name`).toBeLessThanOrEqual(m.first.left + 0.5);
    const markMiddle = m.mark.top + m.mark.height / 2;
    expect(markMiddle, `${label}: the mark sits on the name's first line`).toBeGreaterThanOrEqual(m.first.top);
    expect(markMiddle, `${label}: the mark sits on the name's first line`).toBeLessThanOrEqual(m.first.bottom);
    expect(m.count, `${label}: the unread count is drawn`).not.toBeNull();
    expect(m.countText).toBe('1');
    expect(m.count!.left, `${label}: the count stays in the row`).toBeGreaterThanOrEqual(m.row.left - 0.5);
    expect(m.count!.right, `${label}: the count stays in the row`).toBeLessThanOrEqual(m.row.right + 0.5);
    expect(m.count!.top).toBeGreaterThanOrEqual(m.row.top - 0.5);
    expect(m.count!.bottom).toBeLessThanOrEqual(m.row.bottom + 0.5);
    await noSidewaysScroll(page, label);
    await row.screenshot({ path: shot(`${px}-rail-long-name-${setting}-icons`) });
  }
  await setAppearance(page, 'icon_size', 'standard');
});

test('the private and hidden marks reach 3:1 in both registers, on a selected row too', async ({ page }, info) => {
  test.skip(isPhone(info), 'Colour does not change with the viewport; measured once, in the wide rail.');
  await ready(page);
  await width(page, info);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [word, slug] of [['Private', contract.private.slug], ['Hidden', contract.hidden.slug]] as const) {
      for (const url of ['/inbox', `/c/${slug}`]) {
        await page.goto(url);
        // The folder lists both boards first.
        const mark = page.locator('[data-sidebar]').getByRole('img', { name: word, exact: true }).first();
        await expect(mark).toBeVisible();
        const selected = url !== '/inbox';
        await expect(mark.locator('xpath=..')).toHaveClass(selected ? /\bis-active\b/ : /^(?!.*\bis-active\b)/);
        expect(await inkContrast(mark), `${scheme}: the ${word} mark${selected ? ' on its selected row' : ''}`).toBeGreaterThanOrEqual(3);
      }
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

test('the New menu leads both items with their marks and starts both labels together', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  await page.goto('/inbox');
  await page.locator('[data-create-trigger]:visible').click();
  const panel = page.locator('.create-menu[open] .create-menu-panel');
  await expect(panel).toBeVisible();
  const items = panel.locator('a');
  await expect(items).toHaveCount(2);
  const leads = await expectMarkedItems(items, 'the New menu');
  expect(leads.map((lead) => [lead.text, lead.icon])).toEqual([['New topic', 'icon-new-topic'], ['New message', 'icon-new-message']]);
  for (let i = 0; i < 2; i++) expect((await box(items.nth(i))).height).toBeGreaterThanOrEqual(43.5);
  const p = await box(panel);
  expect(p.x).toBeGreaterThanOrEqual(0);
  expect(p.x + p.width).toBeLessThanOrEqual(px);
  await noSidewaysScroll(page, 'the New menu');
});

test('the Inbox view menu marks every view and no sort, with and without JavaScript', async ({ browser }, info) => {
  const px = isPhone(info) ? 390 : 1440;
  for (const javaScriptEnabled of [true, false]) {
    const context = await contextFor(browser, info, javaScriptEnabled);
    const page = await context.newPage();
    try {
      await signIn(page);
      await page.goto('/inbox');
      const { menu, combined } = await viewMenu(page);
      if (isPhone(info)) expect(combined, 'a phone shows the combined menu').toBe(true);
      await menu.locator('> summary').click();
      const panel = menu.locator('> .inbox-menu-panel');
      await expect(panel).toBeVisible();
      const label = `the view menu at ${px} px${javaScriptEnabled ? '' : ' without JavaScript'}`;
      const views = panel.locator('a:has(> .inbox-choice-label)');
      expect(await views.count()).toBeGreaterThanOrEqual(8);
      // The label's own span leads with the mark.
      await expectMarkedItems(panel.locator('a > .inbox-choice-label'), label);
      const p = await box(panel);
      expect(p.x, `${label} stays inside the viewport`).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width, `${label} stays inside the viewport`).toBeLessThanOrEqual(px);
      await noSidewaysScroll(page, label);
      if (!javaScriptEnabled) await page.screenshot({ path: shot(`${px}-inbox-view-menu-no-js`) });

      // Sort choices stay words: below the views in the combined menu, in their own menu beside it.
      let sorts = panel.locator('a:not(:has(> .inbox-choice-label))');
      if (!combined) {
        const sortMenu = page.locator('.inbox-sort-menu');
        await sortMenu.locator('> summary').click();
        sorts = sortMenu.locator('> .inbox-menu-panel a');
        await expect(sorts.first()).toBeVisible();
      }
      expect(await sorts.count()).toBeGreaterThanOrEqual(3);
      await expect(sorts.locator('.label-mark')).toHaveCount(0);
    } finally {
      await context.close();
    }
  }
});

test('the row menu leads every action with its mark and starts every label together', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  await page.goto('/inbox');
  const row = page.locator('[data-inbox-row]').first();
  await row.locator('.thread-row-menu > summary').click();
  const panel = row.locator('.thread-row-menu[open] .thread-row-menu-panel');
  await expect(panel).toBeVisible();
  const items = panel.locator('button:visible');
  const leads = await expectMarkedItems(items, `the row menu at ${px} px`);
  // A phone's row has no star button, so its menu holds the star (ADR 0077).
  expect(leads.map((lead) => lead.icon)).toEqual(['icon-mark-read', ...(isPhone(info) ? ['icon-commend-star'] : []), 'icon-snooze', 'icon-eye']);
  for (let i = 0; i < await items.count(); i++) expect((await box(items.nth(i))).height).toBeGreaterThanOrEqual(43.5);
  const p = await box(panel);
  expect(p.x).toBeGreaterThanOrEqual(0);
  expect(p.x + p.width).toBeLessThanOrEqual(px);
  await noSidewaysScroll(page, 'the row menu');
});

test('the Actions and More menus lead every action with its mark, and Help shows once', async ({ browser }, info) => {
  const px = isPhone(info) ? 390 : 1440;
  for (const javaScriptEnabled of [true, false]) {
    const context = await contextFor(browser, info, javaScriptEnabled);
    const page = await context.newPage();
    try {
      const label = `${px} px${javaScriptEnabled ? '' : ' without JavaScript'}`;
      await signIn(page);
      await page.goto('/inbox');
      const more = page.locator('.inbox-actions');
      await more.locator('> summary').click();
      const morePanel = more.locator('> .inbox-menu-panel');
      await expect(morePanel).toBeVisible();
      const actions = morePanel.locator(':is(button, summary):visible');
      await expect(actions.filter({ hasText: /^\s*Help\s*$/ }), `Help shows once at ${label}`).toHaveCount(1);
      const leads = await expectMarkedItems(actions, `the More menu at ${label}`);
      expect(leads.map((lead) => [lead.text, lead.icon])).toEqual([['Mark this page read', 'icon-mark-read'], ['Help', 'icon-info']]);
      if (!javaScriptEnabled) await morePanel.screenshot({ path: shot(`${px}-inbox-more-menu-no-js`) });
      await more.locator('> summary').click();

      if (javaScriptEnabled) {
        // A selection brings out the Actions menu.
        await page.locator('[data-inbox-row] [data-inbox-select]').first().evaluate((input) => {
          (input as HTMLInputElement).checked = true;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        const bulk = page.locator('.inbox-bulk-menu');
        await expect(bulk.locator('> summary')).toBeVisible();
        await bulk.locator('> summary').click();
        await expect(bulk.locator('> .inbox-menu-panel')).toBeVisible();
        const bulkActions = bulk.locator('> .inbox-menu-panel button:visible');
        const bulkLeads = await expectMarkedItems(bulkActions, `the Actions menu at ${label}`);
        expect(bulkLeads.map((lead) => lead.icon)).toEqual(['icon-unread', 'icon-commend-star', 'icon-snooze', 'icon-hidden']);
      }
    } finally {
      await context.close();
    }
  }
});

test('after a preview marks a topic read, its row menu offers Mark unread with that mark alone', async ({ page }, info) => {
  test.skip(isPhone(info), 'The reading pane is the wide layout; a phone opens the topic instead.');
  await ready(page);
  await width(page, info);
  await page.goto('/inbox?scope=for_you&order=active');
  const unread = page.locator(`[data-inbox-row][data-inbox-unread="1"]:not([data-thread-id="${contract.long.topic}"])`).first();
  const id = await unread.getAttribute('data-thread-id');
  const toggle = () => page.locator(`[data-inbox-row][data-thread-id="${id}"] form[data-inbox-action="read"] button`);
  const state = () => toggle().evaluate((button) => [
    button.querySelector('[data-read-label]')?.textContent?.trim(),
    ...Array.from(button.querySelectorAll('[data-read-mark]')).map((mark) => `${mark.getAttribute('data-read-mark')}:${(mark as HTMLElement).hidden ? 'hidden' : 'shown'}`),
  ]);
  expect(await state()).toEqual(['Mark read', 'read:shown', 'unread:hidden']);

  await unread.locator('a.thread-title, .thread-title a, a[data-inbox-preview]').first().click();
  await expect.poll(state).toEqual(['Mark unread', 'read:hidden', 'unread:shown']);
  const row = page.locator(`[data-inbox-row][data-thread-id="${id}"]`);
  await row.locator('.thread-row-menu > summary').click();
  await expect(toggle()).toHaveAccessibleName('Mark unread');
  await expect(toggle().locator('[data-read-mark="unread"]')).toBeVisible();
  await expect(toggle().locator('[data-read-mark="read"]')).toBeHidden();

  await page.reload();
  expect(await state(), 'the server renders the same toggle').toEqual(['Mark unread', 'read:hidden', 'unread:shown']);
});

test('profile tabs lead with their marks; on a phone they are words on one row and nothing scrolls sideways', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  await page.goto('/u/galadriel');
  const tabs = page.locator('.profile-tabs .profile-tab');
  await expect(tabs).toHaveCount(5);
  const marked = [
    ['Overview', 'icon-user'], ['Topics', 'icon-discussions'], ['Posts', 'icon-comment'],
    ['Commends', 'icon-commend-star'], ['Connections', 'icon-users'],
  ];
  if (isPhone(info)) {
    await expect(tabs).toHaveText(marked.map(([text]) => new RegExp(`^\\s*${text}\\s*$`)));
    for (const mark of await tabs.locator('.label-mark').all()) await expect(mark).toBeHidden();
  } else {
    const leads = await expectMarkedItems(tabs, `the profile tabs at ${px} px`, false);
    expect(leads.map((lead) => [lead.text, lead.icon])).toEqual(marked);
  }
  const strip = page.locator('.profile-tabs');
  expect(await strip.evaluate((el) => el.scrollWidth - el.clientWidth), 'the strip holds its tabs').toBeLessThanOrEqual(0);
  const tops = new Set<number>();
  for (let i = 0; i < 5; i++) {
    const tab = await box(tabs.nth(i));
    expect(tab.x).toBeGreaterThanOrEqual(0);
    expect(tab.x + tab.width).toBeLessThanOrEqual(px);
    tops.add(Math.round(tab.y));
  }
  expect(tops.size, 'one row').toBe(1);
  await noSidewaysScroll(page, `the profile at ${px} px`);
});

test('the settings rail draws the number symbol for Boards, Filled on its own page', async ({ page }, info) => {
  test.skip(isPhone(info), 'The settings rail is the wide layout; the phone menu draws the same marks.');
  await ready(page);
  await width(page, info);
  const artwork = (svg: Locator) => svg.evaluate((el) => Array.from(el.querySelectorAll('path')).map((p) => p.getAttribute('d')).join(' '));
  await page.goto('/inbox');
  const numberSymbol = await artwork(page.locator('[data-sidebar] .board-rail-item[data-board-slug="introductions"] > svg.icon-number-symbol').first());
  const boards = page.locator('.settings-rail-desktop a[href="/settings/boards"] svg.icon-boards');

  await page.goto('/settings/appearance');
  await expect(boards).toBeVisible();
  expect(await artwork(boards), 'Boards draws the number symbol').toBe(numberSymbol);

  await page.goto('/settings/boards');
  await expect(page.locator('.settings-rail-desktop a[href="/settings/boards"]')).toHaveAttribute('aria-current', 'page');
  const filled = await artwork(boards);
  expect(filled, 'the current section draws its Filled artwork').not.toBe(numberSymbol);
});

test('evidence: the rail, the menus and the profile tabs in both registers', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/inbox');
    const rail = await openRail(page, info);
    await page.mouse.move(0, 0);
    await rail.screenshot({ path: shot(`${px}-rail-${scheme}`) });

    await page.goto('/inbox');
    await page.locator('[data-create-trigger]:visible').click();
    await expect(page.locator('.create-menu[open] .create-menu-panel')).toBeVisible();
    await page.screenshot({ path: shot(`${px}-new-menu-${scheme}`) });

    await page.goto('/inbox');
    const { menu } = await viewMenu(page);
    await menu.locator('> summary').click();
    await expect(menu.locator('> .inbox-menu-panel')).toBeVisible();
    await page.screenshot({ path: shot(`${px}-inbox-view-menu-${scheme}`) });

    await page.goto('/inbox');
    const row = page.locator('[data-inbox-row]').first();
    await row.locator('.thread-row-menu > summary').click();
    await expect(row.locator('.thread-row-menu[open] .thread-row-menu-panel')).toBeVisible();
    await page.screenshot({ path: shot(`${px}-inbox-row-menu-${scheme}`) });

    await page.goto('/u/galadriel');
    await page.mouse.move(0, 0);
    await page.locator('.profile-tabs').screenshot({ path: shot(`${px}-profile-tabs-${scheme}`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

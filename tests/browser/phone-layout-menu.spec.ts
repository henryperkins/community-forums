import { expect, test, type Page } from '@playwright/test';
import {
  NAME_ROW, PHONES, SECTIONS_ROW, crushedLines, drawn, enlarge, fixture, middle, nameInHeader, renameForum, rowsOf, scrollTo, shot, signInAs, smallestText, splitWords, tapAt,
  type Fixture, type Rect,
} from './phone-layout-helpers';

/**
 * The side menu of the phone layout (ADR 0077): subjects, then boards, then
 * people. The header right above it already has Discussions and Boards. What
 * opens and closes the menu, and where focus goes, is kept by the header specs.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const HEADER = NAME_ROW + SECTIONS_ROW;
const MENU = '#sidebar-nav';
const PAGE_LEFT = 56;

let made: Fixture;
test.beforeAll(() => { made = fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

async function open(page: Page) {
  await tapAt(page, '[data-nav-toggle]');
  await expect.poll(() => page.locator(MENU).evaluate((menu) => Math.round(menu.getBoundingClientRect().left))).toBe(0);
}

/** Every row the menu draws, in order. */
const rows = async (page: Page) => (await rowsOf(page, `${MENU} .board-rail-item`, {
  row: '', mark: ':scope > :is(.label-mark, .primary-tag-dot)', name: '.board-rail-name', count: '.board-rail-unread',
})).filter((row) => row.name !== null) as Array<{ row: Rect; mark: Rect; name: Rect & { text: string; lines: number }; count: (Rect & { weight: number }) | null }>;

const center = (box: Rect) => (box.left + box.right) / 2;
const spill = (page: Page) => page.locator(MENU).evaluate((menu) => menu.scrollWidth - menu.clientWidth);

test('is subjects, then boards, then people, in one column of names', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 664 });
    await page.goto('/discussions');
    await open(page);
    const at = await rows(page), names = at.map((row) => row.name.text), where = `${width}px`;
    // The reader's folder has the board too, so what counts is its place among the boards.
    const order = ['Questions', 'Ideas', 'Accessibility and assistive technology', 'Browse all tags', 'Questions from the road', 'Field notes', 'Connections'];
    const places = order.map((name) => names.lastIndexOf(name));
    expect(Math.min(...places), `${where}: ${names.join(', ')}`).toBeGreaterThanOrEqual(0);
    expect(places, `${where}: ${names.join(', ')}`).toEqual([...places].sort((a, b) => a - b));
    expect(names.at(-1), `${where}: who is online closes the menu`).toMatch(/^\d+ online$/);
    expect(names.filter((name) => ['Discussions', 'Boards', 'Tags'].includes(name)), `${where}: what the header has is not repeated`).toEqual([]);

    const [menu] = await rowsOf(page, MENU, { box: '' });
    expect(menu.box!.top, where).toBe(HEADER);
    expect(menu.box!.width, `${where}: as wide as it was`).toBe(240);
    expect(width - menu.box!.right, `${where}: there is page left to tap`).toBeGreaterThanOrEqual(PAGE_LEFT);
    for (const { row, mark, name } of at) {
      expect(row.height, `${where}: ${name.text} is a full-size target`).toBeGreaterThanOrEqual(44);
      expect(name.left, `${where}: ${name.text} starts with the others`).toBeCloseTo(at[0].name.left, 1);
      expect(Math.abs(center(mark) - center(at[0].mark)), `${where}: the mark of ${name.text} is in the marks' column`).toBeLessThan(.6);
      expect(Math.abs(middle(mark) - (name.top + (name.bottom - name.top) / name.lines / 2)), `${where}: the mark of ${name.text} is on its first line`).toBeLessThan(1.5);
    }
    expect(at.find(({ name }) => name.text === 'Accessibility and assistive technology')!.name.lines, `${where}: a long name wraps`).toBe(2);
    expect(await spill(page), `${where}: nothing is wider than the menu`).toBe(0);
    expect(await smallestText(page, MENU), where).toBeGreaterThanOrEqual(14);

    // The first line is the subjects' own, with the way out at its end.
    const { close, heading } = await drawn(page, { close: `${MENU} .nav-close`, heading: `${MENU} .primary-tags > .board-rail-cat` });
    expect([close!.width, close!.height], where).toEqual([44, 44]);
    expect(Math.abs(middle(close!) - middle(heading!)), `${where}: on one line`).toBeLessThan(1);
    expect(heading!.right, where).toBeLessThanOrEqual(close!.left);
    expect(at[0].row.top, `${where}: the subjects follow at once`).toBeLessThanOrEqual(HEADER + 52);
    if (width === 390) { await shot(page, 'side-menu'); }
  }
});

// A forum may have no primary tags, and its reader may follow none.
test('leaves the end of its first line to the way out, whatever comes first', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/discussions');
  await open(page);
  for (const gone of [null, '.primary-tags', '.followed-tags']) {
    if (gone) { await page.locator(`${MENU} ${gone}`).evaluateAll((groups) => { for (const group of groups) { group.remove(); } }); }
    const { close, first } = await drawn(page, { close: `${MENU} .nav-close`, first: `${MENU} .board-rail-directory:not(.wide-only) > :first-child` });
    const where = gone ? `without ${gone}` : 'with every group';
    expect(first!.right, where).toBeLessThanOrEqual(close!.left);
    expect(first!.height, where).toBeGreaterThanOrEqual(44);
    expect(Math.abs(middle(close!) - middle(first!)), `${where}: on one line`).toBeLessThan(1);
  }
});

test('takes no more room than its rows and headings need', async ({ page }) => {
  await signInAs(page, 'alice@retro.test');
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/discussions');
  await open(page);
  const at = await rows(page), headings = await page.locator(`${MENU} .board-rail-cat:visible`).count();
  const last = at.at(-1)!.row.bottom;
  // The first heading is the line with the way out; the others are 32px, and each hairline has 8px on either side.
  const needed = at.reduce((sum, { row }) => sum + row.height, 0) + 44 + (headings - 1) * 32 + 2 * 17 + 4;
  expect(last - HEADER, `${at.length} rows and ${headings} headings`).toBeLessThanOrEqual(needed);
});

test('fills the row the reader is on, and prints unread topics as a plain number', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 390, height: 664 });
  for (const [route, name] of [['/tags/phone-questions', 'Questions'], ['/tags', 'Browse all tags'], ['/tags/phone-keyboard', 'Browse all tags'], ['/?pane=connections', 'Connections']]) {
    await page.goto(route);
    await open(page);
    const current = page.locator(`${MENU} [aria-current="page"]:visible`);
    await expect(current, route).toHaveCount(1);
    await expect(current.locator('.board-rail-name'), route).toHaveText(name);
    const look = await current.evaluate((row) => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.setProperty('background-color', 'var(--brand-subtle)');
      const [fill, style] = [getComputedStyle(probe).backgroundColor, getComputedStyle(row)];
      probe.remove();
      return { filled: style.backgroundColor === fill, borders: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].map(parseFloat) };
    });
    expect(look, `${route}: a fill and no bar`).toEqual({ filled: true, borders: [0, 0, 0, 0] });
  }

  const counted = (await rows(page)).filter((row) => row.count !== null);
  expect(counted.length).toBeGreaterThan(0);
  for (const { name, count, row } of counted) {
    expect(count!.weight, name.text).toBeGreaterThanOrEqual(600);
    expect(count!.left, `${name.text}: clear of its number`).toBeGreaterThanOrEqual(name.right);
    expect(row.right - count!.right, `${name.text}: at the end of the row`).toBeLessThanOrEqual(12);
    expect(Math.abs(middle(count!) - (name.top + (name.bottom - name.top) / name.lines / 2)), `${name.text}: on its first line`).toBeLessThan(1.5);
  }
  expect(await page.locator(`${MENU} .board-rail-unread:visible`).first().evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).paddingLeft])).toEqual(['rgba(0, 0, 0, 0)', '0px']);
});

test('says who is online in one line that keeps up', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  const member = (username: string, state: string) => ({ username, display_name: username, state, avatar_path: null, is_self: false, is_staff: false });
  const five = ['ada', 'ben', 'cleo', 'dov', 'eli'].map((name) => member(name, 'online'));
  let answer = { here: 2, away: 1, total: 3, capped: false, online: [member('wren', 'online'), member('oona', 'online'), member('bartholomew', 'away')] };
  await page.route('**/presence?format=json', (route) => route.fulfill({ json: answer }));
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/discussions');
  await open(page);
  const line = page.locator(`${MENU} [data-menu-link="online"]`), faces = line.locator('[data-presence-faces] .monogram');
  const ask = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const says = async (words: string, pictures: number) => {
    await expect(line.locator('.board-rail-name')).toHaveText(words);
    await expect(faces).toHaveCount(pictures);
    await expect(line, 'the pictures are not read out').toHaveAccessibleName(words);
  };
  await says('2 online', 2);
  answer = { here: 1, away: 0, total: 1, capped: false, online: [member('wren', 'online')] };
  await ask();
  await says('1 online', 1);
  answer = { here: 0, away: 1, total: 1, capped: false, online: [member('bartholomew', 'away')] };
  await ask();
  await says('No one online', 0);
  answer = { here: 200, away: 0, total: 200, capped: true, online: five };
  await ask();
  await says('200+ online', 5);

  // As many whole pictures as the line has room for, never a part of one.
  const at = await line.evaluate((row) => {
    const box = row.querySelector('[data-presence-faces]')!.getBoundingClientRect(), outer = row.getBoundingClientRect();
    const shown = Array.from(row.querySelectorAll('[data-presence-faces] .monogram')).map((face) => face.getBoundingClientRect()).filter((face) => face.top < box.bottom);
    return { height: outer.height, count: shown.length, whole: shown.every((face) => face.width === 24 && face.height === 24 && face.bottom <= box.bottom + .5 && face.right <= outer.right - 7 && face.left >= box.left - .5) };
  });
  expect(at.height, 'one line').toBeLessThanOrEqual(46);
  expect(at.count).toBeGreaterThanOrEqual(3);
  expect(at.whole).toBe(true);

  await line.tap();
  await expect(page).toHaveURL(/\/users-online$/);
});

test('names the forum only where the header has to cut its name', async ({ page }) => {
  await page.goto('/discussions');
  const [name, close, heading] = [`${MENU} .nav-drawer-name`, `${MENU} .nav-close`, `${MENU} .primary-tags > .board-rail-cat`];
  for (const [forum, width, lines, cut] of [
    ['Walkers', 320, 1, false], ['Donaudampfschifffahrtsgesellschaft', 320, 1, true], ['WordPress AI Forums', 360, 2, false],
    ['The Long Meadow Walkers and Cyclists Forum', 320, 2, true], ['Walkers', 320, 1, false],
  ] as const) {
    await page.setViewportSize({ width, height: 664 });
    await renameForum(page, forum);
    expect((await nameInHeader(page)).lines, `${forum}: lines in the header`).toBe(lines);
    await open(page);
    const at = await drawn(page, { name, close, heading });
    expect(at.name !== undefined, forum).toBe(cut);
    await expect(page.locator(close), `${forum}: focus starts at the way out`).toBeFocused();
    if (cut) {
      expect(at.name!.right, 'beside the way out').toBeLessThanOrEqual(at.close!.left);
      expect(at.heading!.top, 'above the subjects').toBeGreaterThanOrEqual(Math.max(at.name!.bottom, at.close!.bottom) - 1);
      expect(await page.locator(name).evaluate((el) => el.scrollWidth - el.clientWidth), 'the whole name').toBeLessThanOrEqual(0);
      if (lines === 2) { await shot(page, 'side-menu-long-name'); }
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveClass(/nav-open/);
  }
});

for (const width of [390, 320]) {
  test(`keeps every name whole when the text is doubled at ${width}px`, async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width, height: 664 });
    await page.goto('/discussions');
    await enlarge(page);
    await open(page);
    // The header cuts the forum's name here, or has room for its mark alone.
    const whole = await page.locator('.forum-bar-wordmark').evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth);
    const named = await drawn(page, { forum: `${MENU} .nav-drawer-name` });
    expect([whole, named.forum !== undefined], 'the header or the menu names the forum').toEqual([false, true]);
    expect(await splitWords(page, MENU)).toEqual([]);
    expect(await crushedLines(page, MENU)).toEqual([]);
    expect(await spill(page)).toBe(0);
    const { close, heading } = await drawn(page, { close: `${MENU} .nav-close`, heading: `${MENU} .primary-tags > .board-rail-cat` });
    expect(heading!.right <= close!.left || heading!.top >= close!.bottom - 1, 'the subjects are clear of the way out').toBe(true);
    const at = await rows(page);
    for (const [i, { name }] of at.slice(1).entries()) { expect(name.top - at[i].name.bottom, `room above ${name.text}`).toBeGreaterThanOrEqual(8); }
    await shot(page, `side-menu-doubled-${width}`);
  });
}

test('scrolls to its last row and leaves the page behind it where it was', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('/discussions');
  await scrollTo(page, 30);
  await open(page);
  const menu = page.locator(MENU);
  expect(await menu.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  expect(await menu.evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe('contain');
  await menu.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const last = (await rows(page)).at(-1)!;
  expect(last.name.text).toMatch(/ online$/);
  expect(last.row.bottom).toBeLessThanOrEqual(500);
  expect(await page.evaluate(() => window.scrollY)).toBe(30);
});

test('draws its squares, its dot and the current row in high contrast', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/tags/phone-questions');
  await open(page);
  const edge = (selector: string) => page.locator(`${MENU} ${selector}`).first().evaluate((el) => { const style = getComputedStyle(el); return { border: style.borderTopWidth, outline: `${style.outlineWidth} ${style.outlineStyle}` }; });
  expect((await edge('.primary-tag-dot')).border).toBe('2px');
  expect((await edge('.board-rail-people .presence-dot')).border).toBe('2px');
  expect((await edge('.board-rail-item.is-active')).outline).toBe('2px solid');
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('stands above the page with the same rows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/discussions');
    const at = await rows(page), names = at.map((row) => row.name.text);
    expect(names.slice(0, 1)).toEqual(['Questions']);
    expect(names.filter((name) => ['Discussions', 'Boards', 'Tags'].includes(name))).toEqual([]);
    expect(names.at(-2)).toBe('Connections');
    expect(names.at(-1)).toMatch(/ online$/);
    const { menu, close, main, name } = await drawn(page, { menu: MENU, close: `${MENU} .nav-close`, name: `${MENU} .nav-drawer-name`, main: '#main' });
    expect([close, name], 'there is nothing to close').toEqual([undefined, undefined]);
    expect(menu!.top).toBe(HEADER);
    expect(main!.top, 'the page starts right under it').toBe(menu!.bottom);
    expect(at[0].mark.left, 'in line with the page').toBeLessThanOrEqual(20);
    // What a short page leaves empty is under the page, not between the two.
    await page.goto('/search?q=qqqqqqqq');
    const short = await drawn(page, { menu: MENU, main: '#main' });
    expect(short.main!.top, 'a page with nothing found too').toBe(short.menu!.bottom);
  });
});

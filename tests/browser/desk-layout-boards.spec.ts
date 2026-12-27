import { expect, test, type Page } from '@playwright/test';
import {
  answers, crushedLines, drawn, enlarge, fixture, level, layoutWidth, middle, outOfReach, pinnedInPage, printedOver, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style,
  type Part, type Rect,
} from './phone-layout-helpers';

/**
 * Boards on a computer (ADR 0078). The page's name, what the boards are ordered
 * by and how many topics each one shows stand on one line. A board says its
 * name, what it is for and how much it holds on one line, and each of its latest
 * topics takes one more. The whole page scrolls, as every other list does.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const LIST = 232;
const GUTTER = 32;
/** The middle of a page's line: the header is 56px high, and so is the line. */
const LINE = 56 + 28;
/** Reserve the same gutter with classic and overlay scrollbars. */
const directoryEnd = async (page: Page) => await layoutWidth(page) - GUTTER;
const at = (sort: string, peek = 3) => `/?pane=boards&sort=${sort}&peek=${peek}`;

const TOOLS = {
  name: 'h1', order: '[data-directory-menu="sort"] > summary', topics: '[data-directory-menu="peek"] > summary', mark: '[data-directory-menu="peek"] > summary > .icon',
  sheet: '[data-directory-view-sheet] > summary', welcome: '.forum-directory__hero', about: '.forum-directory__about',
  words: ':is(.forum-directory__hero, .forum-directory__about) > p:first-child', totals: '.forum-directory__stats', note: '.directory-order-note', first: '.forum-directory__board',
};
const HEAD = { row: '', name: '.forum-directory__board-name', about: '.forum-directory__board-description', signal: '.forum-directory__board-signal:not(.sr-only)', counts: '.forum-directory__board-counts' };
const TOPIC = { row: '', title: 'a', who: '.forum-directory__peek-who', time: '.row-time', count: '.row-count', mark: '.icon' };
type Head = Record<keyof typeof HEAD, Part | null>;
type Topic = Record<keyof typeof TOPIC, Part | null>;
const heads = (page: Page) => rowsOf(page, '[data-brow] > a', HEAD) as Promise<Head[]>;
const topics = (page: Page) => rowsOf(page, '[data-directory-topic]', TOPIC) as Promise<Topic[]>;
const SHORT = /^(now|\d+(m|h|d|w|mo|y))$/;

/** The line's controls stand on it, clear of each other and in this order. */
const inLine = (on: Partial<Record<string, Rect>>, names: string[], where: string) => names.forEach((name, i) => {
  expect(on[name], `${where}: ${name} is drawn`).toBeDefined();
  expect(middle(on[name]!), `${where}: ${name} is on the line`).toBeCloseTo(LINE, -0.6);
  if (i > 0) { expect(on[names[i - 1]!]!.right, `${where}: ${names[i - 1]} ends before ${name}`).toBeLessThanOrEqual(on[name]!.left + .5); }
});

test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'a computer\'s layout'); await quietPresence(page); });

test.describe('Boards', () => {
  test('has its name, the order and how many topics each board shows on one line, and the boards under it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('active'));
    const END = await directoryEnd(page);
    const on = await drawn(page, TOOLS);
    inLine(on, ['name', 'order', 'topics'], 'Boards');
    expect(on.name!.left).toBeCloseTo(LIST + GUTTER, 0);
    expect(on.mark!.right, 'the line ends where the boards end').toBeCloseTo(END, -0.3);
    expect([await style(page.locator('h1'), 'font-size'), await style(page.locator(TOOLS.order), 'font-size')]).toEqual(['24px', '15px']);
    expect([on.sheet, on.welcome, on.note], 'nothing says what the line has said').toEqual([undefined, undefined, undefined]);
    expect(on.first!.top, 'nothing stands between the line and the boards').toBeLessThanOrEqual(113);
    await expect(page.locator(TOOLS.order)).toHaveAccessibleName('Order: Active first');
    await expect(page.locator(TOOLS.topics)).toHaveAccessibleName('Topic previews: 3 topics each');
    await expect(page.getByText('Ranked by last reply'), 'what that order goes by is still read out').toHaveCount(1);
    await expect(page.locator('.main').getByText(/Comfortable rows|You can change the order/)).toHaveCount(0);

    expect((await heads(page)).filter(({ row }) => row!.bottom <= 800).length, 'boards on a 1280 by 800 screen').toBeGreaterThanOrEqual(5);
    expect((await topics(page)).filter(({ row }) => row!.bottom <= 800).length, 'whole topics on that screen').toBeGreaterThanOrEqual(9);

    // What a member has read before comes after the boards, once.
    const about = page.locator(TOOLS.about);
    expect(on.about!.top).toBeGreaterThanOrEqual((await heads(page)).at(-1)!.row!.bottom);
    expect(on.totals!.right, 'the totals end its line').toBeCloseTo(END, 0);
    level(on.totals!, on.words!, 'the totals', 3);
    await expect(about.getByRole('link', { name: 'inbox' })).toHaveAttribute('href', '/inbox');
    await expect(about).toContainText('6 boards');
    await expect(page.locator('[data-forum-total="boards"]')).toHaveCount(1);
    await expect(about.getByRole('link', { name: 'Browse all tags' }), 'the side list has the subjects').toHaveCount(0);
  });

  test('prints a board on one line and each of its topics on one more', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('category'));
    const END = await directoryEnd(page);
    const boards = await heads(page);
    expect(boards.map(({ name }) => name!.text)).toEqual(['Announcements', 'General', 'Feedback', expect.any(String), 'Field notes', expect.any(String)]);
    for (const { row, name, about, signal, counts } of boards) {
      const where = name!.text;
      expect([name!.size, name!.weight, name!.left], where).toEqual([18, 700, expect.closeTo(LIST + GUTTER, 0)]);
      expect(counts!.text, `${where}: how much it holds`).toMatch(/^[\d,]+ topics? · [\d,]+ posts?$/);
      expect([counts!.size, counts!.right], where).toEqual([14, expect.closeTo(END, 0)]);
      expect(signal, `${where}: nothing is ranked`).toBeNull();
      level(counts!, middle(name!), `${where}: on the name's line`, 3);
      if (about) {
        expect(about.size, where).toBe(15);
        expect(about.left, `${where}: what it is for follows the name`).toBeGreaterThanOrEqual(about.lines > 1 ? LIST + GUTTER : name!.right + 11);
        expect(about.right, where).toBeLessThanOrEqual(counts!.left - 12);
      }
      expect(row!.height, `${where}: one line`).toBeLessThanOrEqual((about?.lines ?? 1) > 1 ? 66 : 44);
    }
    const lines = (await topics(page)).filter(({ title }) => !/^wrapping/.test(title!.text));
    expect(lines.length).toBeGreaterThan(8);
    for (const { row, title, who, time } of lines) {
      const where = title!.text.slice(0, 40);
      expect(row!.height, `${where}: one line`).toBeCloseTo(34, 0);
      expect([title!.size, title!.left, title!.lines], where).toEqual([16, expect.closeTo(LIST + GUTTER + 16, 0), 1]);
      expect(who!.text, `${where}: who opened it`).toMatch(/^\S/);
      expect(time!.text, `${where}: a short time`).toMatch(SHORT);
      expect(time!.right, where).toBeCloseTo(END, 0);
      expect(who!.right, `${where}: every name ends in one column`).toBeCloseTo(END - 40 - 16, 0);
      expect(who!.left, `${where}: aligned authors start within two thirds of the list`).toBeCloseTo(END - (END - LIST - GUTTER - 16) * .34, 0);
      expect([who!.size, time!.size, title!.weight], where).toEqual([14, 14, 500]);
      for (const part of [who!, time!]) { level(part, middle(title!), `${where}: ${part.text}`, 2); }
      expect(title!.right, where).toBeLessThanOrEqual(who!.left - 15);
    }
    // One word of ninety letters takes the lines it needs, clear of who and when.
    const endless = (await topics(page)).find(({ title }) => /^wrapping/.test(title!.text));
    if (endless) { expect(endless.title!.right).toBeLessThanOrEqual(endless.who!.left - 15); }
    expect(await pinnedInPage(page), 'the header alone stays on the screen').toEqual([]);
    expect(await smallestText(page, '.main')).toBeGreaterThanOrEqual(14);
    expect(await sideways(page)).toBeLessThanOrEqual(0);

    const attic = page.locator('[data-directory-board="phone-attic"]');
    await expect(attic.locator('.forum-directory__access')).toHaveText(['Private', 'Archived']);
    await expect(attic.locator('.forum-directory__peek-empty')).toHaveText('No topics yet.');
    expect((await attic.locator('.forum-directory__peek-empty').boundingBox())!.x).toBe(LIST + GUTTER + 16);
    await expect(page.locator('[data-directory-board="phone-rows"] .forum-directory__board-counts')).toContainText(/12,\d{3} posts/);

    // Categories are small headings; the first one is right under the line.
    const groups = await rowsOf(page, '.forum-directory__group', { row: '', name: 'h2', board: '.forum-directory__board' }) as Record<'row' | 'name' | 'board', Part | null>[];
    expect(groups.map(({ name }) => [name!.text, name!.size, name!.weight])).toEqual([['Welcome', 17, 700], ['Community', 17, 700], ['Phone layout', 17, 700]]);
    expect(groups[0]!.name!.top).toBeLessThanOrEqual(116);
    for (const { name, board } of groups) { expect(board!.top - name!.bottom, `${name!.text}: close to its first board`).toBeLessThanOrEqual(10); }
  });

  test('says at the end of a board or a topic what the boards are ranked by', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [sort, words, signal, says] of [
      ['active', 'Active first', null, /^\S.* · .*(ago|now|yesterday)/i],
      ['newest', 'Newest first', null, /^\S.* · opened /],
      ['unanswered', 'Unanswered first', /^\d+ unanswered$/, /^\S.* · opened .* · no answer$/],
      ['top', 'Top first', /^\d+ commends?$/, /^\S.* · \d+ commends?$/],
      ['solved', 'Solved first', /^\d+ settled$/, /^\S.* · (solved|decision) · /],
    ] as const) {
      await page.goto(at(sort));
      const END = await directoryEnd(page);
      await expect(page.locator(TOOLS.order)).toHaveAccessibleName(`Order: ${words}`);
      const ranked = (await heads(page)).filter((head) => head.signal !== null);
      if (signal === null) {
        expect(ranked, `${sort}: a board's latest time is its first topic's`).toEqual([]);
      } else {
        expect(ranked.length, sort).toBeGreaterThan(0);
        for (const head of ranked) {
          expect(head.signal!.text, sort).toMatch(signal);
          level(head.signal!, middle(head.counts!), `${sort}: ${head.name!.text}`, 1);
          expect(head.counts!.left - head.signal!.right, `${sort}: before how much it holds`).toBeCloseTo(12, 0);
        }
      }
      const lines = await topics(page);
      expect(lines.length, sort).toBeGreaterThan(0);
      for (const { title, who, time, count, mark } of lines) {
        const where = `${sort}: ${title!.text.slice(0, 40)}`;
        const last = sort === 'top' ? count! : time!;
        expect(last.text, where).toMatch(sort === 'top' ? /^\d+$/ : SHORT);
        expect(last.right, where).toBeCloseTo(END, 0);
        if (title!.lines === 1) { level(last, middle(title!), where, 2); }
        expect(who!.right, where).toBeLessThanOrEqual(last.left);
        expect(mark !== null, `${where}: a mark says which way it is settled`).toBe(sort === 'top' || sort === 'solved');
      }
      // What is read out is whole.
      for (const said of await page.locator('[data-directory-topic]').evaluateAll((all) => all.map((topic) => {
        const copy = topic.querySelector(':scope > span')!.cloneNode(true) as Element;
        copy.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
        return copy.textContent!.replace(/\s+/g, ' ').trim();
      }))) { expect(said, sort).toMatch(says); }
    }
    // Without topics under it, a board says itself when it was last active.
    await page.goto(at('active', 0));
    for (const head of (await heads(page)).filter(({ counts }) => !/^0 topics/.test(counts!.text))) {
      expect(head.signal!.text, head.name!.text).toMatch(/ago|now|yesterday/i);
    }
    expect(await topics(page)).toEqual([]);
  });

  test('changes both in menus, in place, and says which choice is in use', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('category'));
    const END = await directoryEnd(page);
    const order = page.locator(TOOLS.order), shown = page.locator(TOOLS.topics);
    const top = (await drawn(page, TOOLS)).first!.top;
    const entries = await page.evaluate(() => history.length);
    await order.click();
    const panel = page.getByRole('group', { name: 'Order', exact: true });
    await expect(panel.getByRole('button')).toHaveText(['By category', 'Active first', 'Newest first', 'Unanswered first', 'Top first', 'Solved first']);
    await expect(panel.getByRole('button', { name: 'By category' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByRole('button', { name: 'By category' })).toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(panel.getByRole('link', { name: 'Row size: Comfortable' })).toHaveAttribute('href', '/settings/appearance');
    for (const choice of await panel.getByRole('button').all()) { expect((await answers(choice)).height).toBeGreaterThanOrEqual(44); }
    await expect.poll(() => outOfReach(panel)).toEqual([]);
    expect((await drawn(page, TOOLS)).first!.top, 'a menu moves nothing').toBe(top);
    await page.keyboard.press('Escape');
    await expect(order).toBeFocused();

    await order.press('Enter');
    await panel.getByRole('button', { name: 'Unanswered first' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-directory-sort="unanswered"]')).toBeVisible();
    await expect(order).toHaveAccessibleName('Order: Unanswered first');
    await expect(order, 'the choice closes its menu and gives the focus back').toBeFocused();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/sort=unanswered&peek=3/);
    await order.click();
    await expect(panel.getByRole('button', { name: 'Unanswered first' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('[aria-pressed="true"]')).toHaveCount(1);

    await shown.click();
    await expect(panel, 'one menu at a time').toBeHidden();
    const previews = page.getByRole('group', { name: 'Topic previews', exact: true });
    await expect(previews.getByRole('button')).toHaveText(['Boards only', '3 topics each', '5 topics each']);
    await expect.poll(() => outOfReach(previews)).toEqual([]);
    const box = (await previews.boundingBox())!;
    expect(box.x + box.width, 'its menu ends with the line').toBeLessThanOrEqual(END + 13);
    await previews.getByRole('button', { name: '5 topics each' }).click();
    await expect(page.locator('[data-directory-sort="unanswered"][data-directory-peek="5"]')).toBeVisible();
    await expect(shown).toHaveAccessibleName('Topic previews: 5 topics each');
    await expect(shown).toBeFocused();
    expect(await page.evaluate(() => history.length), 'a choice is no page of its own').toBe(entries);

    await page.reload();
    await expect(order, 'and it is kept').toHaveAccessibleName('Order: Unanswered first');
    await page.goto(at('category'));
  });

  test('opens a board or a topic from anywhere on its line, and says the rest of a time when you point at it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [selector, address] of [['[data-directory-topic]', /\/t\/\d+/], ['[data-directory-board="general"] [data-brow] > a', /\/c\/general$/]] as const) {
      await page.goto(at('category'));
      const line = page.locator(selector).first(), box = (await line.boundingBox())!;
      await line.hover({ position: { x: box.width * .7, y: box.height / 2 } });
      expect(await style(line.locator('a, .forum-directory__board-name').first(), 'text-decoration-line'), 'its words are underlined while you point at it').toBe('underline');
      await page.mouse.click(box.x + box.width * .7, box.y + box.height / 2);
      await expect(page).toHaveURL(address);
    }
    await page.goto(at('category'));
    const time = page.locator('[data-directory-topic] .row-time').first();
    expect(await time.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)?.closest('[title]')?.getAttribute('title');
    })).toMatch(/^[A-Z][a-z]{2} \d+, \d{4} at \d\d:\d\d UTC$/);
    await time.click();
    await expect(page, 'and a click there opens the topic').toHaveURL(/\/t\/\d+/);
  });

  test('opens a modified click on a topic time in another tab, leaving the board list open', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('category'));
    const current = page.url(), time = page.locator('[data-directory-topic] .row-time').first();
    const opened = page.context().waitForEvent('page');
    await time.click({ modifiers: ['ControlOrMeta'] });
    const tab = await opened;
    await expect(tab).toHaveURL(/\/t\/\d+/);
    await expect(page, 'the board list stays in this tab').toHaveURL(current);
  });

  test('scrolls as a page, and is read by key in the order it is drawn', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('category', 5));
    expect(await page.evaluate(() => [document.documentElement.scrollHeight > innerHeight, getComputedStyle(document.querySelector('.main')!).overflowY])).toEqual([true, 'visible']);
    await page.locator('h1').click();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => (document.activeElement as HTMLElement).innerText.replace(/\s+/g, ' ').trim())); }
    expect(seen.slice(0, 2)).toEqual([expect.stringMatching(/By category$/), expect.stringMatching(/5 topics each$/)]);
    expect(seen[2], 'then the first board').toMatch(/^Announcements/);
    // The ring hugs a title's words, and nothing cuts it.
    const title = page.locator('[data-directory-topic] > a').first();
    await title.focus();
    expect(await title.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThan(700);
    expect(await style(title, 'outline-style')).toBe('solid');
  });

  test('drops what a board is for, and tightens, when rows are compact', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('active'));
    const before = await topics(page), tall = (await heads(page)).map(({ row }) => row!.height);
    await page.evaluate(() => document.documentElement.setAttribute('data-density', 'compact'));
    const after = await topics(page), low = (await heads(page)).map(({ row }) => row!.height);
    expect((await heads(page)).every(({ about }) => about === null)).toBe(true);
    expect(after[0]!.row!.height).toBeCloseTo(30, 0);
    expect(after.at(-1)!.row!.top).toBeLessThan(before.at(-1)!.row!.top - 40);
    expect(Math.max(...low)).toBeLessThan(Math.min(...tall));
  });

  test('gives a visitor the same line, then the introduction, then the boards', async ({ page }) => {
    await page.goto(at('active'));
    const END = await directoryEnd(page);
    const on = await drawn(page, { ...TOOLS, subjects: '.subject-entry' });
    inLine(on, ['name', 'order', 'topics'], 'a visitor');
    await expect(page.locator('h1')).toHaveCount(1);
    expect(on.words!.top, 'the introduction is under the line').toBeGreaterThanOrEqual(112);
    expect(on.totals!.right, 'the totals end its line').toBeCloseTo(END, 0);
    level(on.totals!, on.words!, 'the totals', 3);
    expect(on.first!.top, 'the boards follow').toBeGreaterThanOrEqual(on.words!.bottom + 8);
    expect(on.first!.top, 'near the top of the screen').toBeLessThanOrEqual(170);
    expect([on.about, on.subjects], 'said once; the side list has the subjects').toEqual([undefined, undefined]);
    await page.locator(TOOLS.order).click();
    const panel = page.getByRole('group', { name: 'Order', exact: true });
    await expect(panel.getByRole('link', { name: 'Active first' })).toHaveAttribute('aria-current', 'true');
    await expect(panel.getByRole('link', { name: 'Active first' })).toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(panel.getByRole('link', { name: 'Log in to save this view' })).toHaveAttribute('href', '/login?next=%2F');
    await expect(panel.getByRole('link', { name: /^Row size/ }), 'a visitor has no settings').toHaveCount(0);
    await panel.getByRole('link', { name: 'Top first' }).click();
    await expect(page).toHaveURL(/sort=top&peek=3/);
    await expect(page.locator(TOOLS.order)).toHaveAccessibleName('Order: Top first');
  });

  test('fits a long name, a narrow window, large text and a finger', async ({ page, browser, baseURL }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto(at('unanswered'));
    await page.evaluate(() => {
      document.querySelector('h1')!.textContent = 'Welcome to the boards of the valley walking club and its friends';
      document.querySelector('.forum-directory__board-name')!.textContent = 'Community projects, events, and introductions from around the valley';
    });
    const on = await drawn(page, TOOLS);
    expect(on.name!.right, 'a long name wraps beside the menus').toBeLessThanOrEqual(on.order!.left);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect([await crushedLines(page, '.main'), await printedOver(page, '.main'), await splitWords(page, '.main')]).toEqual([[], [], []]);
    await enlarge(page);
    await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
    expect([await crushedLines(page, '.main'), await printedOver(page, '.main'), await splitWords(page, '.main')], 'text twice as large').toEqual([[], [], []]);
    for (const { title, who, time } of await topics(page)) {
      if (Math.abs(middle(who!) - middle(time!)) > 4 || who!.top >= title!.bottom - 2) { continue; }
      expect(title!.right, title!.text.slice(0, 30)).toBeLessThanOrEqual(who!.left);
    }

    const touch = await browser.newContext({ baseURL, viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: 'reduce' });
    const tablet = await touch.newPage();
    await signInAs(tablet, 'perry@retro.test');
    await tablet.goto(at('active'));
    for (const target of await tablet.locator('[data-directory-topic], [data-brow] > a, .forum-subheader summary:visible').all()) {
      expect((await target.boundingBox())!.height, 'a finger\'s target').toBeGreaterThanOrEqual(43.9);
    }
    await touch.close();
  });

  test('carries the focus over when a window is made narrow or wide', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at('active'));
    const sheet = page.locator(TOOLS.sheet), shown = page.locator(TOOLS.topics), order = page.locator(TOOLS.order);
    await shown.focus();
    await page.setViewportSize({ width: 700, height: 800 });
    await expect(sheet).toBeFocused();
    await sheet.click();
    await page.getByRole('dialog', { name: 'Board view' }).getByRole('button', { name: '5', exact: true }).focus();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(shown, 'from a count to the menu of counts').toBeFocused();
    await expect(page.locator('[inert]')).toHaveCount(0);
    await page.setViewportSize({ width: 700, height: 800 });
    await sheet.click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(order, 'and from an order to the menu of orders').toBeFocused();
  });

  test('keeps its rules and its choices in dark and in forced colors', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(at('active'));
    expect(await style(page.locator('.forum-directory__board').first(), 'border-block-start-style')).toBe('solid');
    await page.locator(TOOLS.order).click();
    await expect(page.getByRole('group', { name: 'Order', exact: true }).getByRole('button', { name: 'Active first' })).toHaveCSS('outline-style', 'solid');
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('both menus open under their own words, and a choice is saved by its form', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('perry@retro.test');
    await page.getByLabel('Password', { exact: true }).fill('password123');
    await page.locator('.main form button[type="submit"], form button[type="submit"]').first().click();
    // An immediate visit can cancel the login and show guest links instead of save buttons.
    await page.waitForURL(url => !url.pathname.startsWith('/login'));
    await page.goto(at('category'));
    const END = await directoryEnd(page);
    for (const [menu, group] of [['sort', 'Order'], ['peek', 'Topic previews']] as const) {
      const summary = page.locator(`[data-directory-menu="${menu}"] > summary`), panel = page.getByRole('group', { name: group, exact: true });
      await summary.click();
      await expect(panel).toBeVisible();
      const from = (await summary.boundingBox())!, box = (await panel.boundingBox())!;
      expect(box.y, `${group}: under its words`).toBeGreaterThanOrEqual(from.y + from.height - 8);
      expect(box.x < from.x + from.width && box.x + box.width > from.x, `${group}: beside them`).toBe(true);
      expect(box.x + box.width, group).toBeLessThanOrEqual(END + 13);
      await summary.click();
    }
    await page.locator('[data-directory-menu="sort"] > summary').click();
    await page.getByRole('button', { name: 'Newest first' }).click();
    await expect(page).toHaveURL(/sort=newest/);
    await expect(page.locator('[data-directory-menu="sort"] > summary')).toContainText('Newest first');
    await page.goto(at('category'));
    await page.locator('[data-directory-menu="sort"] > summary').click();
    await page.getByRole('button', { name: 'By category' }).click();
  });
});

import { expect, test, type Page } from '@playwright/test';
import {
  answers, crushedLines, drawn, drawnWords, enlarge, fixture, inOrder, level, layoutWidth, middle, outOfReach, printedOver, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style, wordsOf,
  type Fixture, type Part,
} from './phone-layout-helpers';

/**
 * The Inbox on a computer (ADR 0078). From 1280px a 408–450px list stands beside
 * the topic that is being read; below that, and without the reading pane, the
 * list has the page to itself. The view and how many topics it holds are the
 * list's name. A topic says when it was last active, why it is here, who opened
 * it and where, and ends with its replies, its star and its menu.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const ALL = '/inbox?scope=for_you&order=active';
/** At 1280px, the queue comes before the global board list. */
const SIDE = 232;
/** Beside the reading pane the list ends here. */
const PANE = 408;
/** Its words start 24px in, and end 16px before the pane. */
const START = 24;
const END = PANE - 16;
/** The middle of the page's line: the header is 56px high, and so is the line. */
const LINE = 56 + 28;
const WINTER = 'Which night suits the most people for the winter walk?';
const DIGEST = 'Moving the weekly digest to Monday mornings';

const TOOLS = {
  view: '.inbox-scope-menu > summary', order: '.inbox-sort-menu > summary', select: '.inbox-select-mode', more: '.inbox-actions > summary', pane: '[data-panel-form="reading"] > button',
};
type Tools = Record<keyof typeof TOOLS, Part | null>;
const tools = async (page: Page) => (await rowsOf(page, '.inbox-toolbar', TOOLS) as Tools[])[0]!;
const shown = (at: Tools) => Object.values(at).filter((part) => part !== null) as Part[];

const ROW = {
  row: '', title: '.thread-title', time: '.row-time', reason: '.chip-reason', state: '.thread-row-chips .chip:not(.chip-reason)', aside: '.thread-meta-aside', who: '.row-who', board: '.thread-meta-board',
  replies: '.row-count', star: '.thread-row-star > button', menu: '.thread-row-menu > summary', more: '.thread-row-menu > summary > .icon', box: '.thread-row-select', dot: '.unread-dot',
  picture: '.monogram, .avatar', excerpt: '.thread-snippet', mark: '.thread-star-mark',
};
type Row = Record<keyof typeof ROW, Part | null>;
/** Who and where fills its line and keeps the end free for what stands there, so it is measured by its words. */
const topics = async (page: Page) => (await rowsOf(page, '[data-inbox-row]', ROW) as Row[]).map((row) => ({ ...row, who: { ...row.who!, right: row.who!.end } })) as Row[];
const titled = (rows: Row[], title: string) => rows.find((row) => row.title!.text === title)!;
/** One title of the fixture is a single word of 90 letters, and takes the lines it needs. */
const plain = (rows: Row[]) => rows.filter(({ title }) => !/^wrapping/.test(title!.text));
/** The middle of a title's first line. */
const first = (title: Part) => title.top + (title.height - (title.lines - 1) * 1.35 * title.size) / 2;

/** How far a part scrolls by itself. */
const inside = (page: Page, selector: string) => page.locator(selector).evaluate((el) => el.scrollHeight - el.clientHeight);
/** Where the page ends, and where the topics do: a scroll bar has its room outside them. */
const pageEnd = (page: Page) => page.locator('.main').evaluate((el) => el.getBoundingClientRect().right);
const listEnd = (page: Page) => page.locator('.inbox-list').evaluate((el) => el.getBoundingClientRect().left + el.clientLeft + el.clientWidth);
const wholePage = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
/** What the reader chooses here is not kept, so one check never changes the next. */
const keepNothing = (page: Page) => page.route('**/settings/member-surfaces', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 204, body: '' }) : route.continue()));

let at: Fixture;
test.beforeAll(() => { at = fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a computer\'s layout');
  await quietPresence(page);
  await signInAs(page, 'perry@retro.test');
});

test.describe('the Inbox\'s line', () => {
  test('has the view for a name, then its order, Select, its actions and the reading pane', async ({ page }) => {
    await page.goto(ALL);
    const on = await tools(page);
    expect(shown(on).map(({ text }) => text)).toEqual(['For You 13', 'Latest activity', 'Select', '', '']);
    for (const part of shown(on)) {
      level(part, LINE, `${part.text || 'a mark'} is on the line`, 1);
      expect(part.height, `${part.text || 'a mark'}: target`).toBeGreaterThanOrEqual(44);
    }
    inOrder(shown(on), 'the line');
    expect([on.view!.size, on.view!.weight, on.order!.size, on.select!.size]).toEqual([18, 700, 14, 14]);
    expect((await wordsOf(page.locator(TOOLS.view))).left, 'the name starts where the topics do').toBeCloseTo(START, 0);
    expect(await style(page.locator(`${TOOLS.view} .inbox-scope-count`), 'color'), 'how many, in the forum\'s blue').toBe('rgb(29, 78, 216)');
    const mark = (await drawn(page, { mark: `${TOOLS.pane} .icon:not(.forum-bar-toggle-off)` })).mark!;
    expect(mark.right, 'the last mark ends where the rows do').toBeCloseTo(END, 0);
    expect(await style(page.locator(TOOLS.pane), 'color'), 'and says the pane is open').toBe('rgb(29, 78, 216)');
    expect([await style(page.locator(TOOLS.pane), 'background-color'), await style(page.locator(TOOLS.pane), 'border-top-width')], 'without a box').toEqual(['rgba(0, 0, 0, 0)', '0px']);
  });

  test('reads out what it only draws', async ({ page }) => {
    await page.goto(ALL);
    await expect(page.getByRole('heading', { level: 1, name: 'Inbox', exact: true })).toHaveCount(1);
    await expect(page.locator('.inbox-title-line [data-inbox-unread-count]')).toHaveText(/^\d+ unread$/);
    await expect(page.locator(TOOLS.view)).toHaveAccessibleName('Show: For You, 13 topics');
    await expect(page.locator(TOOLS.order)).toHaveAccessibleName('Sort: Latest activity');
    await expect(page.getByRole('checkbox', { name: 'Select', exact: true })).not.toBeChecked();
    await expect(page.locator(TOOLS.more)).toHaveAccessibleName('Inbox actions');
    await expect(page.getByRole('button', { name: 'Reading pane', pressed: true })).toBeVisible();
  });

  test('stays where it is when the reading pane goes and comes back', async ({ page }) => {
    await keepNothing(page);
    for (const [width, expectedList] of [[1280, 408], [1440, 450], [1920, 450]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const open = await tools(page), [topic] = await topics(page);
      const { side, list, pane } = await drawn(page, { side: '.board-rail', list: '.inbox-list', pane: '.inbox-reading' });
      expect(Boolean(side), `${width}px: the boards return on wide screens`).toBe(width >= 1440);
      const start = side?.right ?? 0;
      expect([list!.left, list!.width, list!.bottom], `${width}px: the list uses the full remaining height`).toEqual([start, expectedList, 800]);
      expect([pane!.left, pane!.right, pane!.top, pane!.bottom], `${width}px: and the pane beside it, from the header down`).toEqual([list!.right, await pageEnd(page), 56, 800]);

      await page.locator(TOOLS.pane).click();
      await expect(page.locator('.inbox-reading')).toBeHidden();
      const closed = await tools(page), [wide] = await topics(page);
      for (const name of Object.keys(TOOLS) as Array<keyof typeof TOOLS>) {
        expect([closed[name]!.left, closed[name]!.top, closed[name]!.right], `${width}px: ${name} stays under the pointer`).toEqual([open[name]!.left, open[name]!.top, open[name]!.right]);
      }
      expect([wide!.title!.left, wide!.title!.top], `${width}px: so does the first topic`).toEqual([topic!.title!.left, topic!.title!.top]);
      expect(wide!.time!.right, `${width}px: the list has the page, and no line longer than a page's`).toBeCloseTo(Math.min(await listEnd(page) - 24, start + 24 + 1000), 0);

      await page.locator(TOOLS.pane).click();
      await expect(page.locator('.inbox-reading')).toBeVisible();
      await page.mouse.move(SIDE / 2, 700);
      // The pointer has moved, but WebKit may still paint the hover color.
      await expect.poll(() => tools(page), `${width}px: back as it was`).toEqual(open);
    }
  });

  test('holds the longest names on one line, and gives up words of the order first', async ({ page }) => {
    for (const [scope, order, name, says] of [
      ['watching', 'active', 'Watching', 'Activity'], ['needs_answer', 'active', 'Needs Answer', 'Activity'], ['decisions', 'commended', 'Decisions', 'Commended'], ['mine', 'newest', 'Mine', 'Newest first'],
    ]) {
      await page.goto(`/inbox?scope=${scope}&order=${order}`);
      const on = await tools(page), parts = shown(on);
      expect(on.view!.text, scope).toMatch(new RegExp(`^${name} \\d+$`));
      expect(on.order!.text, scope).toBe(says);
      parts.forEach((part) => level(part, LINE, `${scope}: ${part.text || 'a mark'} is on the line`, 1));
      inOrder(parts, scope!);
      expect(on.pane!.right, `${scope}: nothing reaches over the pane`).toBeLessThanOrEqual(PANE);
      const [topic] = await topics(page);
      expect(topic!.row!.top, `${scope}: the topics start right under it`).toBeLessThanOrEqual(56 + 57);
    }
  });

  test('is a page\'s line where the list stands alone', async ({ page }) => {
    for (const [width, gutter] of [[861, 24], [1024, 32], [1279, 32]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const on = await tools(page);
      expect(shown(on).map(({ text }) => text), `${width}px`).toEqual(['For You 13', 'Latest activity', 'Select', '']);
      shown(on).forEach((part) => level(part, LINE, `${width}px: ${part.text || 'a mark'} is on the line`, 1));
      inOrder(shown(on), `${width}px`);
      expect(on.view!.size, `${width}px: the size of every page's name`).toBe(24);
      expect((await wordsOf(page.locator(TOOLS.view))).left, `${width}px`).toBeCloseTo(SIDE + gutter, 0);
      const mark = (await drawn(page, { mark: `${TOOLS.more} .icon` })).mark!, [topic] = await topics(page);
      expect(mark.right, `${width}px: the line ends where the topics do`).toBeCloseTo(await listEnd(page) - gutter, 0);
      expect(topic!.title!.left, `${width}px`).toBeCloseTo(SIDE + gutter, 0);
    }
  });

  test('opens its menus over the page, under their own words', async ({ page }) => {
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      for (const [menu, choice] of [['.inbox-scope-menu', 'Needs Answer'], ['.inbox-sort-menu', 'Newest first'], ['.inbox-actions', 'Mark this page read']]) {
        const control = page.locator(menu!), panel = control.locator(':scope > .inbox-menu-panel');
        await control.locator(':scope > summary').click();
        await expect(panel.getByText(choice!, { exact: true })).toBeVisible();
        await expect.poll(() => outOfReach(panel), { message: `${width}px: ${menu}` }).toEqual([]);
        const { list, under } = await drawn(page, { list: `${menu} > .inbox-menu-panel`, under: `${menu} > summary` });
        expect(Math.min(list!.right, under!.right) - Math.max(list!.left, under!.left), `${width}px: ${menu} opens under its control`).toBeGreaterThan(20);
        expect(list!.right, `${width}px: ${menu}`).toBeLessThanOrEqual(width);
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
      }
    }
    await page.locator(TOOLS.view).click();
    await page.getByRole('link', { name: /^Solved/ }).click();
    await expect(page.locator(TOOLS.view)).toHaveAccessibleName('Show: Solved, 1 topic');
  });
});

test.describe('a topic in the Inbox', () => {
  test('beside the pane has its title and time, why it is here, then who, where and what can be done', async ({ page }) => {
    await page.goto(ALL);
    const all = await topics(page), rows = plain(all);
    expect(rows.length).toBe(12);
    const columns = { replies: new Set<number>(), star: new Set<number>(), menu: new Set<number>() };
    for (const row of rows) {
      const { title, time, reason, state, who, replies, star, menu } = row as Record<keyof Row, Part>, where = title.text.slice(0, 40);
      expect([row.picture, row.excerpt, row.box, row.mark], `${where}: no picture, no excerpt, no checkbox, one star`).toEqual([null, null, null, null]);
      expect([title.size, title.left], where).toEqual([16, expect.closeTo(START, 0)]);
      level(time, first(title), `${where}: the time is on the title's first line`, 3);
      expect(time.right, `${where}: and ends it`).toBeCloseTo(END, 0);
      expect(title.right, `${where}: clear of the title`).toBeLessThanOrEqual(time.left - 4);

      const why = [reason, row.state].filter((part) => part !== null);
      expect(why.length, `${where}: says why it is here`).toBeGreaterThan(0);
      inOrder(why, where);
      for (const part of why) {
        level(part, why[0]!, `${where}: ${part.text}`);
        expect([part.size, part.lines], `${where}: ${part.text}`).toEqual([14, 1]);
        expect(part.top, `${where}: under the title`).toBeGreaterThanOrEqual(title.bottom - 1);
      }
      expect(why[0]!.left, where).toBeCloseTo(START, 0);
      if (state) { expect(state.weight, `${where}: the state stands out`).toBe(600); }

      const last = [who, replies, star, menu];
      inOrder(last, where);
      last.forEach((part) => level(part, last[0]!, `${where}: ${part.text || 'a mark'} is on the last line`));
      expect([who.left, who.lines], where).toEqual([expect.closeTo(START, 0), 1]);
      expect(who.text, where).toMatch(/^Field notes (Wren|Perry)$/);
      expect(who.top, `${where}: under why`).toBeGreaterThanOrEqual(why[0]!.bottom - 3);
      columns.replies.add(Math.round(replies.left)); columns.star.add(Math.round(star.left)); columns.menu.add(Math.round(menu.left));
      expect(row.row!.height, `${where}: ${title.lines} lines of title`).toBeLessThanOrEqual(title.lines === 1 ? 84 : 106);
    }
    expect(Object.values(columns).map(({ size }) => size), 'the replies, the stars and the menus stand in columns').toEqual([1, 1, 1]);
    const dots = await drawn(page, { dots: '[data-inbox-row] .thread-row-menu > summary .icon' });
    expect(dots.dots!.right, 'the last mark ends where the time does').toBeCloseTo(END, 0);
    expect(all.filter(({ row }) => row!.bottom <= 800).length, 'whole topics on a 1280 by 800 screen').toBeGreaterThanOrEqual(6);
    expect(await drawnWords(page.locator('[data-inbox-row]').first().locator('.row-who')), 'where it is follows who opened it').toMatch(/Wren/);
    expect(await smallestText(page, '.inbox-list')).toBeGreaterThanOrEqual(14);
  });

  test('gives a long name and a long count the lines they need', async ({ page }) => {
    await page.goto(ALL);
    const row = (await topics(page)).find(({ title }) => /^wrapping/.test(title!.text))!;
    expect(row.title!.right).toBeLessThanOrEqual(row.time!.left - 4);
    expect(row.replies!.text).toMatch(/^12,?345$/);
    expect(row.who!.lines, 'the name takes a second line, and the board a third').toBe(3);
    const ends = [row.replies!, row.star!, row.menu!];
    inOrder([row.who!, ...ends], 'the last line');
    ends.forEach((part) => level(part, row.who!, `${part.text || 'a mark'} stays beside it`));
    expect(row.menu!.bottom).toBeLessThanOrEqual(row.row!.bottom);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(await inside(page, '.inbox-list')).toBeGreaterThan(0);
    expect(await page.locator('.inbox-list').evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing past the list').toBeLessThanOrEqual(0);
  });

  test('takes two lines where the list stands alone, as on Discussions', async ({ page }) => {
    await keepNothing(page);
    for (const [width, gutter] of [[861, 24], [1024, 32], [1279, 32], [1440, 24]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      if (width === 1440) {
        await page.locator(TOOLS.pane).click();
        await expect(page.locator('.inbox-reading')).toBeHidden();
        // The count moves from the third line to the title as the pane closes.
        await expect(page.locator('[data-inbox-row] .row-count').first()).toHaveCSS('order', '1');
      }
      const all = await topics(page), rows = plain(all), ends = new Set<number>();
      for (const row of rows) {
        const { title, time, replies, reason, who, star, menu } = row as Record<keyof Row, Part>, where = `${width}px: ${title.text.slice(0, 40)}`;
        expect(row.row!.height, `${where}: two lines`).toBeLessThanOrEqual(65);
        expect([row.picture, row.excerpt, row.box, row.mark], where).toEqual([null, null, null, null]);
        expect([title.lines, title.left], where).toEqual([1, expect.closeTo(SIDE + gutter, 0)]);
        inOrder([title, replies, time], where);
        [replies, time].forEach((part) => level(part, first(title), `${where}: ${part.text} is on the title's line`, 3));
        const facts = [reason, row.state, who, star, menu].filter((part) => part !== null);
        inOrder(facts, where);
        facts.forEach((part) => level(part, facts[0]!, `${where}: ${part.text || 'a mark'} is on the second line`));
        expect(facts[0]!.left, where).toBeCloseTo(SIDE + gutter, 0);
        ends.add(Math.round(time.right)); ends.add(Math.round(row.more!.right));
      }
      expect(ends.size, `${width}px: the times and the menus end in one column`).toBe(1);
      expect(all.filter(({ row }) => row!.bottom <= 800).length, `${width}px: whole topics on the first screen`).toBeGreaterThanOrEqual(9);
      expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('is one big target, with its star and its menu on top', async ({ page }) => {
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const row = page.locator('[data-inbox-row]').filter({ has: page.getByRole('link', { name: DIGEST, exact: true }) });
      const star = row.getByRole('button', { name: /^Star /, pressed: true }), menu = row.getByLabel(/^More actions for/);
      const box = (await row.boundingBox())!;
      expect(box.x, `${width}px: the whole queue is clickable`).toBe(width === 1280 ? 0 : SIDE);
      expect(box.x + box.width, `${width}px: and ends at the list's end`).toBeCloseTo(await listEnd(page), 0);
      await row.hover({ position: { x: 8, y: 8 } });
      await expect(row, `${width}px`).toHaveCSS('background-color', 'rgb(238, 242, 246)');
      for (const [name, control] of [['the star', star], ['the menu', menu]] as const) {
        const free = await answers(control);
        expect([free.width, free.height], `${width}px: ${name}`).toEqual([28, 32]);
      }
      await star.click();
      await expect(row.getByRole('button', { name: /^Star /, pressed: false })).toBeVisible();
      await row.getByRole('button', { name: /^Star / }).click();
      await expect(star).toBeVisible();
      await menu.click();
      await expect(row.getByRole('button', { name: 'Mark unread' })).toBeVisible();
      await expect(row.locator('.thread-row-menu-star'), 'its star stands in the row').toBeHidden();
      await expect.poll(() => outOfReach(row.locator('.thread-row-menu-panel')), { message: `${width}px` }).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-inbox-preview]'), `${width}px: neither opened the topic`).toHaveCount(0);
      await row.click({ position: { x: 8, y: box.height - 8 } });
      await expect(page.locator('[data-inbox-preview]'), `${width}px: the row's corner opens it`).toBeVisible();
    }
  });

  test('says the rest of its dot, its replies and its time when you point at them, and opens from there too', async ({ page }) => {
    await page.goto('/inbox?scope=unread&order=active');
    const row = page.locator('[data-inbox-row]', { has: page.locator('.row-count') }).first();
    expect(await row.locator(':is(.unread-dot, .row-count, .row-time)[title]').evaluateAll((all) => all.map((el) => {
      const box = el.getBoundingClientRect(), found = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      return found?.closest('[title]')?.getAttribute('title');
    }))).toEqual(['Unread', expect.stringMatching(/^\d+ repl(y|ies)$/), expect.stringMatching(/^[A-Z][a-z]{2} \d+, \d{4} at \d\d:\d\d UTC$/)]);
    const title = await row.locator('.thread-title').innerText();
    await row.locator('.row-time').click();
    await expect(page.locator('[data-inbox-preview]').getByRole('heading', { name: title, exact: true })).toBeVisible();
    const tab = page.context().waitForEvent('page');
    await row.locator('.row-count').click({ modifiers: ['ControlOrMeta'] });
    await expect(await tab, 'in a tab of its own too, as its title does').toHaveURL(/\/t\/\d+-/);
  });

  test('says who has it, until when it sleeps and how it was commended on its second line', async ({ page }) => {
    await page.goto('/inbox?scope=snoozed&order=commended');
    const [row] = await topics(page);
    expect(row!.aside!.text).toMatch(/^assigned to @/);
    inOrder([row!.who!, row!.replies!, row!.star!, row!.menu!], 'the last line');
    expect(row!.aside!.left).toBeGreaterThanOrEqual(START - 1);
    expect(row!.who!.top, 'under what else it says').toBeGreaterThanOrEqual(row!.aside!.bottom - 3);
    expect(row!.menu!.bottom).toBeLessThanOrEqual(row!.row!.bottom + 1);
  });
});

test.describe('choosing topics', () => {
  test('waits for Select, then stands in front of every title', async ({ page }) => {
    for (const [width, start] of [[1280, START], [1024, SIDE + 32]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const boxes = page.locator('[data-inbox-select]'), select = page.getByRole('checkbox', { name: 'Select', exact: true });
      await expect(boxes.first(), `${width}px`).toBeHidden();
      await expect(page.getByText('Select all on this page'), `${width}px`).toBeHidden();
      const end = (await topics(page))[0]!.time!.right;
      await select.check();
      await expect(boxes.first(), `${width}px`).toBeVisible();
      await expect(page.getByText('Select all on this page'), `${width}px`).toBeVisible();
      for (const row of plain(await topics(page))) {
        const where = `${width}px: ${row.title!.text.slice(0, 40)}`;
        expect([row.box!.width, row.box!.height], `${where}: target`).toEqual([44, 44]);
        level(row.box!, first(row.title!), `${where}: level with the title's first line`, 2);
        expect(row.title!.left, `${where}: the title makes room`).toBeCloseTo(start + 32, 0);
        expect(row.time!.right, `${where}: the time stays`).toBeCloseTo(end, 0);
      }
      const { every, one } = await drawn(page, { every: '[data-inbox-select-all]', one: '[data-inbox-select]' });
      expect([every!.left, every!.width], `${width}px: the boxes stand in one column`).toEqual([one!.left, one!.width]);
      expect(one!.left, `${width}px: which starts where the titles did`).toBeCloseTo(start, 0);

      await boxes.nth(1).check();
      const bar = page.locator('[data-inbox-sweep]');
      await expect(bar).toContainText('1 selected');
      await expect(bar, `${width}px: on the selected rows' blue`).toHaveCSS('background-color', 'rgb(232, 239, 255)');
      await expect(page.locator('[data-inbox-row]').nth(1), `${width}px`).toHaveCSS('background-color', 'rgb(232, 239, 255)');
      expect(await style(bar, 'border-top-color'), `${width}px: without the green edge`).toMatch(/^rgba\(0, 0, 0, 0\)$|^rgb\(203, 213, 225\)$/);
      const { box: whole } = await drawn(page, { box: '[data-inbox-sweep]' });
      expect(whole!.right, `${width}px: the bar ends inside the list`).toBeLessThanOrEqual(width === 1280 ? PANE : width);
      await page.getByRole('button', { name: 'Clear selection' }).click();
      await expect(bar).toBeHidden();
      await boxes.nth(2).check();
      await select.uncheck();
      await expect(boxes.first(), `${width}px`).toBeHidden();
      await expect(page.locator('[data-inbox-select]:checked'), `${width}px: nothing stays chosen out of sight`).toHaveCount(0);
      await expect(bar).toBeHidden();
    }
  });
});

test.describe('the reading pane', () => {
  test('says what it is for while it is empty', async ({ page }) => {
    await page.goto(ALL);
    const { mark, name, words, pane } = await drawn(page, { mark: '.inbox-reading .inbox-empty-star', name: '.inbox-reading .inbox-empty-title', words: '[data-inbox-preview-prompt]', pane: '.inbox-reading' });
    await expect(page.locator('.inbox-reading .inbox-empty-title')).toHaveText('Choose a topic');
    await expect(page.locator('[data-inbox-preview-prompt]')).toHaveText('It opens here, and your place in the list is kept.');
    expect([mark!.width, await style(page.locator('.inbox-reading .inbox-empty-title'), 'font-size'), await style(page.locator('[data-inbox-preview-prompt]'), 'font-size')]).toEqual([28, '17px', '15px']);
    for (const part of [mark!, name!, words!]) { expect(Math.abs((part.left + part.right) / 2 - (pane!.left + pane!.right) / 2), 'in the middle').toBeLessThanOrEqual(9); }
    expect(Math.abs((mark!.top + words!.bottom) / 2 - middle(pane!)), 'of the pane').toBeLessThanOrEqual(24);
    expect([await style(page.locator('.inbox-reading'), 'border-left-width'), await style(page.locator('.inbox-list'), 'border-right-width')], 'one rule parts it from the list').toEqual(['1px', '0px']);
    expect(await style(page.locator('.inbox-reading'), 'background-color'), 'on the page\'s own ground').toBe(await style(page.locator('.inbox-list'), 'background-color'));
  });

  test('opens a topic beside the list, on the list\'s own line', async ({ page }) => {
    for (const width of [1280, 1920]) {
      const column = 780 + 64;
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const before = await tools(page);
      await page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title').click();
      await expect(page.locator('.inbox-preview')).toBeVisible();
      expect(await tools(page), `${width}px: the list keeps its line`).toEqual(before);
      const [on] = await rowsOf(page, '.inbox-preview', {
        board: '.inbox-preview-kicker a', time: '.inbox-preview-kicker time', open: '.inbox-preview-open', title: 'h2', author: '.inbox-preview-author', replies: '.inbox-preview-count', words: '.inbox-preview-lede',
      });
      const { left, right } = await page.locator('.inbox-reading').evaluate((el) => ({ left: el.getBoundingClientRect().left + el.clientLeft, right: el.getBoundingClientRect().left + el.clientLeft + el.clientWidth }));
      const from = Math.max(left + 32, (left + right - column) / 2 + 32), to = left + right - from;
      for (const part of [on!.board!, on!.time!, on!.open!]) { level(part, LINE, `${width}px: ${part.text} is on the list's line`, 2); }
      inOrder([on!.board!, on!.time!, on!.open!], `${width}px`);
      expect([on!.board!.text, on!.open!.text]).toEqual(['Field notes', 'Open full topic']);
      expect(on!.board!.left, `${width}px: 32px in`).toBeCloseTo(from, -0.3);
      expect(on!.open!.right, `${width}px`).toBeCloseTo(to, -0.3);
      expect([on!.title!.size, on!.title!.weight, on!.title!.left], `${width}px`).toEqual([24, 700, expect.closeTo(from, -0.3)]);
      expect(on!.title!.top, `${width}px: right under the line`).toBeLessThanOrEqual(56 + 56 + 8);
      expect(on!.words!.top, `${width}px: the first words`).toBeLessThanOrEqual(230);
      expect(on!.words!.right - on!.words!.left, `${width}px: no longer lines than a topic's page has`).toBeLessThanOrEqual(780);
      await expect(page.locator('[data-inbox-row].is-active'), `${width}px: its row is marked`).toHaveCSS('background-color', 'rgb(232, 239, 255)');
      expect(await wholePage(page), `${width}px: the pane scrolls it`).toBeLessThanOrEqual(0);
    }
  });

  test('takes the list\'s place where there is no room beside it, and gives it back', async ({ page }) => {
    for (const width of [861, 1024, 1279]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      await page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title').click();
      await expect(page.locator('.inbox-preview')).toBeVisible();
      const { list, line, way, title } = await drawn(page, { list: '.inbox-list', line: '.forum-subheader', way: '[data-inbox-back]', title: '.inbox-preview-header h2' });
      expect([list, line], `${width}px: the list and its tools leave together`).toEqual([undefined, undefined]);
      await expect(page.getByRole('heading', { level: 1, name: 'Inbox', exact: true }), `${width}px: the page keeps its name for a screen reader`).toHaveCount(1);
      expect(way!.top, `${width}px: the way back stands right under the header`).toBeCloseTo(56, 0);
      expect(way!.height, `${width}px`).toBeGreaterThanOrEqual(44);
      expect(title!.top, `${width}px: then the topic`).toBeLessThanOrEqual(56 + 56 + 48);
      expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'Back to topics' }).click();
      await expect(page.locator('.inbox-list'), `${width}px`).toBeVisible();
      await expect(page.locator('.forum-subheader'), `${width}px`).toBeVisible();
      await expect(page.getByRole('link', { name: DIGEST, exact: true }), `${width}px`).toBeFocused();
    }
  });
});

test.describe('a message in the Inbox', () => {
  test('is as wide as the topics under it', async ({ page }) => {
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      await page.route('**/inbox/preview/**', (route) => route.abort());
      await page.locator('.thread-row-inbox .thread-title').filter({ hasText: DIGEST }).click();
      await expect(page.getByRole('button', { name: 'Try again' }), `${width}px`).toBeVisible();
      const { said } = await drawn(page, { said: '.inbox-feedback' });
      const row = titled(await topics(page), DIGEST);
      expect([said!.left, said!.right], `${width}px`).toEqual([row.title!.left, row.time!.right]);
      expect(said!.top, `${width}px: under the page's line`).toBeGreaterThanOrEqual(LINE + 28);
      await page.unroute('**/inbox/preview/**');
    }
    // One button is the way on; the others are ways round it.
    expect(await style(page.locator('[data-inbox-retry]'), 'background-color')).not.toBe(await style(page.locator('[data-inbox-full-topic]'), 'background-color'));
  });
});

test.describe('the Inbox fits', () => {
  test('a wrapped toolbar keeps Select and Inbox actions above the first topic at double text size', async ({ page }) => {
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 320 });
      await page.goto('/inbox?scope=needs_answer&order=commended');
      await enlarge(page);
      const select = page.locator(TOOLS.select);
      await expect(page.locator('[data-inbox-row]').first()).toBeVisible();
      await expect.poll(async () => {
        const { list, toolbar } = await drawn(page, { list: '.inbox-list', toolbar: '.inbox-toolbar' });
        return list!.top - toolbar!.bottom;
      }, { message: `${width}px: the list clears the whole toolbar` }).toBeGreaterThanOrEqual(-1);
      // Click the labels where they are drawn. The first topic used to take these clicks.
      await select.click();
      await expect(page.locator('[data-inbox-select-mode]')).toBeChecked();
      await expect(page.locator('[data-inbox-select]').first()).toBeVisible();
      await page.locator(TOOLS.more).click();
      await expect(page.getByRole('button', { name: 'Mark this page read' })).toBeVisible();
      await expect(page.locator('[data-inbox-preview]')).toHaveCount(0);
    }
  });

  test('doubled text keeps one full reading column even beyond the shell width', async ({ page }) => {
    for (const width of [861, 1024, 1280, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1080 });
      await page.goto(ALL);
      await enlarge(page);
      await expect(page.locator('[data-nav-toggle]')).toBeVisible();
      await expect(page.locator('.board-rail')).toBeHidden();
      const link = page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title');
      await link.press('Enter');
      await expect(page.locator('.inbox-preview')).toBeVisible();
      await expect(page.locator('.inbox-list')).toBeHidden();
      const { reading, words, open, reply, heading, author } = await drawn(page, {
        reading: '.inbox-reading', words: '.inbox-preview-lede', open: '.inbox-preview-open',
        reply: '.inbox-reading [data-reply-stage]', heading: '.inbox-preview-header h2', author: '.inbox-preview-author',
      });
      expect(reading!.width, `${width}px: a single pane`).toBeGreaterThanOrEqual(840);
      expect(reply!.width, `${width}px: the bounded reply`).toBeCloseTo(780, 0);
      expect(words!.width, `${width}px: room after the avatar`).toBeGreaterThanOrEqual(700);
      expect(words!.left, `${width}px: directly below the author`).toBeCloseTo(author!.left, 0);
      expect(heading!.height, 'two lines at 48px on 1.25').toBeLessThanOrEqual(121);
      expect(open!.right).toBeLessThanOrEqual(reading!.right);
      expect(await page.locator('.inbox-reading').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await splitWords(page, '.inbox-preview-kicker')).toEqual([]);
      expect(await printedOver(page, '.inbox-preview-header')).toEqual([]);
      await page.locator('[data-inbox-back]').press('Enter');
      await expect(link).toBeFocused();
    }
  });

  test('folds the board rail before the queue and restores both without saving a layout change', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(ALL);
    const writes: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/settings/member-surfaces')) { writes.push(request.url()); }
    });
    await page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title').click();
    await expect(page.locator('.inbox-preview')).toBeVisible();
    // A browser can reserve a scrollbar on the page. Measure the two sides
    // of the 59rem workspace boundary instead of assuming a scrollbar width.
    const gutter = await page.locator('.app-shell').evaluate(shell => innerWidth - shell.clientWidth);
    const split = 59 * 24 + gutter;
    const rail = 88 * 16 + gutter;
    for (const [size, width, boards, list] of [
      [16, 1279, true, false], [16, 1280, false, true], [16, 1281, false, true],
      [16, rail - 1, false, true], [16, rail, true, true], [16, rail + 1, true, true],
      [18, 1440, false, true], [20, 1280, false, true],
      [21, 1279, true, false], [21, 1280, false, true],
      [22, 1279, false, false], [22, 1280, false, false], [22, 59 * 22 + gutter, false, true],
      // Enlarged text used to restore the rail for only 22px on a laptop
      // with a 10px scrollbar, without enough room to split the reader.
      [24, 52 * 24 + gutter - 1, false, false], [24, 52 * 24 + gutter, false, false],
      [24, 1279, false, false], [24, 1280, false, false], [24, 1281, false, false],
      [24, split - 1, false, false], [24, split, false, true], [24, 1440, false, true],
      [32, 1920, false, false], [16, 1920, true, true],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(px => { document.documentElement.style.fontSize = px + 'px'; }, size);
      const where = `${width}px at ${size}px`;
      await expect(page.locator('.board-rail'), where).toBeVisible({ visible: boards });
      await expect(page.locator('[data-inbox-list]'), where).toBeVisible({ visible: list });
      await expect(page.locator(TOOLS.pane), where).toBeVisible({ visible: list });
      await expect(page.locator('[data-inbox-back]'), where).toBeVisible({ visible: !list });
      const { reply, words, author } = await drawn(page, {
        reply: '.inbox-reading [data-reply-stage]', words: '.inbox-preview-lede', author: '.inbox-preview-author',
      });
      expect(words!.left, where + ': author and opening paragraph align').toBeCloseTo(author!.left, 0);
      expect(reply!.width, where).toBeGreaterThanOrEqual(Math.min(30 * size, 780));
      if (size === 16) {
        expect(reply!.width, where).toBeGreaterThanOrEqual(width < rail ? 780 : 650);
        expect(words!.width, where).toBeGreaterThanOrEqual(595);
      }
      expect(words!.width, where).toBeGreaterThanOrEqual(Math.min(27 * size, 700));
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    expect(writes).toEqual([]);
  });

  test('a late stylesheet still places the Inbox queue before the first loaded frame', async ({ page }) => {
    // WebKit can execute deferred scripts before applying the stylesheets.
    // Reproduce that order and sample at load, before ResizeObserver can
    // repair a shift from a permanent rail to a drawer a frame later.
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'));
        for (const link of links) link.media = 'print';
        document.addEventListener('DOMContentLoaded', () => {
          for (const link of links) link.media = 'all';
          window.addEventListener('load', () => {
            const queue = document.querySelector<HTMLElement>('.inbox-list');
            if (!queue) return;
            queue.dataset.leftOnLoad = String(queue.getBoundingClientRect().left);
          });
        });
      });
    });
    await page.goto(ALL);
    await expect(page.locator('.inbox-list')).toHaveAttribute('data-left-on-load', '0');
    await expect(page.locator('[data-nav-toggle]')).toBeVisible();
    await expect(page.locator('.board-rail')).toBeHidden();
  });

  test('a laptop keeps the queue and the saved board rail preference across both sides of the split', async ({ page }) => {
    await keepNothing(page);
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(ALL);
    const rail = page.locator('.board-rail'), button = page.locator('[data-panel-form="rail"] button');
    const menu = page.locator('[data-nav-toggle]'), list = page.locator('[data-inbox-list]');
    for (const open of [true, false]) {
      await expect(rail).toBeVisible({ visible: open });
      await button.focus();
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(menu).toBeFocused();
      await expect(rail).toBeHidden();
      await expect(list).toBeVisible();
      await page.keyboard.press('Control+b');
      await expect(rail).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(rail).toBeHidden();
      await expect(menu).toBeFocused();
      await page.setViewportSize({ width: 1440, height: 800 });
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute('aria-pressed', String(open));
      await expect(rail).toBeVisible({ visible: open });
      await button.click();
    }
  });

  test('keeps keyboard focus in reach when an open preview replaces the list', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ALL);
    const link = page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title');
    await link.press('Enter');
    await expect(page.locator('.inbox-preview')).toBeVisible();
    await link.focus();
    await enlarge(page);
    const back = page.locator('[data-inbox-back]');
    await expect(back).toBeFocused();
    await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
    await expect(link).toBeFocused();
    await expect(page.locator('.inbox-preview')).toBeVisible();
  });

  test('one screen, where the list and the topic scroll by themselves', async ({ page }) => {
    for (const [width, height] of [[861, 700], [1024, 768], [1279, 720], [1280, 720], [1440, 900], [1920, 720]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(ALL);
      expect(await wholePage(page), `${width}x${height}: one screen tall`).toBeLessThanOrEqual(0);
      expect(await sideways(page), `${width}x${height}`).toBeLessThanOrEqual(0);
      expect(await inside(page, '.inbox-list'), `${width}x${height}: the list scrolls`).toBeGreaterThan(0);
      expect((await drawn(page, { list: '.inbox-list' })).list!.bottom, `${width}x${height}: down to the foot of the screen`).toBeCloseTo(height, 0);
    }
  });

  test('a short window, a wide text and a finger', async ({ page }) => {
    for (const [width, height, large] of [[1280, 480, false], [1280, 320, false], [861, 700, true], [1280, 800, true], [1920, 1000, true]] as const) {
      const where = `${width}x${height}${large ? ', text twice its size' : ''}`;
      await page.setViewportSize({ width, height });
      await page.goto(ALL);
      if (large) { await enlarge(page); }
      // The header measures itself again a frame after its words grow.
      await expect.poll(() => sideways(page), { message: where }).toBeLessThanOrEqual(0);
      expect((await drawn(page, { list: '.inbox-list' })).list!.height, `${where}: the list keeps room for a topic`).toBeGreaterThanOrEqual(large ? 250 : 128);
      expect([await crushedLines(page, '.main'), await splitWords(page, '.main'), await printedOver(page, '.main')], where).toEqual([[], [], []]);
      const parts = shown(await tools(page));
      for (const [i, part] of parts.entries()) {
        expect(part.right, `${where}: ${part.text || 'a mark'} is on the page`).toBeLessThanOrEqual(width);
        for (const other of parts.slice(i + 1)) {
          expect(Math.min(part.right, other.right) - Math.max(part.left, other.left) > 1 && Math.min(part.bottom, other.bottom) - Math.max(part.top, other.top) > 1, `${where}: "${part.text}" stands clear of "${other.text}"`).toBe(false);
        }
      }
    }
  });

  test('forced colors: what is on, open or new can still be told', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto(ALL);
    await page.locator('[data-inbox-row]').filter({ hasText: DIGEST }).locator('.thread-title').click();
    await expect(page.locator('.inbox-preview')).toBeVisible();
    expect(await style(page.locator('[data-inbox-row].is-active'), 'outline-style'), 'the row that is open').toBe('solid');
    expect(await style(page.locator(TOOLS.pane), 'outline-style'), 'the pane that is open').toBe('solid');
    expect(parseFloat(await style(page.locator('[data-inbox-row] .unread-dot').first(), 'border-top-width')), 'a new topic\'s dot').toBeGreaterThan(0);
    await page.getByRole('checkbox', { name: 'Select', exact: true }).check();
    await expect.poll(() => page.locator('.inbox-select-mode').evaluate((el) => getComputedStyle(el, '::before').backgroundColor), 'Select while it is on').not.toBe('rgba(0, 0, 0, 0)');
  });
});

test('the Inbox keeps touch targets with a mouse as the primary pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(ALL);
  // Playwright's hasTouch changes the primary pointer too. Simulate a second
  // pointer by matching only the any-pointer: coarse queries on this desktop.
  await page.evaluate(() => {
    const matchTouch = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule && rule.conditionText.includes('any-pointer')) {
          rule.media.mediaText = rule.conditionText.replace(/any-pointer:\s*coarse/g, 'pointer: fine');
        }
        if (rule instanceof CSSGroupingRule) { matchTouch(rule.cssRules); }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) { matchTouch(sheet.cssRules); }
  });
  const row = page.locator('[data-inbox-row]').filter({ hasText: WINTER });
  for (const control of [page.locator(TOOLS.more), page.locator(TOOLS.pane), row.locator(ROW.star), row.locator(ROW.menu)]) {
    const free = await answers(control);
    expect(Math.min(free.width, free.height)).toBeGreaterThanOrEqual(43);
  }
});

test.describe('by touch on a wide screen', () => {
  test.use({ hasTouch: true });
  test('every control of the Inbox is 44px each way', async ({ page }) => {
    for (const width of [1024, 1366]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(ALL);
      for (const [name, selector] of Object.entries(TOOLS)) {
        if (name === 'pane' && width < 1280) { continue; }
        const free = await answers(page.locator(selector));
        expect(Math.min(free.width, free.height), `${width}px: ${name}`).toBeGreaterThanOrEqual(43);
      }
      const on = shown(await tools(page));
      on.forEach((part) => level(part, LINE, `${width}px: ${part.text || 'a mark'} is on the line`, 1));
      inOrder(on, `${width}px`);
      const row = page.locator('[data-inbox-row]').filter({ hasText: WINTER });
      for (const [name, control] of [['the star', row.getByRole('button', { name: /^Star / })], ['the menu', row.getByLabel(/^More actions for/)]] as const) {
        const free = await answers(control);
        expect(Math.min(free.width, free.height), `${width}px: ${name}`).toBeGreaterThanOrEqual(43);
      }
      for (const { title, row: whole, menu } of plain(await topics(page))) {
        expect(whole!.height, `${width}px: ${title!.text.slice(0, 40)} is no taller for it`).toBeLessThanOrEqual(width < 1280 ? 65 : title!.lines === 1 ? 84 : 106);
        expect(menu!.right, `${width}px`).toBeLessThanOrEqual(whole!.right + 1);
      }
    }
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('the Inbox has the same list, its menus open in place, and its pane says how to read', async ({ page }) => {
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(ALL);
      const parts = await tools(page);
      shown(parts).forEach((part) => level(part, LINE, `${width}px: ${part.text || 'a mark'} is on the line`, 1));
      expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
      expect((await drawn(page, { list: '.inbox-list' })).list!.bottom, `${width}px: one screen tall`).toBeCloseTo(800, 0);
      const row = page.locator('[data-inbox-row]').filter({ hasText: WINTER });
      const before = titled(await topics(page), WINTER);
      await row.locator('.thread-row-menu > summary').click();
      await expect(row.getByRole('button', { name: 'Til tomorrow' }), `${width}px`).toBeVisible();
      const open = titled(await topics(page), WINTER), { menu } = await drawn(page, { menu: '.thread-row-menu[open] .thread-row-menu-panel' });
      expect([open.star!.left, open.star!.top, open.menu!.left, open.menu!.top], `${width}px: the star and the menu's button stay where they were`)
        .toEqual([before.star!.left, before.star!.top, before.menu!.left, before.menu!.top]);
      expect([menu!.left, menu!.right], `${width}px: the choices are as wide as the topic's words`).toEqual([before.title!.left, before.time!.right]);
      expect(menu!.top, `${width}px: and stand under them`).toBeGreaterThanOrEqual(before.who!.bottom);
      expect(menu!.bottom, `${width}px: inside the topic`).toBeLessThanOrEqual(open.row!.bottom);
      await row.locator('.thread-row-menu > summary').click();
      for (const [control, choice] of [['.inbox-scope-menu', 'Needs Answer'], ['.inbox-sort-menu', 'Newest first'], ['.inbox-actions', 'Mark this page read']]) {
        await page.locator(`${control} > summary`).click();
        await expect(page.locator(`${control} > .inbox-menu-panel`).getByText(choice!, { exact: true }), `${width}px`).toBeVisible();
        const { list, under } = await drawn(page, { list: `${control} > .inbox-menu-panel`, under: `${control} > summary` });
        expect(Math.min(list!.right, under!.right) - Math.max(list!.left, under!.left), `${width}px: ${control} opens under its control`).toBeGreaterThan(20);
        expect([list!.left >= SIDE, list!.right <= (width === 1280 ? SIDE + PANE : await layoutWidth(page)), list!.top >= under!.bottom], `${width}px: ${control} stays on the page`).toEqual([true, true, true]);
        await page.locator(`${control} > summary`).click();
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(ALL);
    await expect(page.locator('[data-inbox-preview-prompt]')).toHaveText('Open a topic to read the full discussion.');
    await page.getByRole('checkbox', { name: 'Select', exact: true }).check();
    await expect(page.locator('[data-inbox-select]').first()).toBeVisible();
    expect(at.board).toBe('/c/phone-rows');
  });
});

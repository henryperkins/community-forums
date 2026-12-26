import { expect, test, type Locator, type Page } from '@playwright/test';
import { openNewMessage } from './create-menu-helpers';
import {
  answers, conversationSideways, crushedLines, drawn, drawnWords, enlarge, fixture, forgetDrafts, inOrder, level, middle, outOfReach, printedOver, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style, wholeMessages, wordsOf, writerButtons,
  type Fixture, type Part,
} from './phone-layout-helpers';
import { setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * Messages on a computer (ADR 0078). From 901px a 336px list of conversations
 * stands beside the one that is open; a narrower window has room for one of
 * them. Each starts with one 56px line: the list's says which conversations it
 * holds, the conversation's who it is with. What others write starts beside
 * their picture, your own words stand in a tinted bubble at the other side, and
 * the box for the next ones rests on one line.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

/** The side list ends here, and the list of conversations starts. */
const SIDE = 232;
/** The list ends here, and the conversation starts. */
const PANE = SIDE + 336;
/** The words of a conversation in the list start 24px in, and end 20px before the open one. */
const START = SIDE + 24;
const END = PANE - 20;
/** The middle of both lines: the header is 56px high, and so are they. */
const LINE = 56 + 28;
const BLUE = 'rgb(29, 78, 216)';
const TINT = 'rgb(232, 239, 255)';
const NONE = 'rgba(0, 0, 0, 0)';
/** Windows' Segoe UI rounds a one-pixel inset to 1.03125px. */
const FONT_ROUNDING = 1.5;

const TOOLS = {
  all: '.dm-listpane-filters .pill:nth-child(1)', unread: '.dm-listpane-filters .pill:nth-child(2)', search: '.dm-search-menu > summary', write: '[data-new-message]',
};
type Tools = Record<keyof typeof TOOLS, Part | null>;
const tools = async (page: Page) => (await rowsOf(page, '.dm-listpane-head', TOOLS) as Tools[])[0]!;

const ROW = { row: '.dm-row', picture: '.monogram', name: '.dm-other', time: '.dm-time', words: '.dm-preview', dot: '.dm-unread-dot' };
type Row = Record<keyof typeof ROW, Part | null>;
const conversations = (page: Page) => rowsOf(page, '.dm-list > li:not(.is-filtered)', ROW) as Promise<Row[]>;

const HEAD = {
  line: '', back: '.dm-back', picture: '.dm-thread-id > .monogram', name: '.dm-thread-title', lock: '.dm-thread-eyebrow > .icon', facts: '.dm-thread-sub',
  details: '[data-rail-toggle]', more: '.dm-menu > summary', last: '.dm-menu > summary > .icon',
};
type Head = Record<keyof typeof HEAD, Part | null>;
const head = async (page: Page) => (await rowsOf(page, '.dm-thread-head', HEAD) as Head[])[0]!;

const RUN = { run: '', picture: '.monogram', author: '.dm-name', time: '.dm-gtime', words: '.dm-body' };
type Run = Record<keyof typeof RUN, Part | null>;
const theirs = (page: Page) => rowsOf(page, '.dm-group:not(.mine)', RUN) as Promise<Run[]>;
const mine = (page: Page) => rowsOf(page, '.dm-group.mine', RUN) as Promise<Run[]>;

/** What the line, the words and the box share: 24px from the list to 16px before the scroll bar, or 780px in the middle of a wide window. */
const column = (page: Page) => page.locator('.dm-threadpane').evaluate((pane) => {
  const left = pane.getBoundingClientRect().left + pane.clientLeft, side = (pane.clientWidth - 780) / 2, words = pane.querySelector<HTMLElement>('.dm-scroll')!;
  return { left: left + Math.max(24, side), right: left + pane.clientWidth - Math.max(16, side) - (words.offsetWidth - words.clientWidth) };
});
const pageEnd = (page: Page) => page.locator('.main').evaluate((el) => el.getBoundingClientRect().right);
const wholePage = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
/** How much of a control its line shows: nothing until the message is pointed at. */
const opacity = async (part: Locator) => Number(await style(part, 'opacity'));

let at: Fixture;
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a computer\'s layout');
  await quietPresence(page);
  await signInAs(page, 'perry@retro.test');
});

test.describe('the conversations', () => {
  test.beforeAll(({}, info) => { if (info.project.name === 'desktop') { at = fixture('setup'); } });
  test.afterAll(({}, info) => { if (info.project.name === 'desktop') { fixture('cleanup'); } });

  test('stand beside the one that is open, under a line of their own', async ({ page }) => {
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/messages');
      const where = `${width}px`, on = await tools(page), rows = await conversations(page);
      const { side, line, list, pane } = await drawn(page, { side: '.board-rail', line: '.main > .forum-subheader', list: '.dm-listpane', pane: '.dm-threadpane' });
      const from = side!.right - SIDE;
      expect([line!.left, line!.top, line!.width, line!.height], `${where}: the line is as wide as the list`).toEqual([side!.right, 56, 336, 56]);
      expect([list!.left, list!.right, list!.top, list!.bottom], `${where}: the list takes the rest of its height`).toEqual([side!.right, PANE + from, 112, 800]);
      expect([pane!.left, pane!.right, pane!.top, pane!.bottom], `${where}: a conversation has the whole of it`).toEqual([PANE + from, await pageEnd(page), 56, 800]);
      expect(await style(page.locator('.dm-listpane'), 'background-color'), `${where}: on the page's own ground`).toBe(await style(page.locator('body'), 'background-color'));

      expect(Object.values(on).map((part) => part?.text), where).toEqual(['All', 'Unread2', '', '']);
      for (const part of Object.values(on) as Part[]) {
        level(part, LINE, `${where}: ${part.text || 'a mark'} is on the line`, 1);
        expect(part.height, `${where}: ${part.text || 'a mark'}: target`).toBeGreaterThanOrEqual(44);
      }
      inOrder(Object.values(on) as Part[], where);
      expect(Math.abs((await wordsOf(page.locator(TOOLS.all))).left - START - from), `${where}: the first word starts where the conversations do`).toBeLessThanOrEqual(FONT_ROUNDING);
      expect(await style(page.locator('.dm-filter-n'), 'color'), `${where}: how many, in the forum's blue`).toBe(BLUE);
      const { mark } = await drawn(page, { mark: `.dm-listpane-head ${TOOLS.write} > .icon` });
      expect(mark!.right, `${where}: the last mark ends where their times do`).toBeCloseTo(rows[0]!.time!.right, 0);

      await page.goto(at.long);
      expect(await tools(page), `${where}: and nothing moves when one is opened`).toEqual(on);
      expect((await conversations(page)).map(({ row, name, time }) => [row!.left, row!.top, row!.right, name!.left, time!.right])).toEqual(rows.map(({ row, name, time }) => [row!.left, row!.top, row!.right, name!.left, time!.right]));
      expect(await wholePage(page), `${where}: the page is one screen`).toBe(0);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
  });

  test('say who, when and what on two lines, 62px high', async ({ page }) => {
    await page.goto('/messages');
    const rows = await conversations(page);
    expect(rows.map(({ name }) => name!.text)).toEqual(['Wren', 'Winter walk planning', expect.stringMatching(/^Bartholomew/), 'Oona Hale', 'Tam Abara']);
    for (const [i, { row, picture, name, time, words, dot }] of rows.entries()) {
      const what = name!.text;
      expect(row!.height, `${what}: height`).toBeGreaterThanOrEqual(60);
      expect(row!.height, `${what}: height`).toBeLessThanOrEqual(64);
      if (i > 0) { expect(row!.top - rows[i - 1]!.row!.bottom, `${what}: follows the last one`).toBeCloseTo(0, 0); }
      expect([picture!.left, picture!.width, picture!.height], `${what}: picture`).toEqual([START, 40, 40]);
      expect([name!.left, words!.left], `${what}: name and words line up beside it`).toEqual([START + 52, START + 52]);
      expect(time!.right, `${what}: the time ends the first line`).toBeCloseTo(END, 0);
      level(name!, time!, `${what}: name and time`);
      expect(name!.right, `${what}: the name stops before it`).toBeLessThanOrEqual(time!.left);
      expect(words!.right, `${what}: the words run under both`).toBeCloseTo(END, 0);
      expect([name!.lines, words!.lines], `${what}: one line each`).toEqual([1, 1]);
      expect([name!.size, words!.size, time!.size], `${what}: type`).toEqual([16, 15, 14]);
      expect(await style(page.locator('.dm-list > li').nth(i), 'border-top-width'), `${what}: no rule between them`).toBe('0px');
      if (dot) {
        expect([dot.left, dot.width, dot.height], `${what}: its dot stands before the picture`).toEqual([SIDE + 12, 8, 8]);
        level(dot, row!, `${what}: dot`, 1);
      }
    }
    expect(rows.map(({ dot }) => dot !== null), 'which are unread').toEqual([true, true, false, false, false]);
    expect(rows.map(({ name }) => name!.weight), 'and their names say so').toEqual([700, 700, 500, 500, 500]);
    expect(rows[0]!.words!.color, 'and their words').not.toBe(rows[2]!.words!.color);
    for (const [i, shape] of [/^5[4-7]m$/, /^3h$/, /^[56]d$/, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/].entries()) { expect(rows[i]!.time!.text).toMatch(shape); }
    expect(rows[2]!.words!.text).toMatch(/^You: Yes, it came/);
    expect(await smallestText(page, '.main')).toBeGreaterThanOrEqual(14);
  });

  test('give the open one a ground of its own', async ({ page }) => {
    await page.goto(at.long);
    const open = page.locator('.dm-row[aria-current="page"]'), other = page.locator('.dm-row').first();
    await expect(open).toHaveCount(1);
    await expect(open).toContainText('Bartholomew');
    expect([await style(open, 'background-color'), await style(open, 'box-shadow')]).toEqual([TINT, 'none']);
    expect(await style(open.locator('.monogram'), 'background-color'), 'its picture stands out from it').not.toBe(TINT);
    expect(await style(other, 'background-color')).toBe(NONE);
    await other.hover();
    await expect.poll(() => style(other, 'background-color'), { message: 'one that is pointed at has a paler one' }).not.toBe(NONE);
    expect(await style(other, 'background-color')).not.toBe(TINT);
  });

  test('read out what is only drawn, and say the whole time when it is pointed at', async ({ page }) => {
    await page.goto('/messages');
    await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toHaveCount(1);
    expect((await drawn(page, { name: '.dm-listpane-title', eyebrow: '.dm-lock-eyebrow' })), 'the lit section already says it').toEqual({});
    await expect(page.locator('.dm-row').first()).toHaveAccessibleName(/^Unread\. .*Wren.* 5[4-7] minutes ago .*bus times/);
    await expect(page.locator(TOOLS.search)).toHaveAccessibleName('Search conversations');
    const write = page.locator('.dm-listpane-head').getByRole('link', { name: 'New message', exact: true });
    await expect(write).toHaveAttribute('href', '/messages/new');
    await expect(write).toHaveAttribute('title', 'New message');
    const [row] = await conversations(page);
    const said = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('[title]')?.getAttribute('title'), [(row!.time!.left + row!.time!.right) / 2, middle(row!.time!)]);
    expect(said).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC$/);
  });

  test('scroll under their line, which finds them by name or words', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await page.goto('/messages');
    await page.locator('.dm-list').evaluate((list) => {
      for (let i = 0; i < 3; i++) { list.append(...Array.from(list.children).slice(0, 5).map((row) => row.cloneNode(true))); }
    });
    const inside = () => page.locator('.dm-list').evaluate((el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]);
    expect((await inside())[0], 'the list scrolls by itself').toBeGreaterThan(200);
    expect((await inside())[1], 'and only down').toBe(0);
    expect(await wholePage(page)).toBe(0);
    const before = await tools(page);
    await page.locator('.dm-list').evaluate((el) => { el.scrollTop = 200; });
    expect(await tools(page), 'its line stays').toEqual(before);

    await page.reload();
    await page.locator(TOOLS.search).click();
    const field = page.getByRole('searchbox', { name: 'Search conversations' });
    await expect(field).toBeVisible();
    const { panel } = await drawn(page, { panel: '.dm-search-menu > .inbox-menu-panel' });
    expect([panel!.left >= SIDE, panel!.right <= PANE, panel!.top >= LINE + 16], 'it opens over the list').toEqual([true, true, true]);
    await field.fill('parcel');
    await expect.poll(async () => (await conversations(page)).length).toBe(0);
    await field.fill('winter');
    await expect.poll(async () => new Set((await conversations(page)).map(({ name }) => name!.text)).size).toBe(1);
    await page.keyboard.press('Escape');
    await expect(field).toBeHidden();
    await expect(page.locator(TOOLS.search)).toBeFocused();

    await page.locator(TOOLS.unread).click();
    await expect(page).toHaveURL(/filter=unread/);
    await expect(page.locator(TOOLS.unread)).toHaveAttribute('aria-current', 'page');
  });

  test('leave the other side to a few words about them until one is opened', async ({ page }) => {
    await page.goto('/messages');
    const { pane, mark, name, words, write } = await drawn(page, { pane: '.dm-threadpane', mark: '.dm-empty .icon', name: '.dm-empty h2', words: '.dm-empty p', write: '.dm-empty .btn' });
    for (const part of [mark!, name!, words!, write!]) { expect(Math.abs((part.left + part.right) / 2 - (pane!.left + pane!.right) / 2), 'in the middle').toBeLessThanOrEqual(6); }
    expect([mark!.width, mark!.height]).toEqual([28, 28]);
    expect([await style(page.locator('.dm-empty h2'), 'font-size'), await style(page.locator('.dm-empty p').first(), 'font-size')]).toEqual(['17px', '15px']);
    expect(await style(page.locator('.dm-empty .btn'), 'background-color'), 'New stays the page\'s only filled button').not.toBe(BLUE);
    expect(write!.height).toBeGreaterThanOrEqual(36);
  });
});

test.describe('a conversation', () => {
  test.beforeAll(({}, info) => { if (info.project.name === 'desktop') { at = fixture('setup'); } });
  test.afterAll(({}, info) => { if (info.project.name === 'desktop') { fixture('cleanup'); } });

  test('says who it is with on one line, with its details and its menu at the end', async ({ page }) => {
    for (const [route, name, facts] of [[at.talk, 'Wren', /^@wren/], [at.group, 'Winter walk planning', /^3 members/], [at.long, /^Bartholomew/, /^@bartholomew/]] as const) {
      for (const width of [1280, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(route);
        const on = await head(page), { left, right } = await column(page), { pane } = await drawn(page, { pane: '.dm-threadpane' });
        const where = `${on.name!.text} at ${width}px`;
        expect(on.name!.text, where).toMatch(name);
        expect([on.line!.top, on.line!.bottom, on.line!.right], `${where}: as high as the list's line`).toEqual([56, 112, pane!.right]);
        expect(on.back, `${where}: the list is the way back`).toBeNull();
        expect([on.picture!.width, on.picture!.height], where).toEqual([36, 36]);
        expect(on.picture!.left, where).toBeCloseTo(left, 0);
        level(on.picture!, LINE, `${where}: picture`);
        expect([on.name!.size, on.name!.weight, on.name!.lines], where).toEqual([17, 700, 1]);
        // 24px, counted in whole steps from a middle that falls between two of them.
        if (route !== at.group) { expect((await answers(page.locator('.dm-thread-title > a'))).height, `${where}: the name leads to the profile`).toBeGreaterThanOrEqual(23); }
        expect(on.name!.left, where).toBeCloseTo(left + 48, 0);
        expect(on.facts!.text, where).toMatch(facts);
        expect([on.facts!.size, on.facts!.lines], where).toEqual([14, 1]);
        expect(on.facts!.top, `${where}: the facts stand under the name`).toBeGreaterThanOrEqual(on.name!.bottom - 1);
        expect(on.lock!.left, `${where}: after the mark that says it is private`).toBeCloseTo(on.name!.left, 0);
        level(on.lock!, on.facts!, `${where}: lock`);
        for (const mark of [on.details!, on.more!]) {
          expect([mark.width >= 44, mark.height >= 44], `${where}: targets`).toEqual([true, true]);
          level(mark, LINE, `${where}: mark`);
        }
        inOrder([on.name!, on.details!, on.more!], where);
        expect(on.last!.right, `${where}: the last mark ends where the words do`).toBeCloseTo(right, 0);
        expect(await drawnWords(page.locator('.dm-thread-head')), `${where}: the rest is read out`).not.toContain('Private');
        await expect(page.locator('.dm-thread-eyebrow'), where).toHaveText(/^\s*Private (conversation|group)\s*$/);
      }
    }
  });

  test('has one column: their words beside their picture, your own in a tinted bubble at the end', async ({ page }) => {
    for (const width of [1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(at.talk);
      const where = `${width}px`, { left, right } = await column(page);
      const { box, day } = await drawn(page, { box: '.dm-composer .composer-box', day: '.dm-day' });
      expect([box!.left - left, box!.right - right, day!.left - left, day!.right - right].map(Math.round), `${where}: the box and a day's rule are as wide as the column`).toEqual([0, 0, 0, 0]);
      for (const { picture, author, time, words } of await theirs(page)) {
        expect([picture!.width, picture!.height], where).toEqual([36, 36]);
        expect(picture!.left, where).toBeCloseTo(left, 0);
        expect([author!.left - left, words!.left - left].map(Math.round), `${where}: name and words line up beside it`).toEqual([48, 48]);
        level(author!, time!, `${where}: when is on the name's line`);
        expect(time!.left, where).toBeGreaterThanOrEqual(author!.right);
        expect([author!.size, time!.size, words!.size], where).toEqual([15, 14, 16]);
        expect(words!.right - left, `${where}: a line no longer than reads well`).toBeLessThanOrEqual(640);
      }
      for (const { author, time, words, picture } of await mine(page)) {
        expect([author, picture], `${where}: who wrote it is only read out`).toEqual([null, null]);
        expect([words!.right - right, time!.right - right].map(Math.round), `${where}: your words end where the column does`).toEqual([0, 0]);
        expect(words!.width, where).toBeLessThanOrEqual(520);
        expect(words!.left - left, `${where}: and leave its start to theirs`).toBeGreaterThanOrEqual(36);
      }
      expect([await style(page.locator('.dm-group.mine .dm-body').first(), 'background-color'), await style(page.locator('.dm-group:not(.mine) .dm-body').first(), 'background-color')]).toEqual([TINT, NONE]);
      expect(await printedOver(page, '.dm-threadpane'), where).toEqual([]);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    await expect(page.locator('.dm-group.mine .dm-name').first()).toHaveText('You');
  });

  test('opens at its newest message, with the last day in sight', async ({ page }) => {
    await page.goto(at.talk);
    await expect(page.locator('.dm-line').last()).toBeInViewport();
    expect(await wholeMessages(page), 'whole messages on the first screen').toBeGreaterThanOrEqual(9);
    const { words, dock } = await drawn(page, { words: '.dm-scroll', dock: '.dm-composer' });
    expect([words!.top, words!.bottom], 'everything between the two lines').toEqual([112, dock!.top]);
    expect(await smallestText(page, '.dm-threadpane')).toBeGreaterThanOrEqual(14);
  });

  test('offers what can be done with a message when it is pointed at, right after its words', async ({ page }) => {
    await page.goto(at.talk);
    const line = page.locator('.dm-line').filter({ hasText: 'bus times' }), mark = line.locator('.dm-dotbtn'), menu = line.locator('.dm-line-menu');
    const still = await line.boundingBox();
    expect(await opacity(menu), 'nothing is drawn until then').toBe(0);
    await line.locator('.dm-body').hover();
    await expect.poll(() => opacity(menu)).toBe(1);
    expect(await line.boundingBox(), 'and nothing moves for it').toEqual(still);
    const words = await wordsOf(line.locator('.dm-body')), box = (await mark.boundingBox())!;
    expect([box.width >= 32, box.height >= 32]).toEqual([true, true]);
    expect(box.x - words.right, 'right after the words').toBeGreaterThanOrEqual(0);
    expect(box.x - words.right).toBeLessThanOrEqual(12);
    expect([await style(mark, 'border-top-width'), await style(mark, 'background-color')], 'without a box').toEqual(['0px', NONE]);

    await mark.click();
    const choices = line.locator('.dm-report-form');
    await expect(choices).toBeVisible();
    const { pane, dock, over } = await drawn(page, { pane: '.dm-threadpane', dock: '.dm-composer', over: '.dm-thread-head' }), card = (await choices.boundingBox())!;
    await expect.poll(async () => { const at = (await choices.boundingBox())!; return at.y >= over!.bottom && at.y + at.height <= dock!.top; }, { message: 'all of them between the two lines' }).toBe(true);
    expect([card.x >= pane!.left, card.x + card.width <= pane!.right]).toEqual([true, true]);
    expect(await outOfReach(choices)).toEqual([]);
    await expect(choices.getByRole('button', { name: 'Report message' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(choices).toBeHidden();
    await expect(mark).toBeFocused();

    await page.mouse.move(SIDE / 2, 700);
    expect(await opacity(menu), 'a key finds it as well').toBe(1);
    await page.locator(TOOLS.all).focus();
    await expect.poll(() => opacity(menu)).toBe(0);
    await expect(page.locator('.dm-group.mine .dm-dotbtn'), 'your own words have none').toHaveCount(0);
  });

  test('shows its details over the page, and beside itself where there is room', async ({ page }) => {
    await page.goto(at.group);
    const toggle = page.locator('[data-rail-toggle]'), rail = page.locator('#dm-rail');
    await toggle.click();
    await expect(rail).toBeInViewport();
    let { panel, name, close } = await drawn(page, { panel: '#dm-rail', name: '.dm-rail-head', close: '[data-rail-close]' });
    expect([panel!.top, panel!.bottom, panel!.right, panel!.width]).toEqual([56, 800, await pageEnd(page), 340]);
    expect([name!.top, name!.height], 'its name is as high as the other lines').toEqual([56, 56]);
    expect([close!.width >= 44, close!.height >= 44]).toEqual([true, true]);
    expect(await style(rail, 'background-color'), 'on the page\'s ground').toBe(await style(page.locator('body'), 'background-color'));
    await page.keyboard.press('Escape');
    await expect(rail).toBeHidden();
    await expect(toggle).toBeFocused();

    await page.setViewportSize({ width: 1920, height: 800 });
    await toggle.click();
    await expect(rail).toBeInViewport();
    const pane = (await drawn(page, { pane: '.dm-threadpane' })).pane!;
    ({ panel, name, close } = await drawn(page, { panel: '#dm-rail', name: '.dm-rail-head', close: '[data-rail-close]' }));
    expect([panel!.left, panel!.right, panel!.top, panel!.bottom], 'the conversation makes room for it').toEqual([pane.right, await pageEnd(page), 56, 800]);
    const on = await head(page), { right } = await column(page);
    expect(on.last!.right).toBeCloseTo(right, 0);
    expect(on.last!.right).toBeLessThan(panel!.left);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('says under its line what was just done, and in its place when nothing more can be written', async ({ page }) => {
    await page.goto(at.talk);
    const said = async () => {
      // The previous document can still be fully loaded while the form
      // submission is in flight. Measure the confirmation on the next one.
      await expect(page.locator('.main > .flash')).toBeVisible();
      const { note, over, foot, pane } = await drawn(page, { note: '.main > .flash', over: '.dm-thread-head', foot: ':is(.dm-composer, .dm-blocked-bar)', pane: '.dm-threadpane' });
      expect(note!.top, 'under the line').toBeGreaterThanOrEqual(over!.bottom);
      expect(note!.bottom, 'clear of what is written on').toBeLessThanOrEqual(foot!.top);
      expect([note!.left >= pane!.left, note!.right <= pane!.right], 'over the conversation it is about').toEqual([true, true]);
    };
    const choose = async (name: string) => {
      await page.locator('.dm-menu > summary').click();
      await page.locator('.dm-menu-pop').getByRole('button', { name }).click();
    };
    await choose('Mute conversation');
    await said();
    expect((await head(page)).facts!.text).toMatch(/ · muted$/);
    await choose('Unmute conversation');
    await expect(page.locator('.dm-muted')).toHaveCount(0);

    await page.locator('.dm-menu > summary').click();
    await page.locator('.dm-menu-pop .dm-confirm > summary').click();
    await page.locator('.dm-menu-pop').getByRole('button', { name: 'Block @wren' }).click();
    await expect(page.locator('.dm-blocked-bar')).toBeVisible();
    await said();
    const { left, right } = await column(page), { bar, words, undo } = await drawn(page, { bar: '.dm-blocked-bar', words: '.dm-blocked-bar > span', undo: '.dm-blocked-bar .btn' });
    expect([bar!.left, bar!.bottom]).toEqual([PANE + 1, 800]);
    expect([words!.left - left, undo!.right - right].map(Math.round)).toEqual([0, 0]);
    await page.locator('.dm-blocked-bar').getByRole('button', { name: 'Unblock' }).click();
    await expect(page.locator('.dm-composer')).toBeVisible();
  });
});

test.describe('writing', () => {
  test.beforeAll(({}, info) => { if (info.project.name === 'desktop') { at = fixture('setup'); setWysiwygComposer(true); } });
  test.afterAll(({}, info) => { if (info.project.name === 'desktop') { fixture('cleanup'); setWysiwygComposer(false); } });

  const BOX = {
    dock: '.dm-composer', box: '.dm-composer .composer-box', send: '.dm-composer .composer-send', mark: '.dm-composer .composer-send-mark', word: '.dm-composer .composer-send-word',
    format: '.dm-composer .composer-format-slot', who: '.dm-composer .composer-identity', note: '.dm-composer .composer-upload-hint', under: '.dm-composer .composer-meta-row', cue: '.dm-composer .composer-send-cue',
  };

  test('takes one line until the box is used, then one row of buttons under the words', async ({ page }) => {
    await page.goto(at.talk);
    const form = page.locator('.dm-composer'), editor = form.locator('.ProseMirror');
    await expect(editor).toBeVisible();
    const rest = await drawn(page, BOX), { left, right } = await column(page);
    expect([rest.dock!.top, rest.dock!.bottom, rest.box!.top, rest.box!.height], 'one line, right over the end of the page').toEqual([733, 800, 744, 44]);
    expect([rest.word, rest.format, rest.who, rest.note, rest.under], 'nothing else').toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect([rest.send!.width, rest.send!.height]).toEqual([44, 44]);
    level(rest.mark!, rest.box!, 'the mark that sends it', 1);
    await expect(form.locator('.composer-send')).toHaveAccessibleName('Send');

    await page.mouse.click(left + 200, middle(rest.box!));
    await expect(form).toHaveClass(/is-expanded/);
    await expect(editor).toBeFocused();
    const buttons = (await writerButtons(page, '.dm-composer'));
    expect(buttons.map(({ name }) => name)).toEqual(['Attach images', 'Formatting', 'Emoji', 'Preview', 'Send']);
    for (const button of buttons) { level(button, buttons[0]!, `${button.name} is on the one row`, 1); }
    const open = await drawn(page, BOX);
    expect([open.box!.left - left, open.box!.right - right].map(Math.round), 'as wide as the words').toEqual([0, 0]);
    expect([open.who, open.note], 'nothing that a member already knows').toEqual([undefined, undefined]);
    expect(open.cue!.top, 'how to send stands under it').toBeGreaterThanOrEqual(open.box!.bottom);
    expect(open.dock!.bottom).toBe(800);
    expect(open.dock!.height, 'and most of the window is left to the words').toBeLessThanOrEqual(230);
    const newest = (await page.locator('.dm-line').last().boundingBox())!;
    expect(newest.y + newest.height, 'the newest message stays above it').toBeLessThanOrEqual(open.dock!.top + .5);
    await expect(form.locator('.composer-identity')).toHaveText(/as Perry/);

    await page.locator('.dm-day').last().click();
    await expect(form, 'left empty, it rests again').not.toHaveClass(/is-expanded/);
    expect((await drawn(page, BOX)).dock!.height).toBe(67);
    expect(await printedOver(page, '.dm-threadpane')).toEqual([]);
  });

  test('keeps what was written, and says so beside how to send it', async ({ page }) => {
    const under = async () => (await rowsOf(page, '.dm-composer', { box: '.composer-box', cue: '.composer-send-cue', state: '.composer-meta-draft', discard: '.composer-discard-slot > *' }))[0]!;
    const context = new URL(at.talk, 'http://localhost').pathname;
    await forgetDrafts(page, [context]);
    for (const [width, enlarged] of [[1280, false], [1024, false], [1024, true]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(at.talk);
      await expect(page.locator('.dm-composer .ProseMirror')).toBeVisible();
      if (enlarged) { await enlarge(page); }
      await page.locator('.dm-composer .composer-box').click();
      await expect(page.locator('.dm-composer .ProseMirror')).toBeFocused();
      const where = `${width}px at ${enlarged ? 200 : 100}%`;
      await expect(page.locator(BOX.cue), `${where}: how to send it`).toBeVisible();
      expect((await under()).cue!.lines, `${where}: on one line`).toBe(1);
      await page.keyboard.type('On my way.');
      await expect(page.locator('.dm-composer .composer-meta-draft')).toHaveText(/^Saved/);
      const { box, cue, state, discard } = await under();
      expect(cue !== null, `${where}: beside what is saved where one line holds both`).toBe(!enlarged);
      for (const part of [state!, discard!, ...(cue ? [cue] : [])]) {
        expect(part.top, `${where}: ${part.text} is under the box`).toBeGreaterThanOrEqual(box!.bottom - 1);
        level(part, state!, `${where}: ${part.text} is on one line with the rest`);
        expect(part.lines, `${where}: ${part.text}`).toBe(1);
      }
      expect((await drawn(page, BOX)).dock!.bottom, where).toBe(800);
      expect(await printedOver(page, '.dm-composer'), where).toEqual([]);
      await page.locator('.dm-composer').getByRole('button', { name: 'Discard draft' }).click();
      await expect(page.locator('.dm-composer .ProseMirror')).toHaveText('');
      await forgetDrafts(page, [context]);
    }
  });

  test('starts a new message in a window, and goes back to the mark that opened it', async ({ page }) => {
    await forgetDrafts(page, ['/messages']);
    await page.goto('/messages');
    const mark = page.locator(`.dm-listpane-head ${TOOLS.write}`), dialog = page.getByRole('dialog', { name: 'New message' }), to = dialog.locator('.dm-to-input');
    await mark.click();
    await expect(dialog).toBeVisible();
    await expect(to).toBeFocused();
    await expect(page, 'over the page').toHaveURL(/\/messages$/);
    await page.locator('.dm-dialog').evaluate((el) => Promise.all(el.getAnimations().map((motion) => motion.finished)));
    const parts = await drawn(page, {
      window: '.dm-dialog', line: '.dm-dialog-head', name: '.dm-dialog h2', close: '.dm-dialog-close', eyebrow: '.dm-dialog .eyebrow', label: '.dm-dialog .field-label', field: '.dm-dialog .dm-to-field',
      box: '.dm-dialog .composer-box', cancel: '.dm-dialog .btn-ghost', send: '.dm-dialog .composer-send', title: '.dm-dialog [data-dm-group-title]',
    });
    expect([parts.line!.height, parts.eyebrow], 'its name has one line').toEqual([56, undefined]);
    level(parts.name!, parts.line!, 'name');
    level(parts.close!, parts.line!, 'close');
    level(parts.label!, parts.field!, '"To" and its field share the next', 1);
    expect(parts.field!.left).toBeGreaterThan(parts.label!.right);
    expect(parts.title, 'a group\'s title waits for a group').toBeUndefined();
    const buttons = await writerButtons(page, '.dm-dialog');
    for (const button of buttons) { level(button, parts.send!, `${button.name} is on the one row`, 1); }
    level(parts.cancel!, parts.send!, 'Cancel', 1);
    expect(parts.cancel!.right).toBeLessThanOrEqual(parts.send!.left);
    expect([parts.window!.left >= 0, parts.window!.top >= 0, parts.window!.bottom <= 800]).toEqual([true, true, true]);
    expect(await printedOver(page, '.dm-dialog')).toEqual([]);

    await page.keyboard.type('wre');
    await expect(dialog.getByRole('option', { name: /Wren/ })).toBeVisible();
    level((await drawn(page, { label: '.dm-dialog .field-label' })).label!, (await drawn(page, { field: '.dm-dialog .dm-to-input' })).field!, '"To" stays level with what is typed', 1);
    await page.keyboard.press('Escape');
    await expect(dialog.getByRole('option')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(mark).toBeFocused();

    await mark.click();
    await dialog.locator('textarea[name=body]').click();
    await page.keyboard.press('Escape');
    await expect(dialog, 'one press closes it from the message box too').toBeHidden();
    await expect(mark).toBeFocused();

    await openNewMessage(page);
    await expect(to).toBeFocused();
    await dialog.getByRole('link', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-create-trigger]:visible'), 'New gets it back when New had it').toBeFocused();
    await forgetDrafts(page, ['/messages']);
  });

  test('a suggested recipient keeps their picture or initials and color when chosen', async ({ page }) => {
    await forgetDrafts(page, ['/messages']);
    await page.goto('/messages/new');
    const view = page.locator('.dm-compose');
    const to = view.locator('.dm-to-input');
    const pick = view.locator('.dm-suggest-row').first();
    await to.fill('wren');
    await expect(pick.locator('.monogram')).toHaveClass(/\bmono-4\b/);
    await pick.click();
    await expect(view.locator('.dm-chip .monogram')).toHaveClass(/\bmono-4\b/);
    await expect(view.locator('.dm-chip .monogram')).toHaveText('WR');
    await page.route('**/composer/suggest?**', route => route.fulfill({ json: { items: [
      { label: '@tam', token: '@tam', meta: 'Tam', initials: 'TA', mono: 'mono-1', avatar: '/media/812' },
    ] } }));
    await to.fill('tam');
    await expect(pick.locator('img.avatar-img')).toHaveAttribute('src', /\/media\/812$/);
    await pick.click();
    await expect(view.locator('.dm-chip img.avatar-img')).toHaveAttribute('src', /\/media\/812$/);
    await forgetDrafts(page, ['/messages']);
  });

  test('has a page for a new message with the same lines', async ({ page }) => {
    await forgetDrafts(page, ['/messages']);
    await page.goto('/messages/new');
    const { left, right } = await page.locator('.dm-threadpane').evaluate((pane) => { const { left, right } = pane.getBoundingClientRect(); return { left: left + pane.clientLeft + 24, right: right - 24 }; });
    const parts = await drawn(page, {
      line: '.dm-thread-head', name: '.dm-thread-title', back: '.dm-back', label: '.dm-compose .field-label', field: '.dm-compose .dm-to-field', hint: '.dm-compose .field-hint', title: '.dm-compose [data-dm-group-title]',
      box: '.dm-compose .composer-box', send: '.dm-compose .composer-send',
    });
    expect([parts.line!.top, parts.line!.height, parts.back], 'its name is level with the list\'s line').toEqual([56, 56, undefined]);
    level(parts.name!, LINE, 'name');
    expect(parts.name!.left).toBeCloseTo(left, 0);
    level(parts.label!, parts.field!, '"To" and its field share the next', 1);
    expect(parts.label!.left).toBeCloseTo(left, 0);
    expect(parts.field!.right).toBeCloseTo(right, 0);
    expect(parts.hint!.top).toBeGreaterThanOrEqual(parts.field!.bottom);
    expect(parts.title, 'a group\'s title waits for a group').toBeUndefined();
    expect([parts.box!.left - left, parts.box!.right - right].map(Math.round)).toEqual([0, 0]);
    expect([parts.box!.height, parts.box!.bottom], 'the box is one line at the foot, where a conversation has it').toEqual([44, 788]);
    expect(parts.send!.width).toBe(44);

    await page.locator('.dm-compose .dm-to-input').pressSequentially('wren,tam,');
    await expect(page.locator('.dm-compose .dm-chip')).toHaveCount(2);
    const group = await drawn(page, { hint: '.dm-compose .field-hint', title: '.dm-compose [data-dm-group-title]' });
    expect(group.title!.top).toBeGreaterThanOrEqual(group.hint!.bottom);
    await expect(page.locator('.dm-compose .ProseMirror')).toBeVisible();
    await page.locator('.dm-compose .composer-box').click();
    await expect(page.locator('.dm-compose .ProseMirror')).toBeFocused();
    const open = (await drawn(page, { box: '.dm-compose .composer-box' })).box!;
    expect([open.height > 90, open.bottom <= 800]).toEqual([true, true]);
    expect(await printedOver(page, '.dm-threadpane')).toEqual([]);
    await forgetDrafts(page, ['/messages']);
  });
});

test.describe('for everyone', () => {
  test.beforeAll(({}, info) => { if (info.project.name === 'desktop') { at = fixture('setup'); setWysiwygComposer(true); } });
  test.afterAll(({}, info) => { if (info.project.name === 'desktop') { fixture('cleanup'); setWysiwygComposer(false); } });

  test('shows the list or a conversation up to 900px, and both from 901px', async ({ page }) => {
    for (const width of [861, 900]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/messages');
      const where = `${width}px`, on = await tools(page), [row] = await conversations(page), end = await pageEnd(page);
      expect((await drawn(page, { pane: '.dm-threadpane' })).pane, `${where}: only the list`).toBeUndefined();
      for (const part of Object.values(on) as Part[]) { level(part, LINE, `${where}: ${part.text || 'a mark'} is on the line`, 1); }
      expect(Math.abs((await wordsOf(page.locator(TOOLS.all))).left - row!.picture!.left), `${where}: the line starts where the rows do`).toBeLessThanOrEqual(FONT_ROUNDING);
      expect(end - row!.time!.right, `${where}: the list has the whole page`).toBeLessThanOrEqual(40);

      for (const route of [at.long, '/messages/new']) {
        await page.goto(route);
        const line = await head(page), { list, over } = await drawn(page, { list: '.dm-listpane', over: '.main > .forum-subheader' });
        expect([list, over], `${where} ${route}: only the conversation`).toEqual([undefined, undefined]);
        expect([line.line!.top, line.line!.left], `${where} ${route}: right under the header`).toEqual([56, 0]);
        expect([line.back!.width >= 44, line.back!.height >= 44], `${where} ${route}: with a way back`).toEqual([true, true]);
        expect(line.name!.left, `${where} ${route}`).toBeGreaterThanOrEqual(line.back!.right - 1);
        expect(await sideways(page), `${where} ${route}`).toBeLessThanOrEqual(0);
      }
    }
    for (const width of [901, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of [at.long, at.group]) {
        await page.goto(route);
        const where = `${width}px ${route}`, on = await tools(page), line = await head(page), { list, pane } = await drawn(page, { list: '.dm-listpane', pane: '.dm-threadpane' });
        await expect(page.locator('[data-nav-toggle]')).toBeVisible();
        expect([list!.left, pane!.left], `${where}: side by side`).toEqual([0, list!.right]);
        expect(list!.width, where).toBeGreaterThanOrEqual(300);
        expect(pane!.width, where).toBeGreaterThanOrEqual(580);
        inOrder(Object.values(on) as Part[], where);
        expect(on.write!.right, `${where}: the line fits its list`).toBeLessThanOrEqual(list!.right);
        inOrder([line.name!, line.details!, line.more!], where);
        expect(line.more!.right, where).toBeLessThanOrEqual(pane!.right);
        expect(await printedOver(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
      }
    }
  });

  test('stands closer together with the Compact setting', async ({ page }) => {
    await page.goto(at.long);
    const before = await conversations(page);
    await page.evaluate(() => { document.documentElement.dataset.density = 'compact'; });
    const after = await conversations(page);
    expect(before[0]!.row!.height - after[0]!.row!.height).toBeGreaterThanOrEqual(5);
    expect(after[0]!.row!.height).toBeGreaterThanOrEqual(44);
    expect(after[0]!.time!.right).toBe(before[0]!.time!.right);
  });

  test('the back control takes keyboard focus when the active conversation replaces the list', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(at.talk);
    const active = page.locator('.dm-row.active');
    await active.focus();
    await enlarge(page);
    await expect(page.locator('.dm-back')).toBeFocused();
    await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
    await expect(active).toBeFocused();
  });

  test('keeps its order and its words whole at twice the text size', async ({ page }) => {
    for (const width of [901, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of ['/messages', at.talk, at.group, at.long, '/messages/new']) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px`;
        await expect.poll(() => sideways(page), { message: where }).toBeLessThanOrEqual(0);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await printedOver(page, '.main'), where).toEqual([]);
        expect(await splitWords(page, '.main'), where).toEqual([]);
        expect(await conversationSideways(page), where).toEqual([]);
      }
    }
  });

  test('keeps a full conversation at twice the text size and opens details temporarily', async ({ page }) => {
    for (const width of [1024, 1280, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1080 });
      await page.goto(at.group);
      await enlarge(page);
      await expect(page.locator('[data-nav-toggle]')).toBeVisible();
      await expect(page.locator('.board-rail')).toBeHidden();
      await expect(page.locator('.dm-listpane')).toBeHidden();
      await expect(page.locator('.dm-back')).toBeInViewport();
      const details = page.locator('[data-rail-toggle]');
      await expect(details).toHaveAttribute('aria-expanded', 'false');
      await details.click();
      await expect(page.locator('#dm-rail')).toBeInViewport();
      const where = `${width}px`, { pane, rail } = await drawn(page, { pane: '.dm-threadpane', rail: '#dm-rail' });
      await expect(page.locator('#dm-rail')).toHaveCSS('position', 'fixed');
      const padding = await page.locator('#dm-rail .monogram:not(img)').evaluateAll((faces) => faces.map((face) => {
        const letters = new Range();
        letters.selectNodeContents(face);
        return face.getBoundingClientRect().width - letters.getBoundingClientRect().width;
      }));
      expect(padding.length, where).toBeGreaterThan(1);
      expect(Math.min(...padding), `${where}: both the group and the members fit in their circles`).toBeGreaterThanOrEqual(4);
      expect(pane!.width, where).toBeGreaterThanOrEqual(1000);
      expect(rail!.left, where).toBeLessThan(pane!.right);
      await page.keyboard.press('Escape');
      await expect(details).toBeFocused();
      await expect(page.locator('#dm-rail')).toBeHidden();
      expect((await page.locator('.dm-composer .composer-box').boundingBox())!.width, where).toBeGreaterThanOrEqual(760);
      expect(await conversationSideways(page), where).toEqual([]);
      await expect(page.locator('.dm-composer .composer-send'), where).toBeInViewport();
    }
  });

  test('is reached by key in the order it is drawn, every menu included', async ({ page }) => {
    await page.goto(at.talk);
    await page.locator(TOOLS.all).focus();
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      seen.push(await page.evaluate(() => {
        const el = document.activeElement!, name = (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.textContent!).trim().replace(/\s+/g, ' ');
        return el.closest('.dm-list') ? 'a conversation' : el.closest('.dm-line') ? 'a message\'s actions' : name;
      }));
      if (/ProseMirror/.test(await page.evaluate(() => document.activeElement!.className))) { break; }
      await page.keyboard.press('Tab');
    }
    const order = seen.filter((name, i) => name !== seen[i - 1]);
    expect(order.slice(0, 5)).toEqual(['All', expect.stringMatching(/^Unread/), 'Search conversations', 'New message', 'a conversation']);
    expect(order.slice(5, 9)).toEqual(['Wren', 'Details', 'More actions', 'a message\'s actions']);
    expect(seen.filter((name) => name === 'a message\'s actions'), 'one for each of their messages').toHaveLength(8);
  });

  test('stands up without its color, and pins nothing on a short screen', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(at.long);
    const open = page.locator('.dm-row[aria-current="page"]');
    expect(await style(open, 'outline-style'), 'the open one has an outline').toBe('solid');
    expect(await style(page.locator('.dm-group.mine .dm-body').first(), 'border-top-style')).toBe('solid');
    expect(await style(page.locator('.dm-group.mine .dm-body').first(), 'border-top-color')).not.toBe(NONE);
    await page.emulateMedia({ forcedColors: 'none' });

    await page.setViewportSize({ width: 1024, height: 400 });
    await page.goto(at.talk);
    const { words } = await drawn(page, { words: '.dm-scroll' });
    expect(words!.height, 'the words keep a readable height').toBeGreaterThanOrEqual(128);
    await expect(page.locator('.dm-composer .composer-box')).toBeInViewport();
  });

  const firstVisit = async (page: Page) => {
    await page.context().clearCookies();
    await signInAs(page, 'nimrodel@retro.test');
    for (const width of [390, 860, 861, 880, 900, 901, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/messages');
      const single = width <= 900;
      const where = `${width}px`, visiblePane = page.locator(single ? '.dm-list-empty-first' : '.dm-threadpane');
      await expect(page.locator('.dm-threadpane'), where).toBeVisible({ visible: !single });
      await expect(page.locator('.dm-list-empty-first'), where).toBeVisible();
      await expect(page.locator('.dm-shell .dm-empty-note:visible'), where).toHaveCount(1);
      await expect(visiblePane.locator('.dm-empty-note'), where).toContainText('make your first post');
      const room = await visiblePane.locator('.dm-empty-note').evaluate((note) => note.getBoundingClientRect().top - note.previousElementSibling!.getBoundingClientRect().bottom);
      expect(room, `${where}: the note stands clear of the sentence above it`).toBeCloseTo(14, 0);
      const post = page.getByRole('link', { name: 'Write your first post' });
      await expect(post, where).toHaveCount(1);
      await expect(post, where).toHaveAttribute('href', '/compose');
      await expect(post, where).toBeInViewport();
      await expect(page.locator('.dm-listpane-head a[href="/messages/new"]:visible, .dm-list-empty-first a[href="/messages/new"]:visible'), `${where}: one way to start`).toHaveCount(1);
    }
  };
  test('keeps the first-post requirement and one New message action in the list', async ({ page }) => { await firstVisit(page); });

  const longMessageActions = async (page: Page) => {
    await page.goto(at.talk);
    const line = page.locator('.dm-group:not(.mine) .dm-line').first(), mark = line.locator('.dm-dotbtn');
    await line.locator('.dm-body p').first().evaluate((p) => { p.textContent = 'A long message sent to Perry. '.repeat(120); });
    const pane = (await page.locator('.dm-scroll').boundingBox())!;
    expect((await line.boundingBox())!.height).toBeGreaterThan(pane.height);
    await mark.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await mark.click();
    const choices = line.locator('.dm-report-form');
    await expect(choices).toBeVisible();
    const button = (await mark.boundingBox())!, card = (await choices.boundingBox())!;
    expect(card.y - (button.y + button.height), 'directly under the button').toBeCloseTo(4, 0);
    expect(button.y).toBeGreaterThanOrEqual(pane.y);
    expect(card.y + card.height).toBeLessThanOrEqual(pane.y + pane.height);
    expect(await outOfReach(choices)).toEqual([]);
  };
  test('opens Report beside the button on a message taller than the pane', async ({ page }) => { await longMessageActions(page); });

  /** What stands above the page takes its height from the page, so what sends a message is never under the window's edge. */
  const endsWithTheWindow = async (page: Page, enhanced = true) => {
    fixture('announce');
    try {
      for (const [width, height] of [[1280, 800], [880, 700], [1280, 420]] as const) {
        await page.setViewportSize({ width, height });
        for (const url of ['/messages', '/messages/new', at.long]) {
          const where = `${url} at ${width} by ${height}px`;
          await page.goto(url);
          // In a window this short New message may scroll in its own pane, when it has no scripts to save room with.
          if (height < 480 && url === '/messages/new') { await page.locator('.dm-letter .composer-send').scrollIntoViewIfNeeded(); }
          const on = await drawn(page, { said: '.site-announcement', side: '.app-shell > .board-rail', list: '.dm-listpane', pane: '.dm-threadpane', send: ':is(.dm-composer, .dm-letter) .composer-send' });
          expect(on.said!.top, `${where}: the announcement is under the header`).toBe(56);
          expect(!!on.side, `${where}: persistent board list`).toBe(width >= 1200);
          const opener = page.locator(enhanced ? '[data-nav-toggle]' : '[data-nav-fallback]');
          await expect(opener, where).toBeVisible({ visible: width < 1200 });
          if (on.side) { expect(on.side.top, where).toBeCloseTo(on.said!.bottom, 0); }
          expect((on.pane ?? on.list)!.top, `${where}: content clears the announcement`).toBeGreaterThanOrEqual(on.said!.bottom - 1);
          for (const part of ['side', 'list', 'pane'] as const) { if (on[part]) { expect(on[part]!.bottom, `${where}: ${part}`).toBeCloseTo(height, 0); } }
          expect(Math.round(on.send ? on.send.bottom : 0), `${where}: Send`).toBeLessThanOrEqual(height);
          expect(Boolean(on.send), where).toBe(url !== '/messages');
          expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `${where}: the page doesn't scroll`).toBeLessThanOrEqual(0);
        }
      }
    } finally { fixture('quiet'); }
  };
  test('ends where the window does under an announcement', async ({ page }) => { await endsWithTheWindow(page); });

  test.describe('by touch', () => {
    test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

    test('has whole targets, and a mark on every message', async ({ page }) => {
      await page.goto(at.talk);
      const on = await tools(page), line = await head(page);
      for (const part of [...Object.values(on), line.details, line.more] as Part[]) { expect([part.width >= 44, part.height >= 44], part.text || 'a mark').toEqual([true, true]); }
      const marks = await page.locator('.dm-dotbtn').evaluateAll((all) => all.map((el) => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height, seen: Number(getComputedStyle(el.closest('.dm-line-menu')!).opacity) }; }));
      expect(marks).toHaveLength(8);
      for (const [i, mark] of marks.entries()) {
        expect([mark.width, mark.height, mark.seen], `mark ${i + 1}`).toEqual([44, 44, 1]);
        if (i > 0) { expect(mark.top, `mark ${i + 1} keeps clear of the last one`).toBeGreaterThanOrEqual(marks[i - 1]!.bottom - .5); }
      }
      const words = (await theirs(page)).map((run) => run.words!);
      expect(Math.max(...words.map(({ end }) => end)), 'and no words run under them').toBeLessThanOrEqual(Math.min(...marks.map(({ left }) => left)) + 13);
      const row = (await conversations(page))[0]!.row!;
      expect(row.height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  });

  test.describe('without scripts', () => {
    test.use({ javaScriptEnabled: false });

    test('keeps the first-post requirement and one New message action in the list', async ({ page }) => { await firstVisit(page); });
    test('opens Report beside the button on a message taller than the pane', async ({ page }) => { await longMessageActions(page); });

    test('native Send keeps an empty message editable and fills after typing', async ({ page }) => {
      await page.goto(at.talk);
      const send = page.locator('.dm-composer .composer-send'), body = page.locator('.dm-composer textarea.composer-input');
      const fill = () => send.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
      await expect(send).toBeEnabled();
      expect(await fill()).not.toBe(BLUE);
      await expect(send).toHaveCSS('color', BLUE);
      await send.click();
      await expect(body).toBeFocused();
      await page.mouse.move(0, 0);
      await body.fill('Thank you for the directions.');
      expect(await fill()).toBe(BLUE);
    });

    test('has everything in the same places', async ({ page }) => {
      await page.goto(at.long);
      const boxOf = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
      const list = await boxOf('.dm-listpane'), pane = await boxOf('.dm-threadpane'), over = await boxOf('.dm-thread-head'), dock = await boxOf('.dm-composer');
      expect([list.x, list.width, pane.x, pane.y, over.height]).toEqual([SIDE, 336, PANE, 56, 56]);
      expect(dock.y + dock.height, 'the box ends the page').toBeCloseTo(800, 0);
      await expect(page.locator('.dm-composer textarea')).toBeInViewport();
      await expect(page.locator('.dm-composer .composer-send')).toBeInViewport();
      await page.locator('.dm-listpane-head').getByRole('link', { name: 'New message' }).click();
      await expect(page).toHaveURL(/\/messages\/new$/);
      await expect(page.locator('.dm-compose input[name="to"]')).toBeInViewport();
      await expect(page.locator('.dm-compose .composer-send')).toBeInViewport();
    });

    test('ends where the window does under an announcement', async ({ page }) => { await endsWithTheWindow(page, false); });
  });
});

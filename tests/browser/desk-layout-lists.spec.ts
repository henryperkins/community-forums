import { expect, test, type Page } from '@playwright/test';
import {
  answers, crushedLines, drawn, drawnWords, enlarge, fixture, layoutWidth, middle, outOfReach, overPicture, pinnedInPage, printedOver, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords,
  type Part, type Rect,
} from './phone-layout-helpers';

/**
 * Lists of topics on a computer (ADR 0078): Discussions, a board and a tag. Each
 * has its name and its tools on one line, and a topic is two lines: its title
 * with the replies and the time, then what it is about, who opened it and where.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const LIST = 232;
const GUTTER = 32;
/** The middle of a page's line: the header is 56px high, and so is the line. */
const LINE = 56 + 28;
/** The line ends at the same gutter as the topic list. */
const listEnd = async (page: Page) => await layoutWidth(page) - GUTTER;

const ROW = {
  row: '', title: '.discussion-title, .thread-title', replies: '.discussion-replies .row-count, .row-count', time: '.discussion-activity, .row-time',
  state: '.chip:not(.chip-new)', isNew: '.chip-new', subject: '[data-tag-kind="primary"]', tag: '[data-tag-kind="secondary"]', who: '.row-who', board: '.discussion-board',
  pin: '.thread-mark.is-pinned', lock: '.thread-mark.is-locked', star: '.thread-star-mark', picture: '.monogram, .avatar',
};
type Row = Record<keyof typeof ROW, Part | null>;
const listed = (page: Page) => rowsOf(page, ':is(.discussion-list > li, .board-topics-list > li)', ROW) as Promise<Row[]>;
const titled = (rows: Row[], words: RegExp) => rows.find((row) => words.test(row.title!.text))!;

const style = (page: Page, selector: string, of: string, pseudo?: string) => page.locator(selector).first().evaluate((el, [name, part]) => getComputedStyle(el, part || undefined).getPropertyValue(name!), [of, pseudo ?? '']);
/** The controls of a page's line stand on it, clear of each other and in this order. */
const inLine = (at: Partial<Record<string, Rect>>, names: string[], where: string) => names.forEach((name, i) => {
  expect(at[name], `${where}: ${name} is drawn`).toBeDefined();
  expect(middle(at[name]!), `${where}: ${name} is on the line`).toBeCloseTo(LINE, -0.6);
  if (i > 0) { expect(at[names[i - 1]!]!.right, `${where}: ${names[i - 1]} ends before ${name}`).toBeLessThanOrEqual(at[name]!.left + .5); }
});

test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'a computer\'s layout'); await quietPresence(page); });

test.describe('Discussions', () => {
  const PARTS = {
    name: 'h1', all: '.discussion-lens a:first-child', unread: '.discussion-lens a:last-child',
    order: '.discussion-control:not(:last-of-type) > summary', subjects: '.discussion-control:last-of-type > summary', mark: '.discussion-control:last-of-type > summary .icon',
  };

  test('an empty tag filter offers a single tag and prioritizes clearing the filters', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions?tags=phone-access,phone-keyboard,phone-questions');
    const panel = page.locator('.discussion-empty-recovery');
    await expect(panel.getByText('Filter by a single tag')).toBeVisible();
    const option = panel.locator('li a').first();
    await expect(option).toHaveCSS('text-decoration-line', 'none');
    await expect(option.locator('span:has(+ .discussion-related-count)')).toHaveCSS('text-decoration-line', 'underline');
    const clear = panel.getByRole('link', { name: 'Clear all filters' });
    const create = panel.getByRole('link', { name: 'Start a topic with these tags' });
    await expect(clear).toHaveAttribute('href', '/discussions');
    await expect(create).toHaveAttribute('href', /^\/compose\?tags=/);
    await expect(create).not.toHaveCSS('background-color', await clear.evaluate(el => getComputedStyle(el).backgroundColor));
  });

  test('has its name, which topics, their order and the tags on one line, and the topics under it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const at = await drawn(page, PARTS);
    inLine(at, ['name', 'all', 'unread', 'order', 'subjects'], 'Discussions');
    expect(at.name!.left).toBeCloseTo(LIST + GUTTER, 0);
    expect(at.mark!.right, 'the line ends where the rows end').toBeCloseTo(await listEnd(page), -0.3);
    expect([await style(page, 'h1', 'font-size'), await style(page, PARTS.order, 'font-size'), await style(page, PARTS.unread, 'font-size')]).toEqual(['24px', '15px', '15px']);
    await expect(page.locator('.main').getByRole('link', { name: 'New topic' }), 'the header has it').toHaveCount(0);

    const rows = await listed(page);
    expect(rows[0]!.row!.top, 'nothing stands between the line and the topics').toBeLessThanOrEqual(113);
    expect(rows.filter(({ row }) => row!.bottom <= 800).length, 'whole topics on a 1280 by 800 screen').toBeGreaterThanOrEqual(10);
  });

  test('prints a topic in two lines, with the replies and the time in columns', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    // A title that is one endless word takes the lines it needs.
    const rows = (await listed(page)).filter(({ board, title }) => board?.text === 'Field notes' && !/^wrapping/.test(title!.text));
    expect(rows.length).toBeGreaterThan(4);
    const END = await listEnd(page);
    const columns = new Set<number>();
    for (const { row, title, replies, time, isNew, state, subject, tag, who, picture } of rows) {
      const where = title!.text.slice(0, 40);
      expect(row!.height, `${where}: two lines`).toBeLessThanOrEqual(64);
      expect([title!.size, title!.left], where).toEqual([17, expect.closeTo(LIST + GUTTER, 0)]);
      expect(picture, `${where}: no picture`).toBeNull();
      for (const [name, part] of Object.entries({ replies, time })) {
        expect(part!.lines, `${where}: ${name} is one line`).toBe(1);
        expect(Math.abs(middle(part!) - middle(title!)), `${where}: ${name} is on the title's line`).toBeLessThanOrEqual(2);
        expect(part!.size, where).toBe(14);
      }
      expect(time!.right, `${where}: the time ends at the margin`).toBeCloseTo(END, 0);
      columns.add(Math.round(replies!.left));
      // The facts, in the order they are read: whether it is new, how it stands, what it is about, who opened it and where.
      const facts = [isNew, state, subject, tag, who].filter((part): part is Part => part !== null);
      facts.forEach((part, i) => {
        expect(Math.abs(middle(part) - middle(facts[0]!)), `${where}: ${part.text} is on the second line`).toBeLessThanOrEqual(2);
        expect([part.size, part.lines], `${where}: ${part.text}`).toEqual([14, 1]);
        if (i > 0) { expect(facts[i - 1]!.right, `${where}: ${part.text} comes next`).toBeLessThanOrEqual(part.left); }
      });
      expect(facts[0]!.top, where).toBeGreaterThanOrEqual(title!.bottom - 2);
      expect(facts[0]!.left, where).toBeCloseTo(LIST + GUTTER, 0);
    }
    expect(columns.size, 'every count starts in one column').toBe(1);
    await expect(page.locator('.discussion-row .row-count-n', { hasText: '12,345' })).toHaveCount(1);

    const first = page.locator('.discussion-row', { hasText: 'Read this first: how we write up a trip' });
    expect(await drawnWords(first)).toMatch(/^Read this first: how we write up a trip ?Decision ?Questions ?Ideas ?Field notes ?Wren ?42 ?(now|\d+[a-z]+)$/);
    const row = titled(rows, /^Read this first/);
    expect([row.pin, row.lock].every((mark) => mark !== null && mark.left > row.title!.left && mark.left < row.title!.right + 60), 'pinned and locked follow the title').toBe(true);
    expect(titled(rows, /^Which night/).isNew!.text, 'a topic you never opened says so').toBe('New topic');
    expect([titled(rows, /^Which night/).title!.weight, titled(rows, /^Moving the weekly/).title!.weight]).toEqual([700, 600]);
    // A row says every tag it has room for, and how many more there are.
    await expect(page.locator('.discussion-row', { hasText: 'Moving the weekly digest' }).locator('.discussion-more-tags')).toBeVisible();
  });

  test('marks an unread topic in the margin, and opens a topic from anywhere on its row', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const row = page.locator('.discussion-row', { hasText: 'Which night suits the most people' });
    const at = await row.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el.querySelector('.discussion-title')!);
      const dot = el.querySelector('.unread-dot')!.getBoundingClientRect(), title = words.getBoundingClientRect(), box = el.getBoundingClientRect();
      return { dot: { right: dot.right, middle: (dot.top + dot.bottom) / 2, size: dot.width }, title: { left: title.left, middle: (title.top + title.bottom) / 2 }, box: { left: box.left, right: box.right, middle: (box.top + box.bottom) / 2 } };
    });
    expect(at.dot.size).toBe(8);
    expect(at.title.left - at.dot.right).toBeGreaterThanOrEqual(6);
    expect(at.dot.middle).toBeCloseTo(at.title.middle, -0.3);
    // The row's ground reaches from the side list to the edge of the page.
    expect([at.box.left, at.box.right]).toEqual([LIST, await layoutWidth(page)]);
    const still = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.mouse.move(at.box.right - 300, at.box.middle);
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).backgroundColor), 'the row under the pointer').not.toBe(still);
    await page.mouse.click(at.box.right - 300, at.box.middle);
    await expect(page).toHaveURL(/\/t\/\d+-which-night/);
  });

  test('says the rest of a mark, a count and a time when you point at them, and opens the topic from there too', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [list, row] of [['/discussions', '.discussion-row'], ['/c/phone-rows', '.thread-row-board']] as const) {
      await page.goto(list);
      const topic = page.locator(row, { hasText: 'Read this first: how we write up a trip' });
      const facts = topic.locator(':is(.thread-mark, .row-count, .row-time)[title]');
      expect(await facts.evaluateAll((all) => all.map((el) => {
        const box = el.getBoundingClientRect(), found = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        return found?.closest('[title]')?.getAttribute('title');
      })), list).toEqual(['Pinned', 'Locked', '42 replies', expect.stringMatching(/^[A-Z][a-z]{2} \d+, \d{4} at \d\d:\d\d UTC$/)]);
      for (const fact of ['.row-time', '.is-locked']) {
        await page.goto(list);
        await topic.locator(fact).click();
        await expect(page, `${list}: a click on ${fact}`).toHaveURL(/\/t\/\d+-read-this-first/);
      }
    }
  });

  test('opens a modified click on a fact in another tab, and leaves the list where it was', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [list, row] of [['/discussions', '.discussion-row'], ['/c/phone-rows', '.thread-row-board']] as const) {
      for (const fact of ['.row-time', '.is-locked']) {
        await page.goto(list);
        const current = page.url();
        const target = page.locator(row, { hasText: 'Read this first: how we write up a trip' }).locator(fact);
        const opened = page.context().waitForEvent('page');
        await target.click({ modifiers: ['ControlOrMeta'] });
        const tab = await opened;
        await expect(tab, `${list} ${fact}: in a tab of its own`).toHaveURL(/\/t\/\d+-read-this-first/);
        await expect(page, `${list} ${fact}: the list stays in this tab`).toHaveURL(current);
        await tab.close();
      }
    }
  });

  test('is read by key in the order it is drawn', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const row = page.locator('.discussion-row', { hasText: 'Moving the weekly digest' });
    await row.locator('.discussion-title').focus();
    const seen: string[] = [];
    let last = 0;
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Tab');
      const now = await page.evaluate(() => { const el = document.activeElement!, box = el.getBoundingClientRect(); return { words: el.textContent!.replace(/\s+/g, ' ').trim(), left: box.left }; });
      seen.push(now.words);
      expect(now.left, `${now.words} is after what came before it`).toBeGreaterThan(last);
      last = now.left;
    }
    expect(seen).toEqual(['Ideas', 'Exports', '#Field notes']);
  });

  test('keeps the order, the row size, the subjects and the filter in two menus', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions?tag=phone-ideas');
    const order = page.locator(PARTS.order), subjects = page.locator(PARTS.subjects);
    const rows = await listed(page);
    await order.click();
    const orders = page.locator('.discussion-control[open] .inbox-menu-panel');
    await expect(orders.getByRole('link')).toHaveText([/^Latest activity/, /^Newest/, /^Unanswered/, /^Solved/, /^Row size: Comfortable$/]);
    await page.mouse.move(400, 700);
    await expect(orders.getByRole('link', { name: 'Latest activity' }), 'the one in use is marked').toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(orders.getByRole('link', { name: 'Newest' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(orders.getByRole('link', { name: 'Latest activity' }), 'also where colors are chosen by the system').toHaveCSS('outline-style', 'solid');
    await expect(orders.getByRole('link', { name: 'Newest' })).toHaveCSS('outline-style', 'none');
    await page.emulateMedia({ forcedColors: 'none' });
    expect(await outOfReach(orders)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(order).toBeFocused();

    await subjects.click();
    const panel = page.locator('.discussion-control[open] .inbox-menu-panel');
    await expect(panel.getByRole('link', { name: 'Search within Ideas' })).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Save as feed' })).toBeVisible();
    await expect(panel.getByRole('navigation', { name: 'Primary tags' }).getByRole('link', { name: 'Browse all tags' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Related tags' })).toBeVisible();
    await expect(panel.getByLabel('Filter by tag', { exact: true })).toBeVisible();
    await expect(panel.locator('#discussion-tag option:checked')).toHaveText('Choose a tag');
    expect(await outOfReach(panel)).toEqual([]);
    expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight), 'the menu is whole where the window has the room').toBe(0);
    const box = await panel.evaluate((el) => { const { left, right, top, bottom } = el.getBoundingClientRect(); return { left, right, top, bottom }; });
    expect(box.left >= LIST && box.right <= await listEnd(page) + 13 && box.bottom <= 800, `the menu ends with its line: ${JSON.stringify(box)}`).toBe(true);
    expect((await listed(page))[0]!.row!.top, 'a menu moves nothing').toBe(rows[0]!.row!.top);
    await page.keyboard.press('Escape');

    // What is filtered has a line of its own, right under the name.
    const chip = page.locator('.discussion-chip');
    await expect(chip).toHaveAccessibleName('Remove Ideas filter');
    const at = (await chip.boundingBox())!;
    expect(at.y >= 112 && at.y + at.height <= rows[0]!.row!.top + 1, 'between the line and the topics').toBe(true);
    await chip.click();
    await expect(page).toHaveURL(/\/discussions$/);
    await page.locator(PARTS.subjects).click();
    await expect(panel.getByLabel('Filter by tag', { exact: true })).toHaveValue('');
    await expect(panel.locator('#discussion-tag option:checked')).toHaveText('Any tag');
  });

  test('gives a visitor the same line, with New topic on it', async ({ page }) => {
    await page.goto('/discussions');
    const at = await drawn(page, { ...PARTS, create: '.discussion-create' });
    inLine(at, ['name', 'create', 'order', 'subjects'], 'a visitor');
    expect([at.all, at.unread], 'a visitor has read nothing').toEqual([undefined, undefined]);
    expect(await style(page, '.discussion-create', 'background-color')).toBe('rgba(0, 0, 0, 0)');
    expect((await listed(page))[0]!.row!.top).toBeLessThanOrEqual(113);
  });
});

test.describe('a board', () => {
  const PARTS = {
    name: '.board-identity h1', follow: '[data-follow-board]', details: '.board-details > summary', about: '.board-identity-description', count: '#board-topics-heading',
    facts: '.board-identity-facts', markRead: '[data-mark-board-read]', panel: '.board-details-panel',
  };

  test('has its name, Follow and its details on one line, then what it is for and how many topics it has', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const at = await drawn(page, PARTS);
    inLine(at, ['name', 'follow', 'details'], 'a board');
    expect(at.name!.left).toBeCloseTo(LIST + GUTTER, 0);
    expect(at.details!.right).toBeLessThanOrEqual(await listEnd(page) + 12.5);
    expect(await style(page, PARTS.name, 'font-size')).toBe('24px');
    expect(at.facts, 'that a board is public goes without saying').toBeUndefined();
    await expect(page.locator('.breadcrumb')).toHaveCount(0);
    await expect(page.locator('.main').getByRole('link', { name: 'New topic' }), 'the header has it').toHaveCount(0);
    await expect(page.locator('.forum-bar .create-menu-panel a').first(), 'and it starts in this board').toHaveAttribute('href', /^\/compose\?board=phone-rows/);
    expect(await pinnedInPage(page), 'the header alone stays on the screen').toEqual([]);

    // The name is 30px high in the middle of its line.
    expect(at.about!.top, 'the description is under the name').toBeGreaterThanOrEqual(LINE + 15);
    expect(middle(at.count!), 'the count ends the description\'s line').toBeCloseTo(at.about!.top + 11, -0.8);
    expect(at.count!.left).toBeGreaterThan(at.about!.left + 300);
    const rows = await listed(page);
    expect(rows[0]!.row!.top).toBeLessThanOrEqual(148);
    expect(rows[0]!.title!.text).toBe('Read this first: how we write up a trip');
    for (const { row, title, replies, time, picture, board } of rows) {
      expect(row!.height, title!.text).toBeLessThanOrEqual(/^wrapping/.test(title!.text) ? 86 : 64);
      expect([picture, board], 'who and where go without saying').toEqual([null, null]);
      expect(Math.abs(middle(replies!) - middle(title!)) <= 2 && Math.abs(middle(time!) - middle(title!)) <= 2, `${title!.text}: replies and time are on its line`).toBe(true);
    }
    expect(titled(rows, /^Moving the weekly/).star, 'a star follows the title').not.toBeNull();
    const assigned = page.locator('.thread-row-board', { hasText: 'Exporting a season of notes' });
    expect(await drawnWords(assigned)).toMatch(/assigned to @perry/);
    const [author, assignment, snooze] = await assigned.locator('.row-who, .thread-meta-aside').evaluateAll(parts => parts.map(el => el.getBoundingClientRect().toJSON()));
    expect(assignment.left - author.right, 'the author comes first, separated from the assignment').toBeGreaterThanOrEqual(16);
    expect(snooze.left - assignment.right, 'the return date is a separate fact').toBeGreaterThanOrEqual(16);
  });

  test('enlarged titles use the space the sidebar gives back, including beside five-digit counts', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const route of ['/discussions', '/c/phone-rows']) {
      await page.goto(route);
      await expect(page.locator('.row-count-n').filter({ hasText: '12,345' }).first()).toBeVisible();
      for (const [width, size, em] of [[861, 24, 25], [1440, 32, 32], [1920, 32, 32]] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(s => { document.documentElement.style.fontSize = s + 'px'; }, size);
        const line = page.locator('.discussion-title-text,.thread-row-board .thread-title-line').filter({ hasText: 'Moving the weekly digest' });
        await expect.poll(async () => (await line.boundingBox())!.width, route + ' at ' + width).toBeGreaterThanOrEqual(size * em);
        expect((await line.boundingBox())!.height, 'one line including the star').toBeLessThanOrEqual(size * 1.36);
        const pin = await drawn(page, { pin: '.thread-mark.is-pinned .icon', lock: '.thread-mark.is-locked .icon' });
        expect(pin.lock!.left - pin.pin!.right, 'adjacent enlarged marks keep their own space').toBeGreaterThanOrEqual(4);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      }
    }
  });

  test('says how many are unread, and marks them read', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const line = page.locator('.board-topics-heading');
    await expect(line.locator('[data-board-unread]')).toHaveText(/^\d+ unread$/);
    const button = line.getByRole('button', { name: 'Mark all read' });
    await expect(button).toBeVisible();
    expect((await answers(button)).height).toBeGreaterThanOrEqual(24);
    await button.click();
    await expect(page.locator('.thread-row-board .unread-dot')).toHaveCount(0);
    expect(await drawnWords(page.locator('.board-topics-heading'))).toBe('14 topics Pinned first, then last post');
    fixture('setup');
  });

  test('opens its details over the page, and closes them like a menu', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const summary = page.locator(PARTS.details), details = page.locator('.board-details');
    const top = (await listed(page))[0]!.row!.top;
    await summary.click();
    await expect(page.locator(PARTS.panel)).toContainText('Public board in Phone layout');
    await expect(page.locator(PARTS.panel)).toContainText(/[\d,]+ posts/);
    await expect(page.locator(PARTS.panel)).toContainText('Following affects your discovery feed');
    expect((await listed(page))[0]!.row!.top, 'nothing moves').toBe(top);
    const box = (await page.locator(PARTS.panel).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(await layoutWidth(page));
    await page.keyboard.press('Escape');
    await expect(details).not.toHaveAttribute('open', '');
    await expect(summary).toBeFocused();
    await summary.click();
    const description = page.locator(PARTS.about);
    await description.click();
    await expect(details, 'a press beside it closes it').not.toHaveAttribute('open', '');
    // Test a middle press separately, away from real topic links. WebKit
    // on Windows can consume the next primary click to exit autoscroll.
    await summary.click();
    await description.click({ button: 'middle' });
    await expect(page).toHaveURL(/\/c\/phone-rows$/);
    await expect(details, 'a middle press is not a dismissal').toHaveAttribute('open', '');
  });

  test('prints what is out of the ordinary beside its name', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-attic');
    const at = await drawn(page, PARTS);
    inLine(at, ['name', 'facts', 'details'], 'a private, archived board');
    expect(await drawnWords(page.locator(PARTS.facts))).toMatch(/^Private ?Archived$/);
    await expect(page.locator('[data-archived-banner]')).toBeVisible();
  });

  test('opens a topic from its first letter beside the read toggle', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const title = page.getByRole('link', { name: 'Which night suits the most people for the winter walk?', exact: true });
    const path = await title.evaluate((link) => (link as HTMLAnchorElement).pathname);
    for (const width of [861, 900, 1023, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const hits = await page.locator('.thread-row-board', { hasText: /winter walk|Moving the weekly digest/ }).evaluateAll((rows) => rows.map((row) => {
        const link = row.querySelector('.thread-title')!, toggle = row.querySelector('.unread-toggle')!;
        const title = link.getClientRects()[0]!, button = toggle.getBoundingClientRect();
        return button.width >= 24 && button.right <= title.left &&
          toggle.contains(document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2)) &&
          link.contains(document.elementFromPoint(title.left + 2, title.top + 12));
      }));
      expect(hits, `${width}px: the dot or ring and the first letter each take their own clicks`).toEqual([true, true]);
    }
    await page.setViewportSize({ width: 900, height: 800 });
    const box = (await title.boundingBox())!;
    await page.mouse.click(box.x + 2, box.y + 12);
    await expect(page).toHaveURL((url) => url.pathname === path);
    fixture('setup');
  });

  test('shows a ring where a read topic can be marked unread', async ({ page, browser, baseURL }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const row = page.locator('.thread-row-board', { hasText: 'Exporting a season of notes' });
    const ring = row.locator('.unread-toggle');
    const seen = () => ring.locator('.unread-ring').evaluate((el) => Number(getComputedStyle(el).opacity) > .9);
    await page.mouse.move(700, 90);
    await expect.poll(seen, 'a read topic says nothing by itself').toBe(false);
    await row.hover({ position: { x: 700, y: 30 } });
    await expect.poll(seen, 'until you point at it').toBe(true);
    const at = await row.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el.querySelector('.thread-title')!);
      const mark = el.querySelector('.unread-ring')!.getBoundingClientRect(), title = words.getBoundingClientRect();
      return { clear: title.left - mark.right, across: mark.left, level: Math.abs((mark.top + mark.bottom) / 2 - (title.top + title.bottom) / 2) };
    });
    expect(at.clear >= 4 && at.across >= LIST && at.level <= 2, `in the margin, level with the title: ${JSON.stringify(at)}`).toBe(true);
    await page.mouse.move(700, 90);
    await expect.poll(seen).toBe(false);
    await row.locator('.thread-title').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(ring).toBeFocused();
    await expect.poll(seen, 'or reach it by key').toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.locator('.thread-row-board', { hasText: 'Exporting a season of notes' }).locator('.unread-dot')).toBeVisible();

    const touch = await browser.newContext({ baseURL, viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: 'reduce' });
    const tablet = await touch.newPage();
    await signInAs(tablet, 'perry@retro.test');
    await tablet.goto('/c/phone-rows');
    const there = tablet.locator('.thread-row-board', { hasText: 'Moving the weekly digest' }).locator('.unread-toggle');
    if (await tablet.evaluate(() => matchMedia('(hover: none)').matches)) { expect(Number(await there.locator('.unread-ring').evaluate((el) => getComputedStyle(el).opacity)), 'a finger can\'t point').toBeGreaterThan(.9); }
    expect((await answers(there)).height).toBeGreaterThanOrEqual(40);
    await touch.close();
    fixture('setup');
  });

  test('tells a visitor how to join in without a box', async ({ page }) => {
    await page.goto('/c/phone-rows');
    const line = page.locator('.board-view .joinbar');
    await expect(line.getByRole('link', { name: 'log in' })).toBeVisible();
    expect(await line.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.backgroundColor]; })).toEqual(['0px', 'rgba(0, 0, 0, 0)']);
    inLine(await drawn(page, PARTS), ['name', 'details'], 'a visitor');
  });
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`board and tag links ${javaScriptEnabled ? 'with' : 'without'} scripts`, () => {
    test.use({ javaScriptEnabled });

    test('the legacy new-topic target reveals the board’s New topic link', async ({ page }) => {
      await signInAs(page, 'perry@retro.test');
      await page.goto('/c/phone-rows#new-topic');
      const link = page.locator('#new-topic');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', '/compose?board=phone-rows&return=%2Fc%2Fphone-rows');
    });

    test('tag removal returns to Discussions with the same order and Unread filter', async ({ page }) => {
      await signInAs(page, 'perry@retro.test');
      await page.goto('/tags/phone-ideas?sort=newest&unread=1');
      await page.locator('details.discussion-control > summary').filter({ hasText: 'Tags' }).click();
      await page.getByRole('link', { name: 'Remove Ideas filter', exact: true }).click();
      await expect(page).toHaveURL(/\/discussions\?sort=newest&unread=1$/);
      await expect(page.locator('.discussion-lens [aria-current="page"]')).toHaveText('Unread');
      await expect(page.locator('.discussion-chip')).toHaveCount(0);
    });
  });
}

test.describe('a tag', () => {
  test('has its name and Follow on one line, then what it is about, its tools and its topics', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/tags/phone-access');
    const at = await drawn(page, {
      mark: '.subject-title .primary-tag-dot', name: '.subject-title', follow: '.header-follow button', about: '.tag-description', all: '.discussion-lens a:first-child',
      order: '.discussion-control:not(:last-of-type) > summary', subjects: '.discussion-control:last-of-type > summary',
    });
    inLine(at, ['name', 'follow'], 'a tag');
    expect(at.mark!.left).toBeCloseTo(LIST + GUTTER, 0);
    expect(await style(page, '.subject-title', 'font-size')).toBe('24px');
    // The name is 30px high in the middle of its line.
    expect(at.about!.top, 'the description is under the name').toBeGreaterThanOrEqual(LINE + 15);
    for (const tool of [at.all!, at.order!, at.subjects!]) { expect(tool.top).toBeGreaterThanOrEqual(at.about!.bottom - 1); }
    expect(new Set([at.all!, at.order!, at.subjects!].map((tool) => Math.round(middle(tool)))).size, 'the tools share a line').toBe(1);
    await expect(page.locator('.breadcrumb')).toHaveCount(0);
    await expect(page.locator('.discussion-chip'), 'the page is the filter').toHaveCount(0);
    const rows = await listed(page);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map(({ subject }) => subject?.text ?? null), 'a row does not repeat the tag it is listed under').not.toContain('Accessibility and assistive technology');
    const help = (await page.locator('[data-tag-follow-help]:visible').boundingBox())!;
    expect(help.y, 'what following does is said after the list').toBeGreaterThanOrEqual(rows.at(-1)!.row!.bottom);
    await expect(page.locator('[data-tag-follow-help]')).toHaveCount(1);

    await page.getByRole('button', { name: /Follow/ }).click();
    await expect(page.locator('.header-follow button')).toHaveText(/Following/, { useInnerText: true });
    await expect(page.locator('.header-follow button')).toHaveAccessibleName(/Unfollow tag/);
    await page.locator('.header-follow button').click();
    await expect(page.locator('.header-follow button')).toHaveAccessibleName(/^Follow tag/);
  });

  test('reads the same to a visitor, without Follow', async ({ page }) => {
    await page.goto('/tags/phone-access');
    const at = await drawn(page, { name: '.subject-title', create: '.discussion-create', order: '.discussion-control:not(:last-of-type) > summary' });
    inLine(at, ['name'], 'a visitor');
    expect(at.name!.left).toBeCloseTo(LIST + GUTTER, 0);
    expect(middle(at.create!), 'New topic starts the tools').toBeCloseTo(middle(at.order!), -0.3);
    expect(at.create!.left).toBeCloseTo(LIST + GUTTER, 0);
    await expect(page.locator('.breadcrumb')).toHaveCount(0);
  });
});

test('every list keeps its words whole in a narrow window and with enlarged text', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  for (const [width, doubled] of [[861, false], [1024, false], [1920, false], [861, true], [1280, true]] as const) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ['/discussions', '/discussions?tag=phone-ideas', '/c/phone-rows', '/tags/phone-access']) {
      await page.goto(route);
      if (doubled) { await enlarge(page); }
      const where = `${route} at ${width}px${doubled ? ', doubled' : ''}`;
      await expect.poll(() => sideways(page), where).toBeLessThanOrEqual(0);
      expect(await splitWords(page, '.main'), where).toEqual([]);
      expect(await crushedLines(page, '.main'), where).toEqual([]);
      expect(await printedOver(page, '.main'), where).toEqual([]);
      if (!doubled) {
        expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
        const [line, rows] = [await drawn(page, { line: '.forum-subheader, .board-view h1' }), await listed(page)];
        expect(rows[0]!.row!.width, `${where}: a list is at most 1000px and its margins`).toBeLessThanOrEqual(1064);
        expect(line.line, where).toBeDefined();
      }
    }
  }
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('both menus open, and nothing is out of reach', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/discussions?tag=phone-ideas');
      for (const menu of await page.locator('details.discussion-control').all()) {
        await menu.locator('summary').click();
        const panel = menu.locator('.inbox-menu-panel');
        await expect(panel).toBeVisible();
        const box = (await panel.boundingBox())!;
        expect(box.x >= 0 && box.x + box.width <= width, `${width}px: the menu is inside the window`).toBe(true);
        await menu.locator('summary').click();
      }
      await page.goto('/c/phone-rows');
      await page.locator('.board-details > summary').click();
      await expect(page.locator('.board-details-panel')).toBeVisible();
    }
  });
});

test('topics stand on the page\'s own color when a theme lays a picture behind it', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  for (const route of ['/discussions', '/c/phone-rows']) {
    await page.goto(route);
    expect(await overPicture(page, ':is(.discussion-list, .board-topics-list)'), route).toEqual([]);
    await expect(page.locator('body'), `${route}: the picture is there`).toHaveCSS('background-image', /^url\(/);
  }
});

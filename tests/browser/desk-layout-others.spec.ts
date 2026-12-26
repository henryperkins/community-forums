import { expect, test, type Page } from '@playwright/test';
import {
  crushedLines, drawn, drawnWords, enlarge, expectPostDestination, fixture, inOrder, level, middle, outOfReach, overlaps, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style, wordsOf,
  type Box, type Part, type Rect,
} from './phone-layout-helpers';

/**
 * The other lists on a computer (ADR 0078): Notifications, Search, Following,
 * saved feeds, Top contributors, Tags, Members online and Connections, for a
 * member and for a visitor.
 *
 * Each starts with the line every page starts with: its name, what you can
 * choose beside it, its other tools at the end. Its rows follow at once, words
 * between hairlines, and what the list means is said once, after it.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const HEADER = 56, LINE = 56;
const READER = 'perry@retro.test';
const NAME = '.forum-page-title';

/** The page's own column at this width: from its margin on, at most 1000px. */
const column = (page: Page) => page.evaluate(() => {
  const main = document.querySelector('.main')!.getBoundingClientRect();
  const gutter = parseFloat(getComputedStyle(document.querySelector('.forum-subheader')!).paddingInlineStart);
  return { left: main.left + gutter, right: Math.min(main.right - gutter, main.left + gutter + 1000) };
});
/** Whatever scrolls by itself inside the page, beside the list of boards. */
const scrollers = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('.app-shell, .main, .main *'))
  .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1).map((el) => el.className));
const plain = async (page: Page, where: string) => {
  expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
  expect(await crushedLines(page, '.main'), where).toEqual([]);
  expect(await splitWords(page, '.main'), where).toEqual([]);
  expect(await sideways(page), where).toBeLessThanOrEqual(0);
};

// Each page asks once who is online, and that shares a visit limit with
// Members online, which these checks would reach by opening so many pages.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the computer layout');
  await quietPresence(page);
});
test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });

test.describe('every list', () => {
  const MEMBER: Array<[string, string, string]> = [
    ['/notifications', 'Notifications', '.notification-list'], ['/?pane=notices', 'Notifications', '.notification-list'], ['/search?q=missing', 'Search forums', '.search-results'],
    ['/feed', 'Following', '.feed-list'], ['/leaderboard', 'Top contributors', '.leaderboard-list'], ['/tags', 'Tags', '.tag-catalogue-group'], ['/?pane=tags', 'Tags', '.tag-catalogue-group'],
    ['/users-online', 'Who is online', '.presence-grid'], ['/?pane=connections', 'Connections @perry', '.directory-people-list'],
  ];
  const VISITOR: Array<[string, string, string]> = [
    ['/search?q=weekly', 'Search forums', '.search-results'], ['/leaderboard', 'Top contributors', '.leaderboard-list'], ['/tags', 'Tags', '.tag-catalogue-group'], ['/?pane=tags', 'Tags', '.tag-catalogue-group'],
    ['/users-online', 'Who is online', '.presence-grid'], ['/?pane=connections', 'Connections', '.directory-signin-state'], ['/?pane=notices', 'Notifications', '.directory-signin-state'],
  ];

  for (const [who, lists] of [['a member', MEMBER], ['a visitor', VISITOR]] as const) {
    test(`starts with the page's line and goes straight on to its rows, for ${who}`, async ({ page }) => {
      if (who === 'a member') { await signInAs(page, READER); }
      for (const width of [1280, 1920, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        for (const [route, name, list] of lists) {
          await page.goto(route);
          const where = `${route} at ${width}px`, at = await column(page);
          await expect(page.getByRole('heading', { level: 1 }), where).toHaveCount(1);
          await expect(page.getByRole('heading', { level: 1 }), where).toHaveAccessibleName(route === '/feed' ? 'Following' : new RegExp(`^${name}(, \\d+ unread)?$`));
          const line = (await drawn(page, { line: '.forum-subheader', rows: list, title: NAME })) as Record<string, Rect>;
          expect([line.line.top, line.line.height % LINE === 0 || width < 1100], where).toEqual([HEADER, true]);
          if (width >= 1280) { expect(line.line.height, `${where}: one line`).toBe(LINE); }
          if (route === '/feed') { expect(line.title, 'the lit view names it').toBeUndefined(); } else {
            expect([line.title.left, await style(page.locator(NAME), 'font-size'), await style(page.locator(NAME), 'font-weight')], where).toEqual([at.left, '24px', '700']);
            level(await wordsOf(page.locator(NAME)), HEADER + LINE / 2, `${where}: its name is in the middle of the first line`);
          }
          // Nothing stands between the line and what the page is for.
          expect([line.rows.top - line.line.bottom, line.rows.left, line.rows.right], where).toEqual([0, at.left, at.right]);
          expect(await scrollers(page), `${where}: the page scrolls, and nothing in it`).toEqual([]);
          // What both widths need is printed once.
          expect(await page.locator('.main :is(.phone-only, .wide-only):not(.lb-handle)').evaluateAll((all) => all.map((el) => el.outerHTML.slice(0, 90))), where).toEqual([]);
          await plain(page, where);
        }
      }
    });
  }

  test('says what it means once, after its rows', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [route, last, note, words] of [
      ['/notifications', '.notification-row:last-child', '.notification-prose', 'Topics you follow are in your inbox. Notification settings'],
      ['/leaderboard', '.leaderboard-row:last-child', '.lb-note', 'Members are ranked by the appreciation they receive. It is recognition only: it unlocks nothing, and you can keep yourself off this list at any time.'],
      ['/?pane=connections', '.directory-people-list > li:last-child', '.connections-note', 'Read new topics from people you follow in the Following feed.'],
      ['/feed', '.feed-item:last-child', '.feed-note', 'Recent activity from people, boards, and tags you follow.'],
      ['/feed?view=latest', '.feed-item:last-child', '.feed-note', 'Recent visible community activity.'],
    ] as const) {
      await page.goto(route);
      await expect(page.locator(note), route).toHaveText(words);
      const at = await drawn(page, { last, note }) as Record<string, Rect>;
      expect(at.note.top, route).toBeGreaterThanOrEqual(at.last.bottom - 1);
      expect([await style(page.locator(note), 'font-size'), await style(page.locator(note), 'background-color')], route).toEqual(['14px', 'rgba(0, 0, 0, 0)']);
    }
  });

  test('gives a page of text the same line, and a width to read', async ({ page }) => {
    for (const width of [1280, 1920, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/privacy');
      const where = `${width}px`, at = await column(page);
      const { line, text } = await drawn(page, { line: '.forum-subheader', text: '.content-page > section' }) as Record<string, Rect>;
      expect([line.top, line.height, text.left], where).toEqual([HEADER, LINE, at.left]);
      expect([text.width >= 400, text.width <= 720], `${where}: a line of ${text.width}px`).toEqual([true, true]);
      level(await wordsOf(page.locator(NAME)), HEADER + LINE / 2, where);
      await plain(page, where);
    }
  });

  test('wraps enlarged text instead of cutting it', async ({ page }) => {
    await signInAs(page, READER);
    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [route] of [...MEMBER, ['/search'], ['/search?q=questions&tag=phone-access']]) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        await expect.poll(() => sideways(page), where).toBeLessThanOrEqual(0);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        const tools = await page.locator('.forum-subheader').evaluate((line) => Array.from(line.querySelectorAll<HTMLElement>('h1, .plain-choices > a, .list-search, summary, .search-count')).filter((el) => el.checkVisibility()).map((el, i) => {
          const box = el.getBoundingClientRect();
          return { name: `${i} ${el.className || el.tagName}`, left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
        }));
        expect(overlaps(tools as Box[]), where).toEqual([]);
        for (const tool of tools) { expect(tool.right, `${where}: ${tool.name}`).toBeLessThanOrEqual(width); }
      }
    }
  });
});

test.describe('notifications', () => {
  const PARTS = { row: '', icon: '.notification-icon .icon', actor: '.notification-actor', message: '.notification-message', time: 'time', topic: '.notification-context', dot: '.notification-unread-dot' };
  const TOOLS = { name: NAME, all: '.notification-toolbar .plain-choices > a:nth-child(1)', unread: '.notification-toolbar .plain-choices > a:nth-child(2)', more: '.notification-action-menu > summary', mark: '.notification-action-menu > summary > .icon' };
  test.beforeEach(async ({ page }) => { await signInAs(page, READER); });

  test('are one line each: what kind, who did what to which topic, and when', async ({ page }) => {
    for (const width of [1280, 1920, 1024, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/notifications');
      const where = `${width}px`, at = await column(page);
      const line = await drawn(page, TOOLS) as Record<keyof typeof TOOLS, Rect>;
      expect(Object.keys(line), where).toEqual(['name', 'all', 'unread', 'more', 'mark']);
      for (const [what, box] of Object.entries({ all: line.all, unread: line.unread, more: line.more })) {
        expect([box.height >= 44, box.width >= 43.5], `${where}: ${what}`).toEqual([true, true]);
        level(box, HEADER + LINE / 2, `${where}: ${what} is on the name's line`);
      }
      expect(line.all.left - line.name.right, `${where}: the choice stands beside the name`).toBeLessThanOrEqual(24);
      expect(line.mark.right, `${where}: the menu's mark ends where the rows do`).toBe(at.right);

      const rows = await rowsOf(page, '.notification-row', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
      expect(rows, where).toHaveLength(7);
      expect(rows[0].actor?.text).toBe('Wren');
      const events = page.locator('.notification-body');
      await expect(events.nth(1)).toHaveText(/reacted to your post\s+in\s+\S/, { useInnerText: true });
      await expect(events.last()).toHaveText(/started a topic\s+·\s+\S/, { useInnerText: true });
      for (const { row, icon, actor, message, time, topic, dot } of rows) {
        const what = `${where}: ${message.text} ${topic?.text ?? ''}`;
        expect([row.left, row.right, row.height >= 44], what).toEqual([at.left, at.right, true]);
        const words = await wordsOf(page.locator('.notification-row').nth(rows.findIndex((one) => one.row.top === row.top)).locator('.notification-body'));
        expect(words.left, `${what}: its words share an edge`).toBe(at.left + 32);
        expect([message.size, time.size, topic?.size ?? 16], `${what} type`).toEqual([16, 14, 16]);
        expect([time.right, words.right <= time.left - 12], `${what}: the time ends the first line`).toEqual([at.right, true]);
        level(icon, row.top + 22, `${what}: its kind is on the first line`);
        expect([icon.width, icon.height]).toEqual([20, 20]);
        if (actor) { expect(actor.weight).toBe(600); }
        level(time, row.top + 22, `${what}: and so is the time`);
        // One sample topic is named with a word of ninety letters.
        if (width >= 1280 && !/wrappingwrapping/.test(what)) { expect(row.height, `${what}: one line`).toBeLessThanOrEqual(45); }
        if (topic) {
          expect(topic.weight, `${what}: bold while it is unread`).toBe(dot ? 700 : 600);
          expect(topic.text, `${what}: without quotation marks`).not.toMatch(/[“”"]/);
        }
        if (dot) {
          expect([dot.width, dot.height, dot.right <= at.left], `${what}: the dot sits in the margin`).toEqual([8, 8, true]);
          level(dot, icon, `${what}: beside its first line`, 1);
        }
      }
      expect(rows.map(({ dot }) => dot !== null), where).toEqual([true, false, true, false, false, false, false]);
    }
    await expect(page.locator('.notification-row').first()).toHaveText(/Wren replied to\s+Boots or shoes for wet ground/);
    await expect(page.locator('.notification-open').first()).toHaveAccessibleName(/^Unread\. ?Wren replied to.*Boots or shoes for wet ground.*Open notification\..*4\d minutes ago$/);
    for (const [part, no] of [['.notification-icon', 'circle'], ['.notification-open', 'box']] as const) {
      expect([await style(page.locator(part).first(), 'background-color'), await style(page.locator(part).first(), 'border-top-width')], `no ${no}`).toEqual(['rgba(0, 0, 0, 0)', '0px']);
    }
  });

  test('a second digit in the time still leaves room for the event at doubled text', async ({ page }) => {
    await page.goto('/notifications');
    await enlarge(page);
    const reaction = page.locator('.notification-row').nth(1);
    await expect(reaction).toContainText('reacted to your post');
    // Hold the sample still as the real event goes from 9h to 10h.
    await reaction.locator('.notification-actor').evaluate(el => { el.textContent = 'Ben Hall'; });
    await reaction.locator('.notification-context').evaluate(el => { el.textContent = 'Boots or shoes for wet ground'; });
    await reaction.locator('time [aria-hidden]').evaluate(el => { el.textContent = '10h'; });
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const where = `${width}px with doubled text`;
      await expect.poll(() => reaction.evaluate(el => el.getBoundingClientRect().height), where).toBeLessThanOrEqual(69);
      const { mark, rows } = await drawn(page, { mark: TOOLS.mark, rows: '.notification-list' });
      expect(rows!.width, where).toBeGreaterThan(1180);
      expect(rows!.width, where).toBeLessThanOrEqual(40 * 32);
      expect(mark!.right, where).toBeCloseTo(rows!.right, 0);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
  });

  test('keep every control of the page, at both addresses', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/notifications');
    const words = (await drawnWords(page.locator('.main'))).replace(/\s+/g, ' ');
    await page.goto('/?pane=notices');
    expect((await drawnWords(page.locator('.main'))).replace(/\s+/g, ' '), 'one list, however you came to it').toBe(words);
    await expect(page.locator('.notification-toolbar .plain-choices a[aria-current="page"]')).toHaveText('All');

    for (const [route, unread] of [['/notifications', /\/notifications\?filter=unread$/], ['/?pane=notices', /pane=notices&filter=unread$/]] as const) {
      await page.goto(route);
      await page.locator(TOOLS.more).click();
      const menu = page.locator('.notification-action-menu .inbox-menu-panel');
      await expect(menu.getByRole('button')).toHaveText(['Mark all read', 'Clear all']);
      expect(await outOfReach(menu), route).toEqual([]);
      await page.keyboard.press('Escape');
      const last = page.locator('.notification-row form').last();
      const oldest = (await last.getAttribute('action'))!.match(/\d+/)![0];
      await page.goto(`${route}${route.includes('?') ? '&' : '?'}before=${oldest}`);
      await expect(page.getByText('No older notifications.', { exact: true })).toBeVisible();
      const latest = page.locator('.notification-panel').getByRole('link', { name: 'Latest', exact: true });
      await latest.click();
      await expect(page.locator('.notification-row')).toHaveCount(7);
      await page.locator(TOOLS.unread).click();
      await expect(page).toHaveURL(unread);
      await expect(page.locator('.notification-row')).toHaveCount(2);
    }
    const topic = page.locator('.notification-context').first();
    await topic.hover();
    await expect(topic).toHaveCSS('text-decoration-line', 'underline');
  });
});

test.describe('search', () => {
  const FIELD = '.search-query-well';
  const tool = (which: number) => `.search-menus > details:nth-of-type(${which}) > summary`;
  const TOOLS = { name: NAME, field: '.search-input-row', count: '.search-count', scope: tool(1), subject: tool(2), order: tool(3) };
  const PARTS = { row: '', title: '.search-result-title', kind: '.search-result-kind', words: '.search-result-snippet', where: '.search-result-byline' };

  test('has its field and its choices on the page\'s line, and an answer is two or three lines', async ({ page }) => {
    for (const who of ['a member', 'a visitor']) {
      if (who === 'a member') { await signInAs(page, READER); } else { await page.context().clearCookies(); }
      for (const width of [1280, 1920, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/search?q=missing');
        const where = `${who}, ${width}px`, at = await column(page);
        const line = await drawn(page, TOOLS) as Record<keyof typeof TOOLS, Rect>;
        expect(Object.keys(line), where).toEqual(['name', 'field', 'count', 'scope', 'subject', 'order']);
        level(line.field, HEADER + LINE / 2, `${where}: the field is on the name's line`);
        expect([line.field.height, line.field.width >= 250, line.field.left >= line.name.right + 16], where).toEqual([36, true, true]);
        await expect(page.locator(FIELD), 'the page is for searching').toBeFocused();
        // Everything on one line where it fits, else the choices under the field.
        const second = width < 1280 ? LINE : 0;
        for (const part of ['count', 'scope', 'subject', 'order'] as const) { level(line[part], HEADER + LINE / 2 + (second ? 48 : 0), `${where}: ${part}`, second ? 6 : 2); }
        const chevron = await page.locator(`${TOOLS.order} > .icon`).evaluate((el) => el.getBoundingClientRect().right);
        expect(Math.abs(chevron - at.right), `${where}: the line ends where the rows do`).toBeLessThanOrEqual(2);
        expect(overlaps(Object.entries(line).map(([name, box]) => ({ name, ...box }) as Box)), where).toEqual([]);

        const rows = await rowsOf(page, '.search-result', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
        expect(rows.length, where).toBeGreaterThanOrEqual(8);
        for (const { row, title, kind, words, where: board } of rows) {
          const what = `${where}: ${title.text}`;
          expect([row.left, row.right], what).toEqual([at.left, at.right]);
          expect([title.left, title.size, title.weight], what).toEqual([at.left, 17, 600]);
          expect([words.size, words.lines <= 2, words.width <= 760], what).toEqual([15, true, true]);
          expect([kind.size, /^(Topic|Reply)$/.test(kind.text), kind.left > title.right, kind.top < title.bottom], what).toEqual([14, true, true, true]);
          expect([board.size, board.left, /^\S/.test(board.text)], what).toEqual([14, at.left, true]);
          expect([words.top >= title.bottom - 1, board.top >= words.bottom - 1], `${what}: where it is comes last`).toEqual([true, true]);
        }
      }
    }
    // Anywhere on a result opens it; its board opens the board.
    await page.setViewportSize({ width: 1280, height: 800 });
    const first = page.locator('.search-result').first(), box = (await first.boundingBox())!;
    const topic = (await first.locator('.search-result-title').getAttribute('href'))!;
    await page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
    await expect(page).toHaveURL(new RegExp(`${topic.replace(/[/?#.]/g, '\\$&')}$`));
    await page.goBack();
    await first.locator('time[title]').click();
    await expect(page).toHaveURL(new RegExp(`${topic.replace(/[/?#.]/g, '\\$&')}$`));
    await page.goBack();
    const board = first.locator('.search-result-byline > a');
    const destination = await board.getAttribute('href');
    await board.click();
    await expect(page).toHaveURL(new URL(destination!, page.url()).href);
  });

  test('shows literal matches and their sources, and can broaden a search without losing the words', async ({ page }) => {
    await signInAs(page, READER);
    await page.goto('/search?q=notes');
    const result = page.locator('.search-result[data-result-kind="thread"]').filter({ hasText: 'Exporting a season of notes' }).first();
    await expect(result.locator('.search-result-title mark')).toHaveText('notes');
    await expect(result.locator('.search-result-title')).toHaveAccessibleDescription('Topic');
    await expect(result.locator('.search-result-kind')).toHaveText('Topic');
    await expect(result.locator('.search-result-byline > a')).toHaveText('Field notes');
    await expect(result.locator('.search-author')).toBeVisible();
    await expect(result.locator('time[datetime]')).toBeVisible();
    await page.goto('/search?q=missing&scope=replies');
    const reply = page.locator('.search-result[data-result-kind="post"]').first();
    await expect(reply.locator('.search-result-snippet mark').first()).toHaveText(/^missing$/i);
    await expect(reply.locator('.search-result-title')).toHaveAccessibleDescription('Reply');
    await expect(reply.locator('.search-result-kind')).toHaveText('Reply');
    await expect(reply.locator('.search-result-byline > a')).toBeVisible();
    await expect(reply.locator('.search-result-byline .phone-label')).toBeHidden();
    await page.goto('/search?q=zzzzzz&scope=topics&tag=phone-exports&order=newest');
    await page.getByRole('link', { name: 'Search without filters' }).click();
    await expect(page).toHaveURL(/\/search\?q=zzzzzz&scope=everything&order=newest$/);
    await expect(page.locator(FIELD)).toHaveValue('zzzzzz');
    await expect(page.locator('.search-form .chip')).toHaveCount(0);
    await expect(page.locator('.search-broaden')).toHaveAttribute('href', '/?pane=boards');
  });

  test('takes a result’s title before its board with the Tab key, as they are drawn', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/search?q=notes');
    const rows = page.locator('.search-result');
    const [title, board, next] = [rows.first().locator('.search-result-title'), rows.first().locator('.search-result-byline a'), rows.nth(1).locator('.search-result-title')];
    expect((await board.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y);
    await title.focus();
    for (const stop of [board, next]) {
      await page.keyboard.press('Tab');
      await expect(stop).toBeFocused();
    }
  });

  test('the search menus stay inside the scrollbar gutter and return focus to their controls', async ({ page }) => {
    await signInAs(page, READER);
    await page.goto('/search?q=notes');
    for (const size of [16, 32]) {
      await page.evaluate(px => { document.documentElement.style.fontSize = px + 'px'; }, size);
      for (const width of [861, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const trigger of [TOOLS.scope, TOOLS.subject, TOOLS.order]) {
          const button = page.locator(trigger);
          await button.press('Enter');
          const menu = page.locator('.search-menus details[open] .inbox-menu-panel');
          await expect(menu).toBeVisible();
          const bounds = await menu.evaluate(panel => {
            const box = panel.getBoundingClientRect(), opener = panel.previousElementSibling!.getBoundingClientRect();
            const edge = document.documentElement.getBoundingClientRect().right;
            return { left: box.left, right: edge - box.right, offset: box.left - Math.max(8, opener.right - box.width) };
          });
          const where = `${width}px, ${size}px type, ${trigger}`;
          expect(bounds.left, where).toBeGreaterThanOrEqual(7);
          expect(bounds.right, where).toBeGreaterThanOrEqual(7);
          expect(Math.abs(bounds.offset), where).toBeLessThanOrEqual(1);
          const last = menu.locator('button, a').last();
          await last.focus();
          await expect(last).toBeInViewport({ ratio: 0.99 });
          expect(await outOfReach(menu), where).toEqual([]);
          await page.keyboard.press('Escape');
          await expect(button).toBeFocused();
        }
      }
    }
  });

  test('takes typed words along with a choice, and says what is on and what is wrong', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/search');
    await expect(page.getByText('Search topic titles and replies across every board you can read.')).toBeVisible();
    await expect(page.locator(FIELD)).toHaveAccessibleDescription('Use at least three characters.');
    await expect(page.locator(TOOLS.count)).toHaveCount(0);
    const panel = (which: number) => page.locator(`.search-menus > details:nth-of-type(${which}) .inbox-menu-panel`);

    await page.locator(FIELD).fill('season');
    await page.locator(TOOLS.subject).click();
    await expect(panel(2).getByRole('heading', { name: 'Filter by tag' })).toBeVisible();
    await expect(panel(2).getByRole('link', { name: 'Browse all tags' })).toHaveAttribute('href', '/tags');
    await expect(panel(2).getByRole('button', { name: 'Any tag' })).toHaveAttribute('aria-current', 'true');
    expect(await outOfReach(panel(2)), 'every subject can be reached').toEqual([]);
    await panel(2).getByRole('button', { name: 'Exports', exact: true }).click();
    await expect(page).toHaveURL(/tag=phone-exports$/);
    await page.waitForLoadState();
    await expect(page.locator(FIELD)).toHaveValue('season');
    const chip = page.getByRole('link', { name: 'Remove Exports' });
    const at = await drawn(page, { field: TOOLS.field, chip: '.search-form .chip', rows: '.search-results' }) as Record<string, Rect>;
    expect([at.chip.top >= at.field.bottom, at.chip.left, at.rows.top >= at.chip.bottom], 'a subject that is on stands under the words').toEqual([true, at.field.left, true]);

    await page.locator(FIELD).fill('notes');
    await page.locator(TOOLS.scope).click();
    await expect(panel(1).getByRole('button')).toHaveText(['Everything', 'Topics', 'Replies', 'Mine']);
    await expect(panel(1).locator('[aria-current="true"]'), 'the one in use is marked').toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await panel(1).getByRole('button', { name: 'Topics', exact: true }).click();
    await expect(page.locator(TOOLS.scope)).toHaveText('Topics');
    for (const button of [TOOLS.scope, TOOLS.subject]) {
      await expect(page.locator(button)).toHaveCSS('background-color', 'rgb(232, 239, 255)');
      await expect(page.locator(button)).toHaveCSS('font-weight', '600');
    }
    await expect(page.locator(TOOLS.order)).not.toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(page.locator('.search-result-title')).toHaveText(['Exporting a season of notes']);
    await expect(page.locator(TOOLS.count)).toHaveText('1 result');
    await page.locator(TOOLS.order).click();
    expect(await outOfReach(panel(3))).toEqual([]);
    await panel(3).getByRole('button', { name: 'Newest', exact: true }).click();
    await expect(page.locator(TOOLS.order)).toHaveText('Newest');
    await chip.click();
    await expect(chip).toHaveCount(0);
    await expect(page.locator(TOOLS.subject)).not.toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(page.locator(TOOLS.order)).toHaveCSS('background-color', 'rgb(232, 239, 255)');
    await expect(page.locator(TOOLS.scope), 'a choice keeps the others').toHaveText('Topics');

    await page.goto('/search?q=season&scope=topics&tag=phone-exports');
    await page.locator(FIELD).fill('notes');
    await page.locator(TOOLS.subject).click();
    await panel(2).getByRole('button', { name: 'Any tag' }).click();
    await expect(page.locator(FIELD)).toHaveValue('notes');
    await expect(page.locator(TOOLS.scope)).toHaveText('Topics');
    await expect(page.locator('.search-form .chip')).toHaveCount(0);

    await page.goto('/search?q=ab');
    const wrong = await drawn(page, { said: '[role="alert"]', field: TOOLS.field }) as Record<string, Rect>;
    await expect(page.getByRole('alert')).toHaveText('Search phrases must be at least 3 characters.');
    expect([wrong.said.top >= wrong.field.bottom, wrong.said.left], 'right under the words it is about').toEqual([true, wrong.field.left]);
    await page.goto('/search?q=zzzzzz');
    await expect(page.locator(TOOLS.count)).toHaveText('0 results');
    await expect(page.getByText('Nothing matches that.')).toBeVisible();

    await page.goto('/search?q=questions');
    const [subject] = await rowsOf(page, '.tag-catalogue-list > li', { row: '', dot: '.primary-tag-dot', name: 'strong', count: '.tag-count', followed: '.tag-followed' }) as Array<Record<string, Part>>;
    expect([subject.name.text, subject.name.size, subject.dot.width, subject.count.text.replace(/\d+/, 'N'), subject.followed.text]).toEqual(['Questions', 16, 12, 'N topics', 'Following']);
    await expect(page.getByRole('heading', { name: 'Matching tags' }), 'what they are is read out').toBeAttached();
  });
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`profile, feed and search times ${javaScriptEnabled ? 'with' : 'without'} scripts`, () => {
    test.use({ javaScriptEnabled });

    test('exposes the exact time above the row link and keeps the post destination', async ({ page }) => {
      await signInAs(page, READER);
      for (const [route, selector, title] of [
        ['/u/wren', '.profile-activity-row', '.profile-activity-title'],
        ['/u/wren?tab=threads', '.profile-row', '.profile-row-title'],
        ['/u/wren?tab=posts', '.profile-row', '.profile-row-title'],
        ['/feed', '.feed-item', '.feed-thread'],
        ['/feed?view=latest', '.feed-item', '.feed-thread'],
        ['/search?q=missing&scope=replies', '.search-result', '.search-result-title'],
      ] as const) {
        await page.goto(route);
        const row = page.locator(selector).first(), link = row.locator(title), time = row.locator('time');
        const destination = (await link.getAttribute('href'))!;
        // A title alone does not expose a tooltip if the row covers the time.
        await time.hover();
        await expect(row.locator('time:hover'), route).toHaveAttribute('title', / UTC$/);
        await (javaScriptEnabled ? time : link).click();
        if (destination.startsWith('/posts/')) {
          await expectPostDestination(page, destination);
        } else {
          await expect(page, route).toHaveURL(destination);
        }
      }
    });
  });
}

test.describe('following', () => {
  const PARTS = { row: '', face: '.monogram', who: '.feed-who', time: '.post-time', title: '.feed-thread', words: '.feed-excerpt', board: '.feed-board' };
  const view = (which: number) => `.feed-toolbar .plain-choices > a:nth-child(${which})`;
  let saved = '';
  test.beforeAll(() => { saved = fixture('setup').saved; });
  test.beforeEach(async ({ page }) => { await signInAs(page, READER); });

  test('gives each post its writer, board and time, then the topic and its first words', async ({ page }) => {
    for (const width of [1280, 1920, 1024, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/feed');
      const where = `${width}px`, at = await column(page), narrow = width === 861;
      const views = await drawn(page, { following: view(1), latest: view(2) }) as Record<string, Rect>;
      for (const [what, box] of Object.entries(views)) { level(box, HEADER + LINE / 2, `${where}: ${what}`); expect(box.height, `${where}: ${what}`).toBeGreaterThanOrEqual(44); }
      expect(Math.abs((await wordsOf(page.locator(view(1)))).left - at.left), `${where}: the line starts at the page's margin`).toBeLessThanOrEqual(1);

      const rows = await rowsOf(page, '.feed-item', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
      expect(rows, where).toHaveLength(20);
      for (const { row, face, who, time, title, words, board } of rows) {
        const what = `${where}: ${who.text}, ${title.text}`;
        expect([row.left, row.right], what).toEqual([at.left, at.right]);
        expect([face.left, face.width, face.height], `${what}: a face starts it`).toEqual([at.left, 32, 32]);
        expect([who.left, title.left, words.left], `${what}: its words share an edge`).toEqual(Array(3).fill(at.left + 44));
        expect([who.size, board.size, time.size, title.size, title.weight, words.size], `${what} type`).toEqual([15, narrow ? 14 : 15, 14, 16, 600, 15]);
        if (narrow) {
          inOrder([who, time], what);
          expect([board.left, board.top >= words.bottom - 1], `${what}: in a narrow window the board comes last`).toEqual([at.left + 44, true]);
        } else {
          inOrder([who, board, time], what);
          level(board, who, `${what}: the board ends the sentence`);
        }
        expect(Math.abs(time.right - at.right), `${what}: the time ends the first line`).toBeLessThanOrEqual(.5);
        expect([title.top >= who.bottom - 1, words.top >= title.bottom - 1, words.lines <= 2], what).toEqual([true, true, true]);
      }
      expect(rows[0], where).toMatchObject({ who: { text: 'Wren replied' }, board: { text: narrow ? 'Field notes' : 'in Field notes' }, title: { text: 'Read this first: how we write up a trip' } });
      if (width === 1280) { expect(rows.filter(({ row }) => row.bottom <= 800).length, 'whole ones on a laptop\'s first screen').toBeGreaterThanOrEqual(7); }
    }
    expect([await style(page.locator('.feed-item').first(), 'border-inline-start-width'), await style(page.locator('.feed-item').first(), 'box-shadow')], 'no cards').toEqual(['0px', 'none']);
    // Anywhere on a row opens the topic at that post, and the name its writer.
    await page.setViewportSize({ width: 1280, height: 800 });
    const first = page.locator('.feed-item').first(), box = (await first.boundingBox())!;
    const post = (await first.locator('.feed-thread').getAttribute('href'))!;
    await page.mouse.click(box.x + box.width - 12, box.y + box.height - 14);
    await expectPostDestination(page, post);
    await page.goBack();
    await first.getByRole('link', { name: 'Wren' }).click();
    await expect(page).toHaveURL(/\/u\/wren$/);
  });

  test('keeps both views and older pages, and says what a saved feed is made of', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/feed');
    await page.locator(view(2)).click();
    await expect(page).toHaveURL(/view=latest$/);
    await expect(page.locator('.feed-toolbar .plain-choices a[aria-current="page"]')).toHaveText('Latest');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Latest');
    await page.locator(view(1)).click();
    await page.getByRole('link', { name: /Older/ }).click();
    await expect(page).toHaveURL(/view=following&page=2$/);
    await expect(page.getByRole('link', { name: /Newer/ })).toBeVisible();

    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(saved);
      const where = `a saved feed at ${width}px`, at = await column(page);
      const line = await drawn(page, { name: NAME, manage: '.page-toolbar a[href="/settings/boards"]', made: '.feed > .board-header', rows: '.feed-list' }) as Record<string, Rect>;
      expect([line.name.left, await style(page.locator(NAME), 'font-size')], where).toEqual([at.left, '24px']);
      level(line.manage, HEADER + LINE / 2, `${where}: the way to change it`);
      expect([line.manage.height >= 44, Math.abs((await wordsOf(page.locator('.page-toolbar a[href="/settings/boards"]'))).right - at.right) <= 1], where).toEqual([true, true]);
      await expect(page.getByText('Recent activity in topics matching all selected tags.')).toBeVisible();
      for (const name of ['Field notes', 'Questions']) { await expect(page.locator('.feed > .board-header').getByRole('link', { name, exact: true })).toBeVisible(); }
      expect([line.made.left, line.made.height <= (width === 861 ? 92 : 60), line.rows.top - line.made.bottom <= 1], where).toEqual([at.left, true, true]);
      await plain(page, where);
    }
  });
});

test.describe('top contributors', () => {
  const PARTS = { row: '', rank: '.lb-rank', face: '.monogram', name: '.lb-name', handle: '.lb-handle', points: '.lb-rep', star: '.star-marker' };

  test('gives every person the same line', async ({ page }) => {
    for (const who of ['a member', 'a visitor']) {
      if (who === 'a member') { await signInAs(page, READER); } else { await page.context().clearCookies(); }
      for (const width of [1280, 1920, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/leaderboard');
        const where = `${who}, ${width}px`, at = await column(page);
        const rows = await rowsOf(page, '.leaderboard-row', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
        expect(rows.length, where).toBeGreaterThanOrEqual(4);
        for (const [i, { row, rank, face, name, handle, points, star }] of rows.entries()) {
          const what = `${where}: ${name.text}`;
          // The longest name has its handle under it in a narrow window.
          const two = width === 861 && name.text.length > 30;
          expect([row.left, row.right, row.height >= 44 && (two || row.height <= 46)], what).toEqual([at.left, at.right, true]);
          expect([rank.text, rank.right, rank.size], `${what}: places are figures that end together`).toEqual([String(i + 1), at.left + 20, 15]);
          expect([face.left, face.width, face.height], what).toEqual([at.left + 32, 32, 32]);
          expect([name.left, name.size, name.weight], what).toEqual([at.left + 76, 16, 500]);
          expect([handle.size, /^@\S+( · .+)?$/.test(handle.text)], what).toEqual([14, true]);
          expect([points.right, points.size, star !== null], what).toEqual([at.right, 15, true]);
          const parts = two ? [rank, face, points] : [rank, face, name, handle, points];
          inOrder(parts, what);
          for (const part of parts) { level(part, row, what); }
        }
        const ours = rows.map(({ name, points }) => [name.text, points.text]).filter(([name]) => /^(Wren|Bartholomew .+|Perry)$/.test(name));
        expect(ours, where).toEqual([['Wren', '12,345'], ['Bartholomew Featherstonehaugh-Cholmondeley', '64'], ['Perry', '38']]);
      }
    }
  });

  test('keeps its periods and the way to each profile', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // A visitor has the three in sight, beside the name.
    await page.goto('/leaderboard?window=month');
    const line = await drawn(page, { name: NAME, week: '.leaderboard-toolbar nav > a:nth-child(1)', month: '.leaderboard-toolbar nav > a:nth-child(2)', all: '.leaderboard-toolbar nav > a:nth-child(3)' }) as Record<string, Rect>;
    expect(Object.keys(line)).toEqual(['name', 'week', 'month', 'all']);
    for (const [what, box] of Object.entries(line)) { level(box, HEADER + LINE / 2, what); }
    expect(line.week.left - line.name.right).toBeLessThanOrEqual(24);
    await expect(page.locator('.leaderboard-toolbar nav a[aria-current="page"]')).toHaveText('Month');

    await signInAs(page, READER);
    await page.goto('/leaderboard');
    const at = await column(page), menu = page.locator('.leaderboard-window-menu');
    await expect(menu.locator('summary')).toHaveText('All time');
    await expect(menu.locator('summary')).toHaveAccessibleName('Leaderboard window: All time');
    expect(Math.abs(await menu.locator('summary > .icon').evaluate((el) => el.getBoundingClientRect().right) - at.right), 'its mark ends where the rows do').toBeLessThanOrEqual(2);
    await menu.locator('summary').click();
    await expect(menu.getByRole('link')).toHaveText(['Week', 'Month', 'All time']);
    expect(await outOfReach(menu.locator('.inbox-menu-panel'))).toEqual([]);
    const active = menu.locator('a[aria-current="page"]');
    await expect(active).toHaveText('All time');
    expect(await style(active, 'background-color'), 'the chosen period is marked').not.toBe(await style(menu.getByRole('link', { name: 'Week' }), 'background-color'));
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await style(active, 'outline-style'), 'and keeps a mark without color').toBe('solid');
    await page.emulateMedia({ forcedColors: 'none' });
    await menu.getByRole('link', { name: 'Week' }).click();
    await expect(page).toHaveURL(/window=week$/);
    await page.waitForLoadState();
    await expect(page.locator('.lb-name').filter({ hasText: 'Oona Hale' }), 'whose appreciation is older').toHaveCount(0);
    const first = (await page.locator('.leaderboard-row').first().boundingBox())!;
    await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
    await expect(page, 'anywhere on a row opens the profile').toHaveURL(/\/u\/wren$/);
  });
});

test.describe('tags', () => {
  const PARTS = { row: '', link: 'a', mark: ':is(.primary-tag-dot, .icon)', name: 'strong', followed: '.tag-followed', count: '.tag-count', about: '.tag-desc' };

  test('stand in two columns, each with its color, its name and how many topics it has', async ({ page }) => {
    for (const [who, route] of [['a member', '/tags'], ['a member', '/?pane=tags'], ['a visitor', '/tags'], ['a visitor', '/?pane=tags']]) {
      if (who === 'a member') { await signInAs(page, READER); } else { await page.context().clearCookies(); }
      for (const width of [1280, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(route);
        const where = `${who}, ${route}, ${width}px`, at = await column(page), columns = width === 861 ? 1 : 2;
        const line = await drawn(page, { name: NAME, box: '.tag-catalogue-filter', button: '.tag-catalogue-filter > button' }) as Record<string, Rect>;
        level(line.box, HEADER + LINE / 2, `${where}: the field is on the name's line`);
        expect([line.box.height, line.box.right, line.box.width <= 320, line.button.right <= line.box.right], where).toEqual([36, at.right, true, true]);
        expect(await page.locator('.tag-catalogue-group > h2').evaluateAll((all) => all.map((el) => [el.textContent, getComputedStyle(el).fontSize, el.getBoundingClientRect().left])), where)
          .toEqual([['Primary tags', '14px', at.left], ['Secondary tags', '14px', at.left]]);

        const rows = await rowsOf(page, '.tag-catalogue-list > li', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
        const lefts = [...new Set(rows.map(({ row }) => row.left))].sort((a, b) => a - b);
        expect([lefts.length, lefts[0], Math.max(...rows.map(({ row }) => row.right))], where).toEqual([columns, at.left, at.right]);
        for (const { row, link, mark, name, count, followed, about } of rows) {
          const what = `${where}: ${name.text}`;
          expect([link.left, link.right, link.height >= 44], `${what}: the row is the way to it`).toEqual([row.left, row.right, true]);
          expect([name.left, name.size, name.weight], what).toEqual([row.left + 26, 16, 500]);
          expect([/^\d+ topics?$/.test(count.text), count.right, count.size], `${what}: what is counted is said`).toEqual([true, row.right, 14]);
          level(mark, name, `${what}: its mark is beside its name`, 3);
          if (followed) { inOrder([name, followed, count], what); }
          if (about) { expect([about.top >= name.bottom - 1, about.left, about.size], what).toEqual([true, name.left, 14]); }
          if (width === 1280 && !about) { expect(row.height, what).toBeLessThanOrEqual(45); }
        }
        const of = (tag: string) => rows.find((row) => row.name.text === tag)!;
        expect([of('Questions').followed?.text ?? null, of('Ideas').followed, of('Questions').mark.width], where).toEqual([who === 'a member' ? 'Following' : null, null, 12]);
        expect(await style(page.locator('.tag-catalogue-list strong').first(), 'border-top-width'), 'its name has no box').toBe('0px');
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [route, found] of [['/tags', /\/tags\?q=export$/], ['/?pane=tags', /pane=tags&q=export$/]] as const) {
      await page.goto(route);
      await page.getByRole('searchbox', { name: 'Filter tags' }).fill('export');
      await page.getByRole('button', { name: 'Filter', exact: true }).click();
      await expect(page).toHaveURL(found);
      await expect(page.locator('.tag-catalogue-list strong')).toHaveText(['Exports']);
    }
    await page.goto('/tags?q=zzzz');
    await expect(page.getByText('No tags match your search.')).toBeVisible();
  });
});

test.describe('members online', () => {
  const PARTS = { row: '', link: 'a', face: '.monogram', dot: '.presence-dot', name: '.presence-name-text', you: '.presence-you', state: '.presence-sub' };
  const choice = (which: number) => `.users-online-filters > a:nth-child(${which})`;
  test.beforeEach(() => { fixture('setup'); });

  test('has its choices and its field on the line, and people in two columns', async ({ page }) => {
    for (const who of ['a member', 'a visitor']) {
      if (who === 'a member') { await signInAs(page, READER); } else { await page.context().clearCookies(); }
      for (const width of [1280, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/users-online');
        const where = `${who}, ${width}px`, at = await column(page);
        const line = await drawn(page, { name: NAME, everyone: choice(1), here: choice(2), away: choice(3), box: '.users-online-search', tally: '[data-users-online-count]', introduction: '.users-online-lede' }) as Record<string, Rect>;
        expect(Object.keys(line), `${where}: the lit choice says how many there are`).toEqual(['name', 'everyone', 'here', 'away', 'box']);
        for (const part of ['everyone', 'here', 'away'] as const) { level(line[part], HEADER + LINE / 2, `${where}: ${part}`); expect(line[part].height).toBeGreaterThanOrEqual(44); }
        expect([line.everyone.left - line.name.right <= 24, line.box.height, line.box.right], where).toEqual([true, 36, at.right]);
        if (width > 861) { level(line.box, line.name, `${where}: the field ends the line`); }

        const rows = await rowsOf(page, '.presence-grid > li', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
        const lefts = [...new Set(rows.map(({ row }) => row.left))].sort((a, b) => a - b);
        expect([lefts.length, lefts[0]], where).toEqual([width === 861 ? 1 : 2, at.left]);
        for (const { row, link, face, dot, name, state } of rows) {
          const what = `${where}: ${name.text}`;
          expect([link.left, link.right, link.height >= 44], `${what}: the row is the way to the profile`).toEqual([row.left, row.right, true]);
          expect([face.left, face.width, face.height], what).toEqual([row.left, 40, 40]);
          expect([dot.right > face.right - 11, dot.bottom > face.bottom - 11], `${what}: the dot is on the picture's edge`).toEqual([true, true]);
          expect([name.left, name.size, name.weight, state.left, state.size], what).toEqual([row.left + 52, 16, 500, row.left + 52, 14]);
        }
        const notes = await rowsOf(page, '.presence-guidance-card', { note: '' });
        expect(notes, where).toHaveLength(3);
        const lowest = Math.max(...rows.map(({ row }) => row.bottom));
        for (const { note } of notes) { expect([note!.left, note!.top >= lowest - 1, note!.size], `${where}: ${note!.text}`).toEqual([at.left, true, 14]); }
        expect(await style(page.locator('.presence-guidance-card').first(), 'border-top-width'), `${where}: a note has no box`).toBe('0px');
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator(choice(3)).click();
    await expect(page).toHaveURL(/filter=away$/);
    await expect(page.locator('.presence-grid .presence-name-text', { hasText: 'Wren' })).toHaveCount(0);
    await page.goto('/users-online');
    await page.getByLabel('Find a member').fill('wren');
    await page.keyboard.press('Enter');
    await expect(page.locator('.presence-grid .presence-name-text')).toHaveText(['Wren']);
    await expect(page.locator('[data-users-online-count]')).toHaveText('1 member');
    await page.getByRole('link', { name: 'Clear', exact: true }).click();
    await expect(page).toHaveURL(/\/users-online$/);
    await expect(page.getByRole('link', { name: 'privacy settings' })).toHaveAttribute('href', '/settings/privacy');
  });
});

test.describe('connections', () => {
  const PARTS = { row: '', face: '.monogram', name: 'a', facts: 'a + span', remove: '.linkbtn' };

  test('have both lists on the line, and people in two columns', async ({ page }) => {
    await signInAs(page, READER);
    for (const width of [1280, 1024, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/?pane=connections');
      const where = `${width}px`, at = await column(page);
      const line = await drawn(page, { name: NAME, handle: `${NAME} a`, followers: '.directory-connection-tabs > a:nth-child(1)', following: '.directory-connection-tabs > a:nth-child(2)' }) as Record<string, Rect>;
      expect(Object.keys(line), where).toEqual(['name', 'handle', 'followers', 'following']);
      for (const part of ['followers', 'following'] as const) { level(line[part], HEADER + LINE / 2, `${where}: ${part}`); expect(line[part].height).toBeGreaterThanOrEqual(44); }
      expect(line.followers.left - line.name.right, `${where}: beside the name`).toBeLessThanOrEqual(24);
      const rows = await rowsOf(page, '.directory-people-list > li', PARTS) as Array<Record<keyof typeof PARTS, Part>>;
      expect(rows, where).toHaveLength(3);
      expect([...new Set(rows.map(({ row }) => row.left))].length, where).toBe(width === 861 ? 1 : 2);
      for (const { row, face, name, facts, remove } of rows) {
        const what = `${where}: ${name.text}`;
        expect([face.left, face.width, name.size, name.weight, facts.size], what).toEqual([row.left, 40, 16, 500, 14]);
        expect([remove.right, middle(remove) > row.top], `${what}: Remove ends the row`).toEqual([row.right, true]);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('.directory-connection-tabs > a:nth-child(2)').click();
    await expect(page).toHaveURL(/connection=following$/);
    await expect(page.locator('.directory-connection-tabs > a[aria-current="page"]')).toHaveText(/^People you follow \d+$/);
    await page.context().clearCookies();
    await page.goto('/?pane=connections');
    await expect(page.locator('.directory-signin-state')).toHaveText('Log in to see your followers and the people you follow.');
    await expect(page.locator('.connections-note').getByRole('link', { name: 'Following feed' })).toHaveAttribute('href', '/feed');
  });
});

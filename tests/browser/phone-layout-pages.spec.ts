import { expect, test, type Page } from '@playwright/test';
import {
  NAME_ROW, PHONES, SECTIONS_ROW, answers, crushedLines, drawn, enlarge, expectPostDestination, fixture, middle, overlaps, pinnedInPage, rowsOf, shot, sideways, signInAs, smallestText, splitWords, tapAt, wordsStart,
  type Box, type Part, type Rect,
} from './phone-layout-helpers';
import { setFeature } from './thread-member-safety-helpers';

/**
 * The other lists in the phone layout (ADR 0077): Notifications, Search,
 * Following, Top contributors, Tags, one tag's topics, Members online, a
 * profile and Connections.
 *
 * Each starts with one line, its name or its choices with what it can do at the
 * end, and goes straight on to its rows. A row is words between hairlines: what
 * it leads to in 16px, when it happened at the end of its first line.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const WHOLE_HEADER = NAME_ROW + SECTIONS_ROW;
const NAME_LINE = 48;
const MARGIN = 16;

// Each page asks once who is online, and that shares a visit limit with
// Members online, which these checks would reach by opening so many pages.
test.beforeEach(async ({ page }) => { await page.route('**/presence?format=json', (route) => route.abort()); });

test.describe('notifications', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  const PARTS = { row: '', icon: '.notification-icon .icon', message: '.notification-message', time: 'time', topic: '.notification-context', dot: '.notification-unread-dot' };
  const LINE = { name: '.forum-page-title', all: '.notification-toolbar .plain-choices > a:nth-child(1)', unread: '.notification-toolbar .plain-choices > a:nth-child(2)', more: '.notification-action-menu > summary' };

  test('start under one line with their name, All, Unread and the page\'s menu', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/notifications');
      const where = `${width}px`;
      const line = await drawn(page, LINE);
      expect(Object.keys(line), where).toEqual(['name', 'all', 'unread', 'more']);
      const { name, all, unread, more } = line as Required<typeof line> as Record<keyof typeof LINE, Rect>;
      expect(name.left, `${where}: the name starts at the page's margin`).toBe(MARGIN);
      expect(await page.locator(LINE.name).evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      // The narrowest phone may give the tools a line of their own, all of them.
      const under = width === 320 && middle(more) - middle(name) > 1 ? 44 : 0;
      for (const [what, box] of Object.entries({ all, unread, more })) {
        expect(box.height, `${where}: ${what} height`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${where}: ${what} width`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(middle(box) - middle(name) - under), `${where}: ${what} is on the name's line`).toBeLessThanOrEqual(2);
      }
      expect(more.right, `${where}: the menu's mark ends where the rows do`).toBe(width - MARGIN + 12);
      expect(overlaps(Object.entries(line).map(([what, box]) => ({ name: what, ...box! }) as Box)), where).toEqual([]);

      const rows = await rowsOf(page, '.notification-row', PARTS);
      expect(rows, where).toHaveLength(7);
      expect(rows[0].row!.top, `${where}: the first one follows the line`).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + under + 2);
      for (const { row, icon, message, time, topic, dot } of rows) {
        const what = `${where}: ${message!.text} ${topic?.text ?? ''}`;
        expect([row!.left, row!.right], `${what} runs from margin to margin`).toEqual([MARGIN, width - MARGIN]);
        expect(row!.height, `${what} is a target`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(icon!.left - MARGIN), `${what}: its kind starts it`).toBeLessThanOrEqual(1);
        expect(message!.left, what).toBe(MARGIN + 32);
        expect(message!.right, `${what}: the words stop before the time`).toBeLessThanOrEqual(time!.left - 8);
        expect(time!.right, `${what}: the time ends the first line`).toBe(width - MARGIN);
        expect(time!.top, what).toBeLessThan(message!.top + 8);
        expect([message!.size, time!.size], `${what} type`).toEqual([15, 14]);
        if (topic) {
          expect([topic.left, topic.size], `${what}: the topic under it`).toEqual([message!.left, 16]);
          expect(topic.top, what).toBeGreaterThanOrEqual(message!.bottom - 1);
          expect(topic.right, what).toBeLessThanOrEqual(width - MARGIN);
          expect(topic.weight, `${what}: bold while it is unread`).toBe(dot ? 700 : 500);
        }
        if (dot) {
          expect([dot.width, dot.height], what).toEqual([8, 8]);
          expect(dot.right, `${what}: the dot sits in the margin`).toBeLessThanOrEqual(MARGIN);
          expect(dot.left, what).toBeGreaterThanOrEqual(0);
          expect(Math.abs(middle(dot) - middle(icon!)), `${what}: beside its first line`).toBeLessThanOrEqual(1);
        }
      }
      expect(rows.map(({ dot }) => dot !== null), `${where}: which are unread`).toEqual([true, false, true, false, false, false, false]);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), `${where}: nothing else stays on screen`).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) {
        expect(rows.filter(({ row }) => row!.bottom <= 664).length, 'whole ones on a small phone\'s first screen').toBeGreaterThanOrEqual(6);
        await shot(page, 'notifications');
      }
    }
  });

  test('say what happened in plain words, and when in as few letters as they can', async ({ page }) => {
    await page.goto('/notifications');
    const rows = await rowsOf(page, '.notification-row', PARTS);
    expect(rows.map(({ message }) => message!.text)).toEqual([
      'Wren replied to', 'Bartholomew Featherstonehaugh-Cholmondeley reacted to your post', 'Wren mentioned you in', 'Tam Abara followed you',
      'Your answer was accepted in', 'You earned a badge', 'Bartholomew Featherstonehaugh-Cholmondeley started a topic',
    ]);
    await expect(page.locator('.notification-open').nth(1)).toHaveAccessibleName(/reacted to your post\s+in\s+\S/);
    expect(rows[0].topic!.text, 'a line of its own needs no quotation marks').toBe('Boots or shoes for wet ground');
    const shapes = [/^4[34]m$/, /^5h$/, /^10h$/, /^15h$/, /^1d$/, /^6d$/, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/];
    for (const [i, shape] of shapes.entries()) { expect(rows[i].time!.text).toMatch(shape); }
    await expect(page.locator('.notification-open').first()).toHaveAccessibleName(/^Unread\. ?Wren replied to.*Boots or shoes for wet ground.*Open notification\..*4[34] minutes ago$/);
  });

  test('keep every control of the page', async ({ page }) => {
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Notifications, 2 unread');
    const pair = page.locator('.notification-toolbar .plain-choices');
    await expect(pair.locator('a[aria-current="page"]')).toHaveText('All');
    await expect(pair.locator('a').nth(1)).toHaveText(/^Unread\s*2$/);

    await tapAt(page, LINE.more);
    const menu = page.locator('.notification-action-menu .inbox-menu-panel');
    await expect(menu.getByRole('button')).toHaveText(['Mark all read', 'Clear all']);
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    // The help that stood above the list ends it, and so does the way to older ones.
    const last = page.locator('.notification-row').last();
    const oldest = (await last.locator('form').getAttribute('action'))!.match(/\d+/)![0];
    const note = page.locator('.notification-panel > p:visible');
    await expect(note).toHaveText(/^\s*Topics you follow are in your inbox\.\s+Notification settings\s*$/);
    expect((await note.boundingBox())!.y).toBeGreaterThanOrEqual((await last.boundingBox())!.y + (await last.boundingBox())!.height);
    await page.goto(`/notifications?before=${oldest}`);
    await expect(page.getByText('No older notifications.', { exact: true })).toBeVisible();
    const latest = page.locator('.notification-panel').getByRole('link', { name: 'Latest', exact: true });
    expect((await latest.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await latest.click();

    await tapAt(page, LINE.unread);
    await expect(page).toHaveURL(/filter=unread/);
    await page.waitForLoadState('load');
    await expect(pair.locator('a[aria-current="page"]')).toHaveText(/^Unread/);
    await expect(page.locator('.notification-row')).toHaveCount(2);
    await tapAt(page, LINE.more);
    await menu.getByRole('button', { name: 'Mark all read' }).click();
    await expect(page.getByText('All caught up. No unread notifications.', { exact: true })).toBeVisible();
    await expect(pair.locator('a').nth(1), 'no number when there is nothing to read').toHaveText('Unread', { useInnerText: true });
    fixture('setup');
  });

  test('let enlarged text wrap instead of cutting it', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/notifications', '/?pane=notices']) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        const line = await drawn(page, { name: 'h1', all: 'nav a:nth-child(1)' });
        for (const { row, message, time, topic, icon } of await rowsOf(page, '.notification-row', PARTS)) {
          const parts = Object.entries({ message, time, topic, icon }).flatMap(([name, box]) => box ? [{ name, ...box } as Box] : []);
          expect(overlaps(parts), `${where}: ${message!.text}`).toEqual([]);
          for (const box of parts) { expect(box.right, `${where}: ${box.name}`).toBeLessThanOrEqual(row!.right + 1); }
        }
        expect(line.name!.right, where).toBeLessThanOrEqual(width);
      }
    }
  });
});

test.describe('search', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  const FIELD = '.search-query-well', GO = '.search-input-row button';
  const tool = (which: number) => `.search-menus > details:nth-of-type(${which}) > summary`;
  const LINE = { count: '.search-count', scope: tool(1), subject: tool(2), order: tool(3) };
  const PARTS = { row: '', title: '.search-result-title', words: '.search-result-snippet', where: '.search-result-byline' };

  test('starts at its field, with its choices on the line above the answers', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/search?q=missing');
      const where = `${width}px`;
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Search forums');
      expect(await drawn(page, { name: 'h1' }), `${where}: the field says what the page is`).toEqual({});

      const { field, words, go } = await drawn(page, { field: '.search-input-row', words: FIELD, go: GO }) as Record<string, Rect>;
      expect([field.left, field.right], `${where}: the field runs from margin to margin`).toEqual([MARGIN, width - MARGIN]);
      expect(field.top, where).toBeLessThanOrEqual(WHOLE_HEADER + 12);
      expect(field.height, where).toBeGreaterThanOrEqual(44);
      expect(field.height, where).toBeLessThanOrEqual(48);
      expect(await page.locator(FIELD).evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${where}: no zoom on focus`).toBeGreaterThanOrEqual(16);
      expect([go.width >= 44, go.height >= 44, go.right <= field.right, words.right <= go.left + 1], `${where}: its button is inside its end`).toEqual([true, true, true, true]);
      await expect(page.locator(GO)).toHaveAccessibleName('Search');

      const line = await drawn(page, LINE) as Record<keyof typeof LINE, Rect>;
      expect(Object.keys(line), where).toEqual(['count', 'scope', 'subject', 'order']);
      for (const name of ['scope', 'subject', 'order'] as const) {
        expect(line[name].width, `${where}: ${name} width`).toBeGreaterThanOrEqual(44);
        expect(line[name].height, `${where}: ${name} height`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(middle(line[name]) - middle(line.scope)), `${where}: ${name} is on the line`).toBeLessThanOrEqual(1);
      }
      expect(line.count.left, where).toBe(MARGIN);
      if (width >= 390) { expect(Math.abs(middle(line.count) - middle(line.scope)), `${where}: and so is the count`).toBeLessThanOrEqual(1); }
      const mark = await page.locator(`${LINE.order} > .icon`).evaluate((el) => el.getBoundingClientRect().right);
      expect(Math.abs(mark - (width - MARGIN)), `${where}: the line ends where the page does`).toBeLessThanOrEqual(1);

      const rows = await rowsOf(page, '.search-result', PARTS);
      expect(rows.length, where).toBeGreaterThanOrEqual(8);
      expect(rows[0].row!.top - line.scope.bottom, `${where}: the answers follow`).toBeLessThanOrEqual(2);
      const attribution = page.locator('.search-result-byline').first();
      await expect(attribution.locator('time[datetime]')).toBeVisible();
      await expect(attribution.locator('.search-author')).toBeHidden();
      for (const { row, title, words: snippet, where: board } of rows) {
        const what = `${where}: ${title!.text}`;
        expect([row!.left, row!.right], what).toEqual([MARGIN, width - MARGIN]);
        expect([title!.left, title!.size, title!.weight], what).toEqual([MARGIN, 16, 600]);
        expect([snippet!.size, snippet!.lines <= 2], what).toEqual([15, true]);
        expect(board!.size, what).toBe(14);
        expect(board!.text, what).toMatch(/^(Topic|Reply)\s*in\s*\S/);
        expect(snippet!.top, what).toBeGreaterThanOrEqual(title!.bottom - 1);
        expect(board!.top, `${what}: where it is comes last`).toBeGreaterThanOrEqual(snippet!.bottom - 1);
      }
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) {
        expect(line.scope.bottom, 'the first answer starts in the first third of a small phone').toBeLessThanOrEqual(200);
        expect(rows.filter(({ row }) => row!.bottom <= 664).length, 'whole ones on its first screen').toBeGreaterThanOrEqual(3);
        await shot(page, 'search');
      }
    }
    // With room to spare the first two choices stay together and the order ends the line.
    for (const width of [600, 768, 860]) {
      await page.setViewportSize({ width, height: 664 });
      const { count, scope, subject, order } = await drawn(page, LINE) as Record<keyof typeof LINE, Rect>;
      expect(new Set([count, scope, subject, order].map((part) => Math.round(middle(part)))).size, `${width}px: one line`).toBe(1);
      expect([scope.left - count.right <= 20, subject.left - scope.right <= 20, order.left - subject.right > 20], `${width}px`).toEqual([true, true, true]);
    }
    await page.setViewportSize({ width: 390, height: 664 });
    // Anywhere on a result opens it; its board opens the board.
    const first = page.locator('.search-result').first();
    const box = (await first.boundingBox())!;
    const [topic, board] = [await first.locator('.search-result-title').getAttribute('href'), first.locator('.search-result-byline a')];
    expect((await board.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    await page.touchscreen.tap(box.x + box.width - 20, box.y + box.height - 14);
    await expect(page).toHaveURL(new RegExp(`${topic!.replace(/[/?#.]/g, '\\$&')}$`));
  });

  test('takes words that are typed and not searched for yet along with a choice', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/search');
    const panel = (which: number) => page.locator(`.search-menus > details:nth-of-type(${which}) .inbox-menu-panel`);
    await page.locator(FIELD).fill('export');
    await tapAt(page, LINE.subject);
    const subjects = panel(2).getByRole('button');
    expect(await panel(2).evaluate(el => document.documentElement.getBoundingClientRect().right - el.getBoundingClientRect().right),
      'the scrollbar does not cover the tag choices').toBeGreaterThanOrEqual(7);
    await expect(subjects.filter({ hasText: /^\s*(Questions|Ideas|Accessibility and assistive technology)\s*$/ }), 'primary subjects have their color').toHaveCount(3);
    for (const box of await Promise.all((await subjects.all()).map((button) => button.boundingBox()))) { expect(box!.height).toBeGreaterThanOrEqual(44); }
    await panel(2).getByRole('button', { name: 'Exports', exact: true }).tap();
    await expect(page).toHaveURL(/tag=phone-exports$/);
    await page.waitForLoadState();
    await expect(page.locator(FIELD)).toHaveValue('export');
    const chip = page.getByRole('link', { name: 'Remove Exports' });
    const [on, field, tools] = await Promise.all([chip, page.locator('.search-input-row'), page.locator('.search-tools')].map((part) => part.boundingBox()));
    expect(on!.height).toBeGreaterThanOrEqual(44);
    expect([on!.y >= field!.y + field!.height - 1, on!.y + on!.height <= tools!.y + 1], 'a subject that is on stands under the words').toEqual([true, true]);

    await page.locator(FIELD).fill('notes');
    await tapAt(page, LINE.scope);
    await expect(panel(1).getByRole('button')).toHaveText(['Everything', 'Topics', 'Replies', 'Mine']);
    await panel(1).getByRole('button', { name: 'Topics', exact: true }).tap();
    await expect(page.locator(LINE.scope)).toHaveText('Topics');
    await expect(page.locator(FIELD)).toHaveValue('notes');
    await expect(chip).toBeVisible();
    await expect(page.locator('.search-result-title')).toHaveText(['Exporting a season of notes']);
    await expect(page.locator(LINE.count)).toHaveText('1 result');

    await tapAt(page, LINE.order);
    await panel(3).getByRole('button', { name: 'Newest', exact: true }).tap();
    await expect(page.locator(LINE.order)).toHaveText('Newest');
    await expect(page.locator(LINE.scope), 'a choice keeps the others').toHaveText('Topics');
    await chip.tap();
    await expect(chip).toHaveCount(0);
    const ours = page.locator('.search-result-title').filter({ hasText: /a season of notes|the coast path/ });
    await expect(ours, 'without the subject there is one more, the newest first').toHaveText(['Exporting a season of notes', 'Notes from the coast path']);
    await expect(page.locator(LINE.order)).toHaveText('Newest');
  });

  test('lets a choice be made before the words are ready', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    const wrong = page.getByRole('alert');
    const choose = async (menu: string, name: string) => {
      await tapAt(page, menu);
      await page.locator('.search-menus > details[open]').getByRole('button', { name, exact: true }).tap();
    };

    await page.goto('/search');
    await choose(LINE.scope, 'Topics');
    await expect(page.locator(LINE.scope)).toHaveText('Topics');
    await choose(LINE.order, 'Newest');
    await expect(page.locator(LINE.order)).toHaveText('Newest');
    await expect(page.locator(LINE.scope), 'a choice keeps the others').toHaveText('Topics');
    await expect(wrong, 'nothing was searched for, so nothing is wrong').toHaveCount(0);
    await expect(page.locator(FIELD)).not.toHaveAttribute('aria-invalid', 'true');

    // Two letters are too few to search for. The choice is made all the same, and the page says so under them.
    await page.locator(FIELD).pressSequentially('ab');
    await choose(LINE.scope, 'Replies');
    await expect(page.locator(LINE.scope)).toHaveText('Replies');
    await expect(page.locator(FIELD)).toHaveValue('ab');
    await expect(wrong).toHaveText('Search phrases must be at least 3 characters.');

    // Where there is no subject to look in, the field has to be filled in before it is searched.
    setFeature('tags', false);
    try {
      await page.goto('/search');
      await expect(page.locator(FIELD)).toHaveJSProperty('required', true);
      await choose(LINE.scope, 'Topics');
      await expect(page.locator(LINE.scope)).toHaveText('Topics');
      await expect(wrong).toHaveCount(0);
    } finally { setFeature('tags', null); }
  });

  test('says what it can find, what is wrong and what it did not find', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/search');
    await expect(page.getByText('Search topic titles and replies across every board you can read.')).toBeVisible();
    await expect(page.getByText('Results always honor board visibility and membership.')).toBeVisible();
    await expect(page.locator(LINE.count)).toHaveCount(0);
    await expect(page.locator(FIELD)).toHaveAccessibleDescription('Use at least three characters.');
    await shot(page, 'search-start');

    await page.goto('/search?q=ab');
    const wrong = page.getByRole('alert');
    await expect(wrong).toHaveText('Search phrases must be at least 3 characters.');
    const [said, field, tools] = await Promise.all([wrong, page.locator('.search-input-row'), page.locator('.search-tools')].map((part) => part.boundingBox()));
    expect([said!.y >= field!.y + field!.height, said!.y + said!.height <= tools!.y + 1], 'right under the words it is about').toEqual([true, true]);

    await page.goto('/search?q=zzzzzz');
    await expect(page.locator(LINE.count)).toHaveText('0 results');
    await expect(page.getByText('Nothing matches that.')).toBeVisible();

    await page.goto('/search?q=questions');
    const [subject] = await rowsOf(page, '.tag-catalogue-list > li', { row: '', dot: '.primary-tag-dot', name: 'strong', facts: '.tag-card-facts' });
    expect(subject.row!.height).toBeGreaterThanOrEqual(44);
    expect([subject.dot!.width, subject.dot!.height]).toEqual([12, 12]);
    expect([subject.name!.text, subject.name!.size]).toEqual(['Questions', 16]);
    expect(subject.facts!.text.split(/(?=Following)/).map((part) => part.trim())).toEqual([expect.stringMatching(/^\d+ topics?$/), 'Following']);
    expect(subject.facts!.right).toBe(390 - MARGIN);
    await expect(page.getByRole('heading', { name: 'Matching tags' })).toBeAttached();
  });

  test('takes a result’s title before its board with the Tab key, as they are drawn', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/search?q=weekly');
    const result = page.locator('.search-result').first();
    const title = result.locator('.search-result-title');
    const board = result.locator('.search-result-byline > a').first();
    expect((await board.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y);
    await title.focus();
    await page.keyboard.press('Tab');
    await expect(board).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(title).toBeFocused();
  });

  test('is the same for a visitor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/search?q=weekly');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Search forums');
    expect(await drawn(page, { name: 'h1', bar: '.search-view-bar', tag: '.search-form select' })).toEqual({});
    const line = await drawn(page, { ...LINE, field: '.search-input-row' }) as Record<string, Rect>;
    expect(Object.keys(line)).toEqual(['count', 'scope', 'subject', 'order', 'field']);
    expect(line.field.top).toBeLessThanOrEqual(WHOLE_HEADER + 12);
    expect(line.scope.top).toBeGreaterThanOrEqual(line.field.bottom - 1);
    expect(await sideways(page)).toBe(0);
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/search', '/search?q=export', '/search?q=questions&tag=phone-access']) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        const line = Object.entries(await drawn(page, { ...LINE, field: '.search-input-row', go: GO.replace(' ', ' > ') })).filter(([name]) => name !== 'go');
        expect(overlaps(line.map(([name, box]) => ({ name, ...box! }) as Box)), where).toEqual([]);
        for (const [name, box] of line) { expect(box!.right, `${where}: ${name}`).toBeLessThanOrEqual(width); }
      }
    }
  });
});

test.describe('following', () => {
  let saved = '';
  test.beforeAll(() => { saved = fixture('setup').saved; });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  const view = (which: number) => `.feed-toolbar .plain-choices > a:nth-child(${which})`;
  const LINE = { following: view(1), latest: view(2) };
  const PARTS = { row: '', face: '.monogram', who: '.feed-who', time: '.post-time', title: '.feed-thread', words: '.feed-excerpt', board: '.feed-board' };

  test('starts with its two views and says who, when, what and where in each row', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/feed');
      const where = `${width}px`;
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Following');
      expect(await drawn(page, { name: 'h1', menu: '.feed-view-menu', introduction: '.feed > header' }), `${where}: the lit view says what the page is`).toEqual({});
      const line = await drawn(page, LINE) as Record<keyof typeof LINE, Rect>;
      expect(Object.keys(line), where).toEqual(['following', 'latest']);
      for (const [what, box] of Object.entries(line)) {
        expect(box.height, `${where}: ${what} height`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${where}: ${what} width`).toBeGreaterThanOrEqual(44);
        expect(box.top, `${where}: ${what} is right under the header`).toBe(WHOLE_HEADER);
      }
      expect(Math.abs(await wordsStart(page, LINE.following) - MARGIN), `${where}: the line starts at the page's margin`).toBeLessThanOrEqual(1);
      expect(line.following.left, where).toBeGreaterThanOrEqual(0);

      const rows = await rowsOf(page, '.feed-item', PARTS);
      expect(rows, where).toHaveLength(20);
      expect(rows[0].row!.top, `${where}: the first one follows the line`).toBeLessThanOrEqual(WHOLE_HEADER + 46);
      for (const { row, face, who, time, title, words, board } of rows) {
        const what = `${where}: ${who!.text}, ${title!.text}`;
        expect([row!.left, row!.right], `${what} runs from margin to margin`).toEqual([MARGIN, width - MARGIN]);
        expect([face!.left, face!.width, face!.height], `${what}: a face starts it`).toEqual([MARGIN, 32, 32]);
        expect([who!.left, title!.left, words!.left, board!.left], `${what}: its words share an edge`).toEqual(Array(4).fill(MARGIN + 44));
        expect(who!.right, `${what}: the words stop before the time`).toBeLessThanOrEqual(time!.left - 8);
        expect(time!.right, `${what}: the time ends the first line`).toBe(width - MARGIN);
        expect(time!.top, what).toBeLessThan(who!.top + 8);
        expect([who!.size, time!.size, title!.size, words!.size, board!.size], `${what} type`).toEqual([15, 14, 16, 15, 14]);
        expect(title!.weight, what).toBe(600);
        expect(words!.height, `${what}: two lines of the words at most`).toBeLessThanOrEqual(44);
        for (const [above, below] of [[who, title], [title, words], [words, board]]) { expect(below!.top, `${what}: ${below!.text}`).toBeGreaterThanOrEqual(above!.bottom - 1); }
      }
      expect(rows[0], where).toMatchObject({ who: { text: 'Wren replied' }, title: { text: 'Read this first: how we write up a trip' }, words: { text: 'Thank you, that is exactly what I was missing.' }, board: { text: 'Field notes' } });
      expect(rows.some(({ who }) => who!.text.endsWith(' started a topic')), where).toBe(true);
      expect(rows[19].time!.text, `${where}: in as few letters as it can`).toMatch(/^([A-Z][a-z]{2} \d{1,2}|\d+[mhd])$/);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), `${where}: nothing else stays on screen`).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) {
        expect(rows.filter(({ row }) => row!.bottom <= 664).length, 'whole ones on a small phone\'s first screen').toBeGreaterThanOrEqual(3);
        await shot(page, 'following');
      }
    }
  });

  test('starts each row at the margin for a member who turned pictures off', async ({ page }) => {
    const pictures = async (on: boolean) => {
      await page.goto('/settings/preferences');
      await page.getByRole('switch', { name: 'Show avatars' }).setChecked(on);
      await page.getByRole('button', { name: 'Save reading preferences' }).tap();
      await expect(page.getByRole('switch', { name: 'Show avatars' })).toBeChecked({ checked: on });
    };
    await page.setViewportSize({ width: 390, height: 664 });
    await pictures(false);
    try {
      await page.goto('/feed');
      const rows = await rowsOf(page, '.feed-item', PARTS);
      expect(rows).toHaveLength(20);
      for (const { face, who, time, title, words, board } of rows) {
        const what = `${who!.text}, ${title!.text}`;
        expect(face, `${what}: no picture`).toBeNull();
        expect([who!.left, title!.left, words!.left, board!.left], `${what}: its words start at the margin`).toEqual(Array(4).fill(MARGIN));
        expect(time!.right, what).toBe(390 - MARGIN);
      }
    } finally { await pictures(true); }
  });

  test('opens the topic at that post from anywhere on a row, and the writer from their name', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/feed');
    const first = page.locator('.feed-item').first();
    const [box, post] = [(await first.boundingBox())!, (await first.locator('.feed-thread').getAttribute('href'))!];
    const writer = first.getByRole('link', { name: 'Wren' });
    expect((await writer.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    for (const [x, y] of [[box.x + 16, box.y + 26], [box.x + box.width - 12, box.y + box.height - 14]]) {
      await page.touchscreen.tap(x, y);
      await expectPostDestination(page, post);
      await page.goBack();
    }
    await writer.tap();
    await expect(page).toHaveURL(/\/u\/wren$/);
  });

  test('keeps both views, older pages, saved feeds and what an empty one says', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/feed');
    await expect(page.locator('.feed-toolbar .plain-choices a[aria-current="page"]')).toHaveText('Following');
    await tapAt(page, LINE.latest);
    await expect(page).toHaveURL(/view=latest$/);
    await page.waitForLoadState();
    await expect(page.locator('.feed-toolbar .plain-choices a[aria-current="page"]')).toHaveText('Latest');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Latest');
    await tapAt(page, LINE.following);
    const older = page.getByRole('link', { name: /Older/ });
    expect((await older.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await older.click();
    await expect(page).toHaveURL(/view=following&page=2$/);
    await expect(page.getByRole('link', { name: /Newer/ })).toBeVisible();

    await page.goto(saved);
    const { name, manage } = await drawn(page, { name: '.forum-page-title', manage: '.page-toolbar a[href="/settings/boards"]' }) as Record<string, Rect>;
    expect(await page.locator('.forum-page-title').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['22px', '700']);
    expect(name.left).toBe(MARGIN);
    expect([manage.height >= 44, manage.right <= 390 - MARGIN + 1]).toEqual([true, true]);
    await expect(page.locator('.feed-toolbar .plain-choices')).toHaveCount(0);
    await expect(page.getByText('Recent activity in topics matching all selected tags.')).toBeVisible();
    for (const link of [page.locator('.feed').getByRole('link', { name: 'Field notes', exact: true }), page.locator('.feed').getByRole('link', { name: 'Questions', exact: true })]) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect((await rowsOf(page, '.feed-item', PARTS)).length).toBeGreaterThanOrEqual(4);
    expect(await sideways(page)).toBe(0);
    await shot(page, 'saved-feed');

    await page.context().clearCookies();
    await signInAs(page, 'tam@retro.test');
    await page.goto('/feed');
    const nothing = page.getByText('Nothing here yet. Follow people, boards, or tags to shape this feed.');
    expect((await nothing.boundingBox())!.x).toBe(MARGIN);
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/feed', saved]) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        for (const { row, face, who, time, title, words, board } of await rowsOf(page, '.feed-item', PARTS)) {
          const parts = Object.entries({ face, who, time, title, words, board }).map(([name, box]) => ({ name, ...box! }) as Box);
          expect(overlaps(parts), `${where}: ${title!.text}`).toEqual([]);
          for (const box of parts) { expect(box.right, `${where}: ${box.name}`).toBeLessThanOrEqual(row!.right + 1); }
        }
      }
    }
  });
});

test.describe('top contributors', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  const LINE = { name: 'h1', period: '.leaderboard-window-menu > summary' };
  const PARTS = { row: '', rank: '.lb-rank', face: '.monogram', name: '.lb-name', points: ':is(.lb-rep, .lb-row-rep)', star: '.star-marker', handle: '.lb-handle' };

  test('starts with its name and period, and gives each person one line', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/leaderboard');
      const where = `${width}px`;
      const { name, period } = await drawn(page, LINE) as Record<keyof typeof LINE, Rect>;
      expect(name.left, `${where}: the name starts at the page's margin`).toBe(MARGIN);
      expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      expect([period.width >= 44, period.height >= 44], where).toEqual([true, true]);
      expect(Math.abs(middle(period) - middle(name)), `${where}: its period is on the name's line`).toBeLessThanOrEqual(2);
      const chevron = await page.locator(`${LINE.period} > .icon`).evaluate((el) => el.getBoundingClientRect().right);
      expect(Math.abs(chevron - (width - MARGIN)), `${where}: and ends where the page does`).toBeLessThanOrEqual(1);
      expect(await drawn(page, { introduction: '.leaderboard > header' }), where).toEqual({});

      const rows = await rowsOf(page, '.leaderboard-row', PARTS);
      expect(rows.length, where).toBeGreaterThanOrEqual(4);
      expect(rows[0].row!.top, `${where}: the first one follows the line`).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + 2);
      for (const [i, { row, rank, face, name: person, points, star, handle }] of rows.entries()) {
        const what = `${where}: ${person!.text}`;
        expect([row!.left, row!.right], `${what} runs from margin to margin`).toEqual([MARGIN, width - MARGIN]);
        expect(row!.height, `${what} is a target`).toBeGreaterThanOrEqual(48);
        if (person!.lines === 1) { expect(row!.height, what).toBeLessThanOrEqual(53); }
        expect([rank!.text, rank!.right, rank!.size], `${what}: places are figures that end together`).toEqual([String(i + 1), MARGIN + 20, 15]);
        expect([face!.left, face!.width, face!.height], what).toEqual([MARGIN + 32, 32, 32]);
        expect([person!.left, person!.size, person!.weight], what).toEqual([MARGIN + 76, 16, 500]);
        expect(person!.right, `${what}: a name stops before the points`).toBeLessThanOrEqual(points!.left - 8);
        expect([points!.right, points!.size], what).toEqual([width - MARGIN, 15]);
        expect([star !== null, handle], `${what}: handles are on profiles`).toEqual([true, null]);
        for (const part of [rank, face, points]) { expect(Math.abs(middle(part!) - middle(row!)), what).toBeLessThanOrEqual(1.5); }
      }
      // Whoever else is seeded, the fixture's own members keep their order.
      const ours = rows.map(({ name: person, points }) => [person!.text, points!.text]).filter(([person]) => /^(Wren|Bartholomew .+|Perry)$/.test(person));
      expect(ours, where).toEqual([['Wren', '12,345'], ['Bartholomew Featherstonehaugh-Cholmondeley', '64'], ['Perry', '38']]);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'top-contributors'); }
    }
  });

  test('keeps its periods, the way to each profile and what the list means', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/leaderboard');
    const last = (await page.locator('.leaderboard-row').last().boundingBox())!;
    const note = page.locator('.leaderboard > p:visible');
    await expect(note).toHaveText('Members are ranked by the appreciation they receive. It is recognition only: it unlocks nothing, and you can keep yourself off this list at any time.');
    expect((await note.boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height - 1);

    await tapAt(page, LINE.period);
    const periods = page.locator('.leaderboard-window-menu').getByRole('link');
    await expect(periods).toHaveText(['Week', 'Month', 'All time']);
    for (const box of await Promise.all((await periods.all()).map((link) => link.boundingBox()))) {
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect([box!.x >= 0, box!.x + box!.width <= 390]).toEqual([true, true]);
    }
    await periods.filter({ hasText: 'Week' }).tap();
    await expect(page).toHaveURL(/window=week$/);
    await page.waitForLoadState();
    await expect(page.locator(LINE.period)).toHaveAccessibleName('Leaderboard window: Week');
    await expect(page.locator('.lb-name').filter({ hasText: 'Wren' })).toBeVisible();
    await expect(page.locator('.lb-name').filter({ hasText: 'Oona Hale' }), 'whose appreciation is older').toHaveCount(0);

    // Anywhere on a row opens the profile.
    const first = (await page.locator('.leaderboard-row').first().boundingBox())!;
    await page.touchscreen.tap(first.x + first.width - 20, first.y + first.height / 2);
    await expect(page).toHaveURL(/\/u\/wren$/);
  });

  test('is the same for a visitor, with the periods in sight', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/leaderboard?window=month');
    const line = await drawn(page, { name: 'h1', week: '.leaderboard-toolbar nav > a:nth-child(1)', month: '.leaderboard-toolbar nav > a:nth-child(2)', all: '.leaderboard-toolbar nav > a:nth-child(3)', eyebrow: '.leaderboard .eyebrow' }) as Record<string, Rect>;
    expect(Object.keys(line)).toEqual(['name', 'week', 'month', 'all']);
    expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['22px', '700']);
    expect([line.name.left, line.name.top <= WHOLE_HEADER + 12]).toEqual([MARGIN, true]);
    for (const period of [line.week, line.month, line.all]) {
      expect([period.width >= 44, period.height >= 44, period.top]).toEqual([true, true, line.week.top]);
    }
    expect(line.week.top - line.name.bottom, 'the periods follow the name').toBeLessThanOrEqual(1);
    expect(Math.abs(await wordsStart(page, '.leaderboard-toolbar nav > a') - MARGIN), 'and start where it does').toBeLessThanOrEqual(1);
    await expect(page.locator('.leaderboard-toolbar nav a[aria-current="page"]')).toHaveText('Month');
    const rows = await rowsOf(page, '.leaderboard-row', PARTS);
    expect(rows[0].row!.top - line.week.bottom).toBeLessThanOrEqual(4);
    expect(rows[0]).toMatchObject({ rank: { text: '1' }, name: { text: 'Wren' }, handle: null });
    expect(await sideways(page)).toBe(0);
    await shot(page, 'top-contributors-visitor');
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/leaderboard');
      await enlarge(page);
      const where = `${width}px with 32px text`;
      expect(await crushedLines(page, '.main'), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      for (const { row, rank, face, name, points } of await rowsOf(page, '.leaderboard-row', PARTS)) {
        // On the narrowest phones the picture gives its room to the name.
        expect(Boolean(face), `${where}: a picture`).toBe(width === 390);
        const parts = Object.entries({ rank, face, name, points }).filter(([, box]) => box).map(([part, box]) => ({ name: part, ...box! }) as Box);
        expect(overlaps(parts), `${where}: ${name!.text}`).toEqual([]);
        for (const box of parts) { expect([box.left >= MARGIN - 1, box.right <= row!.right + 1], `${where}: ${box.name}`).toEqual([true, true]); }
      }
    }
  });
});

test.describe('tags', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  const PARTS = { row: '', mark: ':is(.primary-tag-dot, .icon)', name: 'strong', followed: '.tag-followed', count: '.tag-count', unit: '.tag-count-unit', about: '.tag-desc' };
  const field = (page: Page) => page.getByRole('searchbox', { name: 'Filter tags', exact: true });

  test('starts with its name and one search box, then gives each tag one line', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/tags');
      const where = `${width}px`;
      const { name, box, input, button, mark, group } = await drawn(page, { name: 'h1', box: '.tag-catalogue-filter', input: '#tag-query', button: '.tag-catalogue-filter > button', mark: '.tag-catalogue-filter > button .icon', group: '#tag-catalogue-primary' }) as Record<string, Rect>;
      expect([name.left, box.left, box.right], where).toEqual([MARGIN, MARGIN, width - MARGIN]);
      expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      expect(box.top, `${where}: the box follows the name's line`).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + 2);
      expect([box.height, input.height, button.width >= 44, button.height], where).toEqual([46, 44, true, 44]);
      expect(Math.abs(button.right - (box.right - 1)), `${where}: its mark is at its end`).toBeLessThanOrEqual(1);
      expect(Math.abs(middle(mark) - middle(box)), `${where}: and in the middle of its height`).toBeLessThanOrEqual(1);
      await expect(field(page)).toHaveAttribute('placeholder', 'Find a tag');
      expect([group.left, group.top - box.bottom <= 16], where).toEqual([MARGIN, true]);
      expect(await page.locator('.tag-catalogue-group > h2').evaluateAll((all) => all.map((el) => [el.textContent, getComputedStyle(el).fontSize])), where).toEqual([['Primary tags', '14px'], ['Secondary tags', '14px']]);

      const rows = await rowsOf(page, '.tag-catalogue-list > li', PARTS);
      const of = (tag: string) => rows.find((row) => row.name!.text === tag)!;
      expect(rows[0].row!.top - group.bottom, `${where}: the first tag follows its group's name`).toBeLessThanOrEqual(8);
      for (const { row, mark, name: tag, count, unit } of rows) {
        const what = `${where}: ${tag!.text}`;
        expect([row!.left, row!.right, row!.height >= 44], what).toEqual([MARGIN, width - MARGIN, true]);
        expect([mark!.left >= MARGIN, tag!.left, tag!.size], what).toEqual([true, MARGIN + 26, 16]);
        expect([/^\d+$/.test(count!.text), count!.right, unit], `${what}: a count is a figure at the end`).toEqual([true, width - MARGIN, null]);
        expect(tag!.right, what).toBeLessThanOrEqual(count!.left - 8);
      }
      expect([of('Questions').followed?.text, of('Ideas').followed], where).toEqual(['Following', null]);
      expect(of('Questions').followed!.right, where).toBeLessThanOrEqual(of('Questions').count!.left - 8);
      expect(of('Accessibility and assistive technology').about!.text, where).toBe('Screen readers, magnifiers, switches, and whatever else gets a person to the words.');
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'tags'); }
    }
    // A mark follows the member's icon size (ADR 0060), and the names stay in one column.
    const marks = () => page.locator('.tag-catalogue-list li').evaluateAll((all) => all.map((row) => {
      const [icon, name] = [row.querySelector('.icon'), row.querySelector('strong')!].map((el) => el?.getBoundingClientRect());
      return [icon ? icon.width : null, name!.left];
    }));
    await page.evaluate(() => { document.documentElement.dataset.iconSize = 'large'; });
    const larger = await marks();
    expect(larger.map(([icon]) => icon).filter((icon) => icon !== null).every((icon) => icon === 20)).toBe(true);
    expect(new Set(larger.map(([, name]) => name))).toEqual(new Set([MARGIN + 30]));
  });

  test('finds a tag, says when there is none, and is the same for a visitor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    for (const who of ['a visitor', 'a member']) {
      if (who === 'a member') { await signInAs(page, 'perry@retro.test'); }
      await page.goto('/tags');
      const { name, box } = await drawn(page, { name: 'h1', box: '.tag-catalogue-filter' }) as Record<string, Rect>;
      expect([name.left, name.top < WHOLE_HEADER + 14, box.top <= WHOLE_HEADER + NAME_LINE + 2], who).toEqual([MARGIN, true, true]);
      await field(page).fill('export');
      await page.getByRole('button', { name: 'Filter', exact: true }).tap();
      await expect(page).toHaveURL(/\/tags\?q=export$/);
      await page.waitForLoadState();
      await expect(field(page)).toHaveValue('export');
      const [found, ...others] = await rowsOf(page, '.tag-catalogue-list > li', PARTS);
      expect([found.name!.text, others], who).toEqual(['Exports', []]);
      await page.goto('/tags?q=zzzz');
      const none = page.getByText('No tags match your search.');
      await expect(none).toBeVisible();
      expect((await none.boundingBox())!.x, who).toBe(MARGIN);
    }
    await page.goto('/tags');
    await page.locator('.tag-catalogue-list a', { hasText: 'Questions' }).tap();
    await expect(page).toHaveURL(/\/tags\/phone-questions$/);
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/tags');
      await enlarge(page);
      const where = `${width}px with 32px text`;
      expect(await crushedLines(page, '.main'), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      for (const { row, mark, name, followed, count, unit, about } of await rowsOf(page, '.tag-catalogue-list > li', PARTS)) {
        if (count!.top >= name!.bottom) { expect(unit!.text, `${where}: a figure on a line of its own says what it counts`).toMatch(/^topics?$/); }
        const parts = Object.entries({ mark, name, followed, count, about }).filter(([, box]) => box !== null).map(([part, box]) => ({ name: part, ...box! }) as Box);
        expect(overlaps(parts), `${where}: ${name!.text}`).toEqual([]);
        for (const box of parts) { expect([box.left >= MARGIN - 1, box.right <= row!.right + 1], `${where}: ${name!.text}: ${box.name}`).toEqual([true, true]); }
      }
    }
  });
});

test.describe('a tag', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  const LINE = {
    back: '.page-back', chevron: '.page-back > .icon', square: 'h1 .primary-tag-dot', name: 'h1', follow: '.header-follow > button', about: '.tag-description',
    create: '.discussion-create', all: '.discussion-lens > a:first-child', order: '.discussion-control > summary', subjects: '.discussion-control ~ .discussion-control > summary', first: '.discussion-row',
  };
  const PARTS = { row: '', title: '.discussion-title', subject: '.discussion-tag' };
  const menu = (page: Page) => page.locator('.discussion-control').filter({ has: page.locator('summary', { hasText: 'Tags' }) });

  test('starts with the way back, its name and Follow on one line, then its topics', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/tags/phone-questions');
      const where = `${width}px`;
      const at = await drawn(page, LINE) as Record<string, Rect>;
      expect(Object.keys(at), `${where}: nothing else is on the first two lines`).toEqual(['back', 'chevron', 'square', 'name', 'follow', 'all', 'order', 'subjects', 'first']);
      expect([at.chevron.left >= MARGIN - 8, at.chevron.left <= MARGIN, at.back.width >= 44, at.back.height >= 44], where).toEqual([true, true, true, true]);
      expect((await answers(page.locator(LINE.back))).width, `${where}: the name doesn't cover the way back`).toBeGreaterThanOrEqual(43);
      expect(at.square.left - at.chevron.right, `${where}: the tag's color, then its name`).toBeLessThanOrEqual(12);
      for (const part of ['chevron', 'follow'] as const) { expect(Math.abs(middle(at[part]) - middle(at.name)), `${where}: ${part} is on the name's line`).toBeLessThanOrEqual(1); }
      expect([at.follow.right, at.follow.width >= 44, at.follow.height >= 44], where).toEqual([width - MARGIN, true, true]);
      expect(at.name.right, where).toBeLessThanOrEqual(at.follow.left - 8);
      expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['19px', '700']);
      await expect(page.locator(LINE.follow)).toHaveAccessibleName(/^Following ?\. Unfollow tag$/);
      expect([at.all.top, at.order.top, at.subjects.top], `${where}: the list's tools are the second line`).toEqual([WHOLE_HEADER + NAME_LINE, WHOLE_HEADER + NAME_LINE, WHOLE_HEADER + NAME_LINE]);
      expect(at.first.top, `${where}: and its topics start right under them`).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + 44 + 1);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'tag'); }
    }
    await page.locator(LINE.follow).tap();
    await expect(page.locator(LINE.follow)).toHaveAccessibleName('Follow tag');
    await page.locator(LINE.follow).tap();
    await expect(page.locator(LINE.follow)).toHaveAccessibleName(/^Following/);
    await page.locator(LINE.back).tap();
    await expect(page).toHaveURL(/\/tags$/);
  });

  test('leaves its own tag off its rows and shows the next one', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    const subjects = async (route: string) => {
      await page.goto(route);
      return Object.fromEntries((await rowsOf(page, '.discussion-row', PARTS)).map(({ title, subject }) => [title!.text, subject?.text ?? null]));
    };
    const both = 'Read this first: how we write up a trip', many = 'Moving the weekly digest to Monday mornings';
    expect((await subjects('/discussions'))[both]).toBe('Questions');
    expect(await subjects('/tags/phone-questions')).toMatchObject({ [both]: 'Ideas', 'A better way to name photos': null });
    expect((await subjects('/tags/phone-ideas'))[many]).toBe('Exports');
    expect(await subjects('/tags/phone-exports')).toEqual({ [many]: 'Ideas', 'Exporting a season of notes': null });
  });

  test('keeps what else the list can do in its Tags menu', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/tags/phone-questions');
      const where = `${width}px`;
      for (const words of ['Search within Questions', 'Save as feed', 'Related tags']) { await expect(page.getByText(words, { exact: true }).locator('visible=true'), `${where}: ${words}`).toHaveCount(0); }
      await menu(page).locator('summary').tap();
      const panel = menu(page).locator('.inbox-menu-panel');
      await expect(panel).toBeVisible();
      const box = (await panel.boundingBox())!;
      expect([box.x >= 8, box.x + box.width <= width - 8, box.y >= 0, box.y + box.height <= 664 - 8], where).toEqual([true, true, true, true]);
      const links = await panel.locator('a').evaluateAll((all) => all.map((el) => ({ words: el.textContent!.replace(/\s+/g, ' ').trim(), height: el.getBoundingClientRect().height, seen: el.getClientRects().length > 0 })));
      expect(links.slice(0, 3).map(({ words }) => words), `${where}: this tag's own actions lead`).toEqual(['Search within Questions', 'Save as feed', expect.any(String)]);
      expect(links.map(({ words }) => words), where).toEqual(expect.arrayContaining(['Browse all tags', 'Add Ideas · 1 topic']));
      for (const link of links) { expect([link.seen, link.height >= 44], `${where}: ${link.words}`).toEqual([true, true]); }
      if (width === 390) { await shot(page, 'tag-subjects'); }
      // A mark is level with the first line of its name, however many the name has.
      const level = () => panel.locator('.subject-shortcuts a').evaluateAll((all) => all.flatMap((link) => {
        const mark = link.querySelector('.icon, .primary-tag-dot')?.getBoundingClientRect();
        const words = [...link.childNodes].find((node) => (node.textContent ?? '').trim() !== '' && !(node instanceof Element && node.matches('.icon, .sr-only')))!;
        const range = document.createRange(); range.selectNodeContents(words);
        const line = range.getClientRects()[0];
        return mark ? [Math.abs((mark.top + mark.bottom - line.top - line.bottom) / 2)] : [];
      }));
      for (const text of ['normal', 'enlarged']) {
        if (text === 'enlarged') { await enlarge(page); }
        const marks = await level();
        expect([marks.length > 3, Math.max(...marks) <= 1], `${where}, ${text} text: marks beside names`).toEqual([true, true]);
        expect(await splitWords(page, '.discussion-filter-panel'), `${where}, ${text} text: whole words`).toEqual([]);
      }
    }
    await menu(page).getByRole('link', { name: 'Search within Questions', exact: true }).tap();
    await expect(page).toHaveURL(/\/search\?tag=phone-questions$/);
    await page.goto('/tags/phone-questions');
    await menu(page).locator('summary').tap();
    await menu(page).getByRole('link', { name: 'Add Ideas' }).tap();
    await expect(page).toHaveURL(/\/discussions\?tags=phone-ideas,phone-questions$/);
    await page.waitForLoadState();

    // Two tags are a filter, so each can be taken off; the rest stays in the menu.
    await expect(page.locator('.discussion-chip')).toHaveText(['Ideas', 'Questions']);
    const { chip, first } = await drawn(page, { chip: '.discussion-chip', first: '.discussion-row' }) as Record<string, Rect>;
    expect(first.top - chip.bottom, 'the topics follow the filter').toBeLessThanOrEqual(1);
    expect((await rowsOf(page, '.discussion-row', PARTS)).map(({ title, subject }) => [title!.text, subject])).toEqual([['Read this first: how we write up a trip', null]]);
    await menu(page).locator('summary').tap();
    await expect(menu(page).getByRole('link', { name: 'Search within Ideas, Questions', exact: true })).toBeVisible();
  });

  test('says after its topics where they turn up for a member who follows it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    for (const [tag, words] of [['phone-questions', 'See its topics in For You. See its activity in Following.'], ['phone-exports', 'Following this tag adds it to Followed tags in your navigation. See its topics in For You. See its activity in Following.']]) {
      await page.goto(`/tags/${tag}`);
      const help = page.locator('[data-tag-follow-help]').locator('visible=true');
      await expect(help).toHaveCount(1);
      await expect(help).toHaveText(words, { useInnerText: true });
      const at = await drawn(page, { list: '.discussion-list', help: '.discussion-list ~ [data-tag-follow-help]' }) as Record<string, Rect>;
      expect([at.help.top >= at.list.bottom, at.help.left, at.help.right <= 390 - MARGIN], tag).toEqual([true, MARGIN, true]);
    }
    await page.locator('[data-tag-follow-help]').locator('visible=true').getByRole('link', { name: 'For You' }).tap();
    await expect(page).toHaveURL(/\/inbox\?scope=for_you$/);
  });

  test('wraps a long name beside Follow and prints what the tag is for under it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const large of [false, true]) {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/tags/phone-access');
        if (large) { await enlarge(page); }
        const where = `${width}px${large ? ' with 32px text' : ''}`;
        const at = await drawn(page, LINE) as Record<string, Rect>;
        expect(at.about.top, where).toBeGreaterThanOrEqual(at.name.bottom - 1);
        expect([at.about.left, at.all.top >= at.about.bottom], where).toEqual([MARGIN + (large && width === 390 ? 3.5 : 0), true]);
        if (!large) { expect(at.name.right, where).toBeLessThanOrEqual(at.follow.left - 8); }
        const firstLine = await page.locator('h1').evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el.lastChild!); const line = range.getClientRects()[0]; return { top: line.top, bottom: line.bottom } as DOMRect; });
        expect([at.name.height > 60, Math.abs(middle(at.chevron) - middle(firstLine as Rect)) <= 1], `${where}: the way back stays at the name's first line`).toEqual([true, true]);
        if (at.follow.top < firstLine.bottom) { expect(Math.abs(middle(at.follow) - middle(firstLine as Rect)), `${where}: and so does Follow`).toBeLessThanOrEqual(1); }
        const parts = Object.entries(at).filter(([part]) => !['chevron', 'square'].includes(part)).map(([part, box]) => ({ name: part, ...box }) as Box);
        expect(overlaps(parts).filter((pair) => pair !== 'back and name'), where).toEqual([]);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
      }
    }
  });

  test('gives a visitor the same lines, with New topic before the tools', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/tags/phone-access');
      const where = `${width}px`;
      const at = await drawn(page, LINE) as Record<string, Rect>;
      expect(Object.keys(at), where).toEqual(['back', 'chevron', 'square', 'name', 'about', 'create', 'order', 'subjects', 'first']);
      expect([Math.round(at.back.top), at.chevron.left <= MARGIN, at.about.left], where).toEqual([WHOLE_HEADER, true, MARGIN]);
      expect([at.create.left, at.create.top - at.about.bottom <= 8, at.create.top], where).toEqual([MARGIN, true, at.order.top]);
      expect(at.create.right, where).toBeLessThanOrEqual(at.order.left);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'tag-visitor'); }
      for (const route of ['/tags/phone-access', '/discussions']) {
        await page.goto(route);
        await enlarge(page);
        expect(await sideways(page), `${where} with 32px text: ${route}`).toBe(0);
        expect(await crushedLines(page, '.main'), `${where} with 32px text: ${route}`).toEqual([]);
      }
    }
  });
});

test.describe('members online', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });

  const PARTS = { row: '', link: 'a', face: '.monogram', dot: '.presence-dot', name: '.presence-name-text', you: '.presence-you', state: '.presence-sub' };
  const ROWS = '.presence-grid > li';
  const choice = (which: number) => `.users-online-filters > a:nth-child(${which})`;

  test('starts with its name, its choices and one search box, then gives each person one row', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/users-online');
      const where = `${width}px`;
      const line = await drawn(page, { name: 'h1', everyone: choice(1), here: choice(2), away: choice(3), box: '.users-online-search', button: '.users-online-search > button', introduction: '.users-online-lede', tally: '[data-users-online-count]' }) as Record<string, Rect>;
      expect(Object.keys(line), `${where}: the lit choice says how many there are`).toEqual(['name', 'everyone', 'here', 'away', 'box', 'button']);
      expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      expect(line.name.left, where).toBe(MARGIN);
      expect(Math.abs(await wordsStart(page, choice(1)) - MARGIN), `${where}: the choices start where the name does`).toBeLessThanOrEqual(1);
      for (const [what, box] of Object.entries({ everyone: line.everyone, here: line.here, away: line.away })) {
        expect([box.top, box.height, box.width >= 44], `${where}: ${what}`).toEqual([line.everyone.top, 44, true]);
      }
      expect(line.everyone.top, where).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + 1);
      expect([line.box.left, line.box.right, line.box.height, line.button.width, line.button.height], where).toEqual([MARGIN, width - MARGIN, 46, 44, 44]);
      expect(line.box.top - line.everyone.bottom, where).toBeLessThanOrEqual(4);

      const rows = await rowsOf(page, ROWS, PARTS);
      expect(rows[0].row!.top - line.box.bottom, `${where}: the first person follows the box`).toBeLessThanOrEqual(12);
      for (const { row, link, face, dot, name, state } of rows) {
        const what = `${where}: ${name!.text}`;
        expect([row!.left, row!.right], what).toEqual([MARGIN, width - MARGIN]);
        expect([link!.left, link!.right, link!.height >= 52], `${what}: anywhere on the row is the way to the profile`).toEqual([MARGIN, width - MARGIN, true]);
        expect([face!.left, face!.width, face!.height], what).toEqual([MARGIN, 32, 32]);
        expect([dot!.right > face!.right - 9, dot!.bottom > face!.bottom - 9], `${what}: the dot is on the picture's edge`).toEqual([true, true]);
        expect([name!.left, name!.size, state!.left, state!.size], what).toEqual([MARGIN + 44, 16, MARGIN + 44, 14]);
      }
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'members-online'); }

      // Names go from A to Z, and people the forum was seeded with may be here too.
      const next = page.locator('.users-online-pager a[rel="next"]');
      while (await next.count() > 0) {
        const address = await next.getAttribute('href');
        await next.click();
        await page.waitForURL((url) => url.pathname + url.search === address);
        rows.push(...await rowsOf(page, ROWS, PARTS));
      }
      const of = (person: string) => rows.find((row) => row.name!.text === person)!;
      expect([of('Perry').you?.text, of('Wren').you, of('Wren').state!.text], where).toEqual(['You', null, '@wren · Here now']);
      expect(of('Bartholomew Featherstonehaugh-Cholmondeley').state!.text, where).toBe('@bartholomew · Away');
      expect(of('Tam Abara'), `${where}: who keeps it to themselves is not here`).toBeUndefined();
    }
  });

  test('keeps its choices, its search and what each dot means', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/users-online');
    await page.locator(choice(3)).tap();
    await expect(page).toHaveURL(/filter=away$/);
    await expect(page.locator(choice(3))).toHaveAttribute('aria-current', 'page');
    await expect(page.locator(`${ROWS} .presence-name-text`, { hasText: 'Bartholomew' })).toBeVisible();
    await expect(page.locator(`${ROWS} .presence-name-text`, { hasText: 'Wren' })).toHaveCount(0);

    await page.goto('/users-online');
    await page.getByLabel('Find a member').fill('wren');
    await page.getByRole('button', { name: 'Search', exact: true }).last().tap();
    await expect(page).toHaveURL(/q=wren$/);
    await page.waitForLoadState();
    await expect(page.locator(`${ROWS} .presence-name-text`)).toHaveText(['Wren']);
    await expect(page.locator('[data-users-online-count]')).toHaveText('1 member');
    await expect(page.locator(choice(1)), 'the lit choice counts what was found').toHaveText('Everyone here1');
    const { input, clear, button } = await drawn(page, { input: '#presence-q', clear: '.users-online-clear', button: '.users-online-search > button' }) as Record<string, Rect>;
    expect([clear.width >= 44, clear.height >= 44, clear.left >= input.right - 1, clear.right <= button.left + 1], 'Clear is in the box').toEqual([true, true, true, true]);
    await shot(page, 'members-online-search');
    await tapAt(page, '.users-online-clear');
    await expect(page).toHaveURL(/\/users-online$/);
    await page.waitForLoadState();

    const notes = page.locator('.presence-guidance-card');
    await expect(notes).toHaveCount(3);
    const last = (await page.locator(ROWS).last().boundingBox())!;
    for (const note of await notes.all()) {
      const at = (await note.boundingBox())!;
      expect([at.x, at.y >= last.y + last.height - 1]).toEqual([MARGIN, true]);
      expect(await note.evaluate((el) => getComputedStyle(el).borderTopWidth), 'a note has no box').toBe('0px');
    }
    await expect(page.getByRole('link', { name: 'privacy settings' })).toHaveAttribute('href', '/settings/privacy');
  });

  test('does not come in a second time when a tablet is turned', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto('/users-online');
    const column = page.locator('.users-online-column');
    await page.waitForTimeout(300);
    await column.evaluate((el) => { el.addEventListener('animationstart', () => el.setAttribute('data-came-in', 'again')); });
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForTimeout(150);
    await expect(column).not.toHaveAttribute('data-came-in');
  });

  test('is the same for a visitor, and lets enlarged text wrap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/users-online');
    const line = await drawn(page, { name: 'h1', everyone: choice(1), eyebrow: '.users-online .eyebrow', box: '.users-online-search' }) as Record<string, Rect>;
    expect(Object.keys(line)).toEqual(['name', 'everyone', 'box']);
    expect([line.name.left, line.everyone.top <= WHOLE_HEADER + NAME_LINE + 2]).toEqual([MARGIN, true]);
    expect(await page.locator('h1').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['22px', '700']);

    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/users-online');
      await enlarge(page);
      const where = `${width}px with 32px text`;
      expect(await crushedLines(page, '.main'), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      for (const { row, face, name, you, state } of await rowsOf(page, ROWS, PARTS)) {
        const parts = Object.entries({ face, name, you, state }).filter(([, box]) => box !== null).map(([part, box]) => ({ name: part, ...box! }) as Box);
        expect(overlaps(parts), `${where}: ${name!.text}`).toEqual([]);
        for (const box of parts) { expect([box.left >= MARGIN - 1, box.right <= row!.right + 1], `${where}: ${name!.text}: ${box.name}`).toEqual([true, true]); }
      }
    }
  });
});

test.describe('a profile', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  const HEAD = {
    face: '.profile-avatar .monogram', name: '.profile-name', facts: '.profile-who', numbers: '.profile-stats',
    follow: '[data-follow] > .btn', message: '.profile-message', more: '.profile-actions .dm-menu > summary', tabs: '.profile-tabs',
  };
  const PEOPLE = { row: '', face: '.monogram', name: 'a', facts: '.profile-conn-meta, .person-facts, a + span', remove: 'form > button' };
  /** The same people, on the reader's profile, on Connections and on the page a removal goes back to. */
  const LISTS: Array<[string, string]> = [['/u/perry?tab=connections', '.profile-conn-card'], ['/?pane=connections', '.directory-people-list > li'], ['/u/perry/followers', '.person-row']];

  test('starts with who it is, their numbers and what you can do, on the page itself', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/u/wren');
      const where = `${width}px`;
      const head = await drawn(page, HEAD) as Record<keyof typeof HEAD, Rect>;
      expect(Object.keys(head), `${where}: the reputation is one of the numbers`).toEqual(['face', 'name', 'facts', 'numbers', 'follow', 'message', 'more', 'tabs']);
      expect([head.face.left, head.face.width, head.face.height, head.face.top - WHOLE_HEADER], where).toEqual([MARGIN, 56, 56, 12]);
      expect(await page.locator(HEAD.name).evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      expect(head.name.left, where).toBe(MARGIN + 56 + 12);

      const numbers = await rowsOf(page, '.profile-stats > div', { row: '', link: 'a' });
      expect(numbers.map((number) => number.row!.text.replace(/[\d,]+/, '')), where).toEqual(['posts', 'followers', 'following', 'reputation']);
      expect(numbers.filter((number) => number.link).length, `${where}: followers and following lead to the lists`).toBe(2);
      for (const { row } of numbers) { expect([row!.left >= MARGIN, row!.right <= width - MARGIN], where).toEqual([true, true]); }
      if (width >= 390) { expect(new Set(numbers.map(({ row }) => row!.top)).size, `${where}: the numbers are one line`).toBe(1); }

      for (const [what, box] of Object.entries({ follow: head.follow, message: head.message, more: head.more })) {
        expect([box.top, box.height, box.width >= 44], `${where}: ${what}`).toEqual([head.follow.top, 44, true]);
      }
      expect(Math.abs(head.follow.width - head.message.width), `${where}: Follow and Message are as wide`).toBeLessThanOrEqual(1);
      expect([head.follow.left, head.more.right], `${where}: from one margin to the other`).toEqual([MARGIN, width - MARGIN + 12]);

      const tabs = await rowsOf(page, '.profile-tab', { row: '' });
      expect(tabs.map(({ row }) => row!.text), where).toEqual(['Overview', 'Topics', 'Posts', 'Commends', 'Connections']);
      for (const { row } of tabs) { expect([row!.height, row!.lines], `${where}: ${row!.text}`).toEqual([44, 1]); }
      if (width >= 360) { expect(new Set(tabs.map(({ row }) => row!.top)).size, `${where}: the tabs are one line`).toBe(1); }
      expect(Math.abs(await wordsStart(page, '.profile-tab') - MARGIN), where).toBeLessThanOrEqual(1);
      await expect(page.locator('.profile-tab[aria-current="page"]')).toHaveText('Overview');

      expect(await page.locator('.profile-cover').evaluate((el) => getComputedStyle(el).backgroundColor), `${where}: no card`).toBe('rgba(0, 0, 0, 0)');
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), where).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) {
        const [bio, first] = [(await page.locator('.profile-bio').boundingBox())!, (await page.locator('.profile-activity-row').first().boundingBox())!];
        expect([bio.y < 430, first.y + first.height < 664], 'who they are and what they last wrote are on the first screen').toEqual([true, true]);
        await shot(page, 'profile');
      }
    }
  });

  test('opens a topic, a post or a board from anywhere on its row', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    for (const [route, row, title, where] of [
      ['/u/wren', '.profile-activity-row', '.profile-activity-title', /\/t\/\d+-/],
      ['/u/wren?tab=threads', '.profile-row', '.profile-row-title', /\/t\/\d+-/],
      ['/u/wren?tab=posts', '.profile-row', '.profile-row-title', /\/t\/\d+-.*#p\d+$/],
      ['/u/wren?tab=commends', '.profile-commend-rows > li', 'a', /\/t\/\d+-.*#p\d+$/],
      ['/u/wren', '.profile-active-boards > li', 'a', /\/c\/phone-rows$/],
    ] as Array<[string, string, string, RegExp]>) {
      await page.goto(route);
      const first = page.locator(row).first();
      const { height, width } = (await first.boundingBox())!;
      expect(height, route).toBeGreaterThanOrEqual(44);
      expect((await first.locator(title).evaluate((el) => [getComputedStyle(el).fontSize])), route).toEqual(['16px']);
      await expect(first.locator('button:visible'), `${route}: the row has no second step`).toHaveCount(0);
      // The far corner, where the words have ended.
      await first.tap({ position: { x: width - 4, y: height - 6 } });
      await expect(page, route).toHaveURL(where);
    }
    // A row says what it was, where and when, in one form each.
    await page.goto('/u/wren?activity=posts');
    const [row] = await rowsOf(page, '.profile-activity-row', { title: '.profile-activity-title', kind: '.profile-activity-kind', time: 'time' });
    expect([row.kind!.text, row.kind!.size, row.time!.size, row.time!.left > row.title!.right], 'what, where and when').toEqual(['Reply in Field notes', 14, 14, true]);
  });

  test('searches and orders what someone wrote in two lines', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/u/wren?tab=threads');
      const where = `${width}px`;
      const line = await drawn(page, { box: '.profile-find', button: '.profile-find > button', newest: '.profile-sort > a:nth-child(1)', most: '.profile-sort > a:nth-child(2)', count: '.profile-list-count', first: '.profile-row' }) as Record<string, Rect>;
      expect([line.box.left, line.box.right, line.box.height, line.button.width, line.button.height], where).toEqual([MARGIN, width - MARGIN, 46, 44, 44]);
      expect([line.newest.height, line.most.height, line.most.top], where).toEqual([44, 44, line.newest.top]);
      expect(Math.abs(await wordsStart(page, '.profile-sort > a') - MARGIN), where).toBeLessThanOrEqual(1);
      expect([line.count.right, Math.abs(middle(line.count) - middle(line.newest)) <= 1], `${where}: how many there are ends that line`).toEqual([width - MARGIN, true]);
      expect(line.first.top - line.newest.bottom, where).toBeLessThanOrEqual(4);
      expect(await sideways(page), where).toBe(0);
    }
    await page.locator('.profile-sort > a:nth-child(2)').tap();
    await expect(page).toHaveURL(/sort=commends/);
    await expect(page.locator('.profile-row-title').first()).toHaveText('Moving the weekly digest to Monday mornings');
    await expect(page.locator('.profile-row').first().locator('.profile-row-commends'), 'a row that was commended says how often').toBeVisible();
    await expect(page.locator('.profile-row').last().locator('.profile-row-commends'), 'the others say nothing').toBeHidden();
    await page.getByRole('searchbox').fill('shelter');
    await page.locator('.profile-find > button').tap();
    await expect(page).toHaveURL(/q=shelter/);
    await expect(page.locator('.profile-row-title')).toHaveText(['The old shelter list']);
    await expect(page.locator('.profile-list-count')).toHaveText('1 entry');
  });

  test('lists people the same way on a profile, on Connections and on a followers page', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [route, list] of LISTS) {
      for (const width of PHONES) {
        await page.setViewportSize({ width, height: 664 });
        await page.goto(route);
        const where = `${route} at ${width}px`;
        const rows = await rowsOf(page, list, PEOPLE);
        expect(rows.map((row) => row.name!.text).sort(), where).toEqual(['Bartholomew Featherstonehaugh-Cholmondeley', 'Oona Hale', 'Wren']);
        for (const { row, face, name, facts, remove } of rows) {
          const what = `${where}: ${name!.text}`;
          expect([row!.left, row!.right, row!.height >= 56], what).toEqual([MARGIN, width - MARGIN, true]);
          expect([face!.left, face!.width, face!.height], what).toEqual([MARGIN, 40, 40]);
          expect([name!.left, name!.size, facts!.left, facts!.size], what).toEqual([MARGIN + 52, 16, MARGIN + 52, 14]);
          expect(facts!.text, what).toMatch(/^@[a-z]+ · [\d,]+ reputation$/);
          expect([facts!.top - name!.bottom <= 1, name!.right <= remove!.left], `${what}: the words are whole beside Remove`).toEqual([true, true]);
          expect([remove!.right, remove!.width >= 44, remove!.height >= 44, remove!.lines], `${what}: Remove`).toEqual([width - MARGIN, true, true, 1]);
          expect(Math.abs(middle(remove!) - middle(row!)), what).toBeLessThanOrEqual(1);
        }
        expect(rows.find((row) => row.name!.text === 'Wren')!.facts!.text, where).toBe('@wren · 12,345 reputation');
        expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
        expect(await sideways(page), where).toBe(0);
        if (width === 390) { await shot(page, `people-${LISTS.findIndex(([at]) => at === route) + 1}`); }
      }
      await expect(page.getByRole('button', { name: /^Remove Oona Hale \(@oona\)$/ }), `${route}: each Remove says whom`).toHaveCount(1);
      // The rest of the row is the way to the profile.
      const oona = page.locator(list, { hasText: 'Oona Hale' });
      await oona.tap({ position: { x: 20, y: 10 } });
      await expect(page).toHaveURL(/\/u\/oona$/);
    }

    // Whom the reader follows has nothing to remove, and each page leads to the other list.
    await page.goto('/?pane=connections');
    await page.locator('.directory-connection-tabs > a').nth(1).tap();
    await expect(page).toHaveURL(/connection=following/);
    await expect(page.locator('.directory-people-list > li')).toHaveCount(1);
    await expect(page.locator('.directory-people-list button')).toHaveCount(0);
    await expect(page.locator('.connections-note a'), 'what the list is for follows it').toHaveAttribute('href', '/feed');
    await page.locator('.forum-page-title a').tap();
    await expect(page).toHaveURL(/\/u\/perry$/);
  });

  test('is the same for a visitor, who is told how to follow or write', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/u/wren');
      const where = `${width}px`;
      const head = await drawn(page, { ...HEAD, note: '.profile-cover-note' }) as Record<string, Rect>;
      expect(Object.keys(head), where).toEqual(['face', 'name', 'facts', 'numbers', 'tabs', 'note']);
      expect([head.face.left, head.face.width, head.note.left, head.note.right <= width - MARGIN + 1], where).toEqual([MARGIN, 56, MARGIN, true]);
      await expect(page.locator('.profile-cover-note')).toHaveText('Log in to follow Wren or send a message.');
      await expect(page.locator('.profile-cover-note a')).toHaveAttribute('href', '/login?next=/u/wren');
      await expect(page.locator('.profile-cover-note a'), 'a link inside a sentence').toHaveCSS('text-decoration-line', 'underline');
      expect(await sideways(page), where).toBe(0);
      await page.goto('/u/wren?tab=connections');
      await expect(page.locator('.profile-conn-card')).toHaveCount(2);
      await expect(page.locator('.profile-conn-card button')).toHaveCount(0);
      expect(await sideways(page), where).toBe(0);
    }
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/u/wren', '/u/wren?tab=threads', '/u/wren?tab=posts', '/u/wren?tab=commends', '/u/wren?tab=connections']) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        // The name is the first line of the facts.
        const parts = Object.entries(await drawn(page, HEAD)).filter(([name]) => name !== 'name').map(([name, box]) => ({ name, ...box! }) as Box);
        expect(overlaps(parts), where).toEqual([]);
        // A tab, a choice and an action keep their words inside themselves.
        const spilled = await page.locator('.profile-tab, .plain-choices > a, .profile-message, [data-follow] > .btn').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent!.trim()));
        expect(spilled, where).toEqual([]);
      }
      for (const [route, list] of LISTS) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        for (const { row, face, name, facts, remove } of await rowsOf(page, list, PEOPLE)) {
          const boxes = Object.entries({ face, name, facts, remove }).map(([part, box]) => ({ name: part, ...box! }) as Box);
          expect(overlaps(boxes), `${where}: ${name!.text}`).toEqual([]);
          expect([remove!.top >= facts!.bottom - 1, remove!.right <= row!.right + 1], `${where}: Remove goes under the words`).toEqual([true, true]);
        }
      }
    }
  });
});

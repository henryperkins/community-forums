import { expect, test, type Page } from '@playwright/test';
import {
  NAME_ROW, PHONES, SECTIONS_ROW, answers, conversationSideways, crushedLines, drawn, fixture, header, middle, overlaps, scrollTo, shot, sideways, signInAs, smallestText, tapAt, wholeMessages,
  type Fixture, type Rect,
} from './phone-layout-helpers';
import { setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * Messages in the phone layout (ADR 0077).
 *
 * The list is a page like the others: one line of tools, then the
 * conversations, and the page is what scrolls. A conversation and New message
 * are rooms: they open with only the sections above them, one line about who
 * the words are for, the words, and one line to write on.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const WHOLE_HEADER = NAME_ROW + SECTIONS_ROW;
const TOOLS = 44;

type Part = Rect & { size: number; weight: number; lines: number; text: string };

/** Every conversation as it is drawn, in order. */
const conversations = (page: Page) => page.locator('.dm-list > li').evaluateAll((items) => items.map((item) => {
  const part = (selector: string) => {
    const el = Array.from(item.querySelectorAll(selector)).find((found) => found.getBoundingClientRect().width > 1);
    if (!el) { return null; }
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect(), style = getComputedStyle(el);
    return {
      left, right, top, bottom, width, height, text: el.textContent!.replace(/\s+/g, ' ').trim(),
      size: parseFloat(style.fontSize), weight: Number(style.fontWeight), lines: Math.round(height / parseFloat(style.lineHeight)),
    };
  };
  return { row: part('.dm-row')!, picture: part('.monogram')!, name: part('.dm-other')!, time: part('.dm-time')!, preview: part('.dm-preview')!, dot: part('.dm-unread-dot') };
})) as Promise<Array<{ row: Part; picture: Part; name: Part; time: Part; preview: Part; dot: Part | null }>>;

test.describe('the conversations', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  test('start under one line of tools, and the page scrolls them', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/messages');
      const where = `${width}px`;
      const tools = await drawn(page, {
        all: '.dm-listpane-filters .pill:nth-child(1)', unread: '.dm-listpane-filters .pill:nth-child(2)', search: '.dm-search-menu > summary',
      });
      for (const [name, box] of Object.entries(tools)) {
        expect(box!.top, `${where}: ${name} right under the sections`).toBe(WHOLE_HEADER);
        expect(box!.height, `${where}: ${name} height`).toBe(TOOLS);
        expect(box!.width, `${where}: ${name} width`).toBeGreaterThanOrEqual(44);
      }
      expect(Object.keys(tools), where).toEqual(['all', 'unread', 'search']);
      expect(tools.search!.right, `${where}: search ends at the edge its mark lines up with`).toBeLessThanOrEqual(width);

      const rows = await conversations(page);
      expect(rows, where).toHaveLength(5);
      expect(rows[0].row.top, `${where}: the first conversation`).toBeLessThanOrEqual(WHOLE_HEADER + TOOLS + 2);
      for (const { row, picture, name, time, preview, dot } of rows) {
        const what = `${where}: ${name.text}`;
        expect(row.height, `${what} height`).toBeGreaterThanOrEqual(60);
        expect(row.height, `${what} height`).toBeLessThanOrEqual(72);
        expect(picture.left, `${what} starts at the page's margin`).toBe(16);
        expect(time.right, `${what} ends at it`).toBe(width - 16);
        expect(preview.right, `${what}: the words run to it too`).toBe(width - 16);
        expect(name.left, `${what}: name and words line up`).toBe(preview.left);
        expect(name.right, `${what}: the name stops before the time`).toBeLessThanOrEqual(time.left);
        expect([name.size, preview.size, time.size], `${what} type`).toEqual([16, 15, 14]);
        expect(preview.lines, `${what}: one line of words`).toBe(1);
        if (dot) {
          expect(dot.right, `${what}: the dot sits in the margin`).toBeLessThanOrEqual(16);
          expect(dot.left, what).toBeGreaterThanOrEqual(0);
          expect(Math.abs(middle(dot) - middle(row)), what).toBeLessThanOrEqual(1);
        }
      }
      expect(rows.map(({ dot }) => dot !== null), `${where}: which are unread`).toEqual([true, true, false, false, false]);
      expect(rows.map(({ name }) => name.weight), `${where}: and their names say so`).toEqual([700, 700, 500, 500, 500]);
      expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
      expect(await smallestText(page, '.main'), `${where}: the smallest text`).toBeGreaterThanOrEqual(14);
      if (width === 390) { await shot(page, 'messages'); }
    }

    await page.setViewportSize({ width: 390, height: 400 });
    await page.goto('/messages');
    expect(await page.locator('.dm-list').evaluate((list) => list.scrollHeight - list.clientHeight), 'nothing scrolls inside the page').toBe(0);
    await scrollTo(page, 60);
  });

  test('say when in as few letters as they can, and in full to a screen reader', async ({ page }) => {
    await page.goto('/messages');
    const rows = await conversations(page);
    const shapes = [/^5[45]m$/, /^3h$/, /^[56]d$/, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/];
    for (const [i, shape] of shapes.entries()) { expect(rows[i].time.text).toMatch(shape); }
    await expect(page.locator('.dm-row').first()).toHaveAccessibleName(/^Unread\. .*Wren.* 5[45] minutes ago .*bus times/);
    // The member's own words start with "You:", in the type of the words.
    expect(rows[2].preview.text).toBe('You: Yes, it came this morning. Thank you for the maps.');
    const own = await page.locator('.dm-preview-you').first().evaluate((el) => {
      const mine = getComputedStyle(el), theirs = getComputedStyle(el.parentElement!);
      return [mine.fontSize === theirs.fontSize, mine.fontFamily === theirs.fontFamily, mine.textTransform, mine.letterSpacing];
    });
    expect(own).toEqual([true, true, 'none', 'normal']);
  });

  test.describe('in New York', () => {
    test.use({ timezoneId: 'America/New_York' });

    test('are as long ago to the eye as to a screen reader, on both sides of midnight', async ({ page }) => {
      let sent: string[] = [];
      // Each row prints its instant twice: in words, then in the few letters that are drawn.
      await page.route('**/messages', async (route) => {
        const response = await route.fetch();
        let printed = 0;
        const body = (await response.text()).replace(/(<time class="dm-time[^>]*? datetime=")[^"]*/g, (_all, lead: string) => lead + sent[Math.floor(printed++ / 2)]);
        await route.fulfill({ response, body });
      });
      const said = async (now: string, instants: string[]) => {
        sent = instants;
        await page.clock.setFixedTime(now);
        await page.goto('/messages');
        return page.locator('.dm-list .dm-row').evaluateAll((rows) => rows.map((row) => Array.from(row.querySelectorAll('.dm-time'), (time) => time.textContent)));
      };
      const day = '2026-12-22T';
      expect(await said('2026-12-23T00:30:00-05:00', [`${day}23:30:00-05:00`, `${day}08:30:00-05:00`, `${day}00:30:01-05:00`, `${day}00:30:00-05:00`, '2026-12-21T23:30:00-05:00'])).toEqual([
        ['1 hour ago', '1h'], ['16 hours ago', '16h'], ['23 hours ago', '23h'], ['yesterday', '1d'], ['2 days ago', '2d'],
      ]);
      // The clocks go back on November 1, so that day is 25 hours long and ends more than 24 after it began.
      const long = '2026-11-01T00:10:00-04:00';
      expect((await said('2026-11-01T23:40:00-05:00', [long, long, long, long, long]))[0]).toEqual(['24 hours ago', '24h']);
    });
  });

  test('keep their page name for a screen reader, and search one tap away', async ({ page }) => {
    await page.goto('/messages');
    await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeAttached();
    expect((await drawn(page, { name: '.dm-listpane-title' })).name, 'the lit section already says it').toBeUndefined();
    await tapAt(page, '.dm-search-menu > summary');
    const field = page.getByRole('searchbox', { name: 'Search conversations' });
    await expect(field).toBeVisible();
    const panel = (await page.locator('.dm-search-menu > .inbox-menu-panel').boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(390);
    await field.fill('winter');
    await expect.poll(async () => (await conversations(page)).filter(({ row }) => row).length).toBe(1);
  });
});

test.describe('a conversation', () => {
  let at: Fixture;
  test.beforeAll(() => { at = fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  test('opens at its newest message, with one line above and one below', async ({ page }) => {
    for (const [name, route] of [['a member', at.talk], ['a group', at.group]] as const) {
      for (const width of PHONES) {
        await page.setViewportSize({ width, height: 664 });
        await page.goto(route);
        const where = `${name} at ${width}px`;
        await expect.poll(async () => (await header(page)).top, { message: `${where}: only the sections stay` }).toBe(-NAME_ROW);
        const parts = await drawn(page, {
          head: '.dm-thread-head', back: '.dm-back', picture: '.dm-thread-id > .monogram', name: '.dm-thread-title', facts: '.dm-thread-sub',
          details: '[data-rail-toggle]', more: '.dm-menu > summary', box: '.dm-composer',
        });
        expect(parts.head!.top, `${where}: right under them`).toBe(SECTIONS_ROW);
        expect(parts.head!.height, `${where}: one line`).toBeLessThanOrEqual(width >= 360 ? 56 : 90);
        const order = [parts.back!, parts.picture!, parts.name!, parts.details!, parts.more!];
        for (const [i, box] of order.entries()) {
          if (i > 0) { expect(box.left, `${where}: part ${i} follows part ${i - 1}`).toBeGreaterThanOrEqual(order[i - 1].right - .5); }
          expect(box.right, where).toBeLessThanOrEqual(width);
        }
        for (const target of [parts.details!, parts.more!]) {
          expect(target.width, where).toBeGreaterThanOrEqual(44);
          expect(target.height, where).toBeGreaterThanOrEqual(44);
        }
        expect(parts.back!.height, where).toBeGreaterThanOrEqual(44);
        expect(parts.back!.width, where).toBeGreaterThanOrEqual(40);
        if (route === at.talk) {
          const profile = await answers(page.locator('.dm-thread-title a'));
          expect([profile.height >= 43, profile.width >= 43], `${where}: their name, which opens their profile`).toEqual([true, true]);
        }
        expect(parts.facts!.top, `${where}: the facts are under the name`).toBeGreaterThanOrEqual(parts.name!.bottom - 1);
        expect(parts.box!.bottom, `${where}: the box ends the screen`).toBe(664);
        const newest = (await page.locator('.dm-line').last().boundingBox())!;
        expect(newest.y + newest.height, `${where}: the newest message is above it`).toBeLessThanOrEqual(parts.box!.top + .5);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        expect(await smallestText(page, '.dm-threadpane'), `${where}: the smallest text`).toBeGreaterThanOrEqual(14);
        if (width === 390) {
          if (route === at.talk) { expect(await wholeMessages(page), 'messages on the first screen').toBeGreaterThanOrEqual(5); }
          await shot(page, `messages-${name.replace('a ', '')}`);
        }
      }
    }
    // The whole header is one flick away, and the box returns with a tap in it.
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.talk);
    await expect.poll(async () => (await header(page)).top).toBe(-NAME_ROW);
    await scrollTo(page, 0);
    expect((await header(page)).top).toBe(0);
  });

  test('respects a scroll back to the header before the initial composer reveal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 2000);
    await page.goto(at.talk);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => window.scrollY)).toBe(NAME_ROW);
    // Scroll after fonts settle but before the pending frame runs.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.clock.runFor(50);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // An explicit focus still brings the box back onto the screen.
    await page.locator('.dm-composer :is(textarea, [contenteditable="true"]):visible').first()
      .evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await page.clock.runFor(50);
    expect(await page.locator('.dm-composer').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(664);
  });

  test('keeps its place when it opens at a message', async ({ page }) => {
    await page.goto(at.talk);
    const first = await page.locator('.dm-line').first().getAttribute('id');
    await page.goto('/messages');
    await page.goto(`${at.talk}#${first}`);
    await expect(page.locator(`#${first}`)).toBeInViewport();
  });

  test('prints a message as its words, and what can be done with it as one mark', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(at.talk);
      const where = `${width}px`;
      const lines = await page.locator('.dm-line').evaluateAll((all) => all.map((line) => {
        const box = (el: Element | null) => { if (!el) { return null; } const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
        const words = document.createRange();
        words.selectNodeContents(line.querySelector('.dm-body p')!);
        const body = getComputedStyle(line.querySelector('.dm-body')!), text = getComputedStyle(line.querySelector('.dm-body p')!);
        return {
          mine: !!line.closest('.mine'), first: line === line.parentElement!.querySelector('.dm-line'), body: box(line.querySelector('.dm-body'))!, words: words.getBoundingClientRect().right,
          mark: box(line.querySelector('.dm-dotbtn > .icon')), target: box(line.querySelector('.dm-dotbtn')), name: box(line.parentElement!.querySelector('.dm-name'))!,
          size: parseFloat(text.fontSize), box: [body.borderTopColor, body.backgroundColor], end: parseFloat(getComputedStyle(line.querySelector('.dm-body > :last-child')!).marginBlockEnd),
        };
      }));
      const page16 = width - 16;
      for (const [i, line] of lines.entries()) {
        const what = `${where}: message ${i + 1}`;
        expect(line.size, `${what} type`).toBe(16);
        expect(line.end, `${what} ends with its words`).toBe(0);
        if (line.mine) {
          expect(line.body.right, `${what} sits at the end of the line`).toBe(page16);
          expect(line.body.width, `${what} stops short of the start`).toBeLessThanOrEqual((width - 32) * .87);
          expect(line.box[1], `${what} is tinted`).not.toBe('rgba(0, 0, 0, 0)');
          expect(line.mark, `${what} has no menu`).toBeNull();
          expect(line.name.width, `${what}: You is read out`).toBeLessThanOrEqual(1);
        } else {
          expect(line.body.left, `${what} lines up under its author`).toBe(16 + 32 + 10);
          expect(line.box[1], `${what} has no box`).toBe('rgba(0, 0, 0, 0)');
          expect(line.target!.width, what).toBeGreaterThanOrEqual(44);
          expect(line.target!.height, what).toBeGreaterThanOrEqual(44);
          expect(Math.round(line.mark!.right), `${what}: the mark ends where the text does`).toBe(page16);
          expect(line.words, `${what}: clear of its mark`).toBeLessThanOrEqual(line.mark!.left);
        }
      }
      expect(overlaps(lines.flatMap(({ target }, i) => target ? [{ ...target, name: `mark ${i + 1}` }] : [])), `${where}: each mark's target is its own`).toEqual([]);
    }
  });

  test('opens a message\'s choices inside the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.talk);
    await expect.poll(async () => (await header(page)).top).toBe(-NAME_ROW);
    await page.locator('.dm-dotbtn').last().tap();
    const choices = page.locator('.dm-report[open] .dm-report-form');
    await expect(choices).toBeVisible();
    await expect.poll(async () => {
      const { head, choices: form, box } = await drawn(page, { head: '.dm-thread-head', choices: '.dm-report[open] .dm-report-form', box: '.dm-composer' });
      return form!.top >= head!.bottom && form!.bottom <= box!.top && form!.left >= 0 && form!.right <= 390;
    }, { message: 'between the line about it and the box' }).toBe(true);
    await shot(page, 'messages-choices');
  });

  test('opens its details under the whole header, and goes back to where it was', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.group);
    await expect.poll(async () => (await header(page)).top).toBe(-NAME_ROW);
    await tapAt(page, '[data-rail-toggle]');
    await expect.poll(async () => (await header(page)).top, { message: 'the header stands' }).toBe(0);
    const panel = (await drawn(page, { panel: '#dm-rail' })).panel!;
    expect([panel.top, panel.left, panel.right, panel.bottom], 'the panel fills the rest').toEqual([WHOLE_HEADER, 0, 390, 664]);
    await shot(page, 'messages-details');
    await tapAt(page, '[data-rail-close]');
    await expect.poll(async () => (await header(page)).top).toBe(-NAME_ROW);
    expect((await drawn(page, { box: '.dm-composer' })).box!.bottom).toBe(664);
  });

  test('leaves the dot that joins a status to a handle on the first line', async ({ page }) => {
    for (const [width, handle, lines] of [[390, '@wren', 1], [390, '@wren_of_the_meadow', 2], [320, '@wren_the_elder', 2]] as const) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.talk);
      const { ends, dot, status } = await page.locator('.dm-thread-sub').evaluate((line, name) => {
        const words = Array.from(line.childNodes).find((node) => node.nodeValue?.includes('@')) as Text;
        words.nodeValue = name;
        const middleOf = (node: Node, from: number, to: number) => { const range = document.createRange(); range.setStart(node, from); range.setEnd(node, to); const box = range.getBoundingClientRect(); return (box.top + box.bottom) / 2; };
        const presence = line.querySelector('.dm-presence') as HTMLElement, joins = presence.firstElementChild!.firstChild as Text, label = presence.querySelector('[data-dm-presence-label]')!.firstChild as Text;
        const at = joins.data.indexOf('·');
        return { ends: middleOf(words, name.length - 1, name.length), dot: middleOf(joins, at, at + 1), status: middleOf(label, 0, label.data.length) };
      }, handle);
      const where = `${handle} at ${width}px`;
      expect(Math.abs(dot - ends), `${where}: the dot follows the handle`).toBeLessThanOrEqual(1);
      expect(status - ends > 10 ? 2 : 1, `${where}: lines`).toBe(lines);
    }
  });

  test('says that it is muted with the mark its menu uses', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.talk);
    const plain = (await drawn(page, { head: '.dm-thread-head' })).head!.height;
    for (const [choice, muted] of [['Mute conversation', true], ['Unmute conversation', false]] as const) {
      await tapAt(page, '.dm-menu > summary');
      await page.locator('.dm-menu-pop').getByRole('button', { name: choice }).tap();
      // A missing mark alone can match an empty document during the redirect.
      await expect(page.locator('.dm-menu-pop').getByText(muted ? 'Unmute conversation' : 'Mute conversation', { exact: true })).toBeAttached();
      await page.waitForLoadState('load');
      await expect(page.locator('.dm-muted')).toHaveCount(muted ? 1 : 0);
      const { head, bell } = await drawn(page, { head: '.dm-thread-head', bell: '.dm-muted .icon' });
      expect(head!.height, choice).toBe(plain);
      expect(!!bell, choice).toBe(muted);
      if (muted) { await expect(page.locator('.dm-thread-sub')).toHaveText(/ · muted\s*$/); }
    }
  });

  test('says what blocking does under the choice, and what it did under the line about them', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.talk);
    await tapAt(page, '.dm-menu > summary');
    await tapAt(page, '.dm-menu-pop .dm-confirm > summary');
    const { choice, note } = await drawn(page, { choice: '.dm-menu-pop .dm-confirm > summary > span', note: '.dm-menu-pop .dm-confirm-note' });
    expect(Math.abs(note!.left - choice!.left), 'lined up with the choice').toBeLessThanOrEqual(4);
    await page.locator('.dm-menu-pop').getByRole('button', { name: 'Block @wren' }).tap();
    await expect(page.locator('.dm-blocked-bar')).toBeVisible();
    const { said, head, bar } = await drawn(page, { said: '.main > .flash', head: '.dm-thread-head', bar: '.dm-blocked-bar' });
    expect(said!.top).toBeGreaterThanOrEqual(head!.bottom);
    expect(said!.bottom).toBeLessThanOrEqual(bar!.top);
    expect([bar!.left, bar!.right, bar!.bottom], 'the bar stands where the box did').toEqual([0, 390, 664]);
    await shot(page, 'messages-blocked');
    await page.locator('.dm-blocked-bar').getByRole('button', { name: 'Unblock' }).tap();
    await expect(page.locator('.dm-composer')).toBeVisible();
  });

  test('keeps a long name to two lines beside its marks', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.long);
      const { name, head, details } = await drawn(page, { name: '.dm-thread-title', head: '.dm-thread-head', details: '[data-rail-toggle]' });
      expect(name!.right).toBeLessThanOrEqual(details!.left);
      expect(head!.height, `${width}px`).toBeLessThanOrEqual(width >= 360 ? 80 : 90);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('writing a message', () => {
  let at: Fixture;
  test.beforeAll(() => { at = fixture('setup'); setWysiwygComposer(true); });
  test.afterAll(() => { fixture('cleanup'); setWysiwygComposer(false); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  test('takes one line until it is used, then one row of buttons under the words', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(at.talk);
      const where = `${width}px`;
      const editor = page.locator('.dm-composer .ProseMirror');
      await expect(editor).toBeVisible();
      const rest = await drawn(page, { dock: '.dm-composer', box: '.dm-composer .composer-box', send: '.dm-composer .composer-send', mark: '.dm-composer .composer-send-mark', word: '.dm-composer .composer-send-word' });
      expect(rest.dock!.height, `${where} at rest`).toBeLessThanOrEqual(66);
      expect([rest.box!.left, rest.box!.right], `${where}: from margin to margin`).toEqual([16, width - 16]);
      expect(rest.mark, `${where}: Send is a mark`).toBeDefined();
      expect(rest.word, `${where}: and its word is read out`).toBeUndefined();
      expect(rest.send!.width, where).toBeGreaterThanOrEqual(44);
      expect(rest.send!.height, where).toBeGreaterThanOrEqual(44);
      await expect(page.locator('.dm-composer .composer-send')).toHaveAccessibleName('Send');

      await tapAt(page, '.dm-composer .ProseMirror');
      await expect(page.locator('.dm-composer')).toHaveClass(/is-expanded/);
      await expect(editor).toBeFocused();
      const buttons = await page.locator('.dm-composer .composer-actions-bar').evaluate((bar) => Array.from(bar.querySelectorAll('button')).filter((el) => el.getClientRects().length > 0).map((el) => {
        const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
        return { name: el.getAttribute('aria-label') ?? el.textContent!.trim(), left, right, top, bottom, width, height };
      }));
      expect(buttons.map(({ name }) => name), where).toEqual(['Attach images', 'Formatting', 'Emoji', 'Preview', 'Send']);
      for (const [i, button] of buttons.entries()) {
        expect(Math.abs(middle(button) - middle(buttons[0])), `${where}: ${button.name} on the one row`).toBeLessThanOrEqual(1);
        expect(button.height, `${where}: ${button.name}`).toBeGreaterThanOrEqual(44);
        expect(button.width, `${where}: ${button.name}`).toBeGreaterThanOrEqual(44);
        if (i > 0) { expect(button.left, `${where}: ${button.name}`).toBeGreaterThanOrEqual(buttons[i - 1].right - .5); }
      }
      const open = await drawn(page, { dock: '.dm-composer', name: '.dm-composer .composer-identity', tools: '.dm-composer .composer-format-slot', meta: '.dm-composer .composer-meta-row' });
      expect([open.name, open.tools, open.meta], `${where}: nothing that a member did not ask for`).toEqual([undefined, undefined, undefined]);
      expect(open.dock!.height, `${where} open`).toBeLessThanOrEqual(150);
      expect(open.dock!.bottom, where).toBeLessThanOrEqual(664);
      const newest = (await page.locator('.dm-line').last().boundingBox())!;
      expect(newest.y + newest.height, `${where}: the newest message stays above it`).toBeLessThanOrEqual(open.dock!.top + .5);
      if (width === 390) { await shot(page, 'messages-writing'); }
      expect(await sideways(page), where).toBeLessThanOrEqual(0);

      await page.locator('.dm-composer .composer-format-toggle').tap();
      await expect(page.locator('.dm-composer .composer-toolbar')).toBeVisible();
      await page.locator('.dm-composer .composer-format-toggle').tap();
      await page.evaluate(() => localStorage.removeItem('rb-composer:format-row'));
    }
  });

  test('says who the words are for on one line, and keeps the box at the foot until it is tapped', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/messages');
      await tapAt(page, '[data-create-trigger]');
      await tapAt(page, '.create-menu-panel [data-new-message]');
      const where = `${width}px`;
      await expect(page, `${where}: a page of its own`).toHaveURL(/\/messages\/new$/);
      await expect.poll(async () => (await header(page)).top, { message: `${where}: only the sections stay` }).toBe(-NAME_ROW);
      await expect(page.locator('.dm-compose .dm-to-input')).toBeVisible();
      const parts = await drawn(page, {
        head: '.dm-thread-head', back: '.dm-back', name: '.dm-thread-title', label: '.dm-compose .field-label', field: '.dm-compose .dm-to-field', hint: '.dm-compose .field-hint',
        title: '.dm-compose [data-dm-group-title]', box: '.dm-compose .composer-box', send: '.dm-compose .composer-send',
      });
      expect([parts.head!.top, parts.head!.height], `${where}: its name takes one line`).toEqual([SECTIONS_ROW, 48]);
      expect(Math.abs(middle(parts.back!) - middle(parts.name!)), where).toBeLessThanOrEqual(1);
      expect(Math.abs(middle(parts.label!) - middle(parts.field!)), `${where}: "To" and its field share the next`).toBeLessThanOrEqual(1);
      expect(parts.field!.left, where).toBeGreaterThan(parts.label!.right);
      expect(parts.label!.left, where).toBe(16);
      expect(parts.hint!.top, where).toBeGreaterThanOrEqual(parts.field!.bottom);
      expect(parts.title, `${where}: a group's title waits for a group`).toBeUndefined();
      expect([parts.box!.left, parts.box!.right], `${where}: the box runs from margin to margin`).toEqual([16, width - 16]);
      expect(parts.box!.height, `${where}: on one line`).toBeLessThanOrEqual(50);
      expect(664 - parts.box!.bottom, `${where}: at the foot of the screen`).toBeLessThanOrEqual(12);
      expect(parts.send!.width, where).toBeGreaterThanOrEqual(44);
      if (width === 390) { await shot(page, 'messages-new'); }
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
  });

  test('offers names under the line they are typed on, and leaves the box alone until it is tapped', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/messages/new');
    const to = page.locator('.dm-compose .dm-to-input');
    for (const [typed, name] of [['wre', 'Wren'], ['oona', 'Oona Hale']]) {
      await tapAt(page, '.dm-compose .dm-to-input');
      await expect(to).toBeFocused();
      await page.keyboard.type(typed);
      await expect(page.getByRole('option', { name: new RegExp(name) })).toBeVisible();
      const { label, field, names, box } = await drawn(page, { label: '.dm-compose .field-label', field: '.dm-compose .dm-to-input', names: '.dm-compose .dm-suggest', box: '.dm-compose .composer-box' });
      if (typed === 'wre') { expect(Math.abs(middle(label!) - middle(field!)), '"To" stays level with what is typed').toBeLessThanOrEqual(1); }
      expect(names!.top, 'the names are offered under it').toBeGreaterThanOrEqual(field!.bottom - .5);
      expect(box!.height, 'the box is still one line').toBeLessThanOrEqual(50);
      await tapAt(page, '.dm-compose .dm-suggest-row');
      await expect(page.locator('.dm-chip').last()).toHaveText(new RegExp(name));
      await expect(to, 'ready for another name').toBeFocused();
    }
    // Two names are a group, and only a group has a title.
    const chips = await page.locator('.dm-chip').evaluateAll((all) => all.map((el) => { const { left, right, top, bottom, width, height } = el.getBoundingClientRect(); return { name: el.textContent!, left, right, top, bottom, width, height }; }));
    for (const chip of chips) { expect(chip.height, chip.name).toBe(44); }
    expect(overlaps(chips)).toEqual([]);
    const group = await drawn(page, { hint: '.dm-compose .field-hint', title: '.dm-compose [data-dm-group-title]' });
    expect(group.title!.top).toBeGreaterThanOrEqual(group.hint!.bottom);
    await shot(page, 'messages-new-group');

    await tapAt(page, '.dm-compose .composer-box');
    await expect(page.locator('.dm-compose .ProseMirror')).toBeFocused();
    const open = (await drawn(page, { box: '.dm-compose .composer-box' })).box!;
    expect(open.height, 'it opens').toBeGreaterThan(90);
    expect(open.bottom).toBeLessThanOrEqual(664);
    await page.keyboard.type('Shall we walk on Sunday?');
    await expect(page.locator('.dm-compose .composer-send')).toBeEnabled();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await expect.poll(async () => (await header(page)).top, { message: 'the page has not moved' }).toBe(-NAME_ROW);
  });

  test('keeps the page still while the box grows, with the draft\'s state on one line under it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(at.talk);
    await tapAt(page, '.dm-composer .ProseMirror');
    await expect(page.locator('.dm-composer .ProseMirror')).toBeFocused();
    await page.keyboard.type('On my way.');
    await expect(page.locator('.dm-composer .composer-meta-draft')).toHaveText(/^Saved/);
    await expect(page.locator('.dm-composer .composer-discard-slot')).toBeVisible();
    const { box, state, discard, dock } = await drawn(page, { dock: '.dm-composer', box: '.dm-composer .composer-box', state: '.dm-composer .composer-meta-draft', discard: '.dm-composer .composer-discard-slot > *' });
    expect(state!.top).toBeGreaterThanOrEqual(box!.bottom);
    expect(Math.abs(middle(state!) - middle(discard!)), 'Discard is on the same line').toBeLessThanOrEqual(1);
    expect(discard!.height).toBeGreaterThanOrEqual(44);
    expect(dock!.bottom).toBeLessThanOrEqual(664);
    expect((await header(page)).top, 'the page has not moved').toBe(-NAME_ROW);
    await shot(page, 'messages-draft');
  });

  test('keeps the quick window on a computer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/messages');
    await page.locator('[data-create-trigger]').click();
    await page.locator('.create-menu-panel [data-new-message]').click();
    await expect(page.locator('.dm-dialog')).toBeVisible();
    await expect(page).toHaveURL(/\/messages$/);
  });
});

test.describe('hard cases', () => {
  let at: Fixture;
  test.beforeAll(() => { at = fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  test('let enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const route of ['/messages', at.talk, at.group, at.long, '/messages/new']) {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(route);
        await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
        const where = `${route} at ${width}px with 32px text`;
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await conversationSideways(page), where).toEqual([]);
      }
    }
  });

  test('need no scripts', async ({ browser, page }) => {
    await signInAs(page, 'perry@retro.test');
    const plain = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    await plain.addCookies(await page.context().cookies());
    const bare = await plain.newPage();

    // A screenshot is what a page without scripts can be asked for; its boxes come from the protocol.
    await bare.goto('/messages');
    const first = (await bare.locator('.dm-row').first().boundingBox())!;
    const all = (await bare.locator('.dm-listpane-filters .pill').first().boundingBox())!;
    expect(first.y, 'the conversations follow their tools').toBeGreaterThanOrEqual(all.y + all.height - 1);
    await expect(bare.locator('.dm-row').first()).toBeInViewport();
    await shot(bare, 'messages-no-script');

    await bare.goto(at.talk);
    await expect(bare.locator('.dm-composer textarea')).toBeInViewport();
    await expect(bare.locator('.dm-composer .composer-send')).toBeInViewport();
    await shot(bare, 'messages-member-no-script');

    await bare.goto('/messages/new');
    const order = await Promise.all(['input[name="to"]', 'input[name="title"]', 'textarea', '.composer-send'].map(async (part) => (await bare.locator(`.dm-compose .dm-form ${part}`).boundingBox())!));
    for (const [i, box] of order.entries()) { if (i > 0) { expect(box.y, `field ${i} follows field ${i - 1}`).toBeGreaterThanOrEqual(order[i - 1].y + order[i - 1].height - 1); } }
    await bare.locator('.dm-compose .composer-send').scrollIntoViewIfNeeded();
    await expect(bare.locator('.dm-compose .composer-send')).toBeInViewport();
    await shot(bare, 'messages-new-no-script', true);
    await plain.close();
  });
});

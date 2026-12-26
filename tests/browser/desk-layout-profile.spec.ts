import { expect, test, type Page } from '@playwright/test';
import {
  crushedLines, drawn, drawnWords, enlarge, fixture, level, middle, outOfReach, overlaps, printedOver, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style, wordsOf,
  type Box, type Part, type Rect,
} from './phone-layout-helpers';

/**
 * A member's profile on a computer (ADR 0078): their picture, their name, a
 * line of facts and a line of numbers on the page itself, with what you can do
 * at the end of that line. Under the tabs stands what they wrote, in the rows
 * every other list has, with what they are busy with in a column beside it
 * where there is room for one.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const HEADER = 56;
const BLUE = 'rgb(29, 78, 216)', RING = 'rgb(11, 87, 208)';
const NONE = 'rgba(0, 0, 0, 0)';
const READER = 'perry@retro.test';
const TABS = ['', '?tab=threads', '?tab=posts', '?tab=commends', '?tab=connections'];

const HEAD = {
  page: '.profile', face: '.profile-avatar .monogram', dot: '.profile-avatar .presence-dot', name: '.profile-name', rank: '.profile-tier', handle: '.profile-handle', joined: '.profile-meta', web: '.profile-web a',
  numbers: '.profile-stats', follow: '[data-follow] > .btn', message: '.profile-message', more: '.profile-actions .dm-menu > summary', tabs: '.profile-tabs',
};
type Head = Record<keyof typeof HEAD, Rect>;

const head = async (page: Page) => await drawn(page, HEAD) as Head;
/** What is painted of a control whose target is taller. */
const paint = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const box = el.getBoundingClientRect(), under = getComputedStyle(el, '::before');
  return { top: box.top + parseFloat(under.top), height: box.height - parseFloat(under.top) - parseFloat(under.bottom), ground: under.backgroundColor, edge: under.borderTopColor };
});

test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'the computer layout'); await quietPresence(page); });

test.describe('a profile', () => {
  test('starts with who it is, their numbers and what you can do, on the page itself', async ({ page }) => {
    await signInAs(page, READER);
    for (const width of [1280, 1024, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/u/wren');
      const where = `${width}px`, at = await head(page);
      expect([await style(page.locator('.profile-cover'), 'background-color'), await style(page.locator('.profile-cover'), 'box-shadow')], `${where}: no card`).toEqual([NONE, 'none']);
      expect([at.face.left, at.face.width, at.face.height, at.face.top - HEADER], where).toEqual([at.page.left, 72, 72, 20]);
      expect([at.dot.right <= at.face.right + 2, at.dot.bottom <= at.face.bottom + 2], `${where}: who is here is on the picture`).toEqual([true, true]);

      // Three lines of words beside the picture, and every fact stands once.
      expect(at.name.left, where).toBe(at.face.right + 16);
      expect([await style(page.locator(HEAD.name), 'font-size'), await style(page.locator(HEAD.name), 'font-weight')], where).toEqual(['24px', '700']);
      expect([await style(page.locator(HEAD.rank), 'font-size'), await style(page.locator(HEAD.rank), 'font-weight')], where).toEqual(['14px', '500']);
      expect([await page.locator(HEAD.handle).innerText(), (await page.locator(HEAD.joined).innerText()).replace(/\w{3} \d{4}/, 'MMM YYYY'), await page.locator(HEAD.web).evaluate((el) => el.firstChild!.textContent)], where)
        .toEqual(['@wren · they/them', 'Joined MMM YYYY · Robin Hood\'s Bay', 'wren.example/coast']);
      await expect(page.locator(`${HEAD.joined} time`), 'the day is one point away').toHaveAttribute('title', /^\w{3} \d{1,2}, \d{4}$/);
      const facts = { left: at.handle.left, size: await style(page.locator(HEAD.handle), 'font-size') };
      expect(facts, where).toEqual({ left: at.name.left, size: '15px' });
      if (width !== 1024) { expect([Math.round(at.joined.top), Math.round(at.web.top)], `${where}: the facts are one line`).toEqual([Math.round(at.handle.top), Math.round(at.handle.top)]); }
      expect(at.numbers.bottom - at.face.top, `${where}: no gaps between the lines`).toBeLessThanOrEqual(width === 1024 ? 100 : 78);

      const numbers = await rowsOf(page, '.profile-stats > div', { '': '', link: 'a', number: 'dd', word: 'dt' }) as Array<Record<string, Part>>;
      expect(numbers.map((number) => `${number.number.text.replace(/[\d,]+/, 'N')} ${number.word.text}`), where).toEqual(['N posts', 'N followers', 'N following', 'N reputation']);
      expect(new Set(numbers.map((number) => number[''].top)).size, `${where}: the numbers are one line`).toBe(1);
      expect([numbers[0][''].left, numbers[0][''].top >= at.handle.bottom], where).toEqual([at.name.left, true]);
      for (const [i, number] of numbers.entries()) {
        const what = `${where}: ${number.word.text}`;
        expect([number.number.size, number.number.weight, number.word.size, number[''].height >= 24], what).toEqual([15, 700, 15, true]);
        expect(number.word.left - number.number.right, `${what}: the number is read first`).toBeGreaterThan(0);
        if (i > 0) { expect(Math.abs(number[''].left - numbers[i - 1][''].right - 18), what).toBeLessThanOrEqual(.5); }
      }

      // What you can do ends the line, as tall as a finger needs and drawn slimmer.
      for (const [what, box] of Object.entries({ follow: at.follow, message: at.message, more: at.more })) {
        expect([box.height, box.width >= 44, box.top - at.name.top, box.bottom <= at.numbers.top], `${where}: ${what} stands beside the name`).toEqual([44, true, 4, true]);
      }
      expect([at.message.left - at.follow.right, at.more.right], `${where}: they end where the page ends`).toEqual([8, at.page.right + 12]);
      const [follow, message] = [await paint(page, HEAD.follow), await paint(page, HEAD.message)];
      expect([follow.height, message.height, message.ground], where).toEqual([36, 36, BLUE]);
      expect(follow.ground, `${where}: one of them is filled`).not.toBe(BLUE);
      expect(at.follow.left, `${where}: and stand clear of the words`).toBeGreaterThan(Math.max(at.rank.right, at.joined.right, at.web.right) + 15);

      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect([await crushedLines(page, '.main'), await splitWords(page, '.main')], where).toEqual([[], []]);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
  });

  test('puts what you can do under the words where the line is short', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto('/u/wren');
    const at = await head(page);
    expect([at.follow.left, at.follow.top - at.numbers.bottom, at.message.top, at.more.top, at.more.left - at.message.right], 'in line with the words, and together').toEqual([at.name.left, 0, at.follow.top, at.follow.top, 8]);
    expect(at.face.left).toBe(at.page.left);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // One button has room beside the words at any width.
    await page.goto('/u/perry');
    const own = await drawn(page, { page: '.profile', face: HEAD.face, edit: '.profile-actions > .btn' }) as Record<string, Rect>;
    expect([own.edit.right, own.edit.top - own.face.top, await page.locator('.profile-actions > .btn').innerText()]).toEqual([own.page.right, 4, 'Edit profile']);
  });

  test('has its badges and a moderator\'s note on slim lines, and its tabs over one rule', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/wren');
    const at = await head(page);
    const badges = await rowsOf(page, '.badge-row > li', { '': '', pill: '.badge-chip' }) as Array<Record<string, Part>>;
    expect([badges.length, new Set(badges.map((badge) => badge.pill.top)).size, badges[0].pill.left], 'one line of badges').toEqual([3, 1, at.page.left]);
    expect([(await paint(page, '.badge-chip')).height, badges[1].pill.left - badges[0].pill.right]).toEqual([32, 8]);
    expect([await style(page.locator('.badge-chip').first(), 'border-top-width'), await style(page.locator('.badge-chip').first(), 'background-color')], 'one shape each').toEqual(['0px', NONE]);
    await page.locator('.badge-chip').first().click();
    await expect(page.locator('.badge-description').first(), 'a badge says what it is for').toBeVisible();
    await page.locator('.badge-chip').first().click();

    const note = await drawn(page, { line: '.profile-moderator', mark: '.profile-moderator .icon', says: '.profile-moderator-copy', record: '.profile-moderator a' }) as Record<string, Rect>;
    expect([note.line.height, note.mark.left, note.record.height], 'a moderator\'s note is one line').toEqual([36, at.page.left, 36]);
    expect([await page.locator('.profile-moderator').innerText(), note.record.left - (await wordsOf(page.locator('.profile-moderator-copy'))).right <= 16]).toEqual(['No active sanctions.\nMember record', true]);
    expect([await style(page.locator('.profile-moderator'), 'background-color'), await style(page.locator('.profile-moderator'), 'border-top-width')]).toEqual([NONE, '0px']);
    expect(note.line.top - badges[0].pill.bottom).toBeLessThanOrEqual(8);

    const tabs = await rowsOf(page, '.profile-tab', { '': '', mark: '.icon' }) as Array<Record<string, Part | null>>;
    expect(tabs.map((tab) => [tab['']!.text, tab['']!.height, tab['']!.size, tab.mark])).toEqual(['Overview', 'Topics', 'Posts', 'Commends', 'Connections'].map((name) => [name, 44, 15, null]));
    const names = await page.locator('.profile-tab').evaluateAll((all) => all.map((el) => { const range = document.createRange(); range.selectNodeContents(el); const box = range.getBoundingClientRect(); return [box.left, box.right]; }));
    expect(Math.abs(names[0][0] - at.page.left), 'the first starts where the page starts').toBeLessThanOrEqual(1);
    for (let i = 1; i < names.length; i += 1) { expect(Math.abs(names[i][0] - names[i - 1][1] - 24), tabs[i]['']!.text).toBeLessThanOrEqual(1); }
    const current = page.locator('.profile-tab[aria-current="page"]');
    expect([await style(current, 'color'), await style(current, 'font-weight'), await style(page.locator('.profile-tab').nth(1), 'font-weight')]).toEqual([BLUE, '600', '400']);
    expect([at.tabs.left, at.tabs.right], 'one rule from edge to edge').toEqual([at.page.left, at.page.right]);
  });

  test('has what they wrote at the start and what they are busy with beside it', async ({ page }) => {
    await signInAs(page, READER);
    const sections = { page: '.profile', tabs: '.profile-tabs', bio: '.profile-bio .prose', main: '.profile-overview-main', aside: '.profile-overview-aside', name: '#recent-activity-heading', choices: '.profile-activity .plain-choices', row: '.profile-activity-row', busy: '.profile-active-boards > li' };
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/u/wren');
      const where = `${width}px`, at = await drawn(page, sections) as Record<keyof typeof sections, Rect>;
      expect([at.aside.width, at.aside.right, at.aside.left - at.main.right], `${where}: a column of its own`).toEqual([240, at.page.right, width === 1024 ? 24 : 48]);
      expect([at.main.left, at.main.top, at.aside.top], where).toEqual([at.page.left, at.tabs.bottom + 16, at.tabs.bottom + 16]);
      expect([await style(page.locator('.profile-overview-aside'), 'background-color'), await style(page.locator('.profile-overview-aside'), 'border-left-width')], `${where}: without a card`).toEqual([NONE, '0px']);
      expect([await style(page.locator('.profile-bio .prose'), 'font-size'), await style(page.locator(sections.name), 'font-size'), await style(page.locator('.profile-overview-aside h2').first(), 'font-size')], where).toEqual(['16px', '17px', '17px']);
      expect([Math.abs(middle(at.choices) - middle(at.name)) <= 1, at.choices.right - at.main.right <= 12], `${where}: which activity ends the line of its name`).toEqual([true, true]);
      expect([at.busy.height, await style(page.locator('.profile-active-boards a').first(), 'font-size')], where).toEqual([34, '15px']);
      await expect(page.locator('.profile-active-boards a').first(), 'a board has its name').toHaveText('Field notes');
      if (width === 1280) { expect(at.row.bottom, 'who they are and what they last wrote are on the first screen').toBeLessThan(520); }
    }
    // Without room for two they follow one another.
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto('/u/wren');
    const at = await drawn(page, sections) as Record<keyof typeof sections, Rect>;
    expect([at.main.right, at.aside.left, at.aside.right, at.aside.top >= at.main.bottom]).toEqual([at.page.right, at.page.left, at.page.right, true]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test('opens a topic, a post or a board from anywhere on its row', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [route, row, title, where] of [
      ['/u/wren', '.profile-activity-row', '.profile-activity-title', /\/t\/\d+-/],
      ['/u/wren?tab=threads', '.profile-row', '.profile-row-title', /\/t\/\d+-/],
      ['/u/wren?tab=posts', '.profile-row', '.profile-row-title', /\/t\/\d+-.*#p\d+$/],
      ['/u/wren?tab=commends', '.profile-commend-rows > li', 'a', /\/t\/\d+-.*#p\d+$/],
      ['/u/wren', '.profile-active-boards > li', 'a', /\/c\/phone-rows$/],
    ] as Array<[string, string, string, RegExp]>) {
      await page.goto(route);
      const first = page.locator(row).first();
      await expect(first.locator('button'), `${route}: the row has no second step`).toHaveCount(0);
      if (title !== 'a') { expect([await style(first.locator(title), 'font-size'), await style(first.locator(title), 'font-weight')], route).toEqual(['16px', '600']); }
      const { width, height } = (await first.boundingBox())!;
      await first.click({ position: { x: width - 3, y: height - 5 } });
      await expect(page, route).toHaveURL(where);
    }
    // A row says what it was, where and when, in one form each.
    await page.goto('/u/wren?activity=posts');
    const [row] = await rowsOf(page, '.profile-activity-row', { '': '', title: '.profile-activity-title', kind: '.profile-activity-kind', time: 'time' }) as Array<Record<string, Part>>;
    expect([row.kind.text, row.kind.size, row.time.size, row.time.right, row.title.left]).toEqual(['Reply in Field notes', 14, 14, row[''].right, row[''].left]);
    level(row.time, row.title, 'when stands on the title\'s line');
    await expect(page.locator('.profile-activity-row time').first(), 'and the rest is one point away').toHaveAttribute('title', /UTC$/);
  });

  test('searches and orders what someone wrote on one line', async ({ page }) => {
    await signInAs(page, READER);
    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/u/wren?tab=threads');
      const where = `${width}px`;
      const at = await drawn(page, { page: '.profile', tabs: '.profile-tabs', field: '.profile-find', button: '.profile-find > button', newest: '.profile-sort > a:nth-child(1)', most: '.profile-sort > a:nth-child(2)', count: '.profile-list-count', first: '.profile-row' }) as Record<string, Rect>;
      expect([at.field.left, at.field.height, at.field.width <= 384, at.button.right], where).toEqual([at.page.left, 36, true, at.field.right - 1]);
      for (const part of ['newest', 'most', 'count']) { expect(Math.abs(middle(at[part]) - middle(at.field)), `${where}: ${part}`).toBeLessThanOrEqual(1); }
      expect([at.newest.height, at.most.height, at.newest.left > at.field.right, at.count.right], where).toEqual([44, 44, true, at.page.right]);
      expect([at.newest.top - at.tabs.bottom, at.first.top - at.newest.bottom], `${where}: close to the tabs and to its rows`).toEqual([8, 0]);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    await page.locator('.profile-sort > a:nth-child(2)').click();
    await expect(page).toHaveURL(/sort=commends/);
    await expect(page.locator('.profile-row').first().locator('.profile-row-commends'), 'a row that was commended says how often').toBeVisible();
    await expect(page.locator('.profile-row').last().locator('.profile-row-commends'), 'the others say nothing').toHaveCount(0);
    await page.getByRole('searchbox').fill('shelter');
    await page.getByRole('button', { name: 'Search', exact: true }).last().click();
    await expect(page).toHaveURL(/q=shelter/);
    await expect(page.locator('.profile-row-title')).toHaveText(['The old shelter list']);
    await expect(page.locator('.profile-list-count')).toHaveText('1 entry');
  });

  test('lists the most commended posts first, and then what the reputation means', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/wren?tab=commends');
    const at = await drawn(page, { page: '.profile', list: '.profile-commend-rows', note: '.profile-regard-note' }) as Record<string, Rect>;
    expect([at.list.left, at.list.right, at.note.left, at.note.top >= at.list.bottom]).toEqual([at.page.left, at.page.right, at.page.left, true]);
    const [row] = await rowsOf(page, '.profile-commend-rows > li', { '': '', title: 'a', count: '.profile-commend-count' }) as Array<Record<string, Part>>;
    expect([row.title.left, row.count.right, row.title.size, row.count.text]).toEqual([row[''].left, row[''].right, 16, '3']);
  });

  test('is the same for a visitor, who is told how to follow or write', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/wren');
    const at = await drawn(page, { page: '.profile', face: HEAD.face, name: HEAD.name, numbers: HEAD.numbers, note: '.profile-cover-note', tabs: HEAD.tabs }) as Record<string, Rect>;
    expect([at.face.top - HEADER, at.note.left, at.note.top >= at.numbers.bottom, at.tabs.top >= at.note.bottom]).toEqual([20, at.name.left, true, true]);
    await expect(page.locator('.profile-cover-note')).toHaveText('Log in to follow Wren or send a message.');
    await expect(page.locator('.profile-cover-note a')).toHaveAttribute('href', '/login?next=/u/wren');
    await expect(page.locator('.profile-cover-note a'), 'a link inside a sentence').toHaveCSS('text-decoration-line', 'underline');
    await page.goto('/u/wren?tab=connections');
    await expect(page.locator('.profile-conn-card')).toHaveCount(2);
    await expect(page.locator('.profile-conn-card button')).toHaveCount(0);
  });

  test('keeps what a block means, and its way back, in line with the words', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/edda');
    const more = page.getByLabel('More actions'), note = page.locator('.profile-cover-note');
    await expect(note).toHaveText('You blocked Edda Marsh. Neither of you can follow or message the other.');
    const at = await drawn(page, { name: HEAD.name, numbers: HEAD.numbers, note: '.profile-cover-note', more: HEAD.more, face: HEAD.face, page: '.profile' }) as Record<string, Rect>;
    expect([at.note.left, at.note.top >= at.numbers.bottom, at.more.top - at.face.top, at.more.right]).toEqual([at.name.left, true, 4, at.page.right + 12]);
    await more.click();
    await page.getByRole('button', { name: 'Unblock' }).click();
    await expect(note).toHaveCount(0);
    await more.click();
    await page.locator('.profile-block > summary').click();
    const menu = await drawn(page, { page: '.profile', pop: '.dm-menu-pop', confirm: '.profile-block form .btn' }) as Record<string, Rect>;
    expect([menu.pop.right <= menu.page.right + 13, menu.confirm.right <= menu.pop.right, menu.confirm.bottom <= menu.pop.bottom], 'the menu opens inside the page').toEqual([true, true, true]);
    await page.getByRole('button', { name: 'Block @edda' }).click();
    await expect(note).toBeVisible();
  });

  test('lets enlarged text wrap instead of cutting it', async ({ page }) => {
    await signInAs(page, READER);
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const tab of TABS) {
        await page.goto(`/u/wren${tab}`);
        await enlarge(page);
        const where = `/u/wren${tab} at ${width}px with 32px text`;
        await expect.poll(() => sideways(page), where).toBeLessThanOrEqual(0);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await splitWords(page, '.main'), where).toEqual([]);
        const boxes = Object.entries(await drawn(page, HEAD)).filter(([name]) => !['page', 'dot', 'rank', 'handle', 'joined', 'web'].includes(name)).map(([name, box]) => ({ name, ...box! }) as Box);
        expect(overlaps(boxes), where).toEqual([]);
        expect(await page.locator('.profile-tab, .plain-choices > a, .profile-message, [data-follow] > .btn').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent!.trim())), where).toEqual([]);
        expect(await printedOver(page, '.main'), where).toEqual([]);
      }
    }
  });

  test('is reached by key in the order it is drawn, and stands up without its color', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/wren');
    await page.locator('#main').focus();
    const reached: string[] = [];
    for (let i = 0; i < 15; i += 1) {
      await page.keyboard.press('Tab');
      reached.push(await page.evaluate(() => (document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent!).trim().replace(/\s+/g, ' ').replace(/ \(opens in a new tab\)/, '')));
      const ring = await page.evaluate(() => { const css = getComputedStyle(document.activeElement!); return [css.outlineStyle, css.outlineColor]; });
      expect(ring, `${reached[i]}: shows the page's own ring`).toEqual(['solid', RING]);
    }
    expect(reached).toEqual(['wren.example/coast', 'followers', 'following', 'Follow', 'Message', 'More actions', 'First Post', 'Conversation Starter', 'Problem Solver', 'Overview', 'Topics', 'Posts', 'Commends', 'Connections', 'All']);
    expect(await outOfReach(page.locator('.main'))).toEqual([]);

    await page.emulateMedia({ forcedColors: 'active' });
    expect((await page.locator('.profile-message').evaluate((el) => getComputedStyle(el, '::before').borderTopStyle)), 'a button has an edge').toBe('solid');
    expect([await style(page.locator('.profile-tab[aria-current="page"]'), 'border-bottom-width'), await style(page.locator('.profile-tab').nth(1), 'border-bottom-width')], 'the tab in use has its line').toEqual(['2px', '0px']);
    expect(await style(page.locator('.profile-tabs'), 'border-bottom-style'), 'and the rule under them stays').toBe('solid');
  });

  test('keeps a private profile\'s note on the page itself', async ({ page, browser, baseURL }) => {
    await signInAs(page, READER);
    await page.goto('/settings/privacy');
    await page.locator('select[name="profile_visibility"], input[name="profile_visibility"][value="members"]').first().evaluate((el) => {
      if (el instanceof HTMLSelectElement) { el.value = 'members'; } else { (el as HTMLInputElement).checked = true; }
      (el as HTMLInputElement).form!.requestSubmit();
    });
    await page.waitForLoadState('load');
    const visitor = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } });
    await visitor.goto('/u/perry');
    const card = visitor.locator('.profile-gated-card');
    await expect(card.getByRole('heading')).toHaveText('This seat is kept private');
    expect([await style(card, 'background-color'), await style(card, 'border-top-width')]).toEqual([NONE, '0px']);
    await expect(card.getByRole('link', { name: 'Log in to view' })).toBeVisible();
    await visitor.close();
  });
});

test.describe('people', () => {
  const PEOPLE = { '': '', face: '.monogram', name: 'a', facts: '.profile-conn-meta, .person-facts', remove: 'form > button' };

  test('stand in rows, two beside each other on a profile where there is room', async ({ page }) => {
    await signInAs(page, READER);
    for (const [width, columns] of [[1280, 2], [861, 1]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/u/perry?tab=connections');
      const where = `${width}px`;
      const at = await drawn(page, { page: '.profile', choice: '.profile-seg', field: '.profile-conn-search', list: '.profile-conn-grid' }) as Record<string, Rect>;
      expect([Math.abs(middle(at.choice) - middle(at.field)) <= 1, at.field.right, at.field.height], `${where}: one line of tools`).toEqual([true, at.page.right, 36]);
      expect([at.list.left, at.list.right, await style(page.locator('.profile-conn-grid'), 'border-top-width')], `${where}: one line over the list, from edge to edge`).toEqual([at.page.left, at.page.right, '1px']);
      const rows = await rowsOf(page, '.profile-conn-card', PEOPLE) as Array<Record<keyof typeof PEOPLE, Part>>;
      expect(new Set(rows.map((row) => row[''].left)).size, where).toBe(columns);
      for (const row of rows) {
        const what = `${where}: ${row.name.text}`;
        expect([row.face.width, row.face.left - row[''].left, row.name.left - row.face.right, row.name.size, row.facts.size], what).toEqual([40, 0, 12, 16, 14]);
        expect(row.facts.text, what).toMatch(/^@[a-z]+ · [\d,]+ reputation$/);
        expect([row.remove.right, row.remove.height, row.remove.text], what).toEqual([row[''].right, 44, 'Remove']);
      }
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
    }
    await expect(page.getByRole('button', { name: 'Remove Oona Hale (@oona)', exact: true }), 'each Remove says whom').toHaveCount(1);
    await page.locator('.profile-conn-card', { hasText: 'Oona Hale' }).click({ position: { x: 20, y: 10 } });
    await expect(page, 'anywhere on a row opens the profile').toHaveURL(/\/u\/oona$/);
  });

  test('are the same rows on the follower pages, whose name leads back', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/u/perry/followers');
    const at = await drawn(page, { line: '.forum-subheader', name: '.forum-page-title', list: '.people-list' }) as Record<string, Rect>;
    expect([at.line.top, at.line.height, at.list.left]).toEqual([HEADER, 56, at.name.left]);
    expect(await drawnWords(page.locator('.forum-page-title'))).toBe('Followers @perry');
    const rows = await rowsOf(page, '.person-row', PEOPLE) as Array<Record<keyof typeof PEOPLE, Part>>;
    expect(rows.map((row) => [row.face.width, row.name.size, row.remove.height])).toEqual(rows.map(() => [40, 16, 44]));
    await page.locator('.forum-page-title a').click();
    await expect(page).toHaveURL(/\/u\/perry$/);
  });
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('everything on a profile is as tall as a finger needs', async ({ page }) => {
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const tab of TABS) {
      await page.goto(`/u/wren${tab}`);
      const low = await page.locator('.main').evaluate((main) => Array.from(main.querySelectorAll<HTMLElement>('a, button, summary, input:not([type=hidden])')).flatMap((el) => {
        if (!el.getClientRects().length || el.closest('.profile-bio')) { return []; }
        const box = el.getBoundingClientRect(), after = getComputedStyle(el, '::after');
        // A link stretched over its row or its line is as tall as what it covers.
        const covers = after.content !== 'none' && after.position === 'absolute';
        const host = covers && getComputedStyle(el).position === 'static' ? (el.offsetParent as HTMLElement).getBoundingClientRect() : box;
        const height = covers ? Math.max(host.height, parseFloat(after.height) || 0) : box.height;
        return height < 43.5 ? [`${(el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('name') ?? '').trim().slice(0, 30)}: ${Math.round(height)}px`] : [];
      }));
      expect(low, `/u/wren${tab}`).toEqual([]);
    }
    await page.goto('/u/wren?tab=threads');
    expect(await style(page.getByRole('searchbox'), 'font-size'), 'and a tablet doesn\'t zoom in on the field').toBe('16px');
  });
});

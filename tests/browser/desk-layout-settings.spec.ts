import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import {
  answers, crushedLines, drawn, drawnWords, enlarge, fixture, level, middle, overlaps, quietPresence, rowsOf, sideways, signInAs, smallestText, splitWords, style, wordsOf,
  type Box, type Part, type Rect,
} from './phone-layout-helpers';

/**
 * The settings pages on a computer (ADR 0078). The list of sections is the
 * page's first column and stays on screen. Beside it a page starts with its own
 * name, and a group is its name, its fields and its button, with a hairline to
 * the next one. What a member has, such as devices, blocked people or
 * subscriptions, is a list of plain rows with what can be done about each at the
 * row's end, as on a phone.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const HEADER = 56, LINE = 56;
const NONE = 'rgba(0, 0, 0, 0)', RING = 'rgb(11, 87, 208)';
const READER = 'perry@retro.test';

const PAGES: Array<[string, string]> = [
  ['/settings/account', 'Profile'], ['/settings/security', 'Security'], ['/settings/privacy', 'Privacy'], ['/settings/appearance', 'Appearance'],
  ['/settings/preferences', 'Reading'], ['/settings/composing', 'Composing'], ['/drafts', 'Drafts'], ['/settings/boards', 'Boards'],
  ['/settings/notifications', 'Notifications'], ['/settings/connections', 'Connections'], ['/settings/blocks', 'Blocks'], ['/settings/sessions', 'Sessions'],
  ['/settings/account/lifecycle', 'Account'], ['/appeals', 'Appeals'],
];
/** A step inside a section keeps its own name. */
const STEP: [string, string] = ['/settings/account/email', 'Change email address'];

const LIST = '.settings-rail-desktop', LINK = `${LIST} .settings-rail-link`, PANE = '.settings-pane', NAME = '.forum-page-title';
const FRAME = { list: LIST, group: `${LIST} .settings-rail-title`, mark: `${LINK} .icon`, name: NAME, pane: PANE };
type Frame = Record<keyof typeof FRAME, Rect>;

/** Where the page's margins are. */
const margins = (page: Page) => page.locator('.main').evaluate((el) => {
  const { left, right } = el.getBoundingClientRect(), { paddingLeft, paddingRight } = getComputedStyle(el);
  return { left: left + parseFloat(paddingLeft), right: right - parseFloat(paddingRight) };
});
/** The color a token stands for on this page. */
const token = (page: Page, name: string) => page.evaluate((variable) => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${variable})`;
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}, name);

test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'the computer layout'); await quietPresence(page); });

test.describe('every settings page', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, READER); });

  test('borrows the board drawer without changing the saved sidebar preference', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto('/settings/account');
    const opener = page.locator('[data-nav-toggle]'), rail = page.locator('[data-sidebar]');
    const preference = page.locator('[data-panel-form="rail"] button');
    const saved = await preference.getAttribute('aria-pressed');
    const writes: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/settings/member-surfaces')) { writes.push(request.url()); }
    });
    await expect(opener).toBeVisible();
    await expect(preference).toBeHidden();
    await expect(rail).toBeHidden();
    expect((await page.locator(PANE).boundingBox())!.width).toBeGreaterThanOrEqual(550);
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-nav-close]')).toBeFocused();
    await expect(rail).toBeVisible();
    const firstLine = await drawn(page, { close: '[data-nav-close]', category: '[data-sidebar] .board-rail-cat' });
    await expect(rail.locator('.nav-drawer-name')).toBeHidden();
    level(firstLine.close!, firstLine.category!, 'the close control shares the first line when the name fits in the header');
    await expect(page.locator('main')).toHaveJSProperty('inert', true);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await page.keyboard.press('Control+b');
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(opener).toBeHidden();
    await expect(preference).toBeVisible();
    await expect(preference).toHaveAttribute('aria-pressed', saved!);
    await expect(page.locator('main')).toHaveJSProperty('inert', false);
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(rail).toBeHidden();
    await expect(page.locator('[data-settings-mobile-nav]')).toBeHidden();
    await expect(page.locator(LIST)).toBeVisible();
    expect(writes).toEqual([]);
  });

  for (const width of [1280, 1024, 861, 1920]) {
    test(`starts with its own name, beside the list of sections, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const [route, name] of [...PAGES, STEP]) {
        await page.goto(route);
        const where = `${route} at ${width}px`, at = await drawn(page, FRAME) as Frame, edge = await margins(page);
        expect(await drawnWords(page.locator(NAME)), where).toBe(name);
        expect([await style(page.locator(NAME), 'font-size'), await style(page.locator(NAME), 'font-weight')], where).toEqual(['24px', '700']);
        level(at.name, HEADER + LINE / 2, `${where}: on the page's own line`);
        expect([at.name.left, at.pane.left <= edge.right - 300], `${where}: over what the page holds`).toEqual([at.pane.left, true]);
        expect(Math.abs(at.pane.top - HEADER - LINE), `${where}: which follows at once`).toBeLessThanOrEqual(1);
        expect([at.pane.width <= 640, at.pane.right <= edge.right + 1], `${where}: in one column`).toEqual([true, true]);
        if (width >= 1280) { expect(at.pane.width, where).toBe(640); }
        if (width >= 1440) { expect(edge.right - at.pane.right, `${where}: distribute spare space on both sides`).toBeLessThanOrEqual(80); }

        expect(Math.abs(at.mark.left - edge.left), `${where}: the sections start at the page's margin`).toBeLessThanOrEqual(1);
        level(await wordsOf(page.locator(FRAME.group).first()), at.name, `${where}: their first word is level with the name`);
        expect(at.pane.left - at.list.right, `${where}: and they keep clear of the page`).toBeGreaterThanOrEqual(24);
        expect([await page.locator(`${LINK}[aria-current="page"]`).count(), await page.locator('[data-settings-mobile-nav]').isVisible()], where).toEqual([1, false]);
        expect(await drawnWords(page.locator('.main')), `${where}: nothing says it is a setting again`).not.toMatch(/Account settings|Manage your profile|All settings/);
        expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
      }
    });
  }

  test('lists the sections as the side list lists the boards', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/security');
    await expect(page.locator(`${LIST} .settings-rail-title`)).toHaveText(['Account', 'Reading & writing', 'Community']);
    await expect(page.locator(LINK)).toHaveText(['Profile', 'Security', 'Privacy', 'Appearance', 'Reading', 'Composing', 'Drafts', 'Boards', 'Notifications', 'Connections', 'Blocks', 'Sessions', 'Account', 'Appeals']);
    const links = await rowsOf(page, LINK, { row: '', mark: '.icon', word: 'span' }) as Array<Record<string, Part>>;
    for (const { row, mark, word } of links) {
      const on = word.text === 'Security';
      expect([row.height, mark.width, word.size, word.weight, word.left - mark.right], word.text).toEqual([34, 18, 15, on ? 700 : 400, 10]);
      level(mark, word, word.text);
    }
    const lit = page.locator(`${LINK}[aria-current="page"]`), board = page.locator('.board-rail-item.is-active, .board-rail-item').first();
    expect([await style(lit, 'background-color'), await style(lit, 'color')]).toEqual([await token(page, '--brand-subtle'), await token(page, '--on-brand-subtle')]);
    expect(await style(lit, 'border-radius')).toBe(await style(board, 'border-radius'));
    for (const title of (await rowsOf(page, `${LIST} .settings-rail-group`, { title: '.settings-rail-title', first: 'a' })) as Array<Record<string, Part>>) {
      expect([title.title.size, title.title.weight, title.title.left - title.first.left], title.title.text).toEqual([16, 700, 0]);
    }
    await expect(page.locator(`${LIST} [data-tour-replay]`)).toBeVisible();

    // The keyboard goes down the list and on into the page.
    await page.locator(`${LINK}`).last().focus();
    await page.keyboard.press('Tab');
    await expect(page.locator(`${LIST} [data-tour-replay]`)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator(`${PANE} [name="current_password"]`).first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await page.locator(LINK).last().evaluate((el) => { const { outlineColor, outlineOffset } = getComputedStyle(el); return [outlineColor, outlineOffset]; }), 'the whole ring is drawn inside the row').toEqual([RING, '-3px']);
  });

  test('keeps the sections on screen while the page scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/settings/account');
    const rest = (await drawn(page, FRAME)) as Frame;
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect.poll(async () => ((await drawn(page, FRAME)) as Frame).name.top).toBeLessThan(0);
    const scrolled = (await drawn(page, FRAME)) as Frame;
    expect([scrolled.list.top >= HEADER, scrolled.list.top <= rest.list.top, scrolled.list.bottom <= 720], 'under the header, all of them').toEqual([true, true, true]);

    // Where they are taller than the window they scroll by themselves.
    await page.setViewportSize({ width: 1280, height: 520 });
    const last = page.locator(LINK).last();
    await last.focus();
    // Resizing and scrolling the focused link into view can span two frames.
    await expect(last).toBeFocused();
    await expect.poll(() => last.evaluate((el, header) => {
      const list = el.closest('.settings-rail-desktop')!.getBoundingClientRect(), link = el.getBoundingClientRect();
      return [list.top >= header, list.bottom <= 520, link.top >= list.top, link.bottom <= list.bottom];
    }, HEADER), 'the last one is in reach').toEqual([true, true, true, true]);

    // A window as low as a phone on its side keeps nothing on screen.
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(async () => ((await drawn(page, FRAME)) as Frame).list.top).toBeLessThan(-300);
  });

  test('keeps settings usable as larger type folds the two lists in sequence', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/account');
    for (const [size, width, boards, sections] of [
      [16, 1280, true, true], [20, 1280, false, true], [32, 1280, false, true],
      [32, 1024, false, false], [32, 861, false, false], [16, 861, false, true], [16, 1280, true, true],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(px => { document.documentElement.style.fontSize = px + 'px'; }, size);
      await expect(page.locator('[data-sidebar]')).toBeVisible({ visible: boards });
      await expect(page.locator(LIST)).toBeVisible({ visible: sections });
      const chooser = page.locator('[data-settings-mobile-nav]');
      await expect(chooser).toBeVisible({ visible: !sections });
      expect((await page.locator(PANE).boundingBox())!.width).toBeGreaterThanOrEqual(Math.min(25 * size, 780));
      if (!sections) {
        await chooser.locator('summary').press('Enter');
        await expect(chooser.getByRole('link', { name: 'Security' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(chooser.locator('summary')).toBeFocused();
        await expect(chooser.locator('nav')).toBeHidden();
      }
    }
  });

  test('focus follows the settings navigation when the sections fold or return', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/settings/account');
    const section = page.locator(`${LINK}[aria-current="page"]`);
    await section.focus();
    await enlarge(page);
    await expect(page.locator('[data-settings-mobile-nav] summary')).toBeFocused();
    await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
    await expect(section).toBeFocused();
  });

  for (const width of [1280, 1024, 861]) {
    test(`gives enlarged words the room they need at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const [route] of [...PAGES, STEP]) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px`;
        await expect(page.locator('html'), where).toHaveCSS('font-size', '32px');
        if (width < 39 * 32) { await expect(page.locator('[data-settings-mobile-nav]'), where).toBeVisible(); }
        await expect.poll(() => sideways(page), where).toBeLessThanOrEqual(0);
        const at = await drawn(page, FRAME) as Frame;
        if (width < 39 * 32) {
          const chooser = page.locator('[data-settings-mobile-nav]');
          await expect(chooser, where).toBeVisible();
          expect(at.list, where).toBeUndefined();
          expect((await chooser.boundingBox())!.y, where).toBeLessThan(at.pane.top);
          expect(at.pane.width, where).toBeGreaterThanOrEqual(780);
        } else { expect(at.pane.left, where).toBeGreaterThanOrEqual(at.list.right + 16); }
        expect([at.name.left === at.pane.left, at.name.bottom <= at.pane.top + 1], where).toEqual([true, true]);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await splitWords(page, '.settings-pane'), where).toEqual([]);
      }
    });
  }
});

test.describe('a group of settings', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, READER); });

  for (const width of [1280, 861]) {
    test(`is its name, its fields and its button, without a frame, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const [route] of [...PAGES, STEP]) {
        await page.goto(route);
        const where = `${route} at ${width}px`;
        const found = await page.locator(PANE).evaluate((pane) => {
          const at = pane.getBoundingClientRect();
          const shown = (el: Element) => el.checkVisibility() && el.getBoundingClientRect().width > 2;
          const all = (selector: string) => [...pane.querySelectorAll<HTMLElement>(selector)].filter(shown);
          const edges = (el: Element) => { const { left, right } = el.getBoundingClientRect(); return [Math.round(left - at.left), Math.round(right - at.right)]; };
          return {
            groups: all('.scribe-panel, .card, .org-card').map((el) => {
              const style = getComputedStyle(el);
              return { edges: edges(el), box: [style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth, style.paddingLeft, style.borderTopLeftRadius, style.backgroundColor, style.boxShadow] };
            }),
            rules: all('.scribe-panel, .card').map((el) => getComputedStyle(el).borderTopWidth),
            names: all('.scribe-panel-head, .account-subhead, .card > h2, .org-card h2').map((el) => {
              const style = getComputedStyle(el);
              return [el.textContent!.trim(), style.fontSize, style.fontWeight, style.textTransform, getComputedStyle(el, '::after').content];
            }),
            fields: all('.field > :is(input:not([type="file"], [type="radio"]), select, textarea)').map((el) => ({ name: (el as HTMLInputElement).name || el.id, tag: el.tagName, left: el.getBoundingClientRect().left - at.left, right: el.getBoundingClientRect().right - at.right, height: el.getBoundingClientRect().height, text: getComputedStyle(el).fontSize })),
            switches: all('.switchline').map((el) => {
              const text = document.createRange();
              text.selectNodeContents(el.querySelector('.switch-text')!);
              const line = el.getBoundingClientRect(), track = el.querySelector('.switch')!.getBoundingClientRect(), words = text.getBoundingClientRect();
              return { start: Math.round(track.left - at.left), words: Math.round(words.left - track.right), height: line.height, level: Math.abs(track.top + track.height / 2 - (line.top + line.height / 2)), said: el.textContent!.trim().slice(0, 30) };
            }),
            // A draft's Resume is a word in its row.
            buttons: all('.btn:not(.account-draft-actions .btn)').map((el) => ({ said: el.textContent!.trim(), height: el.getBoundingClientRect().height, target: el.getBoundingClientRect().height - parseFloat(getComputedStyle(el, '::after').top || '0') - parseFloat(getComputedStyle(el, '::after').bottom || '0'), text: getComputedStyle(el).fontSize })),
          };
        });
        for (const group of found.groups) { expect(group, `${where}: no box`).toEqual({ edges: [0, 0], box: ['0px', '0px', '0px', '0px', '0px', NONE, 'none'] }); }
        expect(found.rules, `${where}: a hairline between two groups, none over the first`).toEqual(found.rules.map((_, i) => (i ? '1px' : '0px')));
        for (const name of found.names) { expect(name.slice(1), `${where}: ${name[0]}`).toEqual(['17px', '700', 'none', 'none']); }
        for (const field of found.fields) {
          expect([field.left >= -1, field.right <= 1, field.text], `${where}: ${field.name}`).toEqual([true, true, '15px']);
          if (field.tag !== 'TEXTAREA') { expect(field.height, `${where}: ${field.name}`).toBe(36); }
        }
        for (const line of found.switches) {
          expect([line.start, line.words, line.level <= 1, line.height >= 36], `${where}: the switch comes first: ${line.said}`).toEqual([0, 12, true, true]);
        }
        for (const button of found.buttons) {
          expect([Math.round(button.height), Math.round(button.target) >= 44, button.text], `${where}: ${button.said}`).toEqual([36, true, '15px']);
        }
      }
    });
  }

  test('has its fields beside each other where there is room', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/account');
    const box = async (name: string) => (await page.locator(`${PANE} [name="${name}"]`).first().boundingBox())!;
    const [name, pronouns, place, site, bio] = await Promise.all(['display_name', 'pronouns', 'location', 'website', 'bio'].map(box));
    const pane = (await page.locator(PANE).boundingBox())!, email = (await page.locator(`${PANE} input[type="email"]`).boundingBox())!;
    expect([name.y, place.y], 'two and two').toEqual([pronouns.y, site.y]);
    expect([name.width, pronouns.x - name.x - name.width, pronouns.x + pronouns.width], 'as wide as each other').toEqual([pronouns.width, 16, pane.x + pane.width]);
    for (const wide of [email, bio]) { expect([wide.x, wide.width], 'an address and longer words have both').toEqual([pane.x, pane.width]); }
    const label = await wordsOf(page.locator('.field:has([name="display_name"]) > span'));
    expect([label.left, name.y - label.bottom <= 8, await style(page.locator('.field:has([name="display_name"]) > span'), 'font-weight')], 'the label stands on its field').toEqual([pane.x, true, '600']);

    // A password is short, and is as wide as one of two.
    await page.goto('/settings/security');
    const [now, next, again] = await Promise.all(['current_password', 'new_password', 'new_password_confirm'].map(box));
    expect([now.x, now.width], 'a password').toEqual([next.x, next.width]);
    expect([next.y, again.y - now.y > 40]).toEqual([again.y, true]);

    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto('/settings/account');
    const [first, second] = await Promise.all(['display_name', 'pronouns'].map(box));
    expect([first.y, second.x - first.x - first.width], 'the drawer leaves room for a pair').toEqual([second.y, 16]);
    await enlarge(page);
    // The header and field widths reflow together. Read both fields in one
    // frame after the header has moved the section links to their own line.
    await expect(page.locator('.forum-bar')).toHaveAttribute('data-bar-stacked', '');
    const { large, below } = await drawn(page, {
      large: `${PANE} [name="display_name"]`, below: `${PANE} [name="pronouns"]`,
    });
    expect([below!.left, below!.top > large!.bottom], 'enlarged fields stack').toEqual([large!.left, true]);
  });

  test('explains a switch under its words', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/privacy');
    const words = await wordsOf(page.locator('.switch-text').first()), about = await wordsOf(page.locator('.switch-sub').first());
    expect([about.left, about.top >= words.bottom - 1, about.top - words.bottom <= 6]).toEqual([words.left, true, true]);
    const track = page.locator('.switch').first(), on = await track.isChecked();
    await page.locator('.switch-text').first().click();
    expect(await track.isChecked(), 'its words turn it').toBe(!on);
  });

  test('has targets a finger can hit on a touch screen', async ({ browser }) => {
    const touch = await browser.newContext({ hasTouch: true, viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
    const page = await touch.newPage();
    await signInAs(page, READER);
    for (const [route] of [...PAGES, STEP]) {
      await page.goto(route);
      // A box to tick is as large a target as its label, and a link among other
      // words, such as a board in a folder's list, as high as their line.
      const small = await page.locator('.main').evaluate((main) => [...main.querySelectorAll<HTMLElement>('a, button, summary, select, textarea, input:not([type="hidden"], .switch, [type="radio"], [type="checkbox"], [type="file"]), label:has(> [type="checkbox"]), .choice-card')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 2)
        .filter((el) => !el.closest('p, .field-hint, .account-note')).map((el) => {
          const box = el.getBoundingClientRect(), hit = getComputedStyle(el, '::after');
          return { said: (el.textContent || (el as HTMLInputElement).name).trim().slice(0, 30), least: el.matches('.org-items > a') ? 23.9 : 43.9, height: Math.max(box.height, hit.position === 'absolute' ? parseFloat(hit.height) : 0) };
        }).filter(({ height, least }) => height < least));
      expect(small, route).toEqual([]);
      const texts = await page.locator(`${PANE} :is(input:not([type="hidden"], .switch, [type="radio"], [type="file"]), select, textarea)`).evaluateAll((all) => all.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(texts.every((size) => size >= 16), `${route}: and nothing zooms the page`).toBe(true);
    }
    await touch.close();
  });
});

/** A list, what each row starts with, and what its last word does. */
const LISTS = [
  { route: '/settings/sessions', lead: '.account-row-name', end: 'form button' },
  { route: '/settings/blocks', lead: '.monogram', end: 'form button' },
  { route: '/settings/connections', lead: '.account-row-mark', end: '.btn, .muted' },
  { route: '/settings/notifications', lead: '.account-row-name', end: 'summary' },
];
const ROW = '.settings-pane .account-ruled-row';

test.describe('a list of what a member has', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, READER); });

  for (const width of [1280, 861]) {
    test(`is one row for each, with what can be done at its end, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const { route, lead, end } of LISTS) {
        await page.goto(route);
        const strong = await token(page, '--text-strong'), pane = ((await drawn(page, FRAME)) as Frame).pane;
        const rows = await rowsOf(page, ROW, { row: '', lead, name: '.account-row-name', about: '.account-row-meta', end });
        expect(rows.length, route).toBeGreaterThan(0);
        for (const [i, row] of rows.entries()) {
          const where = `${route}, row ${i + 1} at ${width}px`;
          expect([row.row!.left, row.row!.right, Math.round(row.lead!.left)], where).toEqual([pane.left, pane.right, Math.round(pane.left)]);
          expect([row.name!.size, row.name!.weight, row.name!.color], where).toEqual([16, 600, strong]);
          // In the narrowest window a device's browser takes a third line.
          expect(row.row!.height, `${where}: a name and a line under it`).toBeLessThanOrEqual(62 + (row.name!.lines - 1) * 22 + (width === 861 && route === '/settings/sessions' ? 20 : 0));
          if (row.about) { expect([row.about.size, row.about.top >= row.name!.bottom - 1], where).toEqual([14, true]); }
          // The device in use can't be signed out from its own row.
          if (!row.end) { expect([route, row.name!.text], where).toEqual(['/settings/sessions', expect.stringContaining('This device')]); continue; }
          level(row.end, row.row!, `${where}: in the middle of the row`, 3);
          expect([row.end.right <= pane.right + 12.5, row.end.right >= pane.right - 1], `${where}: its words end at the page's edge`).toEqual([true, true]);
          expect(row.end.weight, `${where}: quieter than the name`).toBeLessThan(600);
          const link = page.locator(ROW).nth(i).locator('a.account-row-name');
          if (await link.count()) { await link.scrollIntoViewIfNeeded(); expect((await answers(link)).height, `${where}: its name opens it`).toBeGreaterThanOrEqual(43); }
        }
        const rules = await page.locator(ROW).evaluateAll((all) => all.map((el) => getComputedStyle(el).borderBottomWidth));
        expect(rules, `${route}: a hairline between two rows`).toEqual(rules.map((_, i) => (i < rules.length - 1 ? '1px' : '0px')));
      }
    });
  }

  test('says a subscription in one line, and opens what changes it under that line', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/notifications');
    const row = (name: string) => page.locator(ROW).filter({ hasText: name });
    const rail = row('Quiet carriages worth knowing'), bicycles = row('Trains that take bicycles');
    expect(await drawnWords(rail.locator('.account-row-meta'))).toBe('In-app and email');
    expect(await drawnWords(rail.locator('summary'))).toBe('Instant');
    await expect(rail.locator('summary')).toHaveAccessibleName(/^Delivery for Quiet carriages worth knowing: Instant$/);
    for (const name of ['Frequency', 'Email notifications']) { await expect(rail.getByLabel(name), 'folded at first').toBeHidden(); }
    await expect(page.locator('.notification-prose').filter({ visible: true }), 'the way to the notifications follows the list').toHaveText('View notifications');

    // The keyboard reaches every one of them.
    const folds = await page.locator(`${ROW} summary`).count(), reached = new Set<string>();
    await page.locator(ROW).first().locator('a').focus();
    for (let i = 0; i < folds * 3 && reached.size < folds; i += 1) {
      const on = await page.evaluate(() => (document.activeElement?.tagName === 'SUMMARY' ? document.activeElement.textContent!.trim() : ''));
      if (on) { reached.add(on); }
      await page.keyboard.press('Tab');
    }
    expect(reached.size).toBe(folds);

    await rail.locator('summary').scrollIntoViewIfNeeded();
    const line = (await rail.boundingBox())!, name = (await rail.locator('.account-row-name').boundingBox())!, words = (await rail.locator('summary').boundingBox())!, other = (await bicycles.boundingBox())!;
    await rail.locator('summary').focus();
    await page.keyboard.press('Enter');
    const frequency = rail.getByLabel('Frequency'), save = rail.getByRole('button', { name: 'Save subscription for Quiet carriages worth knowing' });
    await expect(frequency).toBeVisible();
    await expect(bicycles.getByLabel('Frequency'), 'the others stay folded').toBeHidden();
    const box = (await frequency.boundingBox())!;
    expect([box.x, box.y > line.y + 44], 'under the line').toEqual([line.x, true]);
    expect([await rail.locator('.account-row-name').boundingBox(), await rail.locator('summary').boundingBox()], 'the line itself stays').toEqual([name, words]);
    expect((await bicycles.boundingBox())!.y, 'what follows makes room').toBeGreaterThan(other.y + 100);
    await frequency.selectOption('daily');
    await save.click();
    await expect(row('Quiet carriages worth knowing').locator('summary')).toHaveAccessibleName(/^Delivery for Quiet carriages worth knowing: Daily$/);
    expect(await drawnWords(row('Quiet carriages worth knowing').locator('summary'))).toBe('Daily');
  });

  test('says which device it is, when it was last here and what its browser is', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/sessions');
    const chrome = page.locator(ROW).filter({ hasText: 'Chrome on Windows' }), summary = chrome.locator('summary');
    expect(await drawnWords(chrome.locator('.account-row-meta'))).toMatch(/^IP 203\.0\.113\.7 · last active \d+h$/);
    await expect(chrome.locator('.account-row-meta time')).toHaveAttribute('title', /\d{4}/);
    level(await wordsOf(summary), await wordsOf(chrome.locator('.account-row-meta')), 'what the browser is, on the same line', 3);
    await summary.click();
    await expect(chrome.locator('details p')).toContainText('Windows NT');
    const text = (await chrome.locator('details p').boundingBox())!, about = (await chrome.locator('.account-row-meta').boundingBox())!;
    expect([text.x, text.y >= about.y + about.height - 1], 'under the line').toEqual([about.x, true]);
    const out = page.getByRole('button', { name: 'Log out of all other devices' }), first = (await page.locator(ROW).first().boundingBox())!;
    expect([(await out.boundingBox())!.x, (await out.boundingBox())!.y + 36 <= first.y], 'all of them at once, before the list').toEqual([first.x, true]);
  });

  test('folds what changes a passkey under its name', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/security');
    const row = page.locator('[data-passkey-panel] > ul > li'), pane = ((await drawn(page, FRAME)) as Frame).pane;
    const [line] = await rowsOf(page, '[data-passkey-panel] > ul > li', { row: '', name: 'strong', about: 'p', edit: 'summary' }) as Array<Record<string, Part>>;
    expect([line.name.left, line.name.text, line.name.size, line.row.height <= 62]).toEqual([pane.left, 'My phone', 16, true]);
    expect(line.about.text).toMatch(/^Added \S.* · last used \S+$/);
    level(line.edit, line.row, 'at the row\'s end', 3);
    await expect(row.locator('summary')).toHaveAccessibleName('Edit passkey My phone');
    await expect(row.getByLabel('Passkey name')).toBeHidden();
    await row.locator('summary').click();
    await row.getByLabel('Passkey name').fill('Pocket phone');
    await expect(row.getByRole('button', { name: 'Remove passkey My phone' })).toBeVisible();
    await row.getByRole('button', { name: 'Rename passkey My phone' }).click();
    await expect(row.locator('strong')).toHaveText('Pocket phone');
  });

  test('names its page once', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of ['/settings/composing', '/drafts', '/settings/blocks', '/settings/sessions', '/settings/connections']) {
      await page.goto(route);
      const name = await drawnWords(page.locator(NAME));
      const names = await page.locator('.settings-pane :is(h2, h3)').evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().width > 1).map((el) => el.textContent!.trim()));
      expect(names.filter((group) => group.toLowerCase().includes(name.toLowerCase())), route).toEqual([]);
      expect(await page.locator('.settings-pane h2').count(), `${route}: it is still read out`).toBeGreaterThan(0);
    }
  });
});

/** A picture as a camera roll gives it, but small. */
const PHOTO = () => ({
  name: 'On the long viaduct, the second morning of last autumn.png', mimeType: 'image/png',
  buffer: execFileSync('php', ['-r', '$im = imagecreatetruecolor(96, 96); imagefilledrectangle($im, 0, 0, 95, 95, imagecolorallocate($im, 40, 110, 90)); imagepng($im);']),
});

test.describe('the photo', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, READER); });
  test.afterEach(async ({ page }) => {
    // The picture's file goes with it.
    await page.goto('/settings/account');
    const remove = page.getByRole('button', { name: 'Remove photo' });
    if (await remove.count()) { await remove.click(); await expect(remove).toHaveCount(0); }
  });

  const PANEL = '[data-photo-panel]';
  const PARTS = { panel: PANEL, picture: `${PANEL} .monogram`, name: `${PANEL} h2`, about: `${PANEL} [data-photo-file]`, remove: `${PANEL} button[formaction$="/remove"]`, change: `${PANEL} .photo-field > span`, upload: `${PANEL} button[formaction="/settings/avatar"]`, help: `${PANEL} .photo-help` };

  test('is one line: the picture, what it may be, and the way to change it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/account');
    await expect(page.locator(PANEL)).toHaveAttribute('data-photo', 'ready');
    const pane = ((await drawn(page, FRAME)) as Frame).pane, rest = await drawn(page, PARTS) as Record<string, Rect>;
    expect([rest.picture.left, rest.picture.width, rest.picture.height, rest.name.left, Math.round(rest.about.left)]).toEqual([pane.left, 56, 56, rest.picture.right + 12, rest.picture.right + 12]);
    level(rest.change, rest.picture, 'the button is level with the picture', 1);
    expect([rest.change.right, rest.change.height], 'at the end of the line').toEqual([pane.right, 36]);
    expect([await drawnWords(page.locator(PARTS.about)), await drawnWords(page.locator(PARTS.change))]).toEqual(['PNG, JPG, GIF or WebP', 'Change photo']);
    expect([rest.upload, rest.help, rest.remove], 'nothing else before there is something to upload').toEqual([undefined, undefined, undefined]);

    const photo = PHOTO();
    await page.locator('[name="avatar"]').setInputFiles(photo);
    expect(await drawnWords(page.locator(PARTS.about))).toBe(photo.name);
    const chosen = await drawn(page, PARTS) as Record<string, Rect>;
    expect([chosen.upload.top >= chosen.picture.bottom, chosen.help.top >= chosen.picture.bottom], 'the next step follows under the line').toEqual([true, true]);
    await page.locator(PARTS.upload).click();
    await expect(page.getByText('Photo updated. Other profile edits are not saved.')).toBeVisible();
    await expect(page.locator(`${PANEL} img.monogram`)).toHaveCount(1);
    await expect(page.locator(PARTS.remove)).toBeVisible();
    await expect(page.locator(PARTS.upload)).toBeHidden();
  });
});

test.describe('a choice that shows what it does', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, READER); });

  test('stands beside the others, all as wide', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/appearance');
    const pane = ((await drawn(page, FRAME)) as Frame).pane, widths = new Set<number>();
    for (const [name, titles] of [['theme', ['Light', 'Dark', 'System']], ['density', ['Comfortable', 'Compact']], ['icon_size', ['Standard', 'Larger']]] as Array<[string, string[]]>) {
      const cards = await rowsOf(page, `.choice-card:has([name="${name}"])`, { card: '', title: '.choice-card-title', about: '.choice-card-desc' }) as Array<Record<string, Part>>;
      expect(cards.map(({ title }) => title.text), name).toEqual(titles);
      expect([new Set(cards.map(({ card }) => card.top)).size, cards[0].card.left], `${name}: on one line`).toEqual([1, pane.left]);
      cards.forEach(({ card }) => widths.add(Math.round(card.width)));
      for (const { card, title, about } of cards) { expect([title.size, about.size, about.right <= card.right], `${name}: ${title.text}`).toEqual([15, 14, true]); }
    }
    expect(widths.size, 'one size of card on the page').toBe(1);
    await page.getByRole('radio', { name: /^Compact/ }).focus();
    expect(await style(page.locator('.choice-card:has(:focus-visible)'), 'outline-style'), 'the card shows the focus').toBe('solid');
  });

  test('keeps its choice plain where a member picks the colors', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/settings/appearance');
    const cards = await page.locator('.choice-card').evaluateAll((all) => all.map((el) => {
      const style = getComputedStyle(el), box = el.getBoundingClientRect(), words = el.querySelector('.choice-card-title')!.getBoundingClientRect();
      return { chosen: el.querySelector<HTMLInputElement>('input')!.checked, border: parseFloat(style.borderTopWidth), inset: Math.round(words.left - box.left) };
    }));
    expect(new Set(cards.map((card) => card.inset)).size, 'its words stay where the others have them').toBe(1);
    expect(cards.filter((card) => card.chosen).map((card) => card.border)).toEqual([3, 3, 3]);
    expect(cards.filter((card) => !card.chosen).every((card) => card.border < 2)).toBe(true);
  });
});

test.describe('the boards a member keeps', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, READER); });

  test('are one line each, with a star and Mute at its end', async ({ page }) => {
    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/settings/boards');
      const pane = ((await drawn(page, FRAME)) as Frame).pane;
      const rows = await rowsOf(page, '.board-pref-row', { row: '', name: '.board-pref-name', star: '[aria-label^="Favorite"]', mute: '.board-mute-toggle' }) as Array<Record<string, Part>>;
      expect(rows.length).toBeGreaterThan(1);
      for (const { row, name, star, mute } of rows) {
        const where = `${name.text} at ${width}px`;
        expect([name.left, name.size, name.weight, star.text, star.width, star.height], where).toEqual([pane.left, 16, 600, '', 44, 44]);
        expect([mute.text, mute.right <= pane.right + 8.5, mute.right >= pane.right, star.left >= name.right, mute.left >= star.right], where).toEqual(['Mute', true, true, true, true]);
        expect(row.height, `${where}: one line`).toBeLessThanOrEqual(46);
      }
    }
    const star = page.getByRole('button', { name: 'Favorite Field notes' });
    await expect(star, 'the mark alone says it to who points at it').toHaveAttribute('title', 'Favorite Field notes');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(await star.locator('svg').evaluate((el) => !el.classList.contains('is-outline'))).toBe(true);
  });

  test('keeps long starred topics and the favorite action usable at double size', async ({ page }) => {
    await page.goto('/settings/boards');
    await enlarge(page);
    const topics = page.getByRole('combobox', { name: 'Starred topic' });
    const favorite = page.getByRole('button', { name: 'Favorite Field notes' });
    await expect(topics).toBeVisible();
    for (const width of [1280, 1024, 861]) {
      await page.setViewportSize({ width, height: 800 });
      for (const title of ['Moving the weekly digest to Monday mornings', 'Transportation'.repeat(8)]) {
        await topics.evaluate((el: HTMLSelectElement, text) => { el.selectedOptions[0]!.text = text; }, title);
        await topics.focus();
        await expect(topics).toBeFocused();
        await expect.poll(() => sideways(page), `${width}px: ${title}`).toBeLessThanOrEqual(0);
        await expect(topics.locator('option:checked')).toHaveText(title);
        const control = (await topics.boundingBox())!;
        expect(control.x + control.width).toBeLessThanOrEqual(width);
      }
    }
    expect((await favorite.locator('svg').boundingBox())!.width).toBeGreaterThanOrEqual(30);
    expect((await favorite.boundingBox())!.width).toBe(44);
  });

  test('say what a folder or a feed holds in two lines, and open what changes it under them', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/boards');
    const pane = ((await drawn(page, FRAME)) as Frame).pane;
    for (const [name, manage] of [['On the road', 'Manage folder'], ['Questions from the road', 'Manage feed']]) {
      const row = page.locator('.org-folder').filter({ hasText: name });
      const [line] = await rowsOf(page, `.org-folder:has(summary[aria-label$="${name}"])`, { row: '', name: '.org-folder-name', count: '.org-count', holds: 'span.org-items', manage: 'summary' }) as Array<Record<string, Part>>;
      expect([line.name.left, line.name.size, Math.round(line.count.right), line.count.size], name).toEqual([pane.left, 16, pane.right, 14]);
      level(line.count, line.name, `${name}: how many, on the name's line`, 3);
      expect([line.holds.left, line.holds.top >= line.name.bottom - 1, line.manage.text], name).toEqual([pane.left, true, manage]);
      expect([line.manage.top < line.holds.bottom, line.manage.right <= pane.right + 8.5, line.row.height <= 84], `${name}: the way to change it ends the second line`).toEqual([true, true, true]);
      await row.locator('summary').focus();
      await page.keyboard.press('Enter');
      const field = (await row.getByRole('textbox').first().boundingBox())!, holds = (await row.locator('span.org-items').boundingBox())!;
      expect([field.x, field.y > holds.y + holds.height], `${name}: opens under both lines`).toEqual([pane.left, true]);
      await row.locator('summary').click();
    }
    for (const label of ['Board folder name', 'Bookmark folder name']) {
      const form = page.locator('.org-form').filter({ hasText: label });
      const input = (await form.getByRole('textbox').boundingBox())!, act = (await form.getByRole('button', { name: 'New folder' }).boundingBox())!;
      expect(Math.abs(input.y + input.height - act.y - act.height), `${label}: the button stands beside its field`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('drafts and appeals', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, READER); });

  test('a draft is a name, its words and one line with where it goes and what to do', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/drafts');
    const pane = ((await drawn(page, FRAME)) as Frame).pane;
    const rows = await rowsOf(page, '.account-draft-row', { row: '', title: '.account-draft-title', time: 'time', words: '.account-draft-snippet', where: '.account-draft-dest', chip: '.account-draft-chip', resume: '.account-draft-actions a', discard: '.account-draft-actions button' });
    expect(rows.map(({ title }) => title!.text)).toEqual(['Walking the old railway in two days', 'Untitled draft']);
    for (const { title, time, words, where, resume, discard } of rows) {
      // The words have the whole line in every font: Windows' narrow one once let where it goes slip up beside them.
      expect([title!.left, title!.size, title!.weight, words!.left, words!.right, where!.left, where!.size], title!.text).toEqual([pane.left, 16, 600, pane.left, pane.right, pane.left, 14]);
      expect([Math.round(time!.right), time!.top < title!.bottom, /^\d+[mhd]$/.test(time!.text)], `${title!.text}: when, at the end of the name's line`).toEqual([pane.right, true, true]);
      level(resume!, where!, `${title!.text}: one line`);
      expect([discard!.left >= resume!.right - 1, discard!.right <= pane.right + 8.5, discard!.right >= pane.right - 1], title!.text).toEqual([true, true, true]);
    }
    expect(rows[0].row!.height).toBeLessThanOrEqual(128);
  });

  test('an appeal is a plain row, with what was said set apart', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/appeals');
    const pane = ((await drawn(page, FRAME)) as Frame).pane;
    const rows = await page.locator('.report-row').evaluateAll((all) => all.map((el) => {
      const style = getComputedStyle(el), { left, right } = el.getBoundingClientRect(), said = getComputedStyle(el.querySelector('.report-excerpt')!);
      return { edges: [left, right], box: [style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth, style.boxShadow, style.backgroundColor], said: said.borderLeftWidth };
    }));
    expect(rows.length).toBe(2);
    for (const row of rows) { expect(row).toEqual({ edges: [pane.left, pane.right], box: ['0px', '0px', '0px', 'none', NONE], said: '0px' }); }
    await page.getByRole('textbox', { name: 'Reason' }).fill('It was one plan in one topic.');
    await page.getByRole('button', { name: 'Submit appeal' }).click();
    await expect(page.locator('.appeal-form')).toHaveCount(0);
  });
});

test('what was just saved is said between the name and the fields', async ({ page }) => {
  await signInAs(page, READER);
  for (const width of [1280, 861]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/settings/composing');
    await page.getByRole('button', { name: 'Save composing preferences' }).click();
    const said = (await page.locator('.main > .flash').first().boundingBox())!, at = await drawn(page, FRAME) as Frame;
    expect([said.x, said.x + said.width, said.y >= at.name.bottom, said.y + said.height <= at.pane.top + 1], `${width}px`).toEqual([at.pane.left, at.pane.right, true, true]);
    level(await wordsOf(page.locator(FRAME.group).first()), at.name, `${width}px: the sections stay where they were`);
  }
});

test('a notice keeps its words and its button evenly inside', async ({ page }) => {
  fixture('setup');
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, 'tam@retro.test');
  await page.goto('/settings/account');
  const notice = await page.locator('.callout-review').evaluate((el) => {
    const box = el.getBoundingClientRect(), words = document.createRange(), style = getComputedStyle(el);
    words.selectNodeContents(el.querySelector('p')!);
    const said = words.getBoundingClientRect(), button = el.querySelector('button')!.getBoundingClientRect();
    return { left: box.left, above: said.top - box.top, below: box.bottom - button.bottom, between: button.top - said.bottom, bars: new Set([style.borderTopWidth, style.borderLeftWidth]).size };
  });
  expect([notice.left, notice.bars], 'in one hairline').toEqual([((await drawn(page, FRAME)) as Frame).pane.left, 1]);
  expect([Math.abs(notice.above - notice.below) <= 4, notice.between >= 8], 'as much room above as below').toEqual([true, true]);
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('the sections and every control are there', async ({ page }) => {
    fixture('setup');
    await signInAs(page, READER);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/account');
    const at = await drawn(page, FRAME) as Frame;
    expect([at.name.left, at.pane.left > at.list.right]).toEqual([at.pane.left, true]);
    await expect(page.locator('.photo-help')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload photo' })).toBeVisible();
    expect((await page.locator('[name="avatar"]').boundingBox())!.width).toBeGreaterThanOrEqual(200);
    await page.locator(`${LINK}[data-settings-key="notifications"]`).click();
    expect(await drawnWords(page.locator(NAME))).toBe('Notifications');
    const row = page.locator(ROW).filter({ hasText: 'Quiet carriages worth knowing' });
    await row.locator('summary').click();
    await expect(row.getByLabel('Frequency')).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

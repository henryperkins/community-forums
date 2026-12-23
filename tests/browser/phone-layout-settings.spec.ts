import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { NAME_ROW, PHONES, SECTIONS_ROW, answers, crushedLines, drawn, drawnWords, enlarge, fixture, middle, overlaps, pinnedInPage, rowsOf, shot, sideways, signInAs, smallestText, splitWords, tapAt, type Box, type Rect } from './phone-layout-helpers';

/**
 * The settings pages in the phone layout (ADR 0077).
 *
 * Each starts with its own name, and "All settings" at the end of that line leads
 * to the others. Under it a group is its name, its fields from margin to margin
 * and its button, and a hairline parts it from the next one. What a member has,
 * such as devices, blocked people or subscriptions, is a list of plain rows with
 * what can be done about each at the row's end.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const TOP = NAME_ROW + SECTIONS_ROW;
const NAME_LINE = 48;
const MARGIN = 16;

const PAGES: Array<[string, string]> = [
  ['/settings/account', 'Profile'], ['/settings/security', 'Security'], ['/settings/privacy', 'Privacy'], ['/settings/appearance', 'Appearance'],
  ['/settings/preferences', 'Reading'], ['/settings/composing', 'Composing'], ['/drafts', 'Drafts'], ['/settings/boards', 'Boards'],
  ['/settings/notifications', 'Notifications'], ['/settings/connections', 'Connections'], ['/settings/blocks', 'Blocks'], ['/settings/sessions', 'Sessions'],
  ['/settings/account/lifecycle', 'Account'],
];
/** A step inside a section, and the page that is no setting, keep their own names. */
const OTHERS: Array<[string, string]> = [['/settings/account/email', 'Change email address'], ['/appeals', 'Appeals']];

const MENU = '[data-settings-mobile-nav]';
const LINE = { name: '.forum-page-title', menu: `${MENU} > summary` };

/** Where the words of a control start and end, whatever the room around them. */
const words = (page: Page, control: string) => page.locator(control).first().evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const { left, right } = range.getBoundingClientRect();
  return { left, right };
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
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

test.describe('every settings page', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, 'perry@retro.test'); });

  for (const width of PHONES) {
    test(`starts with its name and All settings on one line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      for (const [route, name] of [...PAGES, ...OTHERS]) {
        await page.goto(route);
        const where = `${route} at ${width}px`;
        await expect(page.locator(LINE.name), where).toHaveText(name, { useInnerText: true });
        await expect(page.locator(LINE.menu), where).toHaveText('All settings', { useInnerText: true });
        const line = await drawn(page, { ...LINE, first: '.settings-pane' }) as Record<string, Rect>;
        expect(await page.locator(LINE.name).evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
        expect((await words(page, LINE.name)).left, `${where}: the name starts at the page's margin`).toBeCloseTo(MARGIN, 0);
        expect((await words(page, LINE.menu)).right, `${where}: the way to the others ends at the other one`).toBeCloseTo(width - MARGIN, 0);
        expect([line.menu.height >= 44, line.menu.width >= 44], where).toEqual([true, true]);
        expect(Math.abs(middle(line.menu) - middle(line.name)), `${where}: level with it`).toBeLessThanOrEqual(2);
        // Only the longest name takes a second line, beside the menu, on a narrow phone.
        const more = name === 'Change email address' && width <= 360 ? 28 : 0;
        expect(line.name.top, `${where}: right under the header`).toBeLessThanOrEqual(TOP + 11);
        expect(line.first.top - line.name.bottom, `${where}: the page keeps clear of it`).toBeGreaterThanOrEqual(6);
        expect(line.first.top, `${where}: the page follows at once`).toBeLessThanOrEqual(TOP + NAME_LINE + more + 2);
        expect(overlaps(Object.entries(line).map(([what, box]) => ({ name: what, ...box! }) as Box)), where).toEqual([]);
        expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
        expect(await pinnedInPage(page), `${where}: nothing else stays on screen`).toEqual([]);
        expect(await sideways(page), where).toBe(0);
      }
    });
  }

  test('opens the others over the page, in their three groups', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/settings/security');
      const where = `${width}px`;
      const before = (await page.locator('.settings-pane').boundingBox())!;
      await tapAt(page, LINE.menu);
      await expect(page.locator(MENU), where).toHaveAttribute('data-inbox-menu-positioned', '1');
      const panel = (await drawn(page, { panel: `${MENU} > nav` })).panel!;
      expect([panel.left, panel.right, panel.top >= 0, panel.bottom <= 664 - 8], `${where}: whole on screen, as far from one edge as from the other`).toEqual([8, width - 8, true, true]);
      expect(panel.top, `${where}: under its own words`).toBeGreaterThanOrEqual((await page.locator(LINE.menu).boundingBox())!.y + 44);
      expect(await page.locator('.settings-pane').boundingBox(), `${where}: the page under it stays`).toEqual(before);
      await expect(page.locator(`${MENU} .settings-rail-title`), where).toHaveText(['Account', 'Reading & writing', 'Community']);
      const links = await page.locator(`${MENU} .settings-rail-link`).evaluateAll((all) => all.map((el) => { const { left, top, height } = el.getBoundingClientRect(); return { left, top, height, text: el.textContent!.trim(), current: el.getAttribute('aria-current') }; }));
      expect(links.map(({ text }) => text), where).toEqual(['Profile', 'Security', 'Privacy', 'Appearance', 'Reading', 'Composing', 'Drafts', 'Boards', 'Notifications', 'Connections', 'Blocks', 'Sessions', 'Account', 'Appeals']);
      expect(links.filter(({ current }) => current === 'page').map(({ text }) => text), where).toEqual(['Security']);
      expect(links.every(({ height }) => height >= 44), where).toBe(true);
      expect(new Set(links.map(({ left }) => left)).size, `${where}: in two columns`).toBe(2);
      await expect(page.locator(`${MENU} [data-tour-replay]`), where).toBeVisible();
      expect(await sideways(page), where).toBe(0);
      if (width === 390) { await shot(page, 'settings-menu'); }

      await page.keyboard.press('Escape');
      await expect(page.locator(MENU), where).not.toHaveAttribute('open', /.*/);
      await expect(page.locator(LINE.menu), `${where}: the keyboard is back where it was`).toBeFocused();
    }
    await tapAt(page, LINE.menu);
    await tapAt(page, LINE.name);
    await expect(page.locator(MENU), 'a tap beside it closes it').not.toHaveAttribute('open', /.*/);
    await tapAt(page, LINE.menu);
    await page.locator(`${MENU} [data-settings-key="blocks"]`).tap();
    await expect(page).toHaveURL(/\/settings\/blocks$/);
  });

  test('gives enlarged words a line of their own', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      for (const [route] of [...PAGES, ...OTHERS]) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px`;
        const line = await drawn(page, LINE) as Record<string, Rect>;
        expect([line.name.left >= 0, line.name.right <= width, line.menu.right <= width], where).toEqual([true, true, true]);
        expect(overlaps(Object.entries(line).map(([what, box]) => ({ name: what, ...box! }) as Box)), where).toEqual([]);
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await splitWords(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
      }
    }
    await page.goto('/settings/security');
    await enlarge(page);
    await page.locator(LINE.menu).tap();
    await expect(page.locator(MENU)).toHaveAttribute('data-inbox-menu-positioned', '1');
    const panel = (await drawn(page, { panel: `${MENU} > nav` })).panel!;
    expect([panel.left >= 0, panel.right <= 320, panel.bottom <= 664], 'the menu still fits').toEqual([true, true, true]);
  });

  test('gives the product tour its place back in the menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/account');
    await tapAt(page, LINE.menu);
    await page.locator(`${MENU} [data-tour-replay]`).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator(MENU), 'the menu does not cover what the tour shows').not.toHaveAttribute('open', /.*/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator(LINE.menu), 'the keyboard is back at the menu it was started from').toBeFocused();
  });
});

test.describe('a group of settings', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, 'perry@retro.test'); });

  for (const width of [390, 320]) {
    test(`is its name, its fields and its switches from margin to margin at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      for (const [route] of [...PAGES, ...OTHERS]) {
        await page.goto(route);
        const where = `${route} at ${width}px`;
        const found = await page.locator('.settings-pane').evaluate((pane) => {
          const shown = (el: Element) => el.checkVisibility() && el.getBoundingClientRect().width > 2;
          const all = (selector: string) => [...pane.querySelectorAll<HTMLElement>(selector)].filter(shown);
          const edges = (el: Element) => { const { left, right } = el.getBoundingClientRect(); return [Math.round(left), Math.round(right)]; };
          return {
            groups: all('.scribe-panel, .card').map((el) => {
              const style = getComputedStyle(el);
              return { edges: edges(el), box: [style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth, style.paddingLeft, style.borderTopLeftRadius, style.backgroundColor] };
            }),
            rules: all('.scribe-panel, .card').map((el) => getComputedStyle(el).borderTopWidth),
            names: all('.scribe-panel-head, .account-subhead, .card > h2').map((el) => {
              const style = getComputedStyle(el);
              return [el.textContent!.trim(), style.fontSize, style.fontWeight, getComputedStyle(el, '::after').content];
            }),
            fields: all('.field:not(.custom-profile-field, .photo-field, .org-form *) > :is(input, select, textarea)').map((el) => ({ name: (el as HTMLInputElement).name, edges: edges(el), height: el.getBoundingClientRect().height, text: parseFloat(getComputedStyle(el).fontSize) })),
            switches: all('.switchline').map((el) => {
              const text = document.createRange();
              text.selectNodeContents(el.querySelector('.switch-text')!);
              const line = el.getBoundingClientRect(), track = el.querySelector('.switch')!.getBoundingClientRect();
              return { words: Math.round(text.getBoundingClientRect().left), end: Math.round(track.right), height: line.height, level: Math.abs(track.top + track.height / 2 - (line.top + line.height / 2)) };
            }),
          };
        });
        for (const group of found.groups) {
          expect(group, `${where}: no box`).toEqual({ edges: [MARGIN, width - MARGIN], box: ['0px', '0px', '0px', '0px', '0px', 'rgba(0, 0, 0, 0)'] });
        }
        expect(found.rules, `${where}: a hairline between two groups, none over the first`).toEqual(found.rules.map((_, i) => (i ? '1px' : '0px')));
        for (const name of found.names) { expect(name.slice(1), `${where}: ${name[0]}`).toEqual(['17px', '700', 'none']); }
        for (const field of found.fields) {
          expect(field.edges, `${where}: ${field.name}`).toEqual([MARGIN, width - MARGIN]);
          expect([field.height >= 44, field.text >= 16], `${where}: ${field.name}`).toEqual([true, true]);
        }
        for (const line of found.switches) {
          expect(line.level, `${where}: a switch in the middle of its words`).toBeLessThanOrEqual(1);
          expect([line.words, line.end, line.height >= 44], `${where}: a switch ends its line`).toEqual([MARGIN, width - MARGIN, true]);
        }
      }
    });
  }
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
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, 'perry@retro.test'); });

  for (const width of [390, 320]) {
    test(`is one row for each, with what can be done at its end, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      for (const { route, lead, end } of LISTS) {
        await page.goto(route);
        const strong = await token(page, '--text-strong');
        const rows = await rowsOf(page, ROW, { row: '', lead, name: '.account-row-name', end });
        expect(rows.length, route).toBeGreaterThan(0);
        for (const [i, row] of rows.entries()) {
          const where = `${route}, row ${i + 1} at ${width}px`;
          expect(row.lead!.left, `${where}: starts at the margin`).toBeCloseTo(MARGIN, 0);
          expect([row.name!.size, row.name!.weight, row.name!.color], where).toEqual([16, 600, strong]);
          expect(row.row!.height, `${where}: a name and a line under it`).toBeLessThanOrEqual(62 + (row.name!.lines - 1) * 22 + (width === 320 ? 22 : 0));
          // The device in use can't be signed out from its own row.
          if (!row.end) { expect([route, row.name!.text], where).toEqual(['/settings/sessions', expect.stringContaining('This device')]); continue; }
          expect([row.end.top <= row.name!.bottom, row.end.bottom >= row.name!.top], `${where}: on the row's own line`).toEqual([true, true]);
          expect(row.end.left, `${where}: beside the name`).toBeGreaterThanOrEqual(row.name!.left);
          expect(row.end.right, `${where}: its words end at the margin`).toBeLessThanOrEqual(width - MARGIN + 8.5);
          expect(row.end.right, where).toBeGreaterThanOrEqual(width - MARGIN - 1);
          if (route !== '/settings/connections') { expect([row.end.height >= 44, row.end.width >= 44], where).toEqual([true, true]); }
          const link = page.locator(ROW).nth(i).locator('a.account-row-name');
          if (await link.count()) { await link.scrollIntoViewIfNeeded(); expect((await answers(link)).height, `${where}: its name opens it`).toBeGreaterThanOrEqual(43); }
          expect(row.end.weight, `${where}: quieter than the name`).toBeLessThan(600);
        }
        const rules = await page.locator(ROW).evaluateAll((all) => all.map((el) => getComputedStyle(el).borderBottomWidth));
        expect(rules, `${route}: a hairline between two rows`).toEqual(rules.map((_, i) => (i < rules.length - 1 ? '1px' : '0px')));
        expect(await smallestText(page, '.main'), route).toBeGreaterThanOrEqual(14);
        expect(await sideways(page), route).toBe(0);
        if (width === 390) { await shot(page, `settings-${route.split('/').pop()}`); }
      }
    });
  }

  test('says a subscription in one line, and opens what changes it under that line', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/notifications');
    const row = (name: string) => page.locator(ROW).filter({ hasText: name });
    const rail = row('Quiet carriages worth knowing'), bicycles = row('Trains that take bicycles'), notes = row('Field notes');
    await expect(rail.locator('.account-row-meta')).toHaveText('In-app and email');
    expect(await drawnWords(rail.locator('summary'))).toBe('Instant');
    await expect(rail.locator('summary')).toHaveAccessibleName(/^Delivery for Quiet carriages worth knowing: Instant$/);
    await expect(bicycles.locator('.account-row-meta')).toHaveText('Email only');
    expect(await drawnWords(bicycles.locator('summary'))).toBe('Daily');
    await expect(notes.locator('.account-row-meta')).toHaveText('In-app only');
    for (const name of ['Frequency', 'Email notifications']) { await expect(rail.getByLabel(name), 'folded at first').toBeHidden(); }
    await expect(page.locator('.notification-prose').filter({ visible: true }), 'the way to the notifications follows the list').toHaveText('View notifications');

    await rail.locator('summary').scrollIntoViewIfNeeded();
    const line = (await rail.boundingBox())!, name = (await rail.locator('.account-row-name').boundingBox())!, other = (await bicycles.boundingBox())!;
    await tapAt(page, `${ROW}:has(a[href*="quiet-carriages"]) summary`);
    const frequency = rail.getByLabel('Frequency'), save = rail.getByRole('button', { name: 'Save subscription for Quiet carriages worth knowing' });
    await expect(frequency).toBeVisible();
    await expect(bicycles.getByLabel('Frequency'), 'the others stay folded').toBeHidden();
    const box = (await frequency.boundingBox())!;
    expect([box.x, box.x + box.width, box.y > line.y + 44], 'under the line, from margin to margin').toEqual([MARGIN, 390 - MARGIN, true]);
    const label = (await rail.getByText('Frequency', { exact: true }).boundingBox())!, about = (await rail.locator('.account-row-meta').boundingBox())!;
    expect(label.y - about.y - about.height, 'and clear of it').toBeGreaterThanOrEqual(8);
    expect(await rail.locator('.account-row-name').boundingBox(), 'the line itself stays').toEqual(name);
    expect((await bicycles.boundingBox())!.y, 'what follows makes room').toBeGreaterThan(other.y + 150);
    for (const control of [save, rail.getByRole('button', { name: 'Turn off notifications for Quiet carriages worth knowing' })]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await shot(page, 'settings-subscription-open');

    await frequency.selectOption('daily');
    await rail.getByLabel('In-app notifications').uncheck();
    await save.tap();
    await expect(rail.locator('.account-row-meta')).toHaveText('Email only');
    expect(await drawnWords(rail.locator('summary'))).toBe('Daily');
    await rail.locator('summary').tap();
    await rail.getByRole('button', { name: 'Turn off notifications for Quiet carriages worth knowing' }).tap();
    await expect(rail.locator('.account-row-meta')).toHaveCount(0);
    expect(await drawnWords(rail.locator('summary'))).toBe('Off');
  });

  test('says which device it is, when it was last here and what its browser is', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/sessions');
    const others = (await drawn(page, { all: '.sessions-head button', first: ROW })) as Record<string, Rect>;
    expect([others.all.left, others.all.bottom <= others.first.top, others.all.height >= 44]).toEqual([MARGIN, true, true]);
    const chrome = page.locator(ROW).filter({ hasText: 'Chrome on Windows' });
    expect(await drawnWords(chrome.locator('.account-row-meta'))).toBe('203.0.113.7 · 5h');
    await expect(chrome.locator('.account-row-meta time')).toHaveAttribute('title', /\d{4}/);
    const summary = chrome.locator('summary');
    await summary.scrollIntoViewIfNeeded();
    const meta = (await chrome.locator('.account-row-meta').boundingBox())!, more = (await summary.boundingBox())!;
    expect(Math.abs(more.y + more.height / 2 - meta.y - meta.height / 2), 'what the browser is, on the same line').toBeLessThanOrEqual(3);
    expect(await summary.evaluate((el) => { const hit = getComputedStyle(el, '::after'); return [parseFloat(hit.height) > 43.9, parseFloat(hit.width) >= 44]; })).toEqual([true, true]);
    await expect(chrome.locator('details p')).toBeHidden();
    await summary.tap();
    await expect(chrome.locator('details p')).toContainText('Windows NT');
    const text = (await chrome.locator('details p').boundingBox())!;
    expect([text.x, text.y >= meta.y + meta.height - 1], 'under the line').toEqual([MARGIN, true]);
  });

  test('folds what changes a passkey under its name', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/security');
    const row = page.locator('[data-passkey-panel] > ul > li');
    const [line] = await rowsOf(page, '[data-passkey-panel] > ul > li', { row: '', name: 'strong', about: 'p', edit: 'summary' });
    expect([line.name!.left, line.name!.text, line.name!.size]).toEqual([MARGIN, 'My phone', 16]);
    expect(line.about!.text).toMatch(/^Added \S.* · last used \S+$/);
    expect(line.row!.height).toBeLessThanOrEqual(62);
    expect([line.edit!.height >= 44, line.edit!.right <= 390 - MARGIN + 8.5, line.edit!.top < line.name!.bottom]).toEqual([true, true, true]);
    await expect(row.locator('summary')).toHaveAccessibleName('Edit passkey My phone');
    await expect(row.getByLabel('Passkey name')).toBeHidden();
    await row.locator('summary').tap();
    const rename = (await row.getByRole('button', { name: 'Rename passkey My phone' }).boundingBox())!;
    const password = (await row.getByText('Current password').boundingBox())!;
    expect(password.y - rename.y - rename.height, 'room between the two').toBeGreaterThanOrEqual(12);
    await expect(row.getByRole('button', { name: 'Remove passkey My phone' })).toBeVisible();
    await row.getByLabel('Passkey name').fill('Pocket phone');
    await row.getByRole('button', { name: 'Rename passkey My phone' }).tap();
    await expect(row.locator('strong')).toHaveText('Pocket phone');
  });
});

/** A picture as a phone's camera roll gives it, but small. */
const PHOTO = () => ({
  name: 'On the long viaduct, the second morning of last autumn.png', mimeType: 'image/png',
  buffer: execFileSync('php', ['-r', '$im = imagecreatetruecolor(96, 96); imagefilledrectangle($im, 0, 0, 95, 95, imagecolorallocate($im, 40, 110, 90)); imagepng($im);']),
});

test.describe('the profile', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, 'perry@retro.test'); });
  test.afterEach(async ({ page }) => {
    // The picture's file goes with it.
    await page.goto('/settings/account');
    const remove = page.getByRole('button', { name: 'Remove photo' });
    if (await remove.count()) { await remove.click(); await expect(remove).toHaveCount(0); }
  });

  const PANEL = '[data-photo-panel]';
  // The new status can appear before the stylesheets and deferred script load.
  const photoReady = async (page: Page) => {
    await expect(page.locator(PANEL)).toHaveAttribute('data-photo', 'ready');
    expect(await sideways(page), 'the native file control stays inside the viewport').toBeLessThanOrEqual(0);
  };
  const PARTS = { panel: PANEL, picture: `${PANEL} .monogram`, name: `${PANEL} h2`, about: `${PANEL} [data-photo-file]`, remove: `${PANEL} button[formaction$="/remove"]`, change: `${PANEL} .photo-field > span`, upload: `${PANEL} button[formaction="/settings/avatar"]`, help: `${PANEL} .photo-help`, said: `${PANEL} [role="status"], ${PANEL} .field-error` };

  for (const width of [390, 320]) {
    test(`starts with your picture, what it may be and the way to change it on one line at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/settings/account');
      const inOneLine = async (parts: Partial<Record<keyof typeof PARTS, Rect>>, under: 'about' | 'remove', where: string) => {
        const { picture, name, change } = parts as Record<string, Rect>, second = parts[under]!;
        expect([picture.left, picture.width, picture.height], where).toEqual([MARGIN, 56, 56]);
        expect([name.left, Math.round(second.left)], `${where}: beside the picture`).toEqual([picture.right + 12, picture.right + 12]);
        expect(second.top, where).toBeGreaterThanOrEqual(name.bottom - 1);
        expect(Math.abs((name.top + second.bottom) / 2 - middle(picture)), `${where}: level with it`).toBeLessThanOrEqual(3);
        expect([change.right, change.height >= 44, Math.abs(middle(change) - middle(picture)) <= 1], `${where}: at the end of the line`).toEqual([width - MARGIN, true, true]);
        expect(overlaps(Object.entries({ picture, name, change }).map(([what, box]) => ({ name: what, ...box }) as Box)), where).toEqual([]);
        expect(second.right, `${where}: clear of the button`).toBeLessThanOrEqual(change.left - 8);
      };

      await photoReady(page);
      const rest = await drawn(page, PARTS);
      await inOneLine(rest, 'about', 'no picture yet');
      expect(await drawnWords(page.locator(PARTS.about))).toBe('PNG, JPG, GIF or WebP');
      expect(await drawnWords(page.locator(PARTS.change)), 'the name beside it says the rest').toBe(width === 390 ? 'Change photo' : 'Change');
      await expect(page.getByLabel('Change photo')).toHaveCount(1);
      expect([rest.upload, rest.help, rest.remove, rest.said], 'nothing else before there is something to upload').toEqual([undefined, undefined, undefined, undefined]);
      expect(rest.panel!.height, 'one line').toBeLessThanOrEqual(width === 390 ? 76 : 84);
      await shot(page, `settings-profile-${width}`);

      const photo = PHOTO();
      await page.locator('[name="avatar"]').setInputFiles(photo);
      expect(await sideways(page), 'a selected photo stays inside the viewport').toBeLessThanOrEqual(0);
      const chosen = await drawn(page, PARTS);
      await inOneLine(chosen, 'about', 'a file chosen');
      expect(await drawnWords(page.locator(PARTS.about))).toBe(photo.name);
      expect([chosen.upload!.height >= 44, chosen.upload!.top >= chosen.change!.bottom, chosen.help!.top >= chosen.picture!.bottom], 'the next step follows under the line').toEqual([true, true, true]);
      await expect(page.locator(PARTS.help)).toHaveText('Uploading or removing a photo saves only the photo. Use Save profile to save your other edits.');
      await shot(page, `settings-photo-chosen-${width}`);

      await page.locator('[name="display_name"]').fill('Perry the walker');
      await page.locator(PARTS.upload).tap();
      await expect(page.getByText('Photo updated. Other profile edits are not saved.')).toBeVisible();
      await expect(page.locator('[name="display_name"]'), 'what was typed stays').toHaveValue('Perry the walker');
      await photoReady(page);
      const updated = await drawn(page, PARTS);
      await expect(page.locator(`${PANEL} img.monogram`)).toHaveCount(1);
      await inOneLine(updated, 'remove', 'with a picture');
      expect([updated.about, updated.upload, updated.help]).toEqual([undefined, undefined, undefined]);
      expect(updated.said!.top, 'what happened is said under the line').toBeGreaterThanOrEqual(updated.picture!.bottom);
      expect(await page.locator(PARTS.remove).evaluate((el) => { const hit = getComputedStyle(el, '::after'); return parseFloat(hit.height) > 43.9 && parseFloat(hit.width) >= 44; })).toBe(true);
      expect(await sideways(page)).toBe(0);
      await shot(page, `settings-photo-set-${width}`);

      await page.locator('[name="avatar"]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
      expect((await drawn(page, PARTS)).remove, 'the name of the new file takes that place').toBeUndefined();
      await page.locator(PARTS.upload).tap();
      await expect(page.locator(`${PANEL} .field-error`)).toBeVisible();
      await photoReady(page);
      const refused = await drawn(page, PARTS);
      await inOneLine(refused, 'remove', 'a file that is no picture');
      expect(refused.said!.top, 'why not is said under the line').toBeGreaterThanOrEqual(refused.picture!.bottom);
      await expect(page.locator('[name="avatar"]')).toBeFocused();

      await page.locator(PARTS.remove).tap();
      await expect(page.getByText('Photo removed. Other profile edits are not saved.')).toBeVisible();
      await photoReady(page);
      await inOneLine(await drawn(page, PARTS), 'about', 'without it again');
    });

    test(`keeps the rest of the profile in reach at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/settings/account');
      const email = page.getByRole('link', { name: 'Change email address' });
      expect(await email.evaluate((el) => [parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el, '::after').height) > 43.9])).toEqual([14, true]);
      const field = (await page.locator('input[type="email"]').boundingBox())!, hint = (await email.boundingBox())!;
      expect(hint.y - field.y - field.height, 'the hint belongs to the field over it').toBeLessThanOrEqual(10);
      const pairs = await rowsOf(page, '.custom-profile-pair', { label: 'input[name^="custom_label"]', value: 'input[name^="custom_value"]' });
      expect(pairs.length).toBe(3);
      for (const { label, value } of pairs) {
        expect([label!.left, value!.right, Math.abs(label!.top - value!.top) <= 1, value!.left >= label!.right + 8, value!.width > label!.width], 'a label and its value share a line').toEqual([MARGIN, width - MARGIN, true, true, true]);
      }
      expect(await page.locator('.custom-profile-fields > legend').evaluate((el) => { const { left, right } = el.getBoundingClientRect(); return [left, right, getComputedStyle(el).borderTopWidth]; }), 'a group of its own').toEqual([MARGIN, width - MARGIN, '1px']);
      await enlarge(page);
      const [large] = await rowsOf(page, '.custom-profile-pair', { label: 'input[name^="custom_label"]', value: 'input[name^="custom_value"]' });
      expect(large.value!.top, 'enlarged, each takes a line').toBeGreaterThan(large.label!.bottom);
      const photo = await drawn(page, PARTS) as Record<string, Rect>;
      expect([photo.change.top >= photo.name.bottom, photo.change.right <= width - MARGIN + 1], 'and so does the button for the photo').toEqual([true, true]);
      expect(await sideways(page)).toBe(0);
    });
  }
});

test.describe('a choice that shows what it does', () => {
  test.beforeEach(async ({ page }) => { await signInAs(page, 'perry@retro.test'); });

  for (const width of [390, 320]) {
    test(`stands beside the others at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/settings/appearance');
      for (const [name, titles] of [['theme', ['Light', 'Dark', 'System']], ['density', ['Comfortable', 'Compact']], ['icon_size', ['Standard', 'Larger']]] as Array<[string, string[]]>) {
        const cards = await rowsOf(page, `.choice-card:has([name="${name}"])`, { card: '', title: '.choice-card-title', about: '.choice-card-desc' });
        expect(cards.map(({ title }) => title!.text), name).toEqual(titles);
        expect(new Set(cards.map(({ card }) => Math.round(card!.top))).size, `${name}: on one line`).toBe(1);
        expect([cards[0].card!.left, Math.round(cards.at(-1)!.card!.right)], `${name}: from margin to margin`).toEqual([MARGIN, width - MARGIN]);
        for (const { card, title, about } of cards) {
          expect([card!.height >= 44, title!.lines, title!.right <= card!.right - 8], name).toEqual([true, 1, true]);
          // The pictures say what a theme does; its words are read out.
          expect(about === null, name).toBe(name === 'theme');
        }
      }
      await expect(page.getByRole('radio', { name: /^Dark .*dark backgrounds$/ })).toHaveCount(1);
      const save = (await page.getByRole('button', { name: 'Save appearance' }).boundingBox())!, motion = (await page.locator('.switchline').last().boundingBox())!;
      expect(save.y - motion.y - motion.height, 'room before the button').toBeGreaterThanOrEqual(12);
      if (width === 390) { await shot(page, 'settings-appearance'); }
      await enlarge(page);
      const large = await rowsOf(page, '.choice-card:has([name="density"])', { card: '' });
      expect(large[1].card!.top, 'enlarged, each takes a line').toBeGreaterThan(large[0].card!.top);
      expect(await sideways(page)).toBe(0);
    });
  }

  test('keeps its choice plain where a member picks the colors', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/settings/appearance');
    const cards = await page.locator('.choice-card').evaluateAll((all) => all.map((el) => {
      const style = getComputedStyle(el), box = el.getBoundingClientRect(), words = el.querySelector('.choice-card-title')!.getBoundingClientRect();
      return { chosen: el.querySelector<HTMLInputElement>('input')!.checked, border: parseFloat(style.borderTopWidth), color: style.borderTopColor, inset: Math.round(words.left - box.left) };
    }));
    const chosen = cards.filter((card) => card.chosen), others = cards.filter((card) => !card.chosen);
    expect([chosen.length, others.length]).toEqual([3, 4]);
    expect(new Set(cards.map((card) => card.inset)).size, 'and its words where the others have them').toBe(1);
    for (const card of chosen) { expect([card.border, card.color === others[0].color], 'a thicker edge in its own color').toEqual([3, false]); }
    const bars = await page.locator('.density-prev > span').evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor));
    expect(bars.every((color) => color === 'rgb(0, 0, 0)'), 'the bars that show the density are drawn').toBe(true);
    await shot(page, 'settings-appearance-forced');
  });
});

test.describe('the boards a member keeps', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, 'perry@retro.test'); });

  for (const width of [390, 320]) {
    test(`are one line each, with a star and Mute at its end, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/settings/boards');
      const strong = await token(page, '--text-strong');
      const rows = await rowsOf(page, '.board-pref-row', { row: '', name: '.board-pref-name', star: '[aria-label^="Favorite"]', mute: '.board-mute-toggle' });
      expect(rows.length).toBeGreaterThan(1);
      for (const { row, name, star, mute } of rows) {
        expect([name!.left, name!.size, name!.weight, name!.color], name!.text).toEqual([MARGIN, 16, 600, strong]);
        expect([star!.text, star!.width, star!.height, mute!.height >= 44, mute!.width >= 44], name!.text).toEqual(['', 44, 44, true, true]);
        expect([mute!.text, mute!.right <= width - MARGIN + 8.5, mute!.right >= width - MARGIN], name!.text).toEqual(['Mute', true, true]);
        expect([star!.left >= name!.right, mute!.left >= star!.right, middle(star!) - middle(row!) <= 1], name!.text).toEqual([true, true, true]);
        expect(row!.height, `${name!.text}: one line`).toBeLessThanOrEqual(46 + (name!.lines - 1) * 24);
      }
      const groups = await rowsOf(page, '.settings-pane', { category: '.board-cat', folders: '.org-card h2' });
      expect([groups[0].category!.size, groups[0].category!.weight, groups[0].folders!.size, groups[0].folders!.weight]).toEqual([14, 600, 17, 700]);
      for (const card of await page.locator('.org-card').evaluateAll((all) => all.map((el) => { const style = getComputedStyle(el), box = el.getBoundingClientRect(); return [box.left, box.right, style.borderTopWidth, style.borderLeftWidth, style.backgroundColor, style.boxShadow]; }))) {
        expect(card, 'a group like the others').toEqual([MARGIN, width - MARGIN, '1px', '0px', 'rgba(0, 0, 0, 0)', 'none']);
      }
      expect(await smallestText(page, '.main')).toBeGreaterThanOrEqual(14);
      expect(await sideways(page)).toBe(0);
      if (width === 390) { await shot(page, 'settings-boards'); }
    });
  }

  test('say with the star whether one is a favorite', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/boards');
    const star = page.getByRole('button', { name: 'Favorite Field notes' });
    const filled = () => star.locator('svg').evaluate((el) => !el.classList.contains('is-outline'));
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(await filled()).toBe(false);
    await star.tap();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(await filled()).toBe(true);
    await expect(star, 'the star says it, not a box around it').toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const mute = page.getByRole('button', { name: 'Mute Field notes' });
    await mute.tap();
    await expect(mute).toHaveAttribute('aria-pressed', 'true');
    expect(await drawnWords(mute)).toBe('Muted');
    const stars = await page.locator('.board-pref-star').evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(new Set(stars).size, 'every star is in one column').toBe(1);
  });

  test('say what a folder or a feed holds in two lines, and open what changes it under them', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/boards');
    for (const [name, manage] of [['On the road', 'Manage folder'], ['Questions from the road', 'Manage feed']]) {
      const row = page.locator('.org-folder').filter({ hasText: name });
      const [line] = await rowsOf(page, `.org-folder:has(summary[aria-label$="${name}"])`, { row: '', name: '.org-folder-name', count: '.org-count', holds: 'span.org-items', manage: 'summary' });
      expect([line.name!.left, line.name!.size, line.count!.right <= 390 - MARGIN + 1, line.count!.size], name).toEqual([MARGIN, 16, true, 14]);
      expect(Math.abs(middle(line.count!) - middle(line.name!)), `${name}: how many, on the name's line`).toBeLessThanOrEqual(3);
      expect([line.holds!.left, line.holds!.top >= line.name!.bottom - 1, line.manage!.text, line.manage!.height >= 44], name).toEqual([MARGIN, true, manage, true]);
      expect([line.manage!.top < line.holds!.bottom, line.manage!.left >= line.holds!.left + 40, line.manage!.right <= 390 - MARGIN + 8.5], `${name}: the way to change it ends the second line`).toEqual([true, true, true]);
      expect(line.row!.height, name).toBeLessThanOrEqual(84);
      await row.locator('summary').scrollIntoViewIfNeeded();
      await row.locator('summary').tap();
      const field = (await row.getByRole('textbox').first().boundingBox())!, holds = (await row.locator('span.org-items').boundingBox())!;
      expect([field.x, field.y > holds.y + holds.height], `${name}: opens under both lines`).toEqual([MARGIN, true]);
      await row.locator('summary').tap();
    }
    const tags = await rowsOf(page, '#saved-feeds-create .saved-feed-tag-options > label', { label: '', words: 'span' });
    expect(tags.every(({ label }) => label!.height >= 44)).toBe(true);
    expect(new Set(tags.map(({ label }) => Math.round(label!.top))).size, 'the tags flow').toBeLessThan(tags.length);
    const digest = (await page.locator('#saved-feeds-create .switchline').boundingBox())!, save = (await page.locator('#saved-feeds-create button').boundingBox())!;
    expect([digest.x, digest.x + digest.width, save.y >= digest.y + digest.height], 'a switch has a line of its own').toEqual([MARGIN, 390 - MARGIN, true]);
    for (const [label, button] of [['Board folder name', 'New folder'], ['Bookmark folder name', 'New folder']]) {
      const form = page.locator('.org-form').filter({ hasText: label });
      const input = (await form.getByRole('textbox').boundingBox())!, act = (await form.getByRole('button', { name: button }).boundingBox())!;
      expect(Math.abs(input.y + input.height - act.y - act.height), `${label}: the button stands beside its field`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('drafts', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, 'perry@retro.test'); });

  const DRAFT = '.account-draft-row';
  const DRAFT_PARTS = { row: '', title: '.account-draft-title', time: 'time', words: '.account-draft-snippet', where: '.account-draft-dest', chip: '.account-draft-chip', resume: '.account-draft-actions a', discard: '.account-draft-actions button' };
  for (const width of [390, 320]) {
    test(`are a name, two lines of it and one line with where it goes and what to do at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/drafts');
      await page.evaluate(() => { localStorage.setItem('rb-draft:perry:/messages', 'Are you coming along in May?'); });
      await page.reload();
      await expect(page.locator(`${DRAFT}[data-local-draft-row]`)).toHaveCount(1);
      const head = await drawn(page, { name: '.account-draft-head h2', sync: '.account-draft-sync', count: '.account-draft-count', first: DRAFT }) as Record<string, Rect>;
      expect(head.name, 'the page has said its name').toBeUndefined();
      expect([head.sync.left, Math.round(head.count.right), head.count.top < head.sync.bottom], 'where they are kept and how many, on one line').toEqual([MARGIN, width - MARGIN, true]);
      const rows = await rowsOf(page, DRAFT, DRAFT_PARTS);
      expect(rows.map(({ title }) => title!.text)).toEqual(['Walking the old railway in two days', 'Untitled draft', 'New direct message']);
      expect(rows.map(({ where, chip }) => [where!.text, chip!.text])).toEqual([['New topic', 'Revision 3'], ['Thread reply', 'Revision 1'], ['New direct message', 'Local']]);
      expect(rows.map(({ time }) => time?.text ?? '')).toEqual(['47m', '3d', '']);
      for (const { title, time, words, where, chip, resume, discard } of rows) {
        expect([title!.left, title!.size, title!.weight, words!.left, words!.height <= 45], title!.text).toEqual([MARGIN, 16, 600, MARGIN, true]);
        if (time) { expect([Math.round(time.right), time.top < title!.bottom], `${title!.text}: when, at the end of the name's line`).toEqual([width - MARGIN, true]); }
        expect([where!.left, where!.size, chip!.size], title!.text).toEqual([MARGIN, 14, 14]);
        expect([resume!.height >= 44, resume!.width >= 44, discard!.height >= 44], title!.text).toEqual([true, true, true]);
        expect([Math.abs(middle(resume!) - middle(discard!)) <= 1, discard!.left >= resume!.right - 1, discard!.right <= width - MARGIN + 8.5], `${title!.text}: at the end of the last line`).toEqual([true, true, true]);
        if (width === 390) { expect(Math.abs(middle(resume!) - middle(where!)), `${title!.text}: one line`).toBeLessThanOrEqual(2); }
      }
      expect(rows[0].row!.height).toBeLessThanOrEqual(width === 390 ? 136 : 172);
      expect(await smallestText(page, '.main')).toBeGreaterThanOrEqual(14);
      expect(await sideways(page)).toBe(0);
      if (width === 390) { await shot(page, 'settings-drafts'); }

      await page.locator(DRAFT).nth(1).getByRole('button', { name: 'Discard' }).tap();
      await expect(page.locator(`${DRAFT}:not([data-local-draft-row])`)).toHaveCount(1);
      await page.getByRole('button', { name: 'Remove local copy' }).tap();
      await expect(page.locator(`${DRAFT}[data-local-draft-row]`)).toHaveCount(0);
    });
  }
});

test.describe('appeals', () => {
  test.beforeEach(async ({ page }) => { fixture('setup'); await signInAs(page, 'perry@retro.test'); });

  test('are plain rows, with what was said set apart', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/appeals');
    const rows = await page.locator('.report-row').evaluateAll((all) => all.map((el) => {
      const style = getComputedStyle(el), { left, right } = el.getBoundingClientRect(), said = getComputedStyle(el.querySelector('.report-excerpt')!);
      return { edges: [left, right], box: [style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth, style.boxShadow, style.backgroundColor], said: [said.borderLeftWidth, said.borderTopLeftRadius === said.borderTopRightRadius] };
    }));
    expect(rows.length).toBe(2);
    for (const row of rows) { expect(row).toEqual({ edges: [MARGIN, 390 - MARGIN], box: ['0px', '0px', '0px', 'none', 'rgba(0, 0, 0, 0)'], said: ['0px', true] }); }
    const reason = page.getByRole('textbox', { name: 'Reason' }), box = (await reason.boundingBox())!;
    expect([box.x, box.x + box.width]).toEqual([MARGIN, 390 - MARGIN]);
    expect(await page.locator('.appeal-form label').evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['14px', '600']);
    expect(await drawnWords(page.locator('.report-head .muted').last())).toMatch(/^post #\d+ · \w+ \d+$/);
    expect(await smallestText(page, '.main')).toBeGreaterThanOrEqual(14);
    await shot(page, 'settings-appeals');
    await reason.fill('It was one plan in one topic.');
    await page.getByRole('button', { name: 'Submit appeal' }).tap();
    await expect(page.locator('.report-row')).toHaveCount(2);
    await expect(page.locator('.appeal-form')).toHaveCount(0);
  });

  test('and a change of email leave room between two buttons', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/settings/account/email');
    const send = (await page.getByRole('button', { name: 'Send confirmation email' }).boundingBox())!, passkey = (await page.getByRole('button', { name: 'Confirm with a passkey' }).boundingBox())!, after = (await page.getByText('The confirmation link is sent').boundingBox())!;
    const beside = passkey.y < send.y + send.height;
    expect(beside ? passkey.x - send.x - send.width : passkey.y - send.y - send.height).toBeGreaterThanOrEqual(8);
    expect(after.y - passkey.y - passkey.height).toBeGreaterThanOrEqual(12);
    expect(await page.getByText('The confirmation link is sent').evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  });
});

test('a notice on a settings page keeps its words and its button evenly inside', async ({ page }) => {
  fixture('setup');
  await page.setViewportSize({ width: 390, height: 664 });
  await signInAs(page, 'tam@retro.test');
  await page.goto('/settings/account');
  const notice = await page.locator('.callout-review').evaluate((el) => {
    const box = el.getBoundingClientRect(), words = document.createRange(), style = getComputedStyle(el);
    words.selectNodeContents(el.querySelector('p')!);
    const said = words.getBoundingClientRect(), button = el.querySelector('button')!.getBoundingClientRect();
    return { edges: [box.left, box.right], above: said.top - box.top, below: box.bottom - button.bottom, between: button.top - said.bottom, bars: new Set([style.borderTopWidth, style.borderLeftWidth]).size };
  });
  expect([notice.edges, notice.bars], 'from margin to margin, in one hairline').toEqual([[MARGIN, 390 - MARGIN], 1]);
  expect(Math.abs(notice.above - notice.below), 'as much room above as below').toBeLessThanOrEqual(4);
  expect(notice.between).toBeGreaterThanOrEqual(8);
});

test('a settings page says its section once', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 390, height: 664 });
  for (const route of ['/settings/composing', '/drafts', '/settings/blocks', '/settings/sessions', '/settings/connections']) {
    await page.goto(route);
    const name = await drawnWords(page.locator(LINE.name));
    const names = await page.locator('.settings-pane :is(h2, h3)').evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().width > 1).map((el) => el.textContent!.trim()));
    expect(names.filter((group) => group.toLowerCase().includes(name.toLowerCase())), route).toEqual([]);
    expect(await page.locator('.settings-pane h2').count(), `${route}: it is still read out`).toBeGreaterThan(0);
  }
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('a photo is chosen and sent with plain controls', async ({ page }) => {
    fixture('setup');
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings/account');
    const file = (await page.locator('[name="avatar"]').boundingBox())!, upload = page.getByRole('button', { name: 'Upload photo' });
    expect([file.width >= 200, file.height >= 44, (await upload.boundingBox())!.height >= 44]).toEqual([true, true, true]);
    await expect(page.locator('.photo-help')).toBeVisible();
    await page.locator('[name="avatar"]').setInputFiles(PHOTO());
    await upload.tap();
    await expect(page.getByText('Photo updated. Other profile edits are not saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Remove photo' }).tap();
    await expect(page.getByText('Photo removed. Other profile edits are not saved.')).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });

  test('the other settings open in the page', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings/security');
    await page.locator(LINE.menu).tap();
    const line = await drawn(page, { ...LINE, panel: `${MENU} > nav`, first: '.settings-pane' }) as Record<string, Rect>;
    expect([line.panel.left, line.panel.right], 'from margin to margin').toEqual([MARGIN, 390 - MARGIN]);
    expect([line.panel.top >= line.menu.bottom - 1, line.first.top >= line.panel.bottom], 'what follows makes room').toEqual([true, true]);
    expect(await sideways(page)).toBe(0);
    await page.locator(`${MENU} [data-settings-key="privacy"]`).tap();
    await expect(page.locator(LINE.name)).toHaveText('Privacy', { useInnerText: true });
  });
});

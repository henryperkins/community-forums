import { test, expect, Browser, Page, Locator, TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Marks beside the operator console's area links (ADR 0072), release 4.
 *
 * Every area link in the wide tier and in the phone's Admin areas menu leads
 * with its mark. The wide tier leaves the marks out where they would make it
 * scroll at a width it fits today: it measures its own width against its
 * labels at the reader's text size, the forum's or the browser's own. A
 * disabled area keeps its mark in its own faded ink, and the branding preview
 * draws the marks members see. This spec measures the marks, the tier's room in
 * each register and under larger browser text, a disabled area, the phone menu
 * with and without JavaScript, and the branding preview.
 * Runs against the seeded browser database. tests/browser/console-marks-fixture.php
 * switches the Packages area dark for one case and puts the setting back.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test console-marks.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-in-place-of-text-release-4');

const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
// The fixture writes, so the database is checked before it runs, by the rule
// console-marks-fixture.php applies to itself.
const isolated = /^retroboards_e2e(?:_[a-z0-9_]+)?$/.test(database);
const consoleFixture = (command: 'setup' | 'cleanup') => execFileSync(
  'php', ['tests/browser/console-marks-fixture.php', command],
  { cwd: repoRoot, env: { ...process.env, DB_DATABASE: database } },
).toString();

/** Each area's label and mark, in the tier's order. */
const AREAS: [string, string][] = [
  ['Overview', 'icon-overview'], ['Moderation', 'icon-shield'], ['Content', 'icon-boards'],
  ['People', 'icon-roles'], ['Members', 'icon-users'], ['Appearance', 'icon-sun'],
  ['Notifications', 'icon-bell'], ['Integrations', 'icon-integrations'], ['Packages', 'icon-packages'],
  ['Features', 'icon-features'], ['Settings', 'icon-settings'],
];

type Appearance = { theme?: 'light' | 'dark' | 'system'; icon_size?: 'standard' | 'large'; font_size?: 'small' | 'medium' | 'large' };

// The admin's appearance and the features setting change, so the tests run in order.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  if (!isolated) throw new Error(`console-marks.spec.ts needs an isolated retroboards_e2e database, not "${database}"; no fixture ran.`);
});

test.afterAll(async ({ browser }) => {
  // Nothing was set up on a database the spec refused.
  if (!isolated) return;
  // Leave the admin on the default register and the features setting as it was.
  const page = await browser.newPage();
  await signIn(page);
  await setAppearance(page, { theme: 'system', icon_size: 'standard', font_size: 'medium' });
  await page.close();
  consoleFixture('cleanup');
});

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${name}.png`);
}

const isPhone = (info: TestInfo) => info.project.name === 'mobile';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('input[name="email"]', 'admin@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('form.auth-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function setAppearance(page: Page, appearance: Appearance) {
  await page.goto('/settings/appearance');
  if (appearance.theme) await page.locator(`input[name="theme"][value="${appearance.theme}"]`).check({ force: true });
  if (appearance.icon_size) await page.locator(`input[name="icon_size"][value="${appearance.icon_size}"]`).check({ force: true });
  if (appearance.font_size) await page.locator('select[name="font_size"]').selectOption(appearance.font_size);
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await page.waitForURL((u) => u.pathname === '/settings/appearance');
}

/** The register every measurement assumes: the OS theme, standard icons, medium text. */
async function ready(page: Page) {
  await signIn(page);
  await setAppearance(page, { theme: 'system', icon_size: 'standard', font_size: 'medium' });
}

/** A context of the project's own kind, with or without JavaScript. */
async function contextFor(browser: Browser, info: TestInfo, javaScriptEnabled: boolean) {
  const phone = isPhone(info);
  return browser.newContext({
    baseURL: info.project.use.baseURL, javaScriptEnabled,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone,
  });
}

async function noSidewaysScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** Each item of an area menu: its label, the mark it leads with, the mark's size, ink and turn, and the item's own ink. */
async function areaItems(page: Page, nav: string) {
  return page.locator(`${nav} > *`).evaluateAll((els) => {
    const angle = (el: Element) => {
      const t = getComputedStyle(el).transform;
      if (t === 'none') return 0;
      const m = new DOMMatrixReadOnly(t);
      return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI);
    };
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-muted)';
    els[0].parentElement!.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return els.map((el) => {
      const first = el.firstElementChild;
      const label = el.querySelector(':scope > .subnav-item-label') ?? el;
      const mark = first ? first.getBoundingClientRect() : null;
      return {
        text: (label.textContent ?? '').replace(/\s+/g, ' ').trim(),
        tag: first ? first.localName : null,
        icon: first ? Array.from(first.classList).find((name) => name.startsWith('icon-')) ?? null : null,
        labelMark: !!first && first.classList.contains('label-mark'),
        shown: !!first && getComputedStyle(first).display !== 'none',
        width: mark ? mark.width : 0,
        hidden: first ? first.getAttribute('aria-hidden') : null,
        ink: getComputedStyle(el).color,
        markInk: first ? getComputedStyle(first).color : null,
        muted,
        opacity: getComputedStyle(el).opacity,
        turn: first ? angle(first) : 0,
        height: el.getBoundingClientRect().height,
        disabled: el.classList.contains('is-disabled'),
      };
    });
  });
}

/** Where an item's label starts: the left edge of its first shown character outside the mark and the note. */
async function labelStarts(items: Locator): Promise<number[]> {
  return items.evaluateAll((els) => els.map((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node && (!(node.textContent ?? '').trim() || node.parentElement?.closest('.subnav-item-note, svg'))) {
      node = walker.nextNode();
    }
    if (!node) return Number.NaN;
    const offset = (node.textContent ?? '').search(/\S/);
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + 1);
    return range.getBoundingClientRect().left;
  }));
}

/** The tier at the page's width: are its marks drawn, how wide, its items' height, and does it fit. */
async function tierRoom(page: Page) {
  return page.locator('[data-admin-tier]').evaluate((tier) => {
    const marks = Array.from(tier.querySelectorAll(':scope > * > .label-mark'));
    const items = Array.from(tier.children);
    return {
      shown: marks.filter((mark) => getComputedStyle(mark).display !== 'none').length,
      width: Math.max(...marks.map((mark) => mark.getBoundingClientRect().width)),
      height: items[0].getBoundingClientRect().height,
      fits: tier.scrollWidth <= tier.clientWidth,
      overflow: tier.scrollWidth - tier.clientWidth,
    };
  });
}

async function openAreaMenu(page: Page) {
  const menu = page.locator('.admin-area-menu');
  await expect(menu).toBeVisible();
  await menu.locator(':scope > summary').click();
  await expect(page.locator('[data-admin-mobile-areas]')).toBeVisible();
}

test('the wide tier leads every area with its mark, muted beside the label', async ({ page }, info) => {
  test.skip(isPhone(info), 'The phone draws the Admin areas menu; its case measures it.');
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin');
  const items = await areaItems(page, '[data-admin-tier]');
  expect(items.map((item) => [item.text, item.icon]), 'the areas and their marks, in order').toEqual(AREAS);
  for (const item of items) {
    expect([item.tag, item.labelMark, item.shown, item.width, item.hidden], item.text).toEqual(['svg', true, true, 16, 'true']);
  }
  expect(items[0].markInk, 'Overview, the current area: its mark takes the item\'s ink').toBe(items[0].ink);
  for (const item of items.slice(1)) {
    expect(item.markInk, `${item.text}: its mark is muted beside the label`).toBe(item.muted);
  }
  await noSidewaysScroll(page, 'the console at 1440 px');
});

test('the tier draws its marks only where it still fits, in every register', async ({ page }, info) => {
  test.skip(isPhone(info), 'The wide tier is hidden at the phone\'s width.');
  await ready(page);
  // [icons, text, window width, marks drawn]. Every width here fits today without
  // marks. The tier hides them below 436px + 49.75rem of its own width (480px +
  // 49.75rem with Larger icons), which this project's 10px scrollbar gutter and
  // the tier's 52px of padding put at windows of 1294px, 1338px with Larger
  // icons, 1394px with large text and 1438px with both.
  const cases: [Appearance['icon_size'], Appearance['font_size'], number, boolean][] = [
    ['standard', 'medium', 1440, true], ['standard', 'medium', 1366, true],
    ['standard', 'medium', 1280, false], ['standard', 'medium', 1100, false], ['standard', 'medium', 1040, false],
    ['large', 'medium', 1440, true], ['large', 'medium', 1366, true], ['large', 'medium', 1300, false],
    ['standard', 'large', 1440, true], ['standard', 'large', 1366, false],
    ['large', 'large', 1440, true], ['large', 'large', 1400, false],
    ['standard', 'small', 1280, true], ['standard', 'small', 1100, false],
  ];
  let register = '';
  let bare = 0;
  for (const [icons, text, px, drawn] of cases) {
    if (register !== `${icons}/${text}`) {
      register = `${icons}/${text}`;
      await setAppearance(page, { icon_size: icons, font_size: text });
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.goto('/admin');
      await expect(page.locator('html')).toHaveAttribute('data-icon-size', icons!);
      await expect(page.locator('html')).toHaveAttribute('data-font-size', text!);
      await page.setViewportSize({ width: 1100, height: 900 });
      bare = (await tierRoom(page)).height;
    }
    await page.setViewportSize({ width: px, height: 900 });
    const room = await tierRoom(page);
    const label = `${register} at ${px} px`;
    expect(room.shown, `${label}: marks drawn`).toBe(drawn ? AREAS.length : 0);
    if (drawn) expect(room.width, `${label}: the marks follow the icon size`).toBe(icons === 'large' ? 20 : 16);
    expect(room.fits, `${label}: the tier fits (overflow ${room.overflow} px)`).toBe(true);
    expect(Math.abs(room.height - bare), `${label}: the marks leave the items' height as it was`).toBeLessThanOrEqual(0.5);
  }
  await setAppearance(page, { icon_size: 'standard', font_size: 'medium' });
});

test('the tier keeps its fit when the browser\'s own text is larger', async ({ page }, info) => {
  test.skip(isPhone(info), 'The wide tier is hidden at the phone\'s width.');
  await ready(page);
  // A browser set to larger text (Chrome's Large is 20 px, Very large 24 px)
  // enlarges every rem. The forum's root is 100% of that default, so setting
  // the root's size here does to the page what the preference does.
  // [icons, root, window width, marks drawn]. The labels alone fit at each.
  const cases: [Appearance['icon_size'], number, number, boolean][] = [
    ['standard', 20, 1280, false], ['standard', 20, 1366, false], ['standard', 20, 1440, false], ['standard', 20, 1600, true],
    ['large', 20, 1440, false], ['large', 20, 1600, true],
    ['standard', 24, 1440, false], ['standard', 24, 1760, true],
  ];
  let icons = '';
  for (const [size, root, px, drawn] of cases) {
    if (icons !== size) {
      icons = size!;
      await setAppearance(page, { icon_size: size });
    }
    await page.setViewportSize({ width: px, height: 900 });
    await page.goto('/admin');
    await expect(page.locator('html')).toHaveAttribute('data-icon-size', size!);
    await page.evaluate((rootPx) => { document.documentElement.style.fontSize = `${rootPx}px`; }, root);
    const room = await tierRoom(page);
    const label = `${size} icons, ${root} px text, at ${px} px`;
    expect(room.shown, `${label}: marks drawn`).toBe(drawn ? AREAS.length : 0);
    expect(room.fits, `${label}: the tier fits (overflow ${room.overflow} px)`).toBe(true);
  }
  await setAppearance(page, { icon_size: 'standard' });
});

test('a disabled area keeps its mark in its own faded ink', async ({ page }, info) => {
  const contract = JSON.parse(consoleFixture('setup')) as { admin: string; disabled: string };
  try {
    await ready(page);
    let nav = '[data-admin-tier]';
    if (isPhone(info)) {
      await page.goto('/admin');
      await openAreaMenu(page);
      nav = '[data-admin-mobile-areas]';
    } else {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/admin');
    }
    const items = await areaItems(page, nav);
    const dark = items.filter((item) => item.disabled);
    expect(dark.map((item) => item.text), 'only the dark area is disabled').toEqual([contract.disabled]);
    const [packages] = dark;
    expect([packages.tag, packages.icon, packages.labelMark, packages.shown], 'Packages leads with its mark').toEqual(['svg', 'icon-packages', true, true]);
    expect(packages.markInk, 'the mark takes the disabled item\'s ink').toBe(packages.ink);
    expect(packages.opacity, 'the disabled item recedes').toBe('0.55');
    await expect(page.locator(`${nav} a[href="/admin/packages"]`)).toHaveCount(0);
    await page.mouse.move(0, 0);
    if (isPhone(info)) {
      await page.screenshot({ path: shot('390-areas-menu-packages-disabled') });
    } else {
      await page.locator('.admin-bar').screenshot({ path: shot('1440-tier-packages-disabled') });
    }
  } finally {
    consoleFixture('cleanup');
  }
});

test('the phone menu leads every row with its mark, with and without JavaScript', async ({ browser }, info) => {
  for (const javaScriptEnabled of [true, false]) {
    const context = await contextFor(browser, info, javaScriptEnabled);
    const page = await context.newPage();
    await signIn(page);
    for (const px of [390, 320]) {
      const label = `${px} px ${javaScriptEnabled ? 'with' : 'without'} JavaScript`;
      await page.setViewportSize({ width: px, height: 844 });
      await page.goto('/admin');
      const trigger = page.locator('.admin-area-menu > summary');
      const chevron = trigger.locator(':scope > svg');
      await expect(chevron).toHaveCount(1);
      expect(await chevron.evaluate((el) => getComputedStyle(el).transform), `${label}: the trigger's chevron starts unturned`).toBe('none');
      expect(await trigger.locator('strong').textContent(), `${label}: the trigger names the current area`).toBe('Overview');
      await openAreaMenu(page);
      const items = await areaItems(page, '[data-admin-mobile-areas]');
      expect(items.map((item) => [item.text, item.icon]), `${label}: rows and marks, in order`).toEqual(AREAS);
      for (const item of items) {
        expect([item.labelMark, item.shown, item.width, item.turn], `${label}: ${item.text}`).toEqual([true, true, 16, 0]);
        expect(item.height, `${label}: ${item.text} keeps a 44 px target`).toBeGreaterThanOrEqual(43.5);
      }
      const starts = await labelStarts(page.locator('[data-admin-mobile-areas] > *'));
      expect(Math.max(...starts) - Math.min(...starts), `${label}: the labels start at one offset (${starts.join(', ')})`).toBeLessThanOrEqual(0.5);
      const turned = await chevron.evaluate((el) => {
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
        return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI);
      });
      expect(Math.abs(turned), `${label}: the trigger's chevron turns when open`).toBe(180);
      await noSidewaysScroll(page, `the open menu at ${label}`);
    }
    await context.close();
  }
});

test('the branding preview draws the members\' marks', async ({ page }, info) => {
  test.skip(isPhone(info), 'Measured once; the phone draws the same preview.');
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/branding');
  const row = await page.locator('.brand-preview-rail .board-rail-item').evaluate((el) => {
    const mark = el.firstElementChild!;
    const name = el.querySelector('.board-rail-name')!;
    return {
      icon: Array.from(mark.classList).find((n) => n.startsWith('icon-')) ?? null,
      labelMark: mark.classList.contains('label-mark'),
      markRight: mark.getBoundingClientRect().right,
      nameLeft: name.getBoundingClientRect().left,
      name: (name.textContent ?? '').trim(),
    };
  });
  expect([row.icon, row.labelMark, row.name], 'the sample row').toEqual(['icon-number-symbol', true, 'General discussion']);
  expect(row.markRight, 'the row\'s mark sits before its name').toBeLessThanOrEqual(row.nameLeft);
  const pill = await page.locator('.brand-preview-content .chip-decision_made').evaluate((el) => {
    const mark = el.firstElementChild!;
    return {
      icon: Array.from(mark.classList).find((n) => n.startsWith('icon-')) ?? null,
      width: mark.getBoundingClientRect().width,
      font: parseFloat(getComputedStyle(el).fontSize),
      ink: getComputedStyle(el).color,
      markInk: getComputedStyle(mark).color,
      text: (el.textContent ?? '').trim(),
    };
  });
  expect([pill.icon, pill.text], 'the sample pill').toEqual(['icon-decision', 'Decision']);
  expect(Math.abs(pill.width - pill.font), `the pill's mark is 1em (${pill.width} of ${pill.font})`).toBeLessThanOrEqual(0.5);
  expect(pill.markInk, 'the pill\'s mark is in its ink').toBe(pill.ink);
});

test('evidence: the console\'s areas and the branding preview in both registers', async ({ page }, info) => {
  await ready(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    if (isPhone(info)) {
      await page.goto('/admin');
      await openAreaMenu(page);
      await page.mouse.move(0, 0);
      await page.screenshot({ path: shot(`390-areas-menu-open-${scheme}`) });
      continue;
    }
    for (const px of [1440, 1280, 1100]) {
      await page.setViewportSize({ width: px, height: 900 });
      await page.goto('/admin');
      await page.mouse.move(0, 0);
      await page.locator('.admin-bar').screenshot({ path: shot(`${px}-tier-${scheme}`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/branding');
    await page.mouse.move(0, 0);
    await page.locator('[data-brand-preview]').screenshot({ path: shot(`1440-branding-preview-${scheme}`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

import { test, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openSubjects } from './phone-layout-helpers';

/**
 * Fluent icon gaps (ADR 0060 follow-up, 2026-12-12).
 *
 * Three controls draw artwork made for their size again: the single New topic
 * trigger (Comment Add), the search page's two state marks (Search, 28px
 * artwork) and the Agree reaction (Checkmark, 20px artwork). The typed
 * characters that did an icon's job are icons from the set: Dismiss on the
 * search page's and the composer's remove chips, Add on a related tag, and Add
 * and Subtract on the Members console's two disclosures, which keep ADR 0024's
 * anatomy. No accessible name changes.
 *
 * Each case measures the icon at standard and larger icons and reads its ink
 * against its background in the light and dark registers. Runs against the tag
 * discovery dataset plus one tag of its own (fluent-icon-gaps-fixture.php).
 *
 *   DB_DATABASE=retroboards_e2e_<name> bash tests/browser/prepare.sh
 *   DB_DATABASE=retroboards_e2e_<name> npx playwright test fluent-icon-gaps.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/fluent-icon-gaps-2026-12-12');
const env = { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' };
const PHP = process.env.PHP_BINARY ?? 'php';

type Size = 'standard' | 'large';
type Scheme = 'light' | 'dark';
const SIZES: Size[] = ['standard', 'large'];
const SCHEMES: Scheme[] = ['light', 'dark'];
// Standard icons draw 16px artwork and larger icons 20px (ADR 0060).
const ARTWORK: Record<Size, number> = { standard: 16, large: 20 };
// `.chip svg` sizes any mark inside a chip on a phone. On a computer a chip's
// Dismiss is .95 of its type: 14px in the search form, 15px in the composer.
const CHIP_MARK = 11;
const SEARCH_CHIP_MARK = 13.3;
const COMPOSER_CHIP_MARK = 14.25;

type Fixture = {
  member: string;
  topic: string;
  related: { slug: string; name: string };
  long: { slug: string; name: string };
};
let data: Fixture;

if (process.env.RB_BASE_URL) {
  test.use({ baseURL: process.env.RB_BASE_URL });
}

function fixture(command: 'setup' | 'cleanup'): string {
  return execFileSync(PHP, [path.join(__dirname, 'fluent-icon-gaps-fixture.php'), command], { cwd: repoRoot, env }).toString();
}

// Runs against the isolated evidence database only, like the fixtures.
function php(code: string): string {
  return execFileSync(PHP, ['-d', 'display_errors=stderr', '-r', `require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd().'/.env'); $config=\\App\\Core\\Config::fromFile(getcwd().'/config/config.php');
if (!preg_match('/^retroboards_e2e(?:_[a-z0-9_]+)?$/D',(string)$config->get('db.database'))) throw new RuntimeException('Use an isolated browser database.');
$db=new \\App\\Core\\Database($config->get('db')); ${code}`], { cwd: repoRoot, env }).toString().trim();
}

function iconSize(username: string, size: Size): void {
  php(`$id=(new \\App\\Repository\\UserRepository($db))->findByUsername('${username}')['id'];
(new \\App\\Repository\\UserPreferenceRepository($db))->merge((int)$id,['icon_size'=>'${size}']);`);
}

function disableMessages(): () => void {
  const previous = php(`$s=new \\App\\Repository\\SettingRepository($db);echo json_encode($s->get('features',[]));$f=$s->get('features',[]);$f['dms']=false;$s->set('features',$f);`);
  return () => {
    php(`(new \\App\\Repository\\SettingRepository($db))->set('features',json_decode(base64_decode('${Buffer.from(previous).toString('base64')}'),true));`);
  };
}

test.beforeAll(() => {
  data = JSON.parse(fixture('setup'));
  fs.mkdirSync(OUT, { recursive: true });
});

test.afterAll(() => {
  // Leave both accounts on standard icons and retire the suite's tag.
  iconSize(data.member, 'standard');
  iconSize('admin', 'standard');
  fixture('cleanup');
});

async function signIn(page: Page, who: string): Promise<void> {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(`${who}@retro.test`);
  await page.locator('input[name="password"]').fill('password123');
  await page.locator('form[action="/login"] button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  if (who === 'admin') {
    // The seeded admin meets the onboarding tour once.
    const skip = page.getByRole('button', { name: 'Skip' });
    if (await skip.isVisible({ timeout: 1000 }).catch(() => false)) await skip.click();
  }
}

async function open(page: Page, route: string, size: Size): Promise<void> {
  await page.goto(route);
  await expect(page.locator('html')).toHaveAttribute('data-icon-size', size);
}

async function capture(target: Locator, info: TestInfo, name: string): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await target.screenshot({ path: path.join(OUT, `${info.project.name}-${name}.png`), animations: 'disabled' });
}

async function expectNoDocumentOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'document overflow').toBeLessThanOrEqual(0);
}

/**
 * Fluent artwork is a filled outline in the text colour. An icon the forum
 * draws is the partial's decorative svg at a known size, from artwork made for
 * the member's icon size, never stroked and never without ink.
 */
async function expectDrawn(icon: Locator, px: number, artwork: number): Promise<void> {
  await expect(icon).toHaveCount(1);
  const drawn = await icon.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const style = getComputedStyle(svg);
    return {
      width: Math.round(box.width * 100) / 100,
      height: Math.round(box.height * 100) / 100,
      viewBox: svg.getAttribute('viewBox'),
      hidden: svg.getAttribute('aria-hidden'),
      fill: style.fill,
      stroke: style.stroke,
    };
  });
  expect(drawn).toMatchObject({ width: px, height: px, viewBox: `0 0 ${artwork} ${artwork}`, hidden: 'true', stroke: 'none' });
  expect(drawn.fill).toMatch(/^rgba?\(/);
  expect(drawn.fill).not.toBe('rgba(0, 0, 0, 0)');
}

/**
 * WCAG contrast of an icon's ink against the nearest painted background, and
 * whether that background is dark. 3:1 is the bar for a graphic a control
 * depends on (WCAG 1.4.11).
 */
async function ink(icon: Locator): Promise<{ contrast: number; dark: boolean }> {
  return icon.evaluate((svg) => {
    const parse = (value: string) => {
      const parts = value.match(/^rgba?\(([^)]+)\)$/)?.[1].split(',').map((part) => Number(part.trim()));
      if (!parts || parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`Unreadable colour: ${value}`);
      return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
    };
    const over = (top: { r: number; g: number; b: number; a: number }, under: { r: number; g: number; b: number }) => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a),
    });
    const luminance = (colour: { r: number; g: number; b: number }) => {
      const channel = (value: number) => {
        const unit = value / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b);
    };
    const layers: { r: number; g: number; b: number; a: number }[] = [];
    for (let element = svg.parentElement; element; element = element.parentElement) {
      const background = parse(getComputedStyle(element).backgroundColor);
      if (background.a > 0) layers.push(background);
      if (background.a === 1) break;
    }
    let ground = { r: 255, g: 255, b: 255 };
    for (const layer of layers.reverse()) ground = over(layer, ground);
    const mark = over(parse(getComputedStyle(svg).fill), ground);
    const [light, dim] = [luminance(mark), luminance(ground)].sort((a, b) => b - a);
    // The page says which register it is in: a filled button is the other way round.
    return { contrast: (light + 0.05) / (dim + 0.05), dark: luminance(parse(getComputedStyle(document.body).backgroundColor)) < 0.2 };
  });
}

/** Reads the icon in both registers; `shoot` captures the control in each. */
async function expectInkInBothRegisters(page: Page, icon: Locator, shoot?: (scheme: Scheme) => Promise<void>): Promise<void> {
  try {
    for (const scheme of SCHEMES) {
      await page.emulateMedia({ colorScheme: scheme });
      // Colours ease between registers; read them once they have settled.
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
      const read = await ink(icon);
      expect(read.dark, `${scheme} register`).toBe(scheme === 'dark');
      expect(read.contrast, `icon contrast in the ${scheme} register`).toBeGreaterThanOrEqual(3);
      if (shoot) await shoot(scheme);
    }
  } finally {
    await page.emulateMedia({ colorScheme: 'light' });
  }
}

/** The icon sits whole inside its control, centred on the control's height. */
async function expectInside(icon: Locator, control: Locator): Promise<void> {
  const [mark, box] = [await icon.boundingBox(), await control.boundingBox()];
  expect(mark).not.toBeNull();
  expect(box).not.toBeNull();
  expect(mark!.x).toBeGreaterThanOrEqual(box!.x);
  expect(mark!.x + mark!.width).toBeLessThanOrEqual(box!.x + box!.width + 0.5);
  expect(mark!.y).toBeGreaterThanOrEqual(box!.y);
  expect(mark!.y + mark!.height).toBeLessThanOrEqual(box!.y + box!.height + 0.5);
}

/** Where a related tag's icon sits against the first line of its name. */
async function relatedLine(link: Locator) {
  return link.evaluate((anchor) => {
    const icon = anchor.querySelector('svg.icon')!.getBoundingClientRect();
    const name = anchor.querySelector('span:not(.sr-only):not([aria-hidden])')!.getClientRects()[0];
    return {
      offset: (icon.top + icon.height / 2) - (name.top + name.height / 2),
      gap: name.left - icon.right,
      height: anchor.getBoundingClientRect().height,
      text: anchor.textContent ?? '',
    };
  });
}

/** Opens the first post's reaction picker: the toolbar's, or More on a compact shell. */
async function openReactions(page: Page): Promise<Locator> {
  const post = page.locator('article[data-post]').first();
  await post.hover({ position: { x: 80, y: 80 } });
  const toolbar = post.locator('[data-post-toolbar]');
  const picker = toolbar.locator('.reaction-add > summary');
  if (await picker.isVisible()) {
    await picker.click();
    return toolbar.locator('.reaction-menu');
  }
  await toolbar.locator('[data-post-menu] > summary').click();
  return toolbar.locator('.post-menu-reactions');
}

test('the single New topic trigger draws Comment Add when Messages is off', async ({ page }, info) => {
  await signIn(page, data.member);
  const restoreMessages = disableMessages();
  try {
    for (const size of SIZES) {
      iconSize(data.member, size);
      await open(page, '/c/general', size);
      const trigger = page.locator('[data-create-trigger]:visible');
      await expect(trigger).toHaveCount(1);
      await expect(trigger).toHaveAccessibleName('New topic');
      await expect(page.locator('[data-create-menu]')).toHaveCount(0);
      await expect(trigger.locator('svg.icon')).toHaveCount(1);
      const icon = trigger.locator('svg.icon-new-topic');
      // The marks of a phone's header stand without a frame, so they are 20px at either size (ADR 0077).
      // On a computer New's mark is 2px larger than the member's setting (--icon-emphasis).
      await expectDrawn(icon, info.project.name === 'mobile' ? 20 : ARTWORK[size] + 2, ARTWORK[size]);
      await expectInside(icon, trigger);
      await expectInkInBothRegisters(page, icon, async (scheme) => {
        if (size === 'standard' || scheme === 'light') await capture(trigger, info, `new-topic-trigger-${size}-${scheme}`);
      });
    }
  } finally {
    restoreMessages();
  }

  // With Messages on, the New menu keeps Add (ADR 0060 §3).
  await page.goto('/c/general');
  const menu = page.locator('[data-create-menu]:visible > summary');
  await expect(menu).toHaveAccessibleName('New topic or message');
  await expect(menu.locator('svg.icon-plus')).toHaveCount(1);
  await expect(menu.locator('svg.icon-new-topic')).toHaveCount(0);
});

test('the search page draws its state marks at 30px from 28px artwork', async ({ page }, info) => {
  await signIn(page, data.member);
  for (const size of SIZES) {
    iconSize(data.member, size);
    // One artwork size, so the mark is the same at either icon size.
    await open(page, '/search', size);
    const initial = page.locator('.search-initial-state');
    await expectDrawn(initial.locator('svg.icon-search-empty.search-state-icon'), 30, 28);
    await expect(initial.locator('svg.icon-search')).toHaveCount(0);
    if (size === 'standard') await capture(initial, info, 'search-initial-standard-light');

    await open(page, '/search?q=zzzzqqqqxx', size);
    const empty = page.locator('.search-empty-state');
    const mark = empty.locator('svg.icon-search-empty.search-state-icon');
    await expectDrawn(mark, 30, 28);
    await expect(empty.locator('svg.icon-search')).toHaveCount(0);
    await expectInkInBothRegisters(page, mark, async (scheme) => {
      if (size === 'standard') await capture(empty, info, `search-empty-standard-${scheme}`);
    });
  }
});

test('Agree draws 20px artwork at 18px, like the reactions beside it', async ({ page }, info) => {
  await signIn(page, data.member);
  for (const size of SIZES) {
    iconSize(data.member, size);
    await open(page, data.topic, size);
    const menu = await openReactions(page);
    await expect(menu).toBeVisible();
    const marks = menu.locator('.reaction-mark svg.icon');
    await expect(marks).toHaveCount(9);
    for (let index = 0; index < 9; index++) {
      await expectDrawn(marks.nth(index), 18, 20);
    }
    // Owner decision 6 renamed Seconded to Agree; its artwork is still `seconded`.
    const seconded = menu.getByRole('button', { name: 'Agree', exact: true });
    await expect(seconded.locator('svg.icon-seconded')).toHaveCount(1);
    await expect(seconded.locator('svg.icon-check')).toHaveCount(0);
    await expectInkInBothRegisters(page, seconded.locator('svg.icon-seconded'), async (scheme) => {
      if (size === 'standard') await capture(menu, info, `reactions-standard-${scheme}`);
    });
  }
});

test('remove chips draw Dismiss, keep their names and hold no typed cross', async ({ page }, info) => {
  await signIn(page, data.member);
  for (const size of SIZES) {
    iconSize(data.member, size);

    await open(page, '/search?tags=accessibility,keyboards', size);
    const row = page.locator('.search-form .chip-row');
    const searchChip = row.locator('a.chip').first();
    await expect(row.locator('a.chip')).toHaveCount(2);
    await expect(searchChip).toHaveAccessibleName('Remove Accessibility');
    await expect(searchChip).toHaveText('Accessibility');
    const searchIcon = searchChip.locator('svg.icon-x');
    await expectDrawn(searchIcon, info.project.name === 'mobile' ? CHIP_MARK : SEARCH_CHIP_MARK, ARTWORK[size]);
    await expectInside(searchIcon, searchChip);
    await expectInkInBothRegisters(page, searchIcon, async (scheme) => {
      if (size === 'standard' || scheme === 'light') await capture(row, info, `search-chips-${size}-${scheme}`);
    });

    // The composer builds its chips in the browser, with actionIcon().
    await open(page, '/compose?board=general&tags=accessibility,keyboards', size);
    const chips = page.locator('.composer-tag-chips');
    const composerChip = chips.getByRole('button', { name: 'Remove Accessibility', exact: true });
    await expect(composerChip).toBeVisible();
    await expect(composerChip).toHaveText('Accessibility');
    const composerIcon = composerChip.locator('svg.icon-x');
    await expectDrawn(composerIcon, info.project.name === 'mobile' ? CHIP_MARK : COMPOSER_CHIP_MARK, ARTWORK[size]);
    await expectInside(composerIcon, composerChip);
    await expectInkInBothRegisters(page, composerIcon, async (scheme) => {
      // On a computer the chips stand among the tags to choose from, so the list draws no box of its own.
      if (size === 'standard' || scheme === 'light') await capture(chips.locator('xpath=..'), info, `composer-chips-${size}-${scheme}`);
    });
  }
});

test('a related tag draws Add on its name\'s line and keeps its name', async ({ page }, info) => {
  await signIn(page, data.member);
  for (const size of SIZES) {
    iconSize(data.member, size);
    await open(page, '/tags/accessibility', size);
    await openSubjects(page);
    const related = page.getByRole('navigation', { name: 'Related tags' });
    const link = related.locator('a[data-related-tag="keyboards"]');
    await expect(link).toHaveAccessibleName(/^Add Keyboards \d+ topics?$/);
    await expect(link.locator('svg.icon')).toHaveCount(1);
    const icon = link.locator('svg.icon-plus');
    await expectDrawn(icon, ARTWORK[size], ARTWORK[size]);

    const line = await relatedLine(link);
    expect(line.text).not.toContain('+');
    // Centred on the name at either icon size, and under the subjects' colours
    // above it in the same menu: the menu's gap is 8px beside a 10px dot.
    expect(Math.abs(line.offset), `icon offset from the name's line: ${line.offset}`).toBeLessThanOrEqual(1);
    expect(line.gap).toBeCloseTo(8 - (ARTWORK[size] - 10) / 2, 0);
    expect(line.height).toBeGreaterThanOrEqual(44);

    await expectInkInBothRegisters(page, icon, async (scheme) => {
      if (size === 'standard' || scheme === 'light') await capture(related, info, `related-tags-${size}-${scheme}`);
    });
  }
});

/** One Members console disclosure: Add while closed, Subtract while open. */
async function expectDisclosureGlyph(page: Page, info: TestInfo, details: Locator, name: string, size: Size, slug: string): Promise<void> {
  const summary = details.locator('summary');
  const add = summary.locator('svg.icon-plus');
  const subtract = summary.locator('svg.icon-minus');
  const glyphAtRowEnd = async (icon: Locator) => {
    const edges = await summary.evaluate((element, shown) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const mark = element.querySelector(shown)!.getBoundingClientRect();
      return { end: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth), mark: mark.right };
    }, (await icon.getAttribute('class'))!.includes('icon-minus') ? 'svg.icon-minus' : 'svg.icon-plus');
    expect(Math.abs(edges.end - edges.mark)).toBeLessThanOrEqual(1);
  };

  await expect(details).not.toHaveAttribute('open', '');
  await expect(summary).toHaveText(name);
  await expect(summary).toHaveAccessibleName(name);
  await expect(subtract).toBeHidden();
  await expectDrawn(add, ARTWORK[size], ARTWORK[size]);
  await glyphAtRowEnd(add);
  if (size === 'standard') await capture(summary, info, `${slug}-closed-standard-light`);

  // The keyboard opens it like any native disclosure, and the glyph flips.
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(summary).toHaveAccessibleName(name);
  await expect(add).toBeHidden();
  await expectDrawn(subtract, ARTWORK[size], ARTWORK[size]);
  await glyphAtRowEnd(subtract);
  await expectInkInBothRegisters(page, subtract, async (scheme) => {
    if (size === 'standard' || scheme === 'light') await capture(summary, info, `${slug}-open-${size}-${scheme}`);
  });

  await page.keyboard.press('Enter');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(add).toBeVisible();
  await expect(subtract).toBeHidden();
}

async function openMemberRecord(page: Page): Promise<void> {
  await page.goto('/admin/users?q=finduilas');
  await page.locator('a.member-directory-member-link', { hasText: 'finduilas' }).first().click();
  await page.waitForURL(/\/admin\/users\/\d+$/);
}

test('the Members console disclosures draw Add closed and Subtract open', async ({ page }, info) => {
  test.setTimeout(120_000);
  await signIn(page, 'admin');
  for (const size of SIZES) {
    iconSize('admin', size);
    await open(page, '/admin/users', size);
    await expectDisclosureGlyph(page, info, page.locator('details.member-directory-advanced-filters'), 'More filters', size, 'more-filters');
    await expectNoDocumentOverflow(page);

    await openMemberRecord(page);
    await expect(page.locator('html')).toHaveAttribute('data-icon-size', size);
    await expectDisclosureGlyph(page, info, page.locator('details.member-record-restrict'), 'Suspend or ban', size, 'suspend-or-ban');
    await expectNoDocumentOverflow(page);
  }
});

test('the Members console disclosures flip with JavaScript off', async ({ browser, baseURL }, info) => {
  iconSize('admin', 'standard');
  const context = await browser.newContext({
    baseURL: baseURL!,
    javaScriptEnabled: false,
    viewport: info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  try {
    await signIn(page, 'admin');
    const flips = async (details: Locator, name: string, slug: string) => {
      const summary = details.locator('summary');
      await expect(summary).toHaveAccessibleName(name);
      await expectDrawn(summary.locator('svg.icon-plus'), 16, 16);
      await expect(summary.locator('svg.icon-minus')).toBeHidden();
      await summary.click();
      await expect(details).toHaveAttribute('open', '');
      await expect(summary.locator('svg.icon-plus')).toBeHidden();
      await expectDrawn(summary.locator('svg.icon-minus'), 16, 16);
      await capture(summary, info, `${slug}-open-no-js`);
    };
    await page.goto('/admin/users');
    await flips(page.locator('details.member-directory-advanced-filters'), 'More filters', 'more-filters');
    await openMemberRecord(page);
    await flips(page.locator('details.member-record-restrict'), 'Suspend or ban', 'suspend-or-ban');
  } finally {
    await context.close();
  }
});

test('a long tag name at 320px keeps its icon whole and the page inside the screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'One narrow layout; the phone project carries it.');
  await page.setViewportSize({ width: 320, height: 720 });
  await signIn(page, data.member);
  iconSize(data.member, 'standard');
  const remove = 'Remove ' + data.long.name;

  // The name wraps inside the chip; Dismiss keeps its size beside it.
  await open(page, `/search?tags=${data.long.slug}`, 'standard');
  const searchChip = page.locator('.search-form .chip-row a.chip');
  await expect(searchChip).toHaveCount(1);
  await expect(searchChip).toHaveAccessibleName(remove);
  await expectDrawn(searchChip.locator('svg.icon-x'), CHIP_MARK, 16);
  await expectInside(searchChip.locator('svg.icon-x'), searchChip);
  await expectNoDocumentOverflow(page);
  await capture(page.locator('.search-form .chip-row'), info, 'long-name-320-search-chip');

  await open(page, `/compose?board=general&tags=${data.long.slug}`, 'standard');
  const composerChip = page.locator('.composer-tag-chips').getByRole('button', { name: remove, exact: true });
  await expect(composerChip).toBeVisible();
  await expectDrawn(composerChip.locator('svg.icon-x'), CHIP_MARK, 16);
  await expectInside(composerChip.locator('svg.icon-x'), composerChip);
  // The name stays inside the chip instead of running past its edge.
  expect(await composerChip.evaluate((chip) => chip.scrollWidth - chip.clientWidth)).toBeLessThanOrEqual(1);
  await expectNoDocumentOverflow(page);
  await capture(page.locator('.composer-tag-chips'), info, 'long-name-320-composer-chip');

  // Add leads the first line of a name that wraps.
  await open(page, `/tags/${data.related.slug}`, 'standard');
  await openSubjects(page);
  const related = page.getByRole('navigation', { name: 'Related tags' });
  const link = related.locator(`a[data-related-tag="${data.long.slug}"]`);
  await expect(link).toHaveAccessibleName(new RegExp(`^Add ${data.long.name} \\d+ topics?$`));
  await expectDrawn(link.locator('svg.icon-plus'), 16, 16);
  await expectInside(link.locator('svg.icon-plus'), link);
  const line = await relatedLine(link);
  expect(Math.abs(line.offset), `icon offset from the name's first line: ${line.offset}`).toBeLessThanOrEqual(1);
  expect(line.gap).toBeCloseTo(5, 0);
  await expectNoDocumentOverflow(page);
  await capture(related, info, 'long-name-320-related-tag');
});

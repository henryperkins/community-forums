import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openSubjects } from './phone-layout-helpers';

const root = path.resolve(__dirname, '../..');
const browserEngine = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? `docs/evidence/tag-taxonomy-r4/${browserEngine}`);
const topic = 'Mobile layout looks great';
const intersection = '/discussions?tags=accessibility,keyboards';
const wcagRules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

test.use({ browserName: browserEngine });

function runFixture(...args: string[]): void {
  execFileSync('php', ['tests/browser/tag-taxonomy-fixture.php', ...args], {
    cwd: root,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

test.beforeAll(() => {
  runFixture('setup');
  fs.mkdirSync(evidence, { recursive: true });
});

test.afterAll(() => {
  runFixture('cleanup');
});

async function expectFits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth), page.url()).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function capture(page: Page, name: string): Promise<void> {
  await expectFits(page);
  await page.screenshot({ path: path.join(evidence, `${name}.png`), animations: 'disabled' });
}

async function captureTonePalette(page: Page, name: string): Promise<void> {
  const samples = page.locator('.tag-catalogue-list [data-directory-tag^="tone-"]');
  await expect(samples).toHaveCount(8);
  // Hover checks scroll to the last sample. Center the palette so both ends appear in the screenshot.
  await samples.nth(3).evaluate(link => link.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.mouse.move(0, 0);
  await expect(samples.first()).toBeInViewport({ ratio: 1 });
  await expect(samples.last()).toBeInViewport({ ratio: 1 });
  await capture(page, name);
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function expectMinTarget(page: Page, selector: string, height = 44): Promise<void> {
  const loc = page.locator(selector);
  const count = await loc.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await loc.nth(i).boundingBox();
    expect(box, `${selector}[${i}] bounding box`).not.toBeNull();
    expect(box!.height, `${selector}[${i}] height`).toBeGreaterThanOrEqual(height);
    expect(box!.width, `${selector}[${i}] width`).toBeGreaterThanOrEqual(44);
  }
}

/** Measure painted WCAG 2.x contrast ratios in-browser from getComputedStyle(). */
async function measurePrimaryContrast(page: Page): Promise<{
  pills: Array<{ slug: string; textRatio: number; borderRatio: number; hoverTextRatio: number }>;
  rail: Array<{ slug: string; active: boolean; dotRatio: number }>;
}> {
  // Helper runs in page context to parse rgb/rgba and blend alpha onto opaque ancestor backgrounds.
  const pillData = await page.evaluate(() => {
    const parseRgb = (css: string): [number, number, number, number] => {
      const m = css.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/);
      if (!m) return [0, 0, 0, 0];
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };
    const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => {
      const a = fg[3];
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)];
    };
    const effectiveBg = (el: Element | null): [number, number, number] => {
      const stack: Array<[number, number, number, number]> = [];
      let cur: Element | null = el;
      while (cur) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) stack.push(bg);
        if (bg[3] >= 1) break;
        cur = cur.parentElement;
      }
      let out: [number, number, number] = [255, 255, 255];
      for (let i = stack.length - 1; i >= 0; i--) out = blend(stack[i], out);
      return out;
    };
    const lum = ([r, g, b]: [number, number, number]): number => {
      const ch = [r, g, b].map(v => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const l1 = lum(a), l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const pills = Array.from(document.querySelectorAll('.tag-catalogue-list a[data-tag-kind="primary"]')).map(a => {
      const strong = a.querySelector('.tag-card-copy > strong')!;
      const st = getComputedStyle(strong);
      const pillBg = effectiveBg(strong);
      const parentBg = effectiveBg(strong.parentElement);
      const fg = blend(parseRgb(st.color), pillBg);
      const border = blend(parseRgb(st.borderTopColor), parentBg);
      return {
        slug: a.getAttribute('data-directory-tag') ?? '',
        textRatio: Number(ratio(fg, pillBg).toFixed(2)),
        borderRatio: Number(ratio(border, parentBg).toFixed(2)),
      };
    });

    const rail = Array.from(document.querySelectorAll('[data-primary-tags] a[data-primary-tag]')).map(a => {
      const dot = a.querySelector('.primary-tag-dot')!;
      const st = getComputedStyle(dot);
      const rowBg = effectiveBg(a);
      const dotBg = blend(parseRgb(st.backgroundColor), rowBg);
      const dotBorder = blend(parseRgb(st.borderTopColor), rowBg);
      return {
        slug: a.getAttribute('data-primary-tag') ?? '',
        active: a.classList.contains('is-active'),
        // Either the saturated ink core or the high-contrast fill ring must clear 3:1 against the painted surface.
        dotRatio: Number(Math.max(ratio(dotBg, rowBg), ratio(dotBorder, rowBg)).toFixed(2)),
      };
    });

    return { pills, rail };
  });

  // Also hover each pill to verify hover-state text contrast never drops below 4.5:1.
  const pillsWithHover = [];
  for (const item of pillData.pills) {
    const link = page.locator(`.tag-catalogue-list a[data-directory-tag="${item.slug}"]`);
    await link.hover();
    const hoverTextRatio = await link.evaluate(a => {
      const parseRgb = (css: string): [number, number, number, number] => {
        const m = css.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/);
        if (!m) return [0, 0, 0, 0];
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      };
      const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => {
        const al = fg[3];
        return [fg[0] * al + bg[0] * (1 - al), fg[1] * al + bg[1] * (1 - al), fg[2] * al + bg[2] * (1 - al)];
      };
      const effectiveBg = (el: Element | null): [number, number, number] => {
        const stack: Array<[number, number, number, number]> = [];
        let cur: Element | null = el;
        while (cur) {
          const bg = parseRgb(getComputedStyle(cur).backgroundColor);
          if (bg[3] > 0) stack.push(bg);
          if (bg[3] >= 1) break;
          cur = cur.parentElement;
        }
        let out: [number, number, number] = [255, 255, 255];
        for (let i = stack.length - 1; i >= 0; i--) out = blend(stack[i], out);
        return out;
      };
      const lum = ([r, g, b]: [number, number, number]): number => {
        const ch = [r, g, b].map(v => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
      };
      const strong = a.querySelector('.tag-card-copy > strong')!;
      const bg = effectiveBg(strong);
      const fg = blend(parseRgb(getComputedStyle(strong).color), bg);
      const l1 = lum(fg), l2 = lum(bg);
      return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
    });
    pillsWithHover.push({ ...item, hoverTextRatio });
  }

  return { pills: pillsWithHover, rail: pillData.rail };
}

for (const cfg of [
  { label: 'guest-320-nojs-dark', width: 320, js: false, scheme: 'dark' as const },
  { label: 'guest-390-js-light', width: 390, js: true, scheme: 'light' as const },
]) {
  test.describe(`Guest mobile Primary rail journey (${cfg.label})`, () => {
    test.use({ javaScriptEnabled: cfg.js, viewport: { width: cfg.width, height: 844 }, colorScheme: cfg.scheme });

    test('browses from the Primary rail to a matching topic and returns to Boards', async ({ page }) => {
      await page.goto('/');
      await expectFits(page);
      if (cfg.js) {
        await page.getByLabel('Open board rail', { exact: true }).filter({ visible: true }).click();
        const drawer = page.locator('[data-sidebar]');
        await drawer.evaluate(async rail => {
          await Promise.all(rail.getAnimations().map(animation => animation.finished));
        });
        await expect.poll(() => drawer.evaluate(rail => {
          const bounds = rail.getBoundingClientRect();
          return Math.abs(bounds.left) <= 1 && bounds.right <= window.innerWidth;
        })).toBe(true);
      }
      const primaryRail = page.locator('[data-primary-tags]');
      await expect(primaryRail).toBeVisible();
      const railLinks = primaryRail.locator('a[data-primary-tag]');
      await expect(railLinks).toHaveCount(3);
      await expect(railLinks.nth(0)).toHaveAttribute('href', '/tags/accessibility');
      await expect(railLinks.nth(1)).toHaveAttribute('href', '/tags/keyboards');
      await expectMinTarget(page, '[data-primary-tags] a[data-primary-tag]');
      await railLinks.first().scrollIntoViewIfNeeded();
      await expect(railLinks.first()).toBeInViewport({ ratio: 1 });
      await capture(page, `${cfg.label}-rail`);

      await railLinks.nth(0).click();
      await expect(page).toHaveURL(/\/tags\/accessibility$/);
      await expectFits(page);
      await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveCount(1);
      await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveAttribute('href', '/tags/accessibility');

      await openSubjects(page);
      const related = page.getByRole('navigation', { name: 'Related tags' }).getByRole('link', { name: /Keyboards/ });
      await expect(related).toHaveAttribute('href', intersection);
      await related.click();
      await expect(page).toHaveURL(new RegExp('/discussions\\?tags=accessibility,keyboards$'));
      await expectFits(page);
      // Two subjects at once are Discussions, which the header names (ADR 0078).
      await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveCount(0);
      await expect(page.locator('[data-primary-route="discussions"]')).toHaveAttribute('aria-current', 'page');

      const rowLink = page.locator('.discussion-title', { hasText: topic });
      await expect(rowLink).toBeVisible();
      // Every row here has both subjects, so it prints the topic's others (ADRs 0077, 0078).
      await expect(page.locator('.discussion-row', { has: rowLink }).locator('.discussion-tag')).toHaveText(['Ergonomics', 'Switches']);
      await rowLink.click();
      await expect(page).toHaveURL(/\/t\/\d+-/);
      await expectFits(page);
      // Topic header orders Primary tags first (by position), then Secondary alphabetically.
      await expect(page.locator('.thread-study-tags:visible a')).toHaveText(['Accessibility', 'Keyboards', 'Ergonomics', 'Switches']);
      await expect(page.locator('.thread-study-tags:visible a').nth(0)).toHaveAttribute('data-tag-kind', 'primary');
      await expect(page.locator('.thread-study-tags:visible a').nth(2)).toHaveAttribute('data-tag-kind', 'secondary');
      await capture(page, `${cfg.label}-topic`);

      await page.getByRole('link', { name: 'Back to Discussions' }).click();
      await expect(page).toHaveURL(/\/discussions\?tags=accessibility,keyboards#discussion-/);
      await expectFits(page);

      // A phone's side menu leaves Boards to the header above it (ADR 0077).
      await page.locator('[data-primary-route="boards"]').click();
      await expect(page).toHaveURL(/\/\?pane=boards$/);
      await expectFits(page);
    });
  });
}

test.describe('Admin curation and 320 px Large-text dark hierarchy (JavaScript off)', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });

  test('curates kind/tone/order with 422 recovery and renders 80-char Primary label cleanly', async ({ page }) => {
    await login(page, 'admin@retro.test');
    await page.goto('/admin/tags?sort=primary');
    await expectFits(page);
    await expect(page.locator('.content-tag-sort-control.is-active')).toHaveText('Primary / Order');

    // Primary tags appear before Secondary tags in Primary / Order sort.
    const slugs = await page.locator('input.content-tag-slug').evaluateAll(els => els.map(e => (e as HTMLInputElement).value));
    expect(slugs.slice(0, 3)).toEqual(['accessibility', 'keyboards', 'long-navigation-subject']);

    // Create a new Primary tag with position "0" (valid).
    const createForm = page.locator('.content-tag-create form');
    await createForm.locator('[name="name"]').fill('Curation Zero');
    await createForm.locator('[name="slug"]').fill('curation-zero-tag');
    await createForm.locator('[name="kind"]').selectOption('primary');
    await createForm.locator('[name="tone"]').selectOption('emerald');
    await createForm.locator('[name="position"]').fill('0');
    await createForm.getByRole('button', { name: 'Add tag' }).click();
    await expect(page.getByRole('status')).toContainText('Tag created');

    await page.goto('/admin/tags?sort=primary');
    const firstRow = page.locator('.content-tag-row').first();
    await expect(firstRow.locator('input.content-tag-slug')).toHaveValue('curation-zero-tag');
    await expect(firstRow.locator('input.content-tag-position')).toHaveValue('0');

    // Blank Display order returns 422 preserving blank input and marking aria-invalid.
    await firstRow.locator('input.content-tag-position').fill('');
    const rejected = page.waitForResponse(r => r.request().method() === 'POST' && /\/admin\/tags\/\d+$/.test(new URL(r.url()).pathname));
    await firstRow.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await rejected).status()).toBe(422);
    const invalidOrder = firstRow.locator('input.content-tag-position');
    await expect(invalidOrder).toHaveValue('');
    await expect(invalidOrder).toHaveAttribute('aria-invalid', 'true');
    await invalidOrder.evaluate(field => field.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(invalidOrder).toBeInViewport({ ratio: 1 });
    await expect(firstRow.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await capture(page, 'admin-curation-422-320');

    // Restore valid order and disable temporary tag so other tests stay deterministic.
    await firstRow.locator('input.content-tag-position').fill('99');
    await firstRow.locator('input[name="enabled"]').uncheck();
    await firstRow.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Tag updated');

    // Switch to dark + Large text and verify 80-char Primary label across catalogue, board, and topic at 320 px.
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=dark]').check({ force: true });
    await page.locator('[name=font_size]').selectOption('large');
    await page.getByRole('button', { name: 'Save appearance' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    for (const url of ['/tags', '/discussions', '/c/general']) {
      await page.goto(url);
      await expectFits(page);
    }
    await page.goto('/tags');
    await expect(page.locator('#tag-catalogue-primary')).toHaveText('Primary tags');
    await expect(page.locator('#tag-catalogue-secondary')).toHaveText('Secondary tags');
    await expectMinTarget(page, '[data-primary-tags] a, [data-directory-tag]');
    const longCard = page.locator('[data-directory-tag="long-navigation-subject"]');
    await longCard.scrollIntoViewIfNeeded();
    await expect(longCard).toBeInViewport({ ratio: 1 });
    await capture(page, 'catalogue-dark-large-320');

    await page.goto('/c/general');
    // The whole row opens the topic, so a link in its second line keeps the 24px floor (ADR 0077).
    await expectMinTarget(page, '.board-topic-tags a:visible', 24);
    const longSubject = page.locator('.board-topic-tags a[href="/tags/long-navigation-subject"]');
    await expect(longSubject).toHaveAttribute('data-tag-kind', 'primary');
    await expect(longSubject).toHaveText('Navigation'.repeat(8));
    await longSubject.scrollIntoViewIfNeeded();
    const label = await longSubject.evaluate(link => {
      const text = document.createRange();
      text.selectNodeContents(link.lastChild!);
      const lines = Array.from(text.getClientRects());
      const bounds = link.getBoundingClientRect();
      return { lines: lines.length, fits: lines.every(line => line.left >= bounds.left - 1 && line.right <= bounds.right + 1) };
    });
    expect(label.lines).toBeGreaterThan(1);
    expect(label.fits).toBe(true);
    await page.mouse.move(0, 0);
    await expect.poll(() => longSubject.evaluate(link => link.matches(':hover'))).toBe(false);
    await capture(page, 'board-dark-large-320');

    // Reset admin appearance to system/medium.
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=system]').check({ force: true });
    await page.locator('[name=font_size]').selectOption('medium');
    await page.getByRole('button', { name: 'Save appearance' }).click();
  });
});

test('followed Primary deduplicates in the rail and keeps at most one active link', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, 'tagreader@retro.test');

  await page.goto('/tags/accessibility');
  const unfollow = page.getByRole('button', { name: 'Unfollow tag' });
  if (await unfollow.count()) await unfollow.click();
  await page.getByRole('button', { name: 'Follow tag' }).click();
  await expect(unfollow).toBeVisible();

  await expect(page.locator('.followed-tags')).toHaveCount(0);
  await expect(page.locator('[data-tag-follow-help]').filter({ hasText: 'Followed tags' })).toHaveCount(0);
  await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveCount(1);
  await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveAttribute('href', '/tags/accessibility');
  await capture(page, 'member-primary-followed-1440');

  await page.goto('/discussions?tag=accessibility');
  await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveCount(1);
  await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveAttribute('href', '/tags/accessibility');

  await page.goto(intersection);
  await expect(page.locator('#sidebar-nav a[aria-current="page"]')).toHaveCount(0);
  await expect(page.locator('[data-primary-route="discussions"]')).toHaveAttribute('aria-current', 'page');

  // Keyboard focus check on Primary rail link.
  const firstPrimary = page.locator('[data-primary-tags] a[data-primary-tag]').first();
  await firstPrimary.focus();
  await expect(firstPrimary).toBeFocused();

  const { violations } = await new AxeBuilder({ page }).withTags(wcagRules).analyze();
  expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
});

test('rendered contrast clears 4.5:1 text and 3:1 dots/borders across modes, hover, active row, and active package themes', async ({ page }) => {
  runFixture('all-tones');
  try {
    await page.setViewportSize({ width: 1440, height: 900 });

    const assertThresholds = (result: Awaited<ReturnType<typeof measurePrimaryContrast>>, label: string) => {
      expect(result.pills.length, `${label} pill count`).toBeGreaterThanOrEqual(8);
      for (const p of result.pills) {
        expect(p.textRatio, `${label} ${p.slug} text`).toBeGreaterThanOrEqual(4.5);
        expect(p.hoverTextRatio, `${label} ${p.slug} hover text`).toBeGreaterThanOrEqual(4.5);
        expect(p.borderRatio, `${label} ${p.slug} border`).toBeGreaterThanOrEqual(3.0);
      }
      expect(result.rail.length, `${label} rail count`).toBeGreaterThanOrEqual(8);
      for (const r of result.rail) {
        expect(r.dotRatio, `${label} ${r.slug} (active=${r.active}) rail dot`).toBeGreaterThanOrEqual(3.0);
      }
    };

    // 1. Light mode (guest, system light).
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/tags');
    assertThresholds(await measurePrimaryContrast(page), 'light-catalogue');
    await captureTonePalette(page, 'all-tones-light-1440');

    // Active rail row in light mode.
    await page.goto('/tags/tone-blue');
    const lightActive = await measurePrimaryContrast(page);
    expect(lightActive.rail.some(r => r.slug === 'tone-blue' && r.active && r.dotRatio >= 3.0)).toBe(true);

    // 2. System dark mode (guest with data-theme="system" + prefers-color-scheme: dark).
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/tags');
    assertThresholds(await measurePrimaryContrast(page), 'system-dark-catalogue');
    await captureTonePalette(page, 'all-tones-system-dark-1440');
    await page.goto('/tags/tone-indigo');
    const sysDarkActive = await measurePrimaryContrast(page);
    expect(sysDarkActive.rail.some(r => r.slug === 'tone-indigo' && r.active && r.dotRatio >= 3.0)).toBe(true);

    // 3. Explicit dark mode (signed-in member with data-theme="dark").
    await page.emulateMedia({ colorScheme: 'light' });
    await login(page, 'alice@retro.test');
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=dark]').check({ force: true });
    await page.getByRole('button', { name: 'Save appearance' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.goto('/tags');
    assertThresholds(await measurePrimaryContrast(page), 'explicit-dark-catalogue');
    await page.goto('/tags/tone-amber');
    const expDarkActive = await measurePrimaryContrast(page);
    expect(expDarkActive.rail.some(r => r.slug === 'tone-amber' && r.active && r.dotRatio >= 3.0)).toBe(true);

    // 4. Active package themes (LKG light + Midnight dark).
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=light]').check({ force: true });
    await page.getByRole('button', { name: 'Save appearance' }).click();
    runFixture('activate-package', 'acme/theme-evidence-alt');
    await page.goto('/tags');
    await expect(page.locator('link[href^="/theme/"]')).toHaveCount(1);
    assertThresholds(await measurePrimaryContrast(page), 'package-lkg-light');
    await page.goto('/tags/tone-teal');
    const lkgActive = await measurePrimaryContrast(page);
    expect(lkgActive.rail.some(r => r.slug === 'tone-teal' && r.active && r.dotRatio >= 3.0)).toBe(true);

    runFixture('activate-package', 'acme/midnight-theme');
    await page.goto('/tags');
    await expect(page.locator('link[href^="/theme/"]')).toHaveCount(1);
    const midnightLight = await measurePrimaryContrast(page);
    for (const r of midnightLight.rail) {
      expect(r.dotRatio, `package-midnight-light ${r.slug} dot`).toBeGreaterThanOrEqual(3.0);
    }
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=dark]').check({ force: true });
    await page.getByRole('button', { name: 'Save appearance' }).click();
    await page.goto('/tags');
    await expect(page.locator('link[href^="/theme/"]')).toHaveCount(1);
    assertThresholds(await measurePrimaryContrast(page), 'package-midnight-dark');
    await page.goto('/tags/tone-rose');
    const midnightDarkActive = await measurePrimaryContrast(page);
    expect(midnightDarkActive.rail.some(r => r.slug === 'tone-rose' && r.active && r.dotRatio >= 3.0)).toBe(true);

    // Restore appearance.
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=system]').check({ force: true });
    await page.getByRole('button', { name: 'Save appearance' }).click();
  } finally {
    runFixture('deactivate-package');
    runFixture('clear-tones');
  }
});

test('forced colors retain visible Primary borders, swatch dot, and focus outlines', async ({ page, browserName }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tags/accessibility');

  const activeRail = page.locator('[data-primary-tags] a[aria-current="page"]');
  await page.keyboard.press('Tab');
  await activeRail.focus();
  if (browserName === 'chromium') {
    // WebKit's default Tab order skips ordinary links.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
  }
  await expect(activeRail).toBeFocused();

  const forced = await activeRail.evaluate(el => {
    const style = getComputedStyle(el);
    const dot = getComputedStyle(el.querySelector('.primary-tag-dot')!);
    return {
      active: matchMedia('(forced-colors: active)').matches,
      focusOutline: el.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
      dotBorder: dot.borderTopStyle === 'solid' && parseFloat(dot.borderTopWidth) >= 1,
    };
  });
  expect(forced).toEqual({ active: true, focusOutline: true, dotBorder: true });
  await capture(page, 'forced-colors-1440');

  // A row prints the subject as a word beside its square, so the square is what keeps an edge (ADR 0078).
  await page.goto('/discussions');
  const square = page.locator('.discussion-tag[data-tag-kind="primary"] .primary-tag-dot').first();
  expect(await square.evaluate(el => {
    const style = getComputedStyle(el);
    return style.borderTopStyle === 'solid' && parseFloat(style.borderTopWidth) >= 1;
  })).toBe(true);
});

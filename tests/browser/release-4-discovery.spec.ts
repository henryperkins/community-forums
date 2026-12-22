import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openSubjects } from './phone-layout-helpers';

const root = path.resolve(__dirname, '../..');
const engine = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/release-4-discovery/' + engine);
const boards = '/?pane=boards';
const subject = '/tags/accessibility';
const catalogue = '/tags#first-primary-tag';
const knownTopic = 'Mobile layout looks great';
const shortcuts = 'nav[aria-labelledby="discussion-subjects"]';
const label = 'Navigation'.repeat(8);

function fixture(...args: string[]) {
  execFileSync('php', ['tests/browser/tag-taxonomy-fixture.php', ...args], {
    cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

test.use({ browserName: engine, reducedMotion: 'reduce' });
test.beforeAll(() => { fixture('setup'); fs.mkdirSync(evidence, { recursive: true }); });
test.afterAll(() => fixture('cleanup'));

async function fits(page: Page) {
  await page.waitForLoadState('load');
  const layout = await page.evaluate(async () => {
    await document.fonts.ready;
    const width = document.documentElement.scrollWidth;
    const viewport = document.documentElement.clientWidth;
    const overflow = width > viewport ? Array.from(document.querySelectorAll('main *')).filter(el => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.right > viewport + 1;
    }).slice(0, 8).map(el => el.tagName + '.' + el.className) : [];
    return { width, overflow };
  });
  expect(layout.width, page.url() + ' ' + layout.overflow.join(', ')).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function capture(page: Page, name: string) {
  await fits(page);
  await page.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
}

async function targets(links: Locator, floor = 44) {
  expect(await links.count()).toBeGreaterThan(0);
  for (const link of await links.all()) {
    const bounds = await link.boundingBox();
    expect(bounds?.height, await link.textContent()).toBeGreaterThanOrEqual(floor);
    expect(bounds?.width).toBeGreaterThanOrEqual(floor);
  }
}

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.locator('[name=email]').fill(username + '@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

for (const [width, javaScriptEnabled, colorScheme] of [[320, false, 'dark'], [390, true, 'light']] as const) {
  test.describe('Signed out at ' + width + ' px', () => {
    test.use({ viewport: { width, height: 844 }, javaScriptEnabled, colorScheme });
    test('takes the main-pane link by keyboard and returns to the originating topic row and Boards', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('[data-directory-pane="boards"]')).toBeVisible();
      const rail = page.locator('[data-sidebar]');
      expect(await rail.evaluate(el => el.scrollTop)).toBe(0);
      const entry = page.getByRole('link', { name: 'Browse by subject', exact: true });
      await expect(entry).toBeInViewport({ ratio: 1 });
      await targets(entry);
      await capture(page, 'boards-' + width);
      await entry.press('Enter');
      await expect(page).toHaveURL(catalogue);
      const first = page.locator('#first-primary-tag');
      await expect(first).toBeFocused();
      await expect(first).toHaveAttribute('href', subject);
      await expect(first).toBeInViewport({ ratio: 1 });
      const heading = page.locator('#tag-catalogue-primary');
      await expect(heading).toBeInViewport({ ratio: 1 });
      expect(await heading.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
        await page.locator('.forum-bar').first().evaluate(el => el.getBoundingClientRect().bottom - 1),
      );
      await capture(page, 'catalogue-focus-' + width);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(subject);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accessibility');
      await expect(page.locator('h1 .primary-tag-dot')).toBeVisible();
      const row = page.locator('.discussion-title', { hasText: knownTopic });
      const origin = subject + '#' + await row.getAttribute('id');
      await row.press('Enter');
      // A phone's way back names the subject (ADR 0077).
      const back = page.getByRole('link', { name: 'Back to Accessibility', exact: true });
      await expect(back).toHaveAttribute('href', origin);
      await back.press('Enter');
      await expect(page).toHaveURL(origin);
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport({ ratio: 1 });
      await page.locator('.forum-bar').getByRole('link', { name: 'Boards', exact: true }).click();
      await expect(page).toHaveURL(boards);
      await expect(entry).toBeVisible();

      await page.goto('/discussions');
      await openSubjects(page);
      const nav = page.locator(shortcuts);
      await expect(nav.getByRole('list').getByRole('link')).toHaveText(['Accessibility', 'Keyboards', label, 'All tags']);
      await targets(nav.getByRole('link'));
      await expect(nav.getByRole('link', { name: 'All tags' })).toHaveAttribute('href', '/tags');
      await capture(page, 'discussions-' + width);
      // A phone's row names one subject beside its square, a link with the 24 px floor, so the row stays short (ADR 0077).
      const rowTags = page.locator('.discussion-tag:visible');
      await targets(rowTags, 24);
      const rowTag = rowTags.filter({ hasText: 'Accessibility' }).first();
      expect((await rowTag.boundingBox())!.height).toBeLessThan(44);
      await expect(rowTag.locator('.primary-tag-dot')).toBeVisible();
      await nav.getByRole('link', { name: 'Accessibility' }).click();
      await expect(page).toHaveURL(subject);
      await capture(page, 'subject-' + width);
      await expect(page.locator('.discussion-create')).toHaveAttribute('href', /tag=accessibility/);
      // The menu holds the same subjects on every list and marks the page's own (ADR 0077).
      await openSubjects(page);
      await expect(page.locator(shortcuts).getByRole('link', { name: 'Accessibility' })).toHaveAttribute('aria-current', 'page');
    });
  });
}

test('hands the list to columns and subject navigation to the rail above 860 px', async ({ page }) => {
  for (const width of [767, 768, 860, 861, 1440]) {
    const phone = width <= 860;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(boards);
    await expect(page.locator('.subject-entry')).toBeVisible({ visible: phone });
    await page.goto('/discussions');
    await fits(page);
    await expect(page.locator('.discussion-columns')).toBeVisible({ visible: !phone });
    const row = page.locator('.discussion-row').first();
    const place = async (selector: string) => (await row.locator(selector).boundingBox())!;
    const time = await place('.row-time [aria-hidden]');
    const count = await place('.row-count');
    // Middles, since the count carries a mark and the time does not (ADR 0072).
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    if (phone) {
      // The time ends the title's line, and the count closes the row below it (ADR 0077).
      const title = await place('.discussion-title');
      expect(time.x).toBeGreaterThanOrEqual(title.x + title.width - 1);
      expect(time.y).toBeLessThan(title.y + title.height);
      expect(count.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
      await openSubjects(page);
    } else {
      expect(Math.abs(middle(count) - middle(time))).toBeLessThan(2);
      const subjectBox = await place('.discussion-subject');
      expect(count.x).toBeGreaterThanOrEqual(subjectBox.x + subjectBox.width - 1);
      await expect(page.locator('[data-primary-tags] a').first()).toBeInViewport();
    }
    await expect(page.locator(shortcuts)).toBeVisible({ visible: phone });
    if (width === 1440) await capture(page, 'discussions-desktop');
  }
});

test('serves the same curated links with Discussions selected as guest home and Boards explicitly requested', async ({ page, browser, baseURL }) => {
  const homeFixture = (action: string) => execFileSync('php', ['tests/browser/public-home-fixture.php', action], {
    cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
  homeFixture('setup');
  const admin = await browser.newPage({ baseURL });
  try {
    await login(admin, 'admin');
    await admin.goto('/admin/settings');
    await expect(admin.getByLabel('Guest landing page')).toHaveValue('boards');
    await admin.getByLabel('Guest landing page').selectOption('discussions');
    await admin.getByRole('button', { name: 'Save public home' }).click();
    await expect(admin.getByRole('status')).toContainText('Public home updated.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page).toHaveURL('/discussions');
    await openSubjects(page);
    await expect(page.locator(shortcuts).getByRole('link', { name: 'Accessibility' })).toHaveAttribute('href', subject);
    await page.goto(boards);
    await expect(page.getByRole('link', { name: 'Browse by subject' })).toHaveAttribute('href', catalogue);
    homeFixture('tags-off');
    await page.reload();
    await expect(page.locator('.subject-entry')).toHaveCount(0);
    await page.goto('/');
    await expect(page).toHaveURL('/discussions');
    await expect(page.locator(shortcuts)).toHaveCount(0);
  } finally {
    await admin.close();
    homeFixture('restore');
  }
});

test('keeps the long label, focus and independent board links usable in compact, Large and forced colors', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await login(page, 'tagreader');
  await page.goto('/settings/appearance');
  await page.locator('[name=font_size]').selectOption('large');
  await page.locator('[name=density][value=compact]').check({ force: true });
  await page.locator('[name=theme][value=dark]').check({ force: true });
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await expect(page.getByRole('status')).toContainText('Your appearance settings were saved.');
  // Another subject's page, where the topic's row still names its first subject.
  await page.goto('/tags/switches');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  const long = page.locator('.discussion-tag:visible').getByText(label, { exact: true }).first();
  await long.scrollIntoViewIfNeeded();
  const wrapped = await long.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rect = el.closest('a')!.getBoundingClientRect();
    const lines = Array.from(range.getClientRects());
    return lines.length > 1 && lines.every(r => r.left >= rect.left - 1 && r.right <= rect.right + 1);
  });
  expect(wrapped).toBe(true);
  await capture(page, 'row-large-compact-320');
  await page.goto('/c/general');
  const boardTag = page.locator('.board-topic-tags a[href="/tags/long-navigation-subject"]');
  await targets(boardTag, 24);
  await boardTag.click();
  await expect(page).toHaveURL('/tags/long-navigation-subject');
  await expect(page.locator('h1')).toHaveText(label);
  await fits(page);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/discussions');
  const link = page.locator('.discussion-tag[data-tag-kind="primary"]').first();
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(link).toBeFocused();
  // A phone prints the subject as a word beside its square, so the square is what keeps an edge (ADR 0077).
  expect(await link.evaluate(el => {
    const focus = getComputedStyle(el);
    const dot = getComputedStyle(el.querySelector('.primary-tag-dot')!);
    return matchMedia('(forced-colors: active)').matches && el.matches(':focus-visible')
      && focus.outlineStyle !== 'none' && parseFloat(focus.outlineWidth) >= 2
      && dot.borderTopStyle === 'solid' && parseFloat(dot.borderTopWidth) >= 1;
  })).toBe(true);
  await capture(page, 'forced-colors-row-320');
  await link.press('Enter');
  await expect(page.locator('h1 .primary-tag-dot')).toBeVisible();
});

// Measure the painted surface under each element, including translucent ancestors.
async function paint(locator: Locator) {
  return locator.evaluate(el => {
    const rgba = (value: string) => {
      const match = value.match(/^rgba?\(([^)]+)\)$/);
      if (!match) throw new Error('Unresolved painted color ' + value);
      const channels = match[1].split(/[, /]+/).map(Number);
      return [channels[0], channels[1], channels[2], channels[3] ?? 1];
    };
    const blend = (front: number[], back: number[]) => front.slice(0, 3).map((v, i) => v * front[3] + back[i] * (1 - front[3]));
    const surface = (node: Element | null): number[] => {
      if (!node) return [255, 255, 255];
      const color = rgba(getComputedStyle(node).backgroundColor);
      return color[3] === 1 ? color : blend(color, surface(node.parentElement));
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const contrast = (a: number[], b: number[]) => {
      const x = luminance(a), y = luminance(b);
      return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    };
    const style = getComputedStyle(el);
    const inner = surface(el), outer = surface(el.parentElement);
    return {
      text: contrast(blend(rgba(style.color), inner), inner),
      edge: contrast(blend(rgba(style.borderTopColor), outer), outer),
      center: contrast(inner, outer),
      ink: style.color, fill: style.backgroundColor,
    };
  });
}

// A computer's row prints the subject as a pill in its own colours. A phone's row
// prints it as a word in the page's text beside a square in that colour (ADR 0077).
const COMPUTER = { width: 1024, height: 844 };
const PHONE = { width: 390, height: 844 };

test('keeps private subject colours and text contrast in an operator’s session-only package preview', async ({ page, browser, baseURL }) => {
  await page.setViewportSize(PHONE);
  await login(page, 'admin');
  await page.goto('/admin/themes');
  const row = page.locator('tr').filter({ has: page.locator('code', { hasText: /^acme\/theme-evidence$/ }) });
  await row.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'End preview' })).toBeVisible();
  const guest = await browser.newPage({ viewport: PHONE, baseURL });
  try {
    for (const os of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: os });
      await guest.emulateMedia({ colorScheme: os });
      await page.goto(subject);
      await guest.goto(subject);
      await expect(page.locator('link[href^="/theme/preview.css"]')).toHaveCount(1);
      await expect(guest.locator('link[href^="/theme/"]')).toHaveCount(0);
      for (const viewport of [PHONE, COMPUTER]) {
        await page.setViewportSize(viewport);
        await guest.setViewportSize(viewport);
        const heading = await paint(page.locator('h1 .primary-tag-dot'));
        expect(heading.fill).toBe((await paint(guest.locator('h1 .primary-tag-dot'))).fill);
        expect(heading.center).toBeGreaterThanOrEqual(3);
      }
      const selector = '.discussion-tag[href="/tags/accessibility"] .subject-pill';
      const preview = await paint(page.locator(selector).first());
      const publicPill = await paint(guest.locator(selector).first());
      expect([preview.ink, preview.fill]).toEqual([publicPill.ink, publicPill.fill]);
      expect(preview.text).toBeGreaterThanOrEqual(4.5);
      expect(preview.edge).toBeGreaterThanOrEqual(3);

      await page.setViewportSize(PHONE);
      await guest.setViewportSize(PHONE);
      await page.goto('/discussions');
      await guest.goto('/discussions');
      const word = '.discussion-tag[href="/tags/accessibility"]:visible';
      expect((await paint(page.locator(word).first())).text).toBeGreaterThanOrEqual(4.5);
      const square = await paint(page.locator(word + ' .primary-tag-dot').first());
      expect(square.fill).toBe((await paint(guest.locator(word + ' .primary-tag-dot').first())).fill);
      expect(square.center).toBeGreaterThanOrEqual(3);
    }
  } finally {
    await guest.close();
  }
});

test('measures the new text, pills and heading dots across native themes and operator branding over a package', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await login(page, 'tagreader');
  const results = [];
  for (const [mode, os, branded] of [
    ['light', 'dark', false], ['dark', 'light', false], ['system', 'dark', false],
    ['light', 'dark', true], ['dark', 'light', true],
  ] as const) {
    if (branded && mode === 'light') {
      fixture('activate-package', 'acme/theme-evidence-alt');
      fixture('discovery-brand');
    }
    await page.emulateMedia({ colorScheme: os });
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=' + mode + ']').check({ force: true });
    await page.locator('[name=font_size]').selectOption('medium');
    await page.locator('[name=density][value=comfortable]').check({ force: true });
    await page.getByRole('button', { name: 'Save appearance' }).click();
    await expect(page.getByRole('status')).toContainText('Your appearance settings were saved.');
    await page.goto('/discussions');
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await openSubjects(page);
    const shortcut = page.locator(shortcuts).getByRole('link', { name: 'Accessibility' });
    if (branded) {
      await expect(page.locator('link[href^="/theme/"]')).toHaveCount(1);
      // The menu's subjects read like its other lines; the page's own section carries the operator's colour.
      await expect(page.locator('.forum-bar-surface[aria-current="page"]')).toHaveCSS('color', mode === 'light' ? 'rgb(21, 76, 121)' : 'rgb(157, 220, 255)');
    }
    const shortcutPaint = await paint(shortcut);
    const shortcutDot = await paint(shortcut.locator('.primary-tag-dot'));
    // The phone's row: the subject's word and square, the title, the count and the time.
    const word = page.locator('.discussion-tag[href="/tags/accessibility"]:visible').first();
    const wordPaint = await paint(word);
    const square = await paint(word.locator('.primary-tag-dot'));
    const phoneRow = await Promise.all(['.discussion-title', '.row-count', '.row-time'].map((part) => paint(page.locator('.discussion-row ' + part).first())));
    for (const value of [shortcutPaint, wordPaint, ...phoneRow]) expect(value.text).toBeGreaterThanOrEqual(4.5);
    expect(shortcutDot.center).toBeGreaterThanOrEqual(3);
    expect(square.center).toBeGreaterThanOrEqual(3);

    await page.setViewportSize(COMPUTER);
    const pill = page.locator('.discussion-tag[href="/tags/accessibility"] .subject-pill').first();
    const row = await paint(pill);
    const rowDot = await paint(pill.locator('.primary-tag-dot'));
    const title = await paint(page.locator('.discussion-title').first());
    const replies = await paint(page.locator('.discussion-replies').first());
    const activity = await paint(page.locator('.discussion-activity').first());
    for (const value of [row, title, replies, activity]) expect(value.text).toBeGreaterThanOrEqual(4.5);
    expect(row.edge).toBeGreaterThanOrEqual(3);
    expect(rowDot.center).toBeGreaterThanOrEqual(3);

    const trial = await pill.evaluate(el => {
      const probe = document.createElement('span');
      el.append(probe);
      try {
        probe.style.color = 'var(--tag-ink)';
        probe.style.backgroundColor = 'var(--tag-fill)';
        const fallback = [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor];
        probe.style.color = 'light-dark(#115e59, #99f6e4)';
        probe.style.backgroundColor = 'light-dark(#f0fdfa, #183e3c)';
        return { fallback, supported: CSS.supports('color', 'light-dark(black, white)'),
          pair: [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor] };
      } finally { probe.remove(); }
    });
    expect(trial.fallback).toEqual([row.ink, row.fill]);
    expect(trial.pair).toEqual(trial.fallback);
    await pill.hover();
    expect((await paint(pill)).text).toBeGreaterThanOrEqual(4.5);
    await page.setViewportSize(PHONE);
    await openSubjects(page);
    await shortcut.click();
    const dot = await paint(page.locator('h1 .primary-tag-dot'));
    expect(dot.center).toBeGreaterThanOrEqual(3);
    if (branded && mode === 'light') {
      await expect(page.locator('body')).not.toHaveAttribute('data-tour', '1');
      await expect(page.locator('h1 .primary-tag-dot')).toBeInViewport({ ratio: 1 });
      await capture(page, 'branded-package-subject-390');
    }
    await page.goto('/tags/long-navigation-subject');
    const secondary = await paint(page.locator('.discussion-tag[data-tag-kind="secondary"]').first());
    expect(secondary.text).toBeGreaterThanOrEqual(4.5);
    results.push({ mode, os, branded, row, title: title.text, replies: replies.text, activity: activity.text,
      secondary: secondary.text, shortcut: shortcutPaint.text, shortcutDot: shortcutDot.center, rowDot: rowDot.center,
      headingDot: dot.center, phone: { subject: wordPaint.text, square: square.center, row: phoneRow.map((part) => part.text) }, trial });
  }
  fs.writeFileSync(path.join(evidence, 'contrast.json'), JSON.stringify(results, null, 2) + '\n');
});

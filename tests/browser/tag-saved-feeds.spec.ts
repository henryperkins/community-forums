import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openSubjects } from './phone-layout-helpers';

const root = path.resolve(__dirname, '../..');
const engine = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/tag-saved-feeds-r3', engine);
const intersection = '/discussions?tags=accessibility,keyboards';
const prefilled = '/settings/boards?tags=accessibility,keyboards#saved-feeds-create';
const matching = 'Mobile layout looks great';
const accessibilityOnly = 'Accessibility review: try the forum with a keyboard';
const keyboardsOnly = 'Welcome to RetroBoards';
const privateTopic = 'Staff workshop minutes';
const extras = ['Ergonomics', 'Keycaps', 'Layouts', 'Shortcuts'];

test.use({ browserName: engine, reducedMotion: 'reduce' });

function runFixture(file: string, ...args: string[]) {
  execFileSync('php', ['tests/browser/' + file, ...args], {
    cwd: root, env: { ...process.env, APP_ENV: 'test', DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

function fixture(command: string) { runFixture('tag-saved-feeds-fixture.php', command); }

test.beforeAll(async ({ browser }) => {
  expect(browser.browserType().name()).toBe(engine);
  fixture('restore');
  runFixture('tag-discovery-fixture.php');
  fs.mkdirSync(evidence, { recursive: true });
});
test.beforeEach(() => fixture('reset'));
test.afterEach(() => fixture('restore'));

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('[name=email]').fill('feedreader@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function capture(page: Page, name: string, target?: Locator) {
  if (target) await target.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: path.join(evidence, name + '.png') });
}

async function measureWrapping(box: Locator, text: string) {
  return box.evaluate((element, phrase) => {
    const row = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const start = (walker.currentNode.textContent ?? '').indexOf(phrase);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(walker.currentNode, start);
      range.setEnd(walker.currentNode, start + phrase.length);
      const rects = Array.from(range.getClientRects());
      return {
        lines: new Set(rects.map(rect => Math.round(rect.top))).size,
        contained: rects.every(rect => rect.left >= row.left - 1 && rect.right <= row.right + 1),
        width: row.width, height: row.height,
      };
    }
    throw new Error('The measured wording was missing from its container.');
  }, text);
}

// It stands in the menu that holds the order, so an absent one is looked for in the closed menu too (ADRs 0077, 0078).
const bridge = (page: Page) => page.getByRole('link', { name: 'Save as feed', exact: true, includeHidden: true });
const createForm = (page: Page) => page.locator('form#saved-feeds-create');
const tag = (form: Locator, name: string) => form.getByRole('checkbox', { name, exact: true });
const feedLink = (page: Page, name: string) => page.locator('.saved-feed-card').getByRole('link', { name, exact: true });

async function openCreate(page: Page) {
  await page.goto(intersection);
  await openSubjects(page);
  await expect(bridge(page)).toHaveAttribute('href', prefilled);
  await bridge(page).click();
  await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === prefilled);
  const form = createForm(page);
  await expect(tag(form, 'Accessibility')).toBeChecked();
  await expect(tag(form, 'Keyboards')).toBeChecked();
  await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(2);
  return form;
}

async function submitFeed(page: Page, form: Locator, name: string, board?: string) {
  await form.getByLabel('Feed name', { exact: true }).fill(name);
  if (board) await form.getByRole('combobox', { name: 'Board filter', exact: true }).selectOption({ label: board });
  await form.getByRole('button', { name: 'Save feed', exact: true }).click();
  const link = feedLink(page, name);
  await expect(link).toBeVisible();
  return (await link.getAttribute('href'))!;
}

async function openEdit(page: Page, name: string) {
  await page.goto('/settings/boards');
  const item = page.locator('.saved-feed-card li').filter({ has: page.getByRole('link', { name, exact: true }) });
  await item.locator('details > summary').click();
  return item.locator('details form').filter({ has: page.getByRole('button', { name: 'Update feed' }) });
}

test.describe('390 px without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('saves a two-tag intersection from Discussions after a focused six-tag retry and opens it from the rail', async ({ page }) => {
    await login(page);
    await page.goto(intersection);
    await openSubjects(page);
    await expect(bridge(page)).toHaveAttribute('href', prefilled);
    await capture(page, '01-discussions-390', page.locator('.discussion-controls'));
    await bridge(page).click();
    await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === prefilled);
    const form = createForm(page);
    const group = form.getByRole('group', { name: 'Tags', exact: true });
    await expect(tag(group, 'Accessibility')).toBeChecked();
    await expect(tag(group, 'Keyboards')).toBeChecked();
    await expect(group.locator(':checked')).toHaveCount(2);
    await expect(form.getByLabel('Feed name', { exact: true })).toHaveValue('Accessibility + Keyboards');
    await capture(page, '02-prefill-390', group);
    const name = 'Workshop reading';
    await form.getByLabel('Feed name', { exact: true }).fill(name);
    await form.getByRole('switch', { name: 'Digest' }).check();
    for (const choice of extras) await tag(group, choice).check();
    const rejection = page.waitForResponse(response =>
      new URL(response.url()).pathname === '/settings/saved-feeds' && response.request().method() === 'POST');
    await form.getByRole('button', { name: 'Save feed' }).click();
    expect((await rejection).status()).toBe(422);
    const alert = page.locator('#feed-create-errors[role=alert]');
    await expect(alert).toBeFocused();
    await expect(alert).toContainText('Select five tags or fewer.');
    const message = page.locator('#feed-create-tag_ids-error');
    await expect(message).toBeVisible();
    await expect(group).toHaveAttribute('aria-describedby', /\bfeed-create-tag_ids-error\b/);
    await expect(form.getByLabel('Feed name', { exact: true })).toHaveValue(name);
    await expect(form.getByRole('switch', { name: 'Digest' })).toBeChecked();
    for (const choice of ['Accessibility', 'Keyboards', ...extras]) await expect(tag(group, choice)).toBeChecked();
    await capture(page, '03-validation-390', alert);

    for (const choice of extras) await tag(group, choice).uncheck();
    await form.getByRole('button', { name: 'Save feed' }).click();
    const url = await feedLink(page, name).getAttribute('href');
    expect(url).toMatch(/^\/feeds\/saved\/\d+$/);
    const shortcut = page.locator('#sidebar-nav').getByRole('link', { name, exact: true });
    await expect(shortcut).toHaveAttribute('href', url!);
    await capture(page, '04-rail-390', shortcut);
    await shortcut.click();
    await expect(page).toHaveURL(location => location.pathname === url);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('.feed-thread')).toHaveText([matching]);
    for (const excluded of [accessibilityOnly, keyboardsOnly, privateTopic]) {
      expect(await page.content()).not.toContain(excluded);
    }
    await capture(page, '04-saved-feed-390', page.locator('.feed-list'));
  });

  for (const state of ['hide-tag', 'disable-tag']) {
    test(`a ${state === 'hide-tag' ? 'hidden' : 'disabled'} selected tag closes the feed and can be removed without disclosing its identity`, async ({ page }) => {
      await login(page);
      const name = 'Reading list';
      const url = await submitFeed(page, await openCreate(page), name);
      await page.goto(url);
      await expect(page.locator('.feed-thread')).toHaveText([matching]);
      fixture(state);
      await page.reload();
      await expect(page.locator('.feed .empty')).toContainText('One selected tag is unavailable.');
      await expect(page.locator('.feed-thread')).toHaveCount(0);
      expect(await page.content()).not.toContain(matching);
      const form = await openEdit(page, name);
      const summary = page.locator('.saved-feed-card .org-items');
      await expect(summary).toContainText('1 unavailable tag');
      const stale = tag(form, 'Unavailable tag');
      await expect(stale).toBeChecked();
      await expect(tag(form, 'Accessibility')).toBeChecked();
      expect(await page.content()).not.toMatch(/keyboards/i);
      if (state === 'hide-tag') {
        await capture(page, '05-unavailable-summary-390', summary);
        await capture(page, '05-unavailable-tag-390', stale);
      }
      await stale.uncheck();
      await form.getByRole('button', { name: 'Update feed' }).click();
      await feedLink(page, name).click();
      await expect(page.locator('.feed-thread').filter({ hasText: matching })).toBeVisible();
      await expect(page.locator('.feed-thread').filter({ hasText: accessibilityOnly })).toBeVisible();
      expect(await page.content()).not.toContain(keyboardsOnly);
    });
  }

  test('revoked private board access cannot expose its topic or substitute a public match', async ({ page }) => {
    fixture('grant-private');
    await login(page);
    const name = 'Staff reading';
    const url = await submitFeed(page, await openCreate(page), name, '#Staff Room');
    await page.goto(url);
    await expect(page.locator('.feed-thread')).toHaveText([privateTopic]);
    fixture('revoke-private');
    await page.reload();
    await expect(page.locator('.feed .empty')).toBeVisible();
    await expect(page.locator('.feed-thread')).toHaveCount(0);
    const html = await page.content();
    for (const excluded of [privateTopic, 'staff-room', matching]) expect(html).not.toContain(excluded);
    await capture(page, '06-private-revoked-390', page.locator('.feed .empty'));
    const edit = await openEdit(page, name);
    await expect(edit.locator('select option:checked')).toHaveText('Unavailable board');
    await expect(tag(edit, 'Accessibility')).toBeChecked();
    await expect(tag(edit, 'Keyboards')).toBeChecked();
    expect(await page.content()).not.toContain('staff-room');
  });
});

test.describe('320 px dark with Large text and JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true });

  test('the 80-character label wraps inside its row and every label affords a 44 px target', async ({ page }) => {
    fixture('dark-large');
    await login(page);
    const form = await openCreate(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
    const group = form.getByRole('group', { name: 'Tags', exact: true });
    const longName = 'Navigation'.repeat(8);
    const choice = tag(group, longName);
    const label = group.locator('label').filter({ hasText: longName });
    await label.scrollIntoViewIfNeeded();
    const geometry = await measureWrapping(label, longName);
    expect(geometry.lines).toBeGreaterThan(1);
    expect(geometry.contained).toBe(true);
    const rowSizes = await group.locator('label').evaluateAll(labels => labels.map(element => {
      const { width, height } = element.getBoundingClientRect();
      return Math.min(width, height);
    }));
    expect(Math.min(...rowSizes)).toBeGreaterThanOrEqual(44);
    await label.click({ position: { x: geometry.width - 5, y: geometry.height / 2 } });
    await expect(choice).toBeChecked();
    await capture(page, '07-long-tag-dark-large-320', label);
    await submitFeed(page, form, 'Navigation reading');
    const summary = page.locator('.saved-feed-card .org-items').filter({ hasText: longName });
    await expect(summary).toContainText('3 tag filters');
    const saved = await measureWrapping(summary, longName);
    expect(saved.lines).toBeGreaterThan(1);
    expect(saved.contained).toBe(true);
    await capture(page, '07-long-summary-dark-large-320', summary);
    fs.writeFileSync(path.join(evidence, 'layout-320.json'), JSON.stringify({
      viewport: page.viewportSize(), documentWidth: await page.evaluate(() => document.documentElement.scrollWidth),
      labelLines: geometry.lines, summaryLines: saved.lines, checkedTargetCount: rowSizes.length,
      minimumTargetDimension: Math.min(...rowSizes),
    }, null, 2) + '\n');
  });
});

test.describe('1440 px with JavaScript enabled', () => {
  test.use({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: true });

  test('the single-tag detail offers its canonical scope only to members with saved feeds', async ({ page }) => {
    await page.goto('/tags/accessibility');
    await expect(bridge(page)).toHaveCount(0);
    await page.goto(intersection);
    await expect(bridge(page)).toHaveCount(0);
    await login(page);
    await page.goto('/discussions');
    await expect(bridge(page)).toHaveCount(0);
    await page.goto('/tags/keyboards');
    await expect(page.locator('.discussion-title').filter({ hasText: keyboardsOnly })).toBeVisible();
    await page.goto('/tags/historical-accessibility');
    await expect(page).toHaveURL(/\/tags\/accessibility$/);
    await expect(page.locator('.discussion-title').filter({ hasText: accessibilityOnly })).toBeVisible();
    await expect(bridge(page)).toHaveAttribute('href', '/settings/boards?tag=accessibility#saved-feeds-create');
    await openSubjects(page);
    await capture(page, '08-detail-1440', bridge(page));
    await bridge(page).click();
    const form = createForm(page);
    await expect(tag(form, 'Accessibility')).toBeChecked();
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(1);
    await page.locator('.saved-feed-card').evaluate(card => card.scrollIntoView({ block: 'center' }));
    await capture(page, '09-settings-1440');
    fixture('saved-feeds-off');
    for (const path of ['/tags/accessibility', intersection]) {
      await page.goto(path);
      await expect(bridge(page)).toHaveCount(0);
    }
    await page.goto('/settings/boards');
    await expect(createForm(page)).toHaveCount(0);
  });

  test('a tag filter survives a settings edit while tags are off and resumes its intersection', async ({ page }) => {
    await login(page);
    const url = await submitFeed(page, await openCreate(page), 'Morning reading');
    fixture('tags-off');
    await page.goto(url);
    await expect(page.locator('.feed .empty')).toBeVisible();
    await expect(page.locator('.feed-thread')).toHaveCount(0);
    await page.goto('/discussions');
    await expect(bridge(page)).toHaveCount(0);
    for (const path of ['/tags/accessibility', intersection]) {
      expect((await page.goto(path))?.status()).toBe(404);
      await expect(bridge(page)).toHaveCount(0);
    }
    const edit = await openEdit(page, 'Morning reading');
    await expect(edit.getByRole('group', { name: 'Tags', exact: true })).toHaveCount(0);
    await expect(edit.locator('[name="tag_filter_present"]')).toHaveCount(0);
    await edit.getByLabel('Feed name', { exact: true }).fill('Evening reading');
    await edit.getByRole('button', { name: 'Update feed' }).click();
    await feedLink(page, 'Evening reading').click();
    await expect(page.locator('.feed-thread')).toHaveCount(0);
    fixture('restore');
    await page.reload();
    await expect(page.locator('.feed-thread')).toHaveText([matching]);
    const restored = await openEdit(page, 'Evening reading');
    await expect(tag(restored, 'Accessibility')).toBeChecked();
    await expect(tag(restored, 'Keyboards')).toBeChecked();
  });
});

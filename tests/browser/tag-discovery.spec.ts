import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openSubjects } from './phone-layout-helpers';

const root = path.resolve(__dirname, '../..');
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/tag-discovery-r2');
const topic = 'Mobile layout looks great';
const intersection = '/discussions?tags=accessibility,keyboards';

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });

test.beforeAll(() => {
  execFileSync('php', ['tests/browser/tag-discovery-fixture.php'], {
    cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
  fs.mkdirSync(evidence, { recursive: true });
});

async function capture(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: path.join(evidence, name + '.png') });
}

test.describe('390 px without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('follows a board subject, searches the intersection, and publishes after a six-tag retry', async ({ page }) => {
    await page.goto('/c/general');
    const row = page.locator('.thread-row-board').filter({ has: page.getByRole('link', { name: topic, exact: true }) });
    const links = row.locator('.board-topic-tags a');
    await expect(links).toHaveText(['Accessibility', 'Keyboards']);
    const subject = links.first();
    const box = await subject.boundingBox();
    // The whole row opens the topic, so a link in its second line keeps the 24px floor (ADR 0077).
    expect(box!.height).toBeGreaterThanOrEqual(24);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await row.scrollIntoViewIfNeeded();
    await capture(page, 'board-subjects-390');
    await subject.click();
    await expect(page).toHaveURL(/\/tags\/accessibility$/);

    await openSubjects(page);
    const related = page.getByRole('navigation', { name: 'Related tags' }).getByRole('link', { name: /Keyboards/ });
    await expect(related).toHaveAttribute('href', intersection);
    await expect(related).toContainText(/\d+ topics?/);
    await related.scrollIntoViewIfNeeded();
    await capture(page, 'related-tags-390');
    await related.click();
    await expect(page.locator('.discussion-chip')).toHaveText(['Accessibility', 'Keyboards']);
    await expect(page.locator('.discussion-title', { hasText: topic })).toBeVisible();
    await page.locator('.discussion-controls').scrollIntoViewIfNeeded();
    await capture(page, 'intersection-390');

    await openSubjects(page);
    await page.getByRole('link', { name: 'Search within Accessibility, Keyboards', exact: true }).click();
    const form = page.getByRole('search', { name: 'Search forums' });
    await expect(form.locator('input[name=tags]')).toHaveValue('accessibility,keyboards');
    await form.getByRole('searchbox').fill('Mobile layout');
    await form.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('.search-result-title', { hasText: topic }).first()).toBeVisible();
    expect(new URL(page.url()).searchParams.get('tags')).toBe('accessibility,keyboards');
    await capture(page, 'scoped-search-390');
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp('/discussions\\?tags=accessibility,keyboards$'));

    await page.locator('.discussion-create').click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.locator('[name=email]').fill('tagreader@retro.test');
    await page.locator('[name=password]').fill('password123');
    await page.locator('button[type=submit]').click();
    const composer = page.locator('form[data-composer-context=new_thread]');
    await expect(page).toHaveURL(url => url.pathname === '/compose' && url.searchParams.get('return') === intersection);
    await composer.locator('[name=board_id]').selectOption({ label: 'General' });
    await expect(composer.getByRole('checkbox', { name: 'Accessibility', exact: true })).toBeChecked();
    await expect(composer.getByRole('checkbox', { name: 'Keyboards', exact: true })).toBeChecked();
    await expect(composer.locator('input[name="tag_ids[]"]:checked')).toHaveCount(2);
    await composer.locator('fieldset[data-composer-tags]').scrollIntoViewIfNeeded();
    await capture(page, 'composer-prefill-390');
    await expect(page.getByRole('link', { name: 'Cancel', exact: true })).toHaveAttribute('href', intersection);
    const title = 'Keyboard workshop ' + Date.now();
    await composer.locator('[name=title]').fill(title);
    await composer.locator('[name=body]').fill('Notes from testing the two keyboard navigation topics.');
    const extra = ['Ergonomics', 'Keycaps', 'Layouts', 'Shortcuts'];
    for (const name of extra) await composer.getByRole('checkbox', { name, exact: true }).check();
    const rejection = page.waitForResponse(response => new URL(response.url()).pathname === '/threads' && response.request().method() === 'POST');
    await composer.getByRole('button', { name: 'Create topic' }).click();
    expect((await rejection).status()).toBe(422);
    await expect(composer.getByText('Remove one tag to create this topic.')).toBeVisible();
    await expect(composer.locator('[name=title]')).toHaveValue(title);
    await expect(composer.locator('input[name="tag_ids[]"]:checked')).toHaveCount(6);
    for (const name of extra) await composer.getByRole('checkbox', { name, exact: true }).uncheck();
    await composer.getByRole('button', { name: 'Create topic' }).click();
    await expect(page.locator('.thread-study-tags a')).toHaveText(['Accessibility', 'Keyboards']);
    await page.getByRole('link', { name: 'Back to Discussions' }).click();
    await expect(page.locator('.discussion-chip')).toHaveCount(2);
    await expect(page.locator('.discussion-title:target')).toHaveText(title);
  });
});

test.describe('shared creation with JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });

  test('the create control carries the intersection into New topic on a phone and a computer', async ({ page }) => {
    await page.goto('/login');
    await page.locator('[name=email]').fill('tagreader@retro.test');
    await page.locator('[name=password]').fill('password123');
    await page.locator('button[type=submit]').click();
    await expect(page).not.toHaveURL(/\/login/);

    for (const width of [390, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(intersection);
      await expect(page.locator('[data-create-trigger]:visible')).toHaveCount(1);
      const menu = page.locator('.forum-bar [data-create-menu]');
      await menu.locator('summary').click();
      await menu.getByRole('link', { name: 'New topic', exact: true }).click();
      await expect(page).toHaveURL(url => url.pathname === '/compose'
        && url.searchParams.get('tags') === 'accessibility,keyboards' && url.searchParams.get('return') === intersection);
      const composer = page.locator('form[data-composer-context=new_thread]');
      await expect(composer.getByRole('checkbox', { name: 'Accessibility', exact: true })).toBeChecked();
      await expect(composer.getByRole('checkbox', { name: 'Keyboards', exact: true })).toBeChecked();
      await expect(composer.locator('input[name="tag_ids[]"]:checked')).toHaveCount(2);
      await page.getByRole('link', { name: 'Cancel', exact: true }).click();
      await expect(page.locator('.discussion-chip')).toHaveText(['Accessibility', 'Keyboards']);
    }
  });
});

test('alias normalization, native add form and individual removal preserve sort', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const alias = await page.request.get('/discussions?tags=keyboards,historical-accessibility,keyboards&sort=newest', { maxRedirects: 0 });
  expect(alias.status()).toBe(301);
  expect(alias.headers().location).toBe(intersection + '&sort=newest');
  await page.goto('/tags/accessibility?sort=newest');
  await page.getByText('Add a tag', { exact: true }).click();
  await page.locator('#discussion-tag').selectOption('keyboards');
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await expect(page.locator('.discussion-chip')).toHaveCount(2);
  await capture(page, 'intersection-1440');
  await page.getByRole('link', { name: 'Remove Accessibility filter' }).click();
  expect(new URL(page.url()).searchParams.get('tag')).toBe('keyboards');
  expect(new URL(page.url()).searchParams.get('sort')).toBe('newest');
  await expect(page.locator('.discussion-chip')).toHaveText('Keyboards');
});

test.describe('320 px with Large text', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });

  test('long board subjects and a full five-tag intersection wrap and stay operable', async ({ page }) => {
    await page.goto('/login');
    await page.locator('[name=email]').fill('alice@retro.test');
    await page.locator('[name=password]').fill('password123');
    await page.locator('button[type=submit]').click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto('/settings/appearance');
    await page.locator('[name=theme][value=dark]').check({ force: true });
    await page.locator('[name=font_size]').selectOption('large');
    await page.getByRole('button', { name: 'Save appearance' }).click();
    await expect(page.getByText('Your appearance settings were saved.', { exact: true })).toBeVisible();
    await page.goto('/c/general');
    await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
    const longLink = page.locator('.board-topic-tags a[href="/tags/long-navigation-subject"]');
    await expect(longLink).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await longLink.click();
    await expect(page).toHaveURL(/\/tags\/long-navigation-subject$/);
    const selection = ['accessibility','ergonomics','keyboards','layouts','long-navigation-subject'];
    await page.goto('/discussions?tags=' + selection.join(','));
    await expect(page.locator('.discussion-chip')).toHaveCount(5);
    await expect(page.locator('#discussion-tag')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Related tags' })).toHaveCount(0);
    const longChip = page.getByRole('link', { name: 'Remove ' + 'Navigation'.repeat(8) + ' filter' });
    expect((await longChip.locator('.icon').boundingBox())!.width).toBeGreaterThanOrEqual(16);
    await longChip.scrollIntoViewIfNeeded();
    await capture(page, 'five-tags-320');
    await openSubjects(page);
    await expect(page.getByRole('link', { name: 'Search within these 5 tags' })).toBeVisible();
    await longChip.click();
    await expect(page.locator('.discussion-chip')).toHaveCount(4);
    await expect(page.locator('#discussion-tag')).toHaveCount(1);
  });
});

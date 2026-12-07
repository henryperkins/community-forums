import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const catalog = '/admin/tags';
const canonical = 'navigation-design';
const alias = 'wayfinding';
const evidence = path.resolve(__dirname, '../..', process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/tag-discovery-r2');

function row(page: Page, slug: string) {
  return page.locator('.content-tag-row').filter({ has: page.locator(`input.content-tag-slug[value="${slug}"]`) });
}

async function prepareTag(page: Page, slug: string, name: string, visibility: string, enabled: boolean) {
  const filtered = `${catalog}?q=${slug}&sort=name&page=1`;
  await page.goto(filtered);
  const tag = row(page, slug);
  if (!await tag.count()) {
    const add = page.locator('form.content-tag-create-grid');
    await add.getByLabel('Name', { exact: true }).fill(name);
    await add.getByLabel('Slug', { exact: true }).fill(slug);
    await add.getByRole('button', { name: 'Add tag' }).click();
    await expect(page.getByText('Tag created.', { exact: true })).toBeVisible();
    await page.goto(filtered);
  }
  const update = tag.locator('.content-tag-update');
  await update.getByLabel('Tag visibility').selectOption(visibility);
  await update.getByLabel('Enabled').setChecked(enabled);
  await update.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Tag updated.', { exact: true })).toBeVisible();
}

test.use({
  browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium',
  javaScriptEnabled: false,
  viewport: { width: 1280, height: 860 },
});

test('operator manages aliases with the keyboard and keeps the filtered form on errors', async ({ page, browserName }) => {
  await page.goto('/login');
  await page.locator('input[name=email]').fill('admin@retro.test');
  await page.locator('input[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);

  await prepareTag(page, 'navigation-internal', 'Internal navigation', 'hidden', true);
  await prepareTag(page, 'navigation-retired', 'Retired navigation', 'public', false);
  await prepareTag(page, canonical, 'Navigation design', 'public', true);
  const filtered = `${catalog}?q=${canonical}&sort=name&page=1`;
  await page.goto(filtered);
  const tag = row(page, canonical);
  const details = tag.locator('.content-tag-aliases');
  const summary = details.locator('summary');
  const field = details.getByRole('textbox', { name: 'Alias slug' });
  const add = details.getByRole('button', { name: 'Add alias' });
  const remove = details.getByRole('button', { name: 'Remove ' + alias });

  async function openAliases() {
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(field).toBeVisible();
  }
  await openAliases();
  if (await remove.count()) {
    await remove.click();
    await expect(page.getByText('Alias removed.', { exact: true })).toBeVisible();
    await openAliases();
  }
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await field.fill(alias);
  await field.press('Tab');
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Alias added.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(url => url.pathname === catalog && url.searchParams.get('q') === canonical);
  const guest = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin, javaScriptEnabled: false });
  const publicTab = await guest.newPage();
  await publicTab.goto('/tags/' + alias);
  await expect(publicTab).toHaveURL(new RegExp('/tags/' + canonical + '$'));
  await openAliases();
  await expect(remove).toHaveClass(/\bbtn-secondary\b/);
  const background = (button: Element) => getComputedStyle(button).backgroundColor;
  expect(await remove.evaluate(background)).not.toBe(await add.evaluate(background));
  const textGap = await page.locator('.content-tag-search').evaluate(form => {
    const input = form.querySelector('input[type="search"]')!;
    const styles = getComputedStyle(input);
    const textStart = input.getBoundingClientRect().left + parseFloat(styles.borderLeftWidth) + parseFloat(styles.paddingLeft);
    return textStart - form.querySelector('svg')!.getBoundingClientRect().right;
  });
  expect(textGap).toBeGreaterThanOrEqual(4);

  for (const collision of [alias, 'navigation-internal', 'navigation-retired']) {
    await field.fill(collision);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/aliases')),
      field.press('Enter'),
    ]);
    expect(response.status()).toBe(422);
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(collision);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription('That slug already belongs to a tag or alias.');
    await expect(page.getByRole('searchbox', { name: 'Search the catalogue' })).toHaveValue(canonical);
    await expect(remove).toBeVisible();
    if (collision === alias && browserName === 'chromium') {
      await field.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(evidence, 'admin-aliases.png') });
    }
  }
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Alias removed.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(url => url.pathname === catalog && url.searchParams.get('sort') === 'name');
  await openAliases();
  await expect(remove).toHaveCount(0);
  for (const slug of [alias, 'navigation-internal', 'navigation-retired']) {
    const path = '/tags/' + slug;
    expect((await guest.request.get(path, { maxRedirects: 0 })).status(), 'Fresh request for ' + path).toBe(404);
    expect((await publicTab.goto(path))?.status(), 'Existing guest browser visiting ' + path).toBe(404);
  }
  await guest.close();
});

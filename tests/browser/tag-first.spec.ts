import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openBoardTopic, openTopicDetails } from './composer-discussion-helpers';

const root = path.resolve(__dirname, '../..');
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/tag-first');
const topic = 'Mobile layout looks great';

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });

test.beforeAll(() => {
  execFileSync('php', ['tests/browser/tag-first-fixture.php'], {
    cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
  fs.mkdirSync(evidence, { recursive: true });
});

const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];


async function inspect(page: Page, name?: string, enhanced = true) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (name) await page.screenshot({ path: path.join(evidence, name + '.png') });
  if (enhanced) {
    const { violations } = await new AxeBuilder({ page }).withTags(rules).analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    return;
  }
  // axe needs script timers. Snapshot the live native form properties into an
  // audit-only page which loads the same styles and no application scripts.
  await expect(page.locator('html')).not.toHaveClass(/has-js/);
  const html = await page.evaluate(() => {
    const clone = document.documentElement.cloneNode(true) as HTMLElement;
    const originals = document.querySelectorAll('input, option, textarea');
    clone.querySelectorAll('input, option, textarea').forEach((el, index) => {
      const original = originals[index];
      if (original instanceof HTMLOptionElement) el.toggleAttribute('selected', original.selected);
      if (original instanceof HTMLInputElement) {
        el.setAttribute('value', original.value);
        el.toggleAttribute('checked', original.checked);
      }
      if (original instanceof HTMLTextAreaElement) el.textContent = original.value;
    });
    clone.querySelectorAll('script').forEach(el => el.remove());
    return '<!DOCTYPE html>' + clone.outerHTML;
  });
  const audit = await page.context().browser()!.newContext({ javaScriptEnabled: true, viewport: page.viewportSize()! });
  try {
    const mirror = await audit.newPage();
    await mirror.route('**/*', route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html });
      if (route.request().resourceType() === 'script') return route.abort();
      return route.continue();
    });
    await mirror.goto(page.url());
    await expect(mirror.locator('html')).not.toHaveClass(/has-js/);
    const result = await new AxeBuilder({ page: mirror }).withTags(rules).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  } finally {
    await audit.close();
  }
}
/** Every control has room for a finger; with a mouse the header's New is drawn 36px high (ADR 0078). */
async function targets(page: Page, selector: string, height = 44) {
  const boxes = page.locator(selector);
  expect(await boxes.count()).toBeGreaterThan(0);
  for (const target of await boxes.all()) {
    const box = await target.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(height);
  }
}
const onPhone = (page: Page) => page.viewportSize()!.width <= 860;
async function openDiscussions(page: Page) {
  await page.goto('/');
  // The side list leaves Discussions to the header above it (ADRs 0077, 0078).
  await page.locator('[data-primary-route="discussions"]').click();
  await expect(page.getByRole('heading', { name: 'Discussions', exact: true })).toBeVisible();
}
async function filter(page: Page) {
  // On a phone the same menu starts with the subjects a computer's rail lists, and says so where there are any (ADR 0077).
  const summary = page.locator('.discussion-control').last().locator('summary');
  await expect(summary).toHaveText(onPhone(page) ? /^(Subjects|Filter by tag)$/ : 'Filter by tag', { useInnerText: true });
  await summary.click();
  await page.locator('#discussion-tag').selectOption('accessibility');
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await page.waitForURL(url => url.pathname === '/discussions' && url.searchParams.get('tag') === 'accessibility');
}
async function login(page: Page) {
  await page.goto('/login');
  await page.locator('[name=email]').fill('tagreader@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

for (const width of [320, 390]) {
  test.describe('Native navigation ' + width, () => {
    test.use({ javaScriptEnabled: false, viewport: { width, height: 844 } });
    test('opens Discussions from the header and filters topics', async ({ page }) => {
      await openDiscussions(page);
      await filter(page);
      await expect(page.locator('.discussion-title', { hasText: topic })).toBeVisible();
      await inspect(page, 'native-filter-' + width, false);
      await targets(page, '.discussion-control > summary, .discussion-chip');
      const link = page.locator('.discussion-title', { hasText: topic });
      await link.click();
      await page.getByRole('link', { name: 'Back to Discussions' }).click();
      await expect(link).toBeFocused();
    });
  });
}

for (const width of [390, 1440]) {
  test.describe('Enhanced discovery ' + width, () => {
    test.use({ colorScheme: 'light', viewport: { width, height: width === 390 ? 844 : 900 } });
    test('sort, filter, remove, return, catalogue, search and canonical alias', async ({ page }) => {
      await openDiscussions(page);
      const menu = page.locator('details.discussion-control').first();
      for (const label of ['Newest', 'Unanswered', 'Solved', 'Latest activity']) {
        await menu.locator('summary').click();
        await menu.getByRole('link', { name: label, exact: true }).click();
        await expect(menu.locator('summary')).toHaveText(label);
      }
      await filter(page);
      const filterMenu = page.locator('.discussion-control').last();
      await filterMenu.locator('summary').press('Enter');
      const select = filterMenu.locator('select');
      await expect(select).toBeVisible();
      await select.focus();
      await expect(select).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(filterMenu.locator('summary')).toBeFocused();
      await expect(filterMenu).not.toHaveAttribute('open', '');
      const titles = page.locator('.discussion-title');
      const ids = await titles.evaluateAll(links => links.map(a => a.id));
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
      await inspect(page, 'discussions-' + width);
      await targets(page, '.discussion-control > summary, .discussion-chip, .discussion-create');
      await titles.filter({ hasText: topic }).click();
      await page.getByRole('link', { name: 'Back to Discussions' }).click();
      await expect(page).toHaveURL(/tag=accessibility#discussion-/);
      await page.locator('.discussion-chip').click();
      await expect(page).not.toHaveURL(/tag=/);
      await page.goto('/tags');
      const card = page.locator('[data-directory-tag=accessibility]');
      await targets(page, '[data-directory-tag]');
      // A phone draws the number and keeps the word for people who listen (ADR 0077).
      const facts = (await card.locator('.tag-count').textContent())!.replace(/\s+/g, ' ').trim();
      await inspect(page, 'catalogue-' + width);
      await page.goto('/search?q=Accessibility');
      await expect(card).toHaveCount(1);
      await expect(card.locator('.tag-count')).toHaveText(facts);
      await inspect(page, 'search-' + width);
      await card.click();
      await expect(page.getByRole('heading', { name: 'Accessibility', exact: true })).toBeVisible();
      expect(facts).toMatch(/^\d+ topics?$/);
      expect(Number.parseInt(facts, 10)).toBeGreaterThanOrEqual(await page.locator('.discussion-row').count());
      await inspect(page, 'tag-' + width);
      await page.goto('/tags/old-accessibility');
      await expect(page).toHaveURL(/\/tags\/accessibility$/);
      await page.goto('/tags/historical-accessibility');
      await expect(page).toHaveURL(/\/tags\/accessibility$/);
    });
  });
}

async function checkMemberDiscussionActions(page: Page, heading = 'Discussions') {
  const toolbar = page.locator('[data-subheader]');
  await expect(toolbar.getByRole('heading', { name: heading })).toBeVisible();
  const action = page.locator('.discussion-create');
  await expect(toolbar.locator('.discussion-create')).toHaveCount(0);
  if (onPhone(page)) {
    // A signed-in phone creates from the header's New (ADR 0077); the in-page button gives way.
    await expect(action).toBeHidden();
    await targets(page, '.forum-bar [data-create-trigger]');
    return;
  }
  await targets(page, '.discussion-create');
  await targets(page, '[data-create-trigger]:visible', 36);
  const toolbarBox = (await toolbar.boundingBox())!;
  expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual(toolbarBox.y + toolbarBox.height - 1);
}

test('follow a subject and use its personalized rail shortcut', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/settings/appearance');
  await page.locator('[name=theme][value=dark]').check({ force: true });
  await page.locator('[name=font_size]').selectOption('large');
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  await page.goto('/tags/accessibility');
  const unfollow = page.getByRole('button', { name: 'Unfollow tag' });
  if (await unfollow.count()) await unfollow.click();
  await page.getByRole('button', { name: 'Follow tag' }).click();
  await expect(unfollow).toBeVisible();
  const shortcut = page.locator('.followed-tags').getByRole('link', { name: 'Accessibility' });
  await expect(shortcut).toHaveAttribute('aria-current', 'page');
  await expect(shortcut).toHaveClass(/\bis-active\b/);
  await page.locator('.tag-view').getByRole('link', { name: 'For You' }).click();
  await expect(page.getByText('Because you follow Accessibility', { exact: true }).first()).toBeVisible();
  await inspect(page, 'for-you-dark-large');
  await page.setViewportSize({ width: 390, height: 844 });
  await inspect(page, 'for-you-dark-large-390');
  await page.setViewportSize({ width: 1440, height: 900 });
  await shortcut.click();
  // Followed tags open the subject page, whose context row is headed by the tag's name.
  await expect(page).toHaveURL(/\/tags\/accessibility$/);
  await expect(shortcut).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-sidebar] a[aria-current="page"]')).toHaveCount(1);
  await expect(page.locator('.discussion-title', { hasText: topic })).toBeVisible();
  await checkMemberDiscussionActions(page, 'Accessibility');
  await inspect(page, 'discussions-dark-large');
  await page.setViewportSize({ width: 390, height: 844 });
  await checkMemberDiscussionActions(page, 'Accessibility');
  await inspect(page, 'member-discussions-dark-large-390');
});

const draftEndpoint = '/api/drafts/~2Fthreads';
async function resetDraft(page: Page) {
  await page.goto('/drafts');
  const token = await page.locator('[name=_token]').first().inputValue();
  expect((await page.request.post(draftEndpoint + '/discard', { form: { _token: token } })).status()).toBe(200);
}
async function fromSubject(page: Page, origin = '/discussions?tag=accessibility') {
  await page.goto(origin);
  const direct = page.locator('.discussion-create');
  const href = await direct.getAttribute('href');
  const compose = new URL(href!, page.url());
  expect(compose.searchParams.get('tag')).toBe('accessibility');
  expect(compose.searchParams.get('return')).toBe(origin);
  const global = page.locator('[data-create-menu]:visible a').first();
  await expect(await global.count() ? global : page.locator('[data-create-trigger]:visible')).toHaveAttribute('href', href!);
  if (await direct.isVisible()) {
    await direct.click();
    return;
  }
  // A signed-in phone creates from the header (ADR 0077): its menu's New topic
  // link, or the trigger itself when there is no menu.
  const trigger = page.locator('.forum-bar [data-create-trigger]');
  const menu = page.locator('.forum-bar [data-create-menu]');
  if (await menu.count()) {
    await trigger.click();
    await menu.getByRole('link', { name: 'New topic', exact: true }).click();
  } else {
    await trigger.click();
  }
}

test('a topic started from its board can be tagged', async ({ page }) => {
  await login(page);
  await resetDraft(page);
  await page.goto('/c/untagged-browser');
  const unavailable = await openBoardTopic(page);
  await openTopicDetails(unavailable);
  await expect(unavailable.getByText('Tags are unavailable on this board.')).toBeVisible();

  await page.goto('/c/general');
  const form = await openBoardTopic(page);
  await openTopicDetails(form);
  await expect(form.getByText('Tags are unavailable on this board.')).toBeHidden();
  await form.getByRole('combobox', { name: 'Search tags' }).fill('Switches');
  await form.getByRole('option', { name: 'Switches', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Remove Switches' })).toBeVisible();
  await form.getByRole('textbox', { name: 'Title', exact: true }).fill('Keyboard workshop ' + Date.now());
  await form.getByRole('textbox', { name: 'Topic body' }).fill('Which switches should we try next?');
  await form.getByRole('button', { name: 'Create topic', exact: true }).click();
  await page.waitForURL(/\/t\/\d+-/);
  await page.reload();
  await expect(page.locator('.thread-study-tags').getByRole('link', { name: 'Switches', exact: true })).toBeVisible();
});

test('enhanced picker, disabled board, local and server drafts, submit and replay', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await resetDraft(page);
  await fromSubject(page);
  const form = page.locator('form[data-composer-context=new_thread]');
  const board = form.locator('[name=board_id]');
  await expect(form.getByRole('button', { name: 'Update board' })).toBeHidden();
  const picker = form.getByRole('combobox', { name: 'Search tags' });
  await expect(form.getByRole('button', { name: 'Remove Accessibility' })).toBeVisible();
  await board.selectOption({ label: 'Untagged board' });
  await expect(form.getByText('Tags are unavailable on this board.')).toBeVisible();
  await board.selectOption({ label: 'General' });
  await picker.fill('switch');
  await picker.press('ArrowDown');
  await picker.press('Enter');
  await form.getByRole('button', { name: 'Remove Switches' }).click();
  await expect(picker).toBeFocused();
  await picker.press('Escape');
  const title = 'Keyboard navigation in the topic composer';
  const body = 'Which keys should we remap at the next workshop?';
  await form.locator('[name=title]').fill(title);
  await form.locator('[name=body]').fill(body);
  const ids = await form.locator('[name="tag_ids[]"]:checked').evaluateAll(items => items.map(item => (item as HTMLInputElement).value));
  expect(ids).toHaveLength(1);
  await expect.poll(async () => (await (await page.request.get(draftEndpoint)).json()).draft?.metadata?.state?.fields?.tag_ids?.map(String)).toEqual(ids);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('rb-draft-state:tagreader:/threads') || '{}').fields?.tag_ids?.map(String))).toEqual(ids);
  await page.goto('/drafts');
  await page.getByRole('link', { name: 'Resume', exact: true }).first().click();
  await expect(form.locator('[name=title]')).toHaveValue(title);
  await expect(form.getByRole('button', { name: 'Remove Accessibility' })).toBeVisible();
  await inspect(page, 'composer-dark-large');
  const payload = await form.evaluate(f => [...new FormData(f as HTMLFormElement)].map(([k,v]) => [k,String(v)]));
  await form.getByRole('button', { name: 'Create topic' }).click();
  await expect(page).toHaveURL(/\/t\/\d+/);
  const posted = new URL(page.url()).pathname;
  const retry = await page.request.post('/threads', { data: new URLSearchParams(payload as [string,string][]).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, maxRedirects: 0 });
  expect(new URL(retry.headers().location, page.url()).pathname).toBe(posted);
  await page.goto('/discussions?tag=accessibility');
  await expect(page.locator('.discussion-title', { hasText: title })).toHaveCount(1);
});

test.describe('Native tag submission', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  test('retains six selected tags and text on 422', async ({ page }) => {
    await login(page);
    await resetDraft(page);
    await fromSubject(page);
    const form = page.locator('form[data-composer-context=new_thread]');
    await expect(form.getByRole('checkbox', { name: 'Accessibility' })).toBeChecked();
    await form.locator('[name=board_id]').selectOption({ label: 'Untagged board' });
    await expect(form.getByText('Tags are unavailable on this board.')).toBeVisible();
    await form.locator('[name=board_id]').selectOption({ label: 'General' });
    // Secondary tags sit behind a closed More tags whenever any Primary tag is enabled.
    const more = form.locator('details.composer-tags-secondary');
    if (await more.count() && !await more.evaluate(n => (n as HTMLDetailsElement).open)) await more.locator('summary').click();
    for (const name of ['Switches','Keycaps','Layouts','Shortcuts','Ergonomics']) {
      await form.getByRole('checkbox', { name, exact: true }).check();
    }
    await form.locator('[name=title]').fill('Native six-tag selection');
    await form.locator('[name=body]').fill('Retain the selected subjects after validation.');
    const rejected = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/threads');
    await form.getByRole('button', { name: 'Create topic' }).click();
    expect((await rejected).status()).toBe(422);
    await expect(form.locator('#err-tag_ids')).toHaveText('Remove one tag to create this topic.');
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(6);
    await expect(form.locator('[name=title]')).toHaveValue('Native six-tag selection');
    await expect(form.locator('[name=body]')).toHaveValue('Retain the selected subjects after validation.');
    await inspect(page, 'native-composer-422', false);
  });
});



test('server draft explicitly clearing tags overrides board URL prefill', async ({ page }) => {
  await login(page);
  await resetDraft(page);
  await page.goto('/compose?board=general');
  const form = page.locator('form[data-composer-context=new_thread]');
  const token = await form.locator('[name=_token]').inputValue();
  const board = await form.locator('[name=board_id]').inputValue();
  const body = 'Saved board draft with intentionally empty tags';
  const fields = { board_id: board, title: 'Recovered workshop', tag_ids: [] };
  expect((await page.request.post(draftEndpoint, { form: { _token: token, revision: '0', body, title: fields.title, metadata: JSON.stringify({ context: '/threads', state: { version: 1, fields } }) } })).status()).toBe(200);
  await page.goto('/c/general?tag=accessibility');
  await expect(form.locator('[name=body]')).toHaveValue(body);
  await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(0);
});

test('enhanced 422 keeps six checked despite matching legacy body and narrower server draft', async ({ page }) => {
  await login(page);
  await resetDraft(page);
  await page.goto('/compose?board=general');
  const form = page.locator('form[data-composer-context=new_thread]');
  const token = await form.locator('[name=_token]').inputValue();
  const board = await form.locator('[name=board_id]').inputValue();
  const ids = await form.locator('input[name="tag_ids[]"]').evaluateAll(items => items.slice(0, 6).map(item => (item as HTMLInputElement).value));
  expect(ids).toHaveLength(6);
  const body = 'Keep all six checked after server validation.';
  const fields = { board_id: board, title: 'Preserve rejected tags', tag_ids: ids.slice(0, 1) };
  expect((await page.request.post(draftEndpoint, { form: { _token: token, revision: '0', body, title: fields.title, metadata: JSON.stringify({ context: '/threads', state: { version: 1, fields } }) } })).status()).toBe(200);
  await page.evaluate(value => localStorage.setItem('rb-draft:tagreader:/threads', value), body);
  const post = new URLSearchParams({ _token: token, board_id: board, title: fields.title, body });
  for (const id of ids) post.append('tag_ids[]', id);
  // Navigate to the real rejected document, preserving this browser's local draft.
  await page.route('**/threads', async route => {
    const response = await route.fetch({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, postData: post.toString() });
    expect(response.status()).toBe(422);
    await route.fulfill({ response });
  }, { times: 1 });
  const read = page.waitForResponse(r => new URL(r.url()).pathname === draftEndpoint);
  await page.goto('/threads');
  await read;
  await expect(form.locator('[name=body]')).toHaveAttribute('data-rb-enhanced', '1');
  await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(6);
  await expect(form.locator('.composer-tag-chips button')).toHaveCount(6);
});


test('phone picker supports keyboard selection with Large text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await resetDraft(page);
  await page.goto('/settings/appearance');
  await page.locator('[name=theme][value=dark]').check({ force: true });
  await page.locator('[name=font_size]').selectOption('large');
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await fromSubject(page);
  const form = page.locator('form[data-composer-context=new_thread]');
  const search = form.getByRole('combobox', { name: 'Search tags' });
  const board = form.locator('[name=board_id]');
  await board.selectOption({ label: 'Untagged board' });
  await expect(form.getByText('Tags are unavailable on this board.')).toBeVisible();
  await board.selectOption({ label: 'General' });
  await search.fill('keycap');
  await search.press('ArrowDown');
  await expect(search).toHaveAttribute('aria-activedescendant', /topic-tag-options-/);
  await expect(form.getByRole('option', { name: 'Keycaps' })).toBeVisible();
  await inspect(page, 'picker-dark-large-390');
  await search.press('Enter');
  await form.getByRole('button', { name: 'Remove Keycaps' }).click();
  await expect(search).toBeFocused();
});


for (const width of [320, 390]) {
  test.describe('Native member ' + width, () => {
    test.use({ javaScriptEnabled: false, viewport: { width, height: 844 } });
    test('Large catalogue, tag detail, For You and destination change', async ({ page }) => {
      await login(page);
      await resetDraft(page);
      await page.goto('/settings/appearance');
      await page.locator('[name=theme][value=dark]').check({ force: true });
      await page.locator('[name=font_size]').selectOption('large');
      await page.getByRole('button', { name: 'Save appearance' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
      await page.goto('/tags');
      await targets(page, '[data-directory-tag]');
      await inspect(page, width === 320 ? 'native-catalogue-dark-large-320' : undefined, false);
      await page.locator('[data-directory-tag=accessibility]').click();
      const follow = page.getByRole('button', { name: 'Follow tag', exact: true });
      if (await follow.count()) await follow.click();
      await inspect(page, width === 390 ? 'native-tag-dark-large-390' : undefined, false);
      const shortcut = page.locator('.followed-tags').getByRole('link', { name: 'Accessibility' });
      await expect(shortcut).toHaveAttribute('aria-current', 'page');
      await shortcut.click();
      await expect(shortcut).toHaveAttribute('aria-current', 'page');
      await checkMemberDiscussionActions(page, 'Accessibility');
      await inspect(page, width === 320 ? 'native-member-discussions-320' : undefined, false);
      await page.goto('/tags/accessibility');
      await page.locator('.tag-view').getByRole('link', { name: 'For You' }).click();
      await expect(page.getByText('Because you follow Accessibility', { exact: true }).first()).toBeVisible();
      await inspect(page, undefined, false);
      await fromSubject(page, '/tags/accessibility');
      const form = page.locator('form[data-composer-context=new_thread]');
      const board = form.locator('[name=board_id]');
      await board.selectOption({ label: 'Untagged board' });
      await expect(form.getByText('Tags are unavailable on this board.')).toBeVisible();
      await inspect(page, undefined, false);
      await board.selectOption({ label: 'General' });
      await expect(form.getByRole('checkbox', { name: 'Accessibility', exact: true })).toBeChecked();
      await inspect(page, undefined, false);
    });
  });
}

test('forced colors retain visible borders and keyboard focus', async ({ page, browserName }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/discussions?tag=accessibility');
  const chip = page.locator('.discussion-chip');
  await page.keyboard.press('Tab');
  await chip.focus();
  if (browserName === 'chromium') {
    // Chromium includes links in its default Tab order. WebKit's default skips them.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
  }
  await expect(chip).toBeFocused();
  expect(await chip.evaluate(el => {
    // A phone draws the chip 32px high inside its 44px target, so its border is the drawn box's.
    const style = getComputedStyle(el), box = getComputedStyle(el, innerWidth <= 860 ? '::before' : null);
    return matchMedia('(forced-colors: active)').matches && el.matches(':focus-visible') && box.borderTopStyle === 'solid'
      && parseFloat(box.borderTopWidth) >= 1 && style.outlineStyle !== 'none';
  })).toBe(true);
  await inspect(page);
  await chip.press('Enter');
  await expect(page).toHaveURL(/\/discussions$/);
});

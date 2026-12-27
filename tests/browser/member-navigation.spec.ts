import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const shortcutsTitle = 'Share your favourite keyboard shortcuts';
const shortcutsTopic = '/t/2-share-your-favourite-keyboard-shortcuts';
const mobileTopic = '/t/3-mobile-layout-looks-great';
const password = 'password123';

test.skip(({ isMobile }) => !!isMobile, 'Exercises the desktop member shell.');

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Member navigation evidence requires the local browser fixture.');
  }
});

async function visit(page: Page, route: string): Promise<void> {
  const response = await page.goto(route);
  expect(response?.status(), route).toBeLessThan(400);
}

async function login(page: Page, account = 'alice'): Promise<void> {
  await visit(page, '/login');
  await page.getByLabel('Email', { exact: true }).fill(account + '@retro.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/inbox');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible()) await skip.click();
}

async function fillSignup(page: Page): Promise<string> {
  const username = 'reader_' + randomUUID().slice(0, 8);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Display name (optional)', { exact: true }).fill('Browser reader');
  await page.getByLabel('Email', { exact: true }).fill(username + '@retro.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  return username;
}

for (const entry of ['Sign up', 'Log in'] as const) {
  test.describe(`Registration through ${entry}`, () => {
    test.use({ javaScriptEnabled: entry === 'Log in' });

    test('a retry returns the reader to page 2 of the topic', async ({ page }, info) => {
      const topicPath = execFileSync('php', [path.join(__dirname, 'member-navigation-fixture.php')], { encoding: 'utf8' }).trim();
      const origin = topicPath + '?page=2';
      await visit(page, origin + '&from=directory');
      const reply = page.getByText('Reply on the second page.', { exact: true });
      await expect(reply).toBeVisible();
      const loginHref = '/login?next=' + encodeURIComponent(origin);
      await expect(page.locator('.joinbar a')).toHaveAttribute('href', loginHref);
      await expect(page.locator('.forum-bar-signin')).toHaveAttribute('href', loginHref);
      await page.locator('.forum-bar').getByRole('link', { name: entry, exact: true }).click();
      if (entry === 'Log in') {
        await page.getByRole('link', { name: 'Create an account' }).click();
      }
      await expect(page).toHaveURL(url => url.pathname === '/register' && url.searchParams.get('next') === origin);
      const username = await fillSignup(page);
      const submit = page.getByRole('button', { name: 'Sign up', exact: true });
      await page.getByLabel('Confirm password').fill('mismatched');
      const [retry] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/register'),
        submit.click(),
      ]);
      expect(retry.status()).toBe(422);
      await expect(page.getByText('The passwords do not match.')).toBeVisible();
      await expect(page.getByLabel('Username', { exact: true })).toHaveValue(username);
      await expect(page.locator('input[name="next"]')).toHaveValue(origin);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByLabel('Confirm password').fill(password);
      await submit.click();

      await expect(page).toHaveURL(origin);
      await expect(page.getByRole('navigation', { name: 'Topic pages' }).locator('[aria-current="page"]')).toHaveText('Page 2');
      await expect(reply).toBeVisible();
      await expect(page.getByText(/Welcome to the community, Browser reader!/)).toBeVisible();
      await page.screenshot({ path: info.outputPath('registered-on-topic-page-two.png') });
    });
  });
}

test('direct registration lands in Inbox', async ({ page }) => {
  await visit(page, '/register');
  await fillSignup(page);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/inbox');
});

test('a returning member can still log in from the topic and return there', async ({ page }) => {
  await visit(page, shortcutsTopic);
  await page.locator('.forum-bar').getByRole('link', { name: 'Log in', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('bob@retro.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === shortcutsTopic);
  await expect(page.getByRole('heading', { name: shortcutsTitle, exact: true })).toBeVisible();
});

test.describe('native panes', () => {
  test.use({ javaScriptEnabled: false });

  test('Board rail stays on the profile settings after a rejected save', async ({ page }, info) => {
    await login(page, 'carol');
    await visit(page, '/settings/account');
    await page.getByLabel('Website', { exact: true }).fill('ftp://example.test');
    const save = page.getByRole('button', { name: 'Save profile', exact: true });
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/settings/account'),
      save.click(),
    ]);
    expect(response.status()).toBe(422);
    await expect(page.getByText('Enter a valid http(s) URL.', { exact: true })).toBeVisible();
    const rail = page.getByRole('button', { name: 'Board rail', exact: true });
    const open = await rail.getAttribute('aria-pressed');
    await rail.click();
    await expect(page).toHaveURL('/settings/account');
    await expect(page.getByRole('heading', { level: 1, name: 'Profile', exact: true })).toBeVisible();
    await expect(rail).toHaveAttribute('aria-pressed', open === 'true' ? 'false' : 'true');
    await page.screenshot({ path: info.outputPath('account-settings-after-rail-toggle.png') });
  });

  test('native panes preserve Search, Tags and Watching and open the full topic', async ({ page }, info) => {
    await login(page);
    const rail = page.getByRole('button', { name: 'Board rail', exact: true });
    for (const route of ['/search?q=shortcuts', '/?pane=tags']) {
      await visit(page, route);
      if (await rail.getAttribute('aria-pressed') === 'false') await rail.click();
      await rail.click();
      await expect(page).toHaveURL(route);
      await expect(rail).toHaveAttribute('aria-pressed', 'false');
      await page.reload();
      await expect(rail).toHaveAttribute('aria-pressed', 'false');
      if (route.startsWith('/search')) {
        await expect(page.getByRole('link', { name: shortcutsTitle, exact: true })).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { name: 'Tags', exact: true })).toBeVisible();
      }
    }

    const watching = '/inbox?scope=watching&order=newest';
    await visit(page, watching);
    const reading = page.getByRole('button', { name: 'Reading pane', exact: true });
    if (await reading.getAttribute('aria-pressed') === 'true') await reading.click();
    await expect(page).toHaveURL(watching);
    await reading.click();
    await expect(page).toHaveURL(watching);
    await page.reload();
    await expect(reading).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-inbox-scope-menu] > summary')).toHaveAccessibleName(/^Show: Watching,/);
    await expect(page.locator('.inbox-sort-menu > summary')).toHaveAccessibleName('Sort: Newest first');
    await expect(page.getByText('Open a topic to read the full discussion.')).toBeVisible();
    await expect(page.getByText(/read it here/)).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('native-watching-pane.png') });

    await visit(page, '/inbox?scope=mine');
    const topic = page.locator('[data-inbox-preview-url]').first();
    await expect(topic).toHaveAttribute('href', /^\/t\/\d+-/);
    const canonical = (await topic.getAttribute('href'))!;
    await topic.click();
    await expect(page).toHaveURL(canonical);
  });
});

test('the inline preview explains itself when ready and the enhanced rail preserves search', async ({ page }, info) => {
  await login(page);
  await visit(page, '/search?q=shortcuts');
  const rail = page.getByRole('button', { name: 'Board rail', exact: true });
  const initial = await rail.getAttribute('aria-pressed');
  const [saved] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/settings/member-surfaces' && response.request().method() === 'POST'),
    rail.click(),
  ]);
  expect(saved.status()).toBe(303);
  expect(saved.headers()['location']).toBe('/search?q=shortcuts');
  await expect(page).toHaveURL('/search?q=shortcuts');
  await expect(rail).toHaveAttribute('aria-pressed', initial === 'true' ? 'false' : 'true');
  await expect(page.getByRole('link', { name: shortcutsTitle, exact: true })).toBeVisible();

  await visit(page, '/inbox?scope=mine');
  const prompt = page.getByText('It opens here, and your place in the list is kept.');
  await expect(prompt).toBeVisible();
  const topic = page.locator('[data-inbox-preview-url]').first();
  await expect(topic).toHaveAttribute('href', /^\/t\/\d+-/);
  const canonical = (await topic.getAttribute('href'))!;
  await topic.click();
  await expect(page.locator('[data-inbox-preview] .inbox-preview-open')).toHaveAttribute('href', canonical);
  await expect(page).toHaveURL(url => url.pathname === '/inbox' && url.searchParams.has('t'));
  await page.screenshot({ path: info.outputPath('inbox-inline-preview.png') });
  await page.goBack();
  await expect(prompt).toBeVisible();
});

test('Connections explains where to see the people you follow and their new topics', async ({ page, browser, baseURL }, info) => {
  await login(page, 'bob');
  await visit(page, '/u/alice');
  const follow = page.locator('form[data-follow]');
  const followButton = follow.getByRole('button', { name: 'Follow', exact: true });
  await expect(follow).toBeVisible();
  if (await followButton.isVisible()) await followButton.click();
  await expect(follow.getByRole('button', { name: 'Following', exact: true })).toBeVisible();

  const title = 'Feedback from Alice ' + randomUUID().slice(0, 8);
  const author = await browser.newContext({ baseURL });
  try {
    const alice = await author.newPage();
    await login(alice);
    await visit(alice, '/compose?board=feedback');
    await alice.getByLabel('Title', { exact: true }).fill(title);
    await alice.locator('textarea[name="body"]').fill('A public topic for the Following feed.');
    await alice.getByRole('button', { name: 'Create topic', exact: true }).click();
    await expect(alice.getByRole('heading', { name: title, exact: true })).toBeVisible();
  } finally {
    await author.close();
  }

  await visit(page, '/?pane=connections');
  const people = page.getByRole('link', { name: 'People you follow 1', exact: true });
  await expect(people).toBeVisible();
  await people.click();
  await expect(people).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.directory-people-list').getByRole('link', { name: 'Alice Avery' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Following feed', exact: true }).click();
  await expect(page).toHaveURL('/feed');
  await expect(page.getByRole('heading', { name: 'Following', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('following-feed.png') });

  await page.locator('details.identity-menu > summary').click();
  await page.locator('details.identity-menu').getByRole('link', { name: 'Following feed', exact: true }).click();
  await expect(page).toHaveURL('/feed');
  await expect(page.getByRole('heading', { name: 'Following', exact: true })).toBeVisible();
  await page.getByRole('link', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});

async function openNewTopic(page: Page): Promise<void> {
  await page.locator('[data-create-trigger]:visible').click();
  await page.locator('[data-create-menu]:visible').getByRole('link', { name: 'New topic', exact: true }).click();
}

test('composer Cancel returns to the originating discussion or board and defaults to the directory', async ({ page }) => {
  await login(page, 'bob');
  const cancel = page.getByRole('link', { name: 'Cancel', exact: true });
  for (const [origin, heading] of [[mobileTopic, 'Mobile layout looks great'], ['/c/general?order=newest', '# General']]) {
    await visit(page, origin);
    await openNewTopic(page);
    await expect(page.locator('select[name="board_id"] option:checked')).toHaveText('General');
    await expect(cancel).toHaveAttribute('href', origin);
    await cancel.click();
    await expect(page).toHaveURL(origin);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }

  await visit(page, '/compose');
  await cancel.click();
  await expect(page).toHaveURL('/');
});

for (const javaScriptEnabled of [true, false]) {
  const mode = javaScriptEnabled ? 'enhanced' : 'native';
  test.describe(`${mode} composer`, () => {
    test.use({ javaScriptEnabled });

    test(`composer Cancel keeps the origin after ${mode} board changes and validation`, async ({ page }, info) => {
      await login(page, 'carol');
      await visit(page, mobileTopic);
      const rail = page.getByRole('button', { name: 'Board rail', exact: true });
      if (await rail.getAttribute('aria-pressed') === 'false') await rail.click();
      await expect(rail).toHaveAttribute('aria-pressed', 'true');
      await openNewTopic(page);
      const feedback = page.locator('[data-compose-board-picker="feedback"]');
      await expect(feedback).toBeVisible();
      await feedback.click();
      await expect(page).toHaveURL(url => url.pathname === '/compose'
        && url.searchParams.get('board') === 'feedback' && url.searchParams.get('return') === mobileTopic);
      await page.reload();
      await expect(page.locator('select[name="board_id"] option:checked')).toHaveText('Feedback');

      const body = page.locator('textarea[name="body"]');
      await page.getByLabel('Title', { exact: true }).fill('   ');
      await body.fill('This body stays in the composer after validation.');
      const [retry] = await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/threads'),
        page.getByRole('button', { name: 'Create topic', exact: true }).click(),
      ]);
      expect(retry.status()).toBe(422);
      await expect(body).toHaveValue('This body stays in the composer after validation.');
      await expect(page.locator('select[name="board_id"] option:checked')).toHaveText('Feedback');
      const cancel = page.getByRole('link', { name: 'Cancel', exact: true });
      await expect(cancel).toHaveAttribute('href', mobileTopic);
      await page.screenshot({ path: info.outputPath('composer-validation-origin.png') });
      await cancel.click();
      await expect(page).toHaveURL(mobileTopic);
    });
  });
}

async function expectVisibleFocus(control: Locator): Promise<void> {
  await expect(control).toBeFocused();
  const indicator = await control.evaluate(element => {
    const style = getComputedStyle(element);
    return { visible: element.matches(':focus-visible'), style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(indicator.visible, JSON.stringify(indicator)).toBe(true);
  expect(indicator.style).not.toBe('none');
  expect(indicator.width).toBeGreaterThanOrEqual(2);
}

test('desktop pane shortcuts keep focus visible and preserve focus outside the pane', async ({ page }, info) => {
  // Wide enough for the boards, the topics and the topic being read (ADR 0078).
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, 'bob');
  await visit(page, '/inbox?scope=mine');
  const rail = page.getByRole('button', { name: 'Board rail', exact: true });
  const reading = page.getByRole('button', { name: 'Reading pane', exact: true });
  if (await rail.getAttribute('aria-pressed') === 'false') await rail.click();
  const general = page.locator('#sidebar-nav a[data-board-slug="general"]').first();
  await general.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expectVisibleFocus(general);
  await page.keyboard.press('Control+b');
  await expect(rail).toHaveAttribute('aria-pressed', 'false');
  await expectVisibleFocus(rail);
  await page.screenshot({ path: info.outputPath('focus-after-rail-close.png') });
  // The switch stands first in the header, over the list it closes (ADR 0078).
  await page.keyboard.press('Tab');
  await expectVisibleFocus(page.locator('.forum-bar-brand'));

  const search = page.getByRole('link', { name: 'Search forums', exact: true });
  await search.focus();
  for (const state of ['true', 'false']) {
    await page.keyboard.press('Meta+b');
    await expect(rail).toHaveAttribute('aria-pressed', state);
    await expect(search).toBeFocused();
  }

  const selected = page.locator('[data-inbox-preview-url]').first();
  await expect(selected).toBeVisible();
  await selected.press('Enter');
  const fullTopic = page.getByRole('link', { name: 'Open full topic', exact: true });
  await expect(fullTopic).toBeVisible();
  await fullTopic.focus();
  await page.keyboard.press('Control+j');
  await expect(reading).toHaveAttribute('aria-pressed', 'false');
  await expectVisibleFocus(selected);
  await page.screenshot({ path: info.outputPath('focus-after-reading-close.png') });

  await page.keyboard.press('Meta+j');
  await expect(reading).toHaveAttribute('aria-pressed', 'true');
  await expect(selected).toBeFocused();
  await search.focus();
  await page.keyboard.press('Meta+j');
  await expect(reading).toHaveAttribute('aria-pressed', 'false');
  await expect(search).toBeFocused();
  await page.keyboard.press('Control+j');
  await expect(search).toBeFocused();

  await fullTopic.focus();
  await selected.evaluate(topic => topic.closest('[data-inbox-row]')?.remove());
  await page.keyboard.press('Control+j');
  await expect(reading).toHaveAttribute('aria-pressed', 'false');
  await expectVisibleFocus(reading);
});

test('directory and feed tabs identify the actual destination', async ({ page }, info) => {
  await login(page, 'bob');
  await visit(page, '/');
  const rail = page.getByRole('button', { name: 'Board rail', exact: true });
  if (await rail.getAttribute('aria-pressed') === 'false') await rail.click();
  // The header leads to Boards, the side list to the other two (ADR 0078).
  for (const [link, url, title] of [
    ['[data-primary-route="boards"]', '/?pane=boards', 'Boards'], ['[data-menu-link="tags"]', '/tags', 'Tags'], ['[data-menu-link="connections"]', '/?pane=connections', 'Connections'],
  ]) {
    await page.locator(link).click();
    await expect(page).toHaveURL(url);
    await expect(page).toHaveTitle(title + ' · RetroBoards');
  }
  await page.locator('details.identity-menu > summary').click();
  await page.locator('details.identity-menu').getByRole('link', { name: 'Following feed', exact: true }).click();
  await expect(page).toHaveTitle('Following · RetroBoards');
  await page.locator('[data-subheader]').getByRole('link', { name: 'Latest', exact: true }).click();
  await expect(page).toHaveURL('/feed?view=latest');
  await expect(page.getByRole('heading', { name: 'Latest', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Latest · RetroBoards');
  await page.screenshot({ path: info.outputPath('latest-feed.png') });
});

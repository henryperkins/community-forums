import { writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Uses the standard disposable browser fixture. Each case owns one page and
// can run separately per project; no database helpers or feature overrides.
test.use({ reducedMotion: 'reduce' });
test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Forum control evidence requires the local browser fixture.');
  }
});

async function visit(page: Page, route: string): Promise<void> {
  const response = await page.goto(route);
  expect(response?.status(), route).toBeLessThan(400);
}

async function login(page: Page, account = 'alice'): Promise<void> {
  await visit(page, '/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@retro.test`);
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL(url => url.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible()) await skip.click();
}

async function expectKeyboardFocus(control: Locator): Promise<void> {
  await expect(control).toBeFocused();
  const outline = await control.evaluate(element => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(outline.style).not.toBe('none');
  expect(outline.width).toBeGreaterThanOrEqual(2);
}

for (const theme of ['light', 'dark'] as const) {
  test(`switching phone menus in ${theme} theme`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'Requires phone touch input.');
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ colorScheme: theme });
    await login(page, 'carol');
    await visit(page, '/inbox');
    await expect(page.locator('body')).toHaveAttribute('data-nav-ready', '1');
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);

    const opener = page.locator('[data-nav-toggle]');
    const drawer = page.locator('[data-sidebar]');
    const close = drawer.getByRole('link', { name: 'Close board rail', exact: true });
    const scrim = page.locator('[data-nav-scrim]');
    const main = page.locator('#main');
    const account = page.locator('details.identity-menu');
    const summary = account.locator(':scope > summary');
    const panel = account.locator('.identity-menu-panel');
    const profile = panel.getByRole('link', { name: 'Profile', exact: true });
    const settings = panel.getByRole('link', { name: 'Settings', exact: true });
    const wasInert = await main.evaluate(element => element.inert);

    await opener.tap();
    await expect(close).toBeFocused();
    await expect(main).toHaveJSProperty('inert', true);
    await summary.tap();
    await expect(account).toHaveJSProperty('open', true);
    await page.screenshot({ path: info.outputPath(`drawer-to-account-${theme}.png`) });
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(scrim).toBeHidden();
    await expect(main).toHaveJSProperty('inert', wasInert);
    await expect(summary).toBeFocused();
    await page.keyboard.press('Tab');
    await expectKeyboardFocus(profile);

    const actions = panel.getByRole('link').or(panel.getByRole('button'));
    await expect(actions).toHaveCount(7);
    for (const action of await actions.all()) {
      await action.scrollIntoViewIfNeeded();
      const hit = await action.evaluate(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      expect(hit, (await action.textContent())?.trim()).toBe(true);
    }
    await settings.tap();
    await expect(page).toHaveURL(/\/settings\/account$/);

    await visit(page, '/inbox');
    await summary.tap();
    await expect(account).toHaveJSProperty('open', true);
    await expect(summary).toBeFocused();
    await opener.tap();
    await expect(account).toHaveJSProperty('open', false);
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await expect(close).toBeFocused();
    await page.screenshot({ path: info.outputPath(`account-to-drawer-${theme}.png`) });
    await page.keyboard.press('Shift+Tab');
    await expect(drawer.locator('a[href]:visible').last()).toBeFocused();
    await page.keyboard.press('Tab');
    await expectKeyboardFocus(close);
    await page.keyboard.press('Escape');
    await expectKeyboardFocus(opener);
    await expect(opener).toHaveAttribute('aria-expanded', 'false');

    for (const key of ['Enter', 'Space']) {
      await opener.press(key);
      await expect(close).toBeFocused();
      await page.keyboard.press('Escape');
      await expectKeyboardFocus(opener);

      await summary.press(key);
      await expect(account).toHaveJSProperty('open', true);
      await page.keyboard.press('Tab');
      await expectKeyboardFocus(profile);
      await page.keyboard.press('Escape');
      await expect(account).toHaveJSProperty('open', false);
      await expectKeyboardFocus(summary);
    }
    expect(errors).toEqual([]);
  });
}

test('Forum account menu and mobile board drawer restore keyboard focus', async ({ page }, info) => {
  await login(page);
  await visit(page, '/');
  await expect(page.locator('body')).toHaveAttribute('data-nav-ready', '1');

  if (page.viewportSize()!.width <= 860) {
    const opener = page.locator('[data-nav-toggle]');
    const rail = page.getByRole('navigation', { name: 'Boards', exact: true });
    const close = rail.getByRole('link', { name: 'Close board rail', exact: true });
    const main = page.locator('#main');
    await expect(opener).toBeVisible();
    await expect(rail).toBeHidden();
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    await expect(main).toHaveJSProperty('inert', true);
    await expectKeyboardFocus(close);

    // The home rail consists of links. Check both ends of its Tab loop while
    // the covered main content is inert, including the final presence link.
    const lastLink = rail.locator('a[href]:visible').last();
    await page.keyboard.press('Shift+Tab');
    await expect(lastLink).toBeFocused();
    await page.keyboard.press('Tab');
    await expectKeyboardFocus(close);
    await page.screenshot({ path: info.outputPath('forum-mobile-drawer.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(rail).toBeHidden();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(main).toHaveJSProperty('inert', false);
    await expectKeyboardFocus(opener);

    await page.keyboard.press('Space');
    await expect(close).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rail).toBeHidden();
    await expect(main).toHaveJSProperty('inert', false);
    await expectKeyboardFocus(opener);
  }

  const account = page.locator('details.identity-menu');
  const summary = account.locator(':scope > summary');
  await summary.focus();
  await page.keyboard.press('Space');
  await expect(account).toHaveJSProperty('open', true);
  await page.keyboard.press('Tab');
  await expectKeyboardFocus(account.getByRole('link', { name: 'Profile', exact: true }));
  await page.keyboard.press('Escape');
  await expect(account).toHaveJSProperty('open', false);
  await expectKeyboardFocus(summary);
});

test('320px Large text keeps the primary navigation readable and header targets reachable', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Requires a narrow phone viewport.');
  await page.setViewportSize({ width: 320, height: 844 });
  await login(page, 'carol');
  await visit(page, '/settings/appearance');
  await page.getByRole('combobox', { name: 'Font size', exact: true }).selectOption('large');
  await page.getByRole('button', { name: 'Save appearance', exact: true }).click();
  await visit(page, '/inbox');
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
  await expect(page.locator('body')).toHaveAttribute('data-nav-ready', '1');

  const primary = page.getByRole('navigation', { name: 'Primary' });
  await expect(primary).toBeVisible();
  const labels = await primary.locator('[data-primary-route]').evaluateAll(links => links.map(link => {
    const node = Array.from(link.childNodes).find(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())!;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const target = link.getBoundingClientRect();
    return { label: node.textContent!.trim(), text: text.toJSON(), target: target.toJSON() };
  }));
  expect(labels.map(({ label }) => label)).toEqual(['Discussions', 'Boards', 'Inbox', 'Messages']);
  for (const { label, text, target } of labels) {
    expect(text.width, label).toBeGreaterThan(0);
    expect(text.left, label).toBeGreaterThanOrEqual(target.left);
    expect(text.right, label).toBeLessThanOrEqual(target.right);
    expect(text.left, label).toBeGreaterThanOrEqual(0);
    expect(text.right, label).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  const controls = page.locator('[data-nav-toggle], .forum-bar-search, .forum-bar-bell, .identity-menu > summary, [data-primary-route], [data-create-trigger]:visible');
  await expect(controls).toHaveCount(9);
  const targets = await controls.evaluateAll(elements => elements.map(element => ({
    label: element.getAttribute('aria-label') || element.textContent?.trim(),
    ...element.getBoundingClientRect().toJSON(),
  })));
  for (const target of targets) {
    expect(target.width, target.label).toBeGreaterThanOrEqual(44);
    expect(target.height, target.label).toBeGreaterThanOrEqual(44);
  }
  writeFileSync(info.outputPath('header-targets.json'), JSON.stringify(targets, null, 2));
  await page.screenshot({ path: info.outputPath('large-text-320.png') });
});

test('the drawer takes over at 860px and restores focus on Escape', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Checks the transition to the phone drawer.');
  await page.setViewportSize({ width: 861, height: 844 });
  await login(page, 'bob');
  await visit(page, '/inbox');
  const toggle = page.getByRole('button', { name: 'Board rail', exact: true });
  if (await toggle.getAttribute('aria-pressed') === 'false') await toggle.click();
  const rail = page.locator('[data-sidebar]');
  const opener = page.locator('[data-nav-toggle]');
  await expect(rail).toBeVisible();
  await expect(opener).toBeHidden();

  await page.setViewportSize({ width: 860, height: 844 });
  await expect(opener).toBeVisible();
  await expect(rail).toBeHidden();
  await opener.press('Enter');
  await expectKeyboardFocus(rail.getByRole('link', { name: 'Close board rail', exact: true }));
  await page.keyboard.press('Escape');
  await expectKeyboardFocus(opener);
  await expect(rail).toBeHidden();

  await page.setViewportSize({ width: 861, height: 844 });
  await expect(opener).toBeHidden();
  await expect(rail).toBeVisible();
});

test.describe('native phone header', () => {
  test.use({ javaScriptEnabled: false });
  test('the phone rail and account disclosure work without JavaScript', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'Checks the native phone header.');
    await login(page, 'carol');
    await visit(page, '/inbox');
    const rail = page.locator('[data-sidebar]');
    await expect(rail).toBeVisible();
    await expect(page.locator('[data-nav-toggle]')).toBeHidden();
    await rail.getByRole('link', { name: 'Browse all tags', exact: true }).tap();
    await expect(page).toHaveURL('/tags');
    await expect(page.getByRole('heading', { name: 'Tags', exact: true })).toBeVisible();

    const menu = page.locator('details.identity-menu');
    const summary = menu.locator(':scope > summary');
    await summary.tap();
    await expect(menu).toHaveJSProperty('open', true);
    await summary.focus();
    await page.keyboard.press('Tab');
    await expectKeyboardFocus(menu.getByRole('link', { name: 'Profile', exact: true }));
    await page.screenshot({ path: info.outputPath('native-account-disclosure.png') });
    await menu.getByRole('link', { name: 'Settings', exact: true }).tap();
    await expect(page).toHaveURL('/settings/account');
  });
});

test('Forum emoji dialog contains keyboard focus and returns it to the right control', async ({ page }, info) => {
  await login(page);
  await visit(page, '/compose?board=general');
  const form = page.locator('form.compose-topic-form');
  const editor = form.locator('textarea[name="body"]');
  await expect(editor).toBeVisible();
  await editor.fill('Local keyboard focus fixture.');

  const insert = form.getByRole('button', { name: 'Insert', exact: true });
  const trigger = form.locator('[data-composer-tool="emoji"]');
  async function openEmoji(key: 'Enter' | 'Space') {
    await insert.press(key);
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAccessibleName('Emoji');
    await trigger.press('Enter');
  }
  await openEmoji('Enter');

  const dialog = form.getByRole('dialog', { name: 'Emoji', exact: true });
  const search = dialog.getByRole('searchbox', { name: 'Search emoji', exact: true });
  const close = dialog.getByRole('button', { name: 'Close emoji', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger).toHaveAttribute('aria-controls', (await dialog.getAttribute('id'))!);
  await expectKeyboardFocus(search);
  await expect(dialog.getByRole('grid', { name: 'Smileys & emotion', exact: true })).toBeVisible();
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.screenshot({ path: info.outputPath('forum-emoji-dialog.png'), animations: 'disabled' });

  await page.keyboard.press('Shift+Tab');
  await expectKeyboardFocus(close);
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.locator('.composer-emoji-cell[tabindex="0"]').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expectKeyboardFocus(insert);

  // Closing explicitly also returns to the visible opener of the group.
  await openEmoji('Space');
  await expect(search).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expectKeyboardFocus(insert);

  // Choosing an emoji returns to the editing task, preserving the draft.
  await openEmoji('Enter');
  await search.fill('tada');
  const party = dialog.getByRole('gridcell', { name: 'Party popper', exact: true });
  await expect(party).toBeVisible();
  await party.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue('Local keyboard focus fixture.🎉');
});

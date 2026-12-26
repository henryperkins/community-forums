import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openTopicDetails } from './composer-discussion-helpers';
import { interceptToolStartup } from './topic-tools-helpers';

/**
 * Release B: composer taxonomy and tag governance. The board hint and the tag
 * prefill in the address, the Primary-first picker with and without
 * JavaScript, Topic details on phones, the placement notice, tag-edit rights in
 * Topic Tools, and contrast. E2E_LAYOUT_BROWSER=webkit runs it in WebKit.
 * The helpers below are copied from subject-discovery-release-a.spec.ts
 * (plan decision 9); folding both specs onto one module is a follow-up.
 */
const ROOT = path.resolve(__dirname, '../..');
const ENGINE = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const EVIDENCE = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/composer-taxonomy-release-b');
const OUT = path.join(EVIDENCE, ENGINE);
test.use({ browserName: ENGINE });
test.describe.configure({ mode: 'serial' });

type Named = { slug: string; name: string };
type Fixture = {
  boards: Record<'open' | 'quiet' | 'staff' | 'private', Named>;
  primary: (Named & { tone: string })[];
  facets: Named[];
  alias: { slug: string; tag: string };
  members: { default: string; large: string; deputy: string };
  topics: { tools: { id: number; slug: string; title: string } };
};
let data: Fixture;

function fixture(command: 'setup' | 'cleanup'): string {
  return execFileSync(process.env.PHP_BINARY ?? 'php', [path.join(__dirname, 'composer-taxonomy-release-b-fixture.php'), command], {
    cwd: ROOT, env: process.env, encoding: 'utf8',
  });
}

test.beforeAll(() => { data = JSON.parse(fixture('setup')); });
test.afterAll(() => { fixture('cleanup'); });

// One sign-in per account per run: login is rate-limited per account.
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
async function signInAs(page: Page, username: string) {
  const email = `${username}@retro.test`;
  const cached = sessions.get(email);
  if (cached) { await page.context().addCookies(cached); return; }
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.locator('form[action="/login"] button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  sessions.set(email, await page.context().cookies());
}
/** Every matched box is a 44 × 44 target. */
async function targets(locator: Locator) {
  expect(await locator.count()).toBeGreaterThan(0);
  for (const target of await locator.all()) {
    const box = (await target.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}
async function capture(page: Page, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}-${test.info().project.name}.png`), animations: 'disabled' });
}

test('the board hint follows the selected board', async ({ page }) => {
  await signInAs(page, data.members.default);
  await page.goto(`/compose?board=${data.boards.open.slug}`);
  const form = page.locator('#compose-topic-form');
  await openTopicDetails(form);
  const hint = form.locator('[data-compose-board-helper]');
  await expect(hint).toHaveText('Public · Any signed-in member can post');
  await expect(form.locator('[name=board_id]')).toHaveAttribute('aria-describedby', /\bcompose-board-helper\b/);
  await form.locator('[name=board_id]').selectOption({ label: data.boards.private.name });
  await expect(hint).toHaveText('Private · Space members can post');
  await capture(page, 'board-hint');
});

test('a saved default board starts a new topic unless a tag prefill needs tags', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/admin/settings');
  const board = page.locator('#admin-default-compose-board');
  const save = page.getByRole('button', { name: 'Save default board' });
  const previous = await board.inputValue();
  await board.selectOption({ label: data.boards.quiet.name });
  await save.click();
  await expect(page.getByText('Default topic board updated.')).toBeVisible();

  try {
    await page.context().clearCookies();
    await signInAs(page, data.members.default);
    await page.goto('/compose');
    const form = page.locator('#compose-topic-form');
    await openTopicDetails(form);
    await expect(form.locator('select[name="board_id"] option:checked')).toHaveText(data.boards.quiet.name);

    // The saved board takes no tags, so a tag page's prefill starts on an open board that does.
    await page.goto(`/compose?tag=${data.facets[0].slug}&return=/discussions`);
    await openTopicDetails(form);
    const chosen = form.locator('select[name="board_id"] option:checked');
    await expect(chosen).not.toHaveText(data.boards.quiet.name);
    await expect(chosen).toHaveAttribute('data-board-tags-enabled', '1');
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(1);
    await expect(form.getByText('Tags are unavailable on this board.')).toBeHidden();
    await capture(page, 'default-board-tag-prefill');
  } finally {
    await page.context().clearCookies();
    await signInAs(page, 'admin');
    await page.goto('/admin/settings');
    await board.selectOption(previous);
    await save.click();
  }
});

test('a board change keeps the tag prefill in the address', async ({ page }) => {
  await signInAs(page, data.members.default);
  const [a, b] = data.facets;
  await page.goto(`/compose?board=${data.boards.open.slug}&tags=${b.slug},${a.slug}&return=/discussions`);
  const form = page.locator('#compose-topic-form');
  await openTopicDetails(form);
  await form.locator('[name=board_id]').selectOption({ label: data.boards.private.name });
  await expect.poll(() => new URL(page.url()).searchParams.get('tags')).toBe([a.slug, b.slug].sort().join(','));
  await page.reload();
  await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(2);
});

test('a rejected tag set reopens Topic details on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, data.members.default);
  // The check above leaves tags for another board, which New in this one would ask about first (ADR 0078).
  await resetDrafts(page);
  await page.goto(`/compose?board=${data.boards.open.slug}`);
  const form = page.locator('#compose-topic-form');
  // Six native boxes: the enhanced picker stops at five.
  await form.evaluate((node) => {
    Array.from(node.querySelectorAll<HTMLInputElement>('[data-tag-checkboxes] input[name="tag_ids[]"]')).slice(0, 6)
      .forEach((box) => { box.checked = true; });
  });
  await form.locator('[name=title]').fill('Bench six tags on a phone');
  await form.getByRole('textbox', { name: 'Topic body' }).fill('Six tags are one too many.');
  const rejected = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/threads');
  await form.getByRole('button', { name: 'Create topic' }).click();
  expect((await rejected).status()).toBe(422);
  const details = page.locator('#compose-topic-form [data-compose-details]');
  await expect.poll(() => details.evaluate((node) => (node as HTMLDetailsElement).open)).toBe(true);
  await expect(page.locator('#err-tag_ids')).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a fixed board without tags keeps a closed Topic details that reads as one at 1440 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAs(page, data.members.default);
    await page.goto(`/compose?board=${data.boards.quiet.slug}&origin=board`);
    const details = page.locator('#compose-topic-form [data-compose-details]');
    expect(await details.evaluate((node) => (node as HTMLDetailsElement).open)).toBe(false);
    await expect(details.locator('.compose-details-dest')).toBeVisible();
    await expect(details.locator(':scope > summary .icon')).toBeVisible();
    await capture(page, 'details-closed-1440');
  });

  test('the hint is visible and nothing overflows at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await signInAs(page, data.members.default);
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    await expect(page.locator('[data-compose-board-helper]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  for (const width of [320, 390]) {
    test(`Primary tags lead and More tags starts closed at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await signInAs(page, data.members.default);
      await page.goto(`/compose?board=${data.boards.open.slug}`);
      const form = page.locator('#compose-topic-form');
      await expect(form.locator('.composer-tags-primary')).toBeVisible();
      await expect(form.locator('#composer-tags-primary-label')).toHaveText('Primary tags');
      const more = form.locator('details.composer-tags-secondary');
      await expect(more.locator('summary')).toHaveText(/More tags \(\d+\)/);
      expect(await more.evaluate((n) => (n as HTMLDetailsElement).open)).toBe(false);
      expect((await more.locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await capture(page, `tags-native-${width}`);
    });
  }

  test('a Secondary prefill opens More tags', async ({ page }) => {
    await signInAs(page, data.members.default);
    await page.goto(`/compose?board=${data.boards.open.slug}&tag=${data.facets[0].slug}`);
    const more = page.locator('#compose-topic-form details.composer-tags-secondary');
    expect(await more.evaluate((n) => (n as HTMLDetailsElement).open)).toBe(true);
    await expect(more.getByRole('checkbox', { name: data.facets[0].name })).toBeChecked();
  });
});

/** Discard the member's server topic draft and every local draft copy, as tag-first's resetDraft() does. */
async function resetDrafts(page: Page) {
  await page.goto('/drafts');
  const token = await page.locator('[name=_token]').first().inputValue();
  expect((await page.request.post('/api/drafts/~2Fthreads/discard', { form: { _token: token } })).status()).toBe(200);
  await page.evaluate(() => {
    Object.keys(localStorage).filter((key) => key.startsWith('rb-draft')).forEach((key) => localStorage.removeItem(key));
  });
}

test.describe('enhanced picker', () => {
  async function picker(page: Page, member = data.members.default) {
    await signInAs(page, member);
    await resetDrafts(page);
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    const form = page.locator('#compose-topic-form');
    await openTopicDetails(form);
    return {
      form,
      picks: form.locator('.composer-tag-quickpicks'),
      limit: form.locator('.composer-tag-limit'),
      search: form.getByRole('combobox', { name: 'Search tags' }),
    };
  }
  const name = (i: number) => data.facets[i].name;

  test('quick-picks, chips and the five-tag limit stay in step with the checkboxes', async ({ page, isMobile }) => {
    const { form, picks, limit, search } = await picker(page);
    const chip = (tag: string) => form.getByRole('button', { name: 'Remove ' + tag });
    const [first, second] = data.primary.map((tag) => picks.getByRole('button', { name: tag.name, exact: true }));
    await expect(form.locator('[data-composer-tags]')).toHaveAttribute('aria-describedby', 'composer-tags-hint');
    await expect(search).toHaveAttribute('aria-describedby', /^topic-tag-options-\d+-count$/);
    await expect(limit).toHaveText('Optional · choose up to 5 tags.');
    await expect(form.locator('.composer-tags-hint')).toBeHidden();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    // Beside its own button a pressed tag needs no chip as well; a phone lists all of them.
    await expect(chip(data.primary[0].name)).toHaveCount(isMobile ? 1 : 0);
    await expect(limit).toHaveText('1 of 5 tags selected.');
    for (const i of [0, 1, 2, 3]) {
      await search.fill(name(i));
      await form.getByRole('option', { name: name(i), exact: true }).click();
    }
    await expect(limit).toHaveText('5 of 5 tags selected — remove a tag to choose another.');
    await expect(second).toBeDisabled();
    await expect(first).toBeEnabled();
    await search.fill(name(4));
    await expect(form.getByRole('option', { name: name(4), exact: true })).toHaveAttribute('aria-disabled', 'true');
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(5);
    await expect(form.locator('input[name="tag_ids[]"]:disabled')).toHaveCount(0);
    await chip(name(0)).click();
    await expect(limit).toHaveText('4 of 5 tags selected.');
    await expect(second).toBeEnabled();

    // Finish choosing tags before returning to the writer. On phones the
    // open destination disclosure overlays the editor and its tools.
    if (isMobile) {
      const details = form.locator('details[data-compose-details]');
      await details.locator(':scope > summary').click();
      await expect(details).not.toHaveAttribute('open');
    }
    for (const [menuName, item] of [['Format', /^Bold/], ['Insert', /^Link/]] as const) {
      const toggle = form.getByRole('button', { name: menuName, exact: true });
      const menu = form.getByRole('group', { name: menuName, exact: true });
      await toggle.click();
      await expect(menu.getByRole('button', { name: item })).toBeInViewport({ ratio: 1 });
      await toggle.click();
      await expect(menu).toBeHidden();
    }
    await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(4);
  });

  test('a rejected six-tag topic keeps six chips and says how many to remove', async ({ page }) => {
    const { form, picks, limit, search } = await picker(page);
    const six = [...data.primary, ...data.facets.slice(0, 3)].map((tag) => `[data-tag-slug="${tag.slug}"] input`).join(', ');
    // The picker stops at five, so check the native boxes directly, as a stale page or another client could.
    await form.locator(six).evaluateAll((boxes) => boxes.forEach((box) => { (box as HTMLInputElement).checked = true; }));
    await form.locator('[name=title]').fill('Bench six subjects ' + Date.now());
    await form.getByRole('textbox', { name: 'Topic body' }).fill('Keep every subject after the rejection.');
    await form.getByRole('button', { name: 'Create topic', exact: true }).click();
    await expect(form.locator('#err-tag_ids')).toHaveText('Remove one tag to create this topic.');
    await expect(form.locator('#err-tag_ids')).toBeFocused();
    await expect(form.locator('[data-composer-tags]')).toHaveAttribute('aria-describedby', 'composer-tags-hint err-tag_ids');
    await expect(search).toHaveAttribute('aria-describedby', /^topic-tag-options-\d+-count err-tag_ids$/);
    await expect(search).toHaveAttribute('aria-invalid', 'true');
    await openTopicDetails(form);
    await expect(form.locator('.composer-tag-chips button')).toHaveCount(6);
    await expect(limit).toHaveText('6 of 5 tags selected — remove 1 to create this topic.');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toBeEnabled();
    await search.fill(name(4));
    await expect(form.getByRole('option', { name: name(4), exact: true })).toHaveAttribute('aria-disabled', 'true');
  });

  // A tap outside closes the panel like a menu on a phone, and took the reason with it.
  test('on a phone the panel stays open until refused tags are put right', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    const { form } = await picker(page);
    const seven = [...data.primary, ...data.facets].slice(0, 7);
    expect(seven).toHaveLength(7);
    await form.locator(seven.map((tag) => `[data-tag-slug="${tag.slug}"] input`).join(', ')).evaluateAll((boxes) => boxes.forEach((box) => { (box as HTMLInputElement).checked = true; }));
    await form.locator('[name=title]').fill('Bench seven subjects ' + Date.now());
    await form.getByRole('textbox', { name: 'Topic body' }).fill('Keep every subject after the rejection.');
    await form.getByRole('button', { name: 'Create topic', exact: true }).click();
    const details = form.locator('details[data-compose-details]'), error = form.locator('#err-tag_ids'), chips = form.locator('.composer-tag-chips button');
    const outside = () => page.locator('.writing-page-heading h1').tap();
    await expect(error).toHaveText('Remove 2 tags to create this topic.');
    for (const left of [7, 6]) {
      await expect(chips).toHaveCount(left);
      await outside();
      await expect(details, `${left} tags`).toHaveJSProperty('open', true);
      await expect(error, `${left} tags`).toBeVisible();
      await chips.first().tap();
    }
    await expect(chips).toHaveCount(5);
    await outside();
    await expect(details, 'five tags are allowed').toHaveJSProperty('open', false);

    // It is still the member's to put away before that.
    await details.locator(':scope > summary').tap();
    await expect(details).toHaveJSProperty('open', true);
    await page.locator('.composer-tag-chips button').first().focus();
    await page.keyboard.press('Escape');
    await expect(details).toHaveJSProperty('open', false);
  });

  test('aliases match, selected matches are distinct from a miss, and Enter stays editorial', async ({ page }) => {
    const { form, search } = await picker(page);
    await search.fill(data.alias.slug);
    const option = form.getByRole('option', { name: `${data.facets[1].name} (matches “${data.alias.slug}”)` });
    await expect(option).toBeVisible();
    await option.click();
    for (const query of [data.alias.slug, data.facets[1].name]) {
      await search.fill(query);
      await expect(form.locator('.composer-tag-empty')).toHaveText('All matching tags are already selected.');
      await expect(form.getByRole('listbox')).toBeHidden();
    }
    await search.fill('zz-no-such-subject');
    await expect(form.locator('.composer-tag-empty')).toHaveText('No existing tag matches “zz-no-such-subject”. Tags are curated by staff — try another search or continue without another tag.');
    await expect(form.getByRole('listbox')).toBeHidden();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/compose\?/);
  });

  for (const width of [320, 390]) {
    test(`a prefill on a board without tags keeps the title reachable at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await signInAs(page, data.members.default);
      await resetDrafts(page);
      await page.goto(`/compose?board=${data.boards.quiet.slug}&tag=${data.facets[0].slug}`);
      const form = page.locator('#compose-topic-form');
      const details = form.locator('[data-compose-details]');
      await expect(form).toHaveAttribute('data-writing-layout', 'page');
      await expect(details).not.toHaveAttribute('open', '');
      await form.locator('[name=title]').click();
      await expect(form.locator('[name=title]')).toBeFocused();
      await openTopicDetails(form);
      await form.locator('[name=board_id]').selectOption({ label: data.boards.open.name });
      await expect(form.getByRole('combobox', { name: 'Search tags' })).toBeEnabled();
      await expect(form.locator(`[data-tag-slug="${data.facets[0].slug}"] input`)).toBeChecked();
    });
  }

  test('Escape and focus departure dismiss results from chips and quick-picks', async ({ page }) => {
    const { form, picks, search } = await picker(page);
    const quick = picks.getByRole('button', { name: data.primary[0].name, exact: true });
    await quick.click();
    // One that has no button of its own has a chip at every width.
    await search.fill(name(4));
    await form.getByRole('option', { name: name(4), exact: true }).click();
    const chip = form.getByRole('button', { name: 'Remove ' + name(4) });
    const list = form.getByRole('listbox');
    for (const control of [chip, quick]) {
      await search.fill('a');
      await expect(list).toBeVisible();
      await control.focus();
      await expect(list).toBeVisible();
      await control.press('Escape');
      await expect(list).toBeHidden();
      await expect(search).toBeFocused();
      await search.fill('a');
      await expect(list).toBeVisible();
      await control.focus();
      await form.locator('[name=board_id]').focus();
      await expect(list).toBeHidden();
    }
  });

  test('the list stays open while focus is inside it and closes outside', async ({ page }) => {
    const { form, search } = await picker(page);
    await search.fill('a');
    const list = form.getByRole('listbox');
    await expect(list).toBeVisible();
    await list.focus();
    await expect(list).toBeVisible();
    await list.press('Escape');
    await expect(list).toBeHidden();
    await search.fill('a');
    await expect(list).toBeVisible();
    // On phones the open Topic details panel covers the title, so click inside the panel, outside the picker.
    await form.locator('.composer-tags > legend').click();
    await expect(list).toBeHidden();
  });

  test('a resumed draft redraws the quick-picks and chips', async ({ page, isMobile }) => {
    const { form, picks } = await picker(page);
    await picks.getByRole('button', { name: data.primary[1].name, exact: true }).click();
    await form.locator('[name=title]').fill('Bench resume the picker ' + Date.now());
    const id = await form.locator(`[data-tag-slug="${data.primary[1].slug}"] input`).inputValue();
    await expect.poll(async () => (await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft?.metadata?.state?.fields?.tag_ids?.map(String)).toEqual([id]);
    await page.goto('/drafts');
    await page.getByRole('link', { name: 'Resume', exact: true }).first().click();
    await openTopicDetails(form);
    await expect(picks.getByRole('button', { name: data.primary[1].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByRole('button', { name: 'Remove ' + data.primary[1].name })).toHaveCount(isMobile ? 1 : 0);
  });

  test('the picker passes axe in dark mode with Large text', async ({ page }) => {
    await picker(page, data.members.large);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await capture(page, 'picker-dark-large');
  });
});

/** Save six tags from Topic Tools and check the rejection keeps every choice on screen. */
async function rejectSixTopicTags(page: Page, width: number, mode: 'js' | 'nojs' | 'app-blocked') {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
  await signInAs(page, data.members.default);
  const topic = data.topics.tools;
  await page.goto(`/t/${topic.id}-${topic.slug}`);
  const tools = page.locator('.topic-tools');
  if (mode !== 'nojs') {
    await page.getByRole('button', { name: /^Topic tools/ }).click();
  } else {
    // Without JavaScript Topic Tools stay closed at every width until the
    // head's link targets them (thread-view audit U18).
    await page.locator('[data-topic-tools-fallback]').click();
  }
  const tags = tools.locator('details[data-topic-tools-section="tags"]');
  if (!await tags.evaluate((node) => (node as HTMLDetailsElement).open)) await tags.locator(':scope > summary').click();
  // The topic carries two facets; four more make six.
  for (const tag of [...data.primary, data.facets[2]]) await tags.getByRole('checkbox', { name: tag.name }).check();
  let scriptBlocked = false;
  if (mode === 'app-blocked') {
    // Let the initial drawer open normally; only the returned page loses app.js.
    await interceptToolStartup(page, `/t/${topic.id}/tags`, async route => {
      scriptBlocked = true;
      await route.abort();
    });
  }
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && /^\/t\/\d+\/tags$/.test(new URL(r.url()).pathname));
  await tags.getByRole('button', { name: 'Save tags' }).click();
  expect((await saved).status()).toBe(422);
  const error = page.locator(`#err-thread-tags-${topic.id}`);
  await expect(tools).toBeVisible();
  expect(await tags.evaluate((node) => (node as HTMLDetailsElement).open)).toBe(true);
  await expect(error).toBeVisible();
  await expect(error).toHaveText('Remove one tag to save tags.');
  const correction = tools.locator('input[name="tag_ids[]"]').first();
  await expect(correction).toHaveAttribute('aria-describedby', `thread-tags-hint-${topic.id} err-thread-tags-${topic.id}`);
  await expect(correction).toHaveAttribute('aria-invalid', 'true');
  await expect(tools.locator('input[name="tag_ids[]"]:checked')).toHaveCount(6);
  if (mode === 'js') await expect(error).toBeFocused();
  if (mode === 'app-blocked') {
    expect(scriptBlocked).toBe(true);
    await expect(page.locator('[data-thread-study]')).not.toHaveAttribute('data-thread-enhanced', '1');
    await expect(tools).toHaveCSS('position', 'static');
    await expect(error).toBeInViewport();
  }
  await capture(page, `topic-tools-422-${width}-${mode}`);
}

test.describe('Topic Tools tag limit', () => {
  for (const width of [390, 1280]) {
    test(`a six-tag save stays on screen with JavaScript at ${width} px`, async ({ page }) => {
      await rejectSixTopicTags(page, width, 'js');
    });
  }
});

test('a rejected mobile tag save stays visible when app.js fails to load', async ({ page }) => {
  await rejectSixTopicTags(page, 390, 'app-blocked');
});

test.describe('Topic Tools tag limit without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  for (const width of [390, 1280]) {
    test(`a six-tag save stays on screen without JavaScript at ${width} px`, async ({ page }) => {
      await rejectSixTopicTags(page, width, 'nojs');
    });
  }
});

test('a complete Retro palette keeps its writer aliases', async ({ page }) => {
  theming('theming-remediation-fixture.php');
  const identity = (...args: string[]) => execFileSync(process.env.PHP_BINARY ?? 'php', [
    path.join(__dirname, 'branding-identity-fixture.php'), ...args,
  ], { cwd: ROOT, env: process.env, encoding: 'utf8' });
  identity('set', JSON.stringify({
    brand_theme_preset: 'retro', brand_color_primary: '#8f3d12', brand_color_accent: '#b0611c',
  }));
  try {
    identity('member', data.members.default, JSON.stringify({ theme: 'dark' }));
    await signInAs(page, data.members.default);
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    const aliases = await page.locator('#compose-topic-form').evaluate((form) => {
      const names = ['--surface-raised', '--surface-soft', '--surface-sunken', '--text-strong', '--text-body', '--text-faint'];
      const read = (node: Element) => Object.fromEntries(names.map((name) => [name, getComputedStyle(node).getPropertyValue(name).trim()]));
      return { root: read(document.documentElement), writer: read(form) };
    });
    expect(aliases.root).toEqual({
      '--surface-raised': '#30251a', '--surface-soft': '#403122', '--surface-sunken': '#382c20',
      '--text-strong': '#fff7dc', '--text-body': '#f0dfbd', '--text-faint': '#c4ae8a',
    });
    expect(aliases.writer).toEqual(aliases.root);
  } finally {
    identity('member', data.members.default, JSON.stringify({ theme: null }));
    theming('theming-remediation-fixture.php');
    theming('branding-identity-fixture.php');
  }
});

// ---- Contrast in every appearance (Task 12). Copied from the Release A spec (plan decision 9). ----

async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'));
}
function theming(script: 'theming-remediation-fixture.php' | 'branding-identity-fixture.php') {
  execFileSync(process.env.PHP_BINARY ?? 'php', [path.join(__dirname, script), 'reset'], { cwd: ROOT, env: process.env, encoding: 'utf8' });
}
const CONTRAST: [string, string, 'text' | 'mark', number][] = [
  ['board hint', '.compose-board-helper', 'text', 4.5],
  ['quick-pick', '.composer-tag-quickpick[aria-pressed="false"]', 'text', 4.5],
  ['hovered quick-pick', '.composer-tag-quickpick[aria-pressed="false"]:hover', 'text', 4.5],
  ['pressed quick-pick', '.composer-tag-quickpick[aria-pressed="true"]', 'text', 4.5],
  ['Primary dot', '.composer-tag-quickpick .primary-tag-dot', 'mark', 3],
  ['chip', '.composer-tag-chips .chip', 'text', 4.5],
  ['count line', '.composer-tag-limit', 'text', 4.5],
  ['no-match line', '.composer-tag-empty', 'text', 4.5],
  ['More tags', '.composer-tags-secondary > summary', 'text', 4.5],
  ['Topic Tools error', '.topic-tools .field-error', 'text', 4.5],
];
/** WCAG contrast of each rendered cue against the colour actually behind it, measured in the page. */
async function contrast(page: Page) {
  return page.evaluate(async (checks) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const channels = (value: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    };
    const over = (fg: number[], bg: number[]) => fg.slice(0, 3).map((v, i) => Math.round(v * (fg[3] / 255) + bg[i] * (1 - fg[3] / 255)));
    const imageUrl = (value: string) => {
      const match = value.match(/url\(\s*(['"]?)(.*?)\1\s*\)/);
      return match ? new URL(match[2], location.href).href : null;
    };
    // The fixture's texture is one opaque red pixel, so its real colour can be
    // sampled exactly. A non-uniform image remains unscored and fails below;
    // it is never replaced with white or quietly excluded from the assertions.
    const watched = new Set<Element>();
    for (const [, selector] of checks) {
      for (const el of Array.from(document.querySelectorAll(selector)).filter((node) => node.getClientRects().length > 0)) {
        for (let node: Element | null = el; node; node = node.parentElement) watched.add(node);
      }
    }
    const urls = new Set<string>();
    for (const el of watched) {
      const value = getComputedStyle(el).backgroundImage;
      const url = value === 'none' ? null : imageUrl(value);
      if (url) urls.add(url);
    }
    const textures = new Map<string, number[] | null>();
    await Promise.all(Array.from(urls, async (url) => {
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (image.naturalWidth !== 1 || image.naturalHeight !== 1) {
          textures.set(url, null);
          return;
        }
        ctx.clearRect(0, 0, 1, 1);
        ctx.drawImage(image, 0, 0, 1, 1);
        textures.set(url, Array.from(ctx.getImageData(0, 0, 1, 1).data));
      } catch {
        textures.set(url, null);
      }
    }));
    // Every semi-transparent layer up to the nearest opaque ancestor, composited
    // from the outside in. A sampled image is composited over its own colour.
    const background = (el: Element | null): { rgb: number[] | null; image: boolean } => {
      const layers: number[][] = [];
      let base = [255, 255, 255];
      let image = false;
      for (let node = el; node; node = node.parentElement) {
        // A pill is drawn lower than its target, by a layer of its own behind its words.
        const drawn = getComputedStyle(node, '::before');
        if (drawn.content !== 'none' && drawn.position === 'absolute' && drawn.zIndex === '-1') {
          const layer = channels(drawn.backgroundColor);
          if (layer[3] === 255) { base = layer.slice(0, 3); break; }
          if (layer[3] > 0) layers.push(layer);
        }
        const style = getComputedStyle(node);
        const c = channels(style.backgroundColor);
        if (style.backgroundImage !== 'none') {
          image = true;
          const url = imageUrl(style.backgroundImage);
          const texture = url ? textures.get(url) : null;
          if (!texture) return { rgb: null, image };
          if (c[3] === 255) base = over(texture, c);
          else if (texture[3] === 255) base = texture.slice(0, 3);
          else return { rgb: null, image };
          break;
        }
        if (c[3] === 255) { base = c.slice(0, 3); break; }
        if (c[3] > 0) layers.push(c);
      }
      for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
      return { rgb: [...base, 255], image };
    };
    const luminance = (rgb: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const pairs: { name: string; minimum: number; ratio: number | null; foreground: number[]; background: number[] | null; onImage: boolean }[] = [];
    for (const [name, selector, kind, minimum] of checks) {
      // Only what is on screen: a hidden no-match line or a collapsed control is not read.
      for (const el of Array.from(document.querySelectorAll(selector)).filter((node) => node.getClientRects().length > 0)) {
        const style = getComputedStyle(el);
        const bg = background(kind === 'mark' ? el.parentElement : el);
        const foreground = channels(kind === 'mark' ? style.backgroundColor : style.color);
        const fg = bg.rgb ? over(foreground, bg.rgb) : foreground.slice(0, 3);
        pairs.push({
          name, minimum, ratio: bg.rgb ? ratio(fg, bg.rgb) : null, foreground: fg,
          background: bg.rgb ? bg.rgb.slice(0, 3) : null, onImage: bg.image,
        });
      }
    }
    return pairs;
  }, CONTRAST);
}
async function activatePackage(page: Page) {
  await page.goto('/admin/themes');
  const row = page.locator('tbody tr').filter({ has: page.locator('code', { hasText: /^acme\/theme-evidence$/ }) });
  await row.locator('[name="current_password"]').fill('password123');
  await row.locator('form[action$="/activate"]').evaluate(async (form) => {
    await Promise.all(form.getAnimations().map((animation) => animation.finished));
  });
  await row.getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Theme activated.');
}
async function publishPrimary(page: Page, colour: string) {
  await page.goto('/admin/branding');
  await page.locator('[name="color_primary"]').fill(colour);
  const submit = async () => {
    const posted = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/admin/branding');
    const committed = page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() });
    await page.getByRole('button', { name: 'Publish branding', exact: true }).click();
    const response = await posted;
    await committed;
    await page.waitForLoadState('load');
    return response.status();
  };
  let status = await submit();
  if (status === 422 && await page.locator('.branding-contrast-warning').count() > 0) {
    await page.locator('[name="contrast_ack"]').check();
    status = await submit();
  }
  expect(status).toBe(303);
}
/**
 * Every Release B cue in one appearance, signed in as composer (who may edit the tools
 * topic's tags). Explicit dark is the data-theme attribute, as the Release A spec sets it.
 */
async function measureAppearance(browser: Browser, baseURL: string | undefined, appearance: string, colorScheme: 'light' | 'dark', explicitDark: boolean) {
  const options = { baseURL, viewport: { width: 1280, height: 900 }, colorScheme };
  const context = await browser.newContext(options);
  const plain = await browser.newContext({ ...options, javaScriptEnabled: false });
  const dark = async (page: Page) => {
    if (explicitDark) await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  };
  try {
    const page = await context.newPage();
    await signInAs(page, data.members.default);
    await resetDrafts(page);
    const results: Awaited<ReturnType<typeof contrast>> = [];
    // The composer: unpressed quick-picks and their dots first, then all three tones pressed with a chip beside them, then a miss.
    await page.goto(`/compose?board=${data.boards.open.slug}`);
    await dark(page);
    const form = page.locator('#compose-topic-form');
    await openTopicDetails(form);
    await settled(page);
    results.push(...await contrast(page));
    // A dark package may keep the light tag palette. The hover layer changes
    // the surface behind both the label and dot before anything is selected.
    await form.locator('.composer-tag-quickpick[aria-pressed="false"]').first().hover();
    await settled(page);
    results.push(...await contrast(page));
    for (const tag of data.primary) await form.locator('.composer-tag-quickpicks').getByRole('button', { name: tag.name, exact: true }).click();
    await form.getByRole('combobox', { name: 'Search tags' }).fill(data.facets[0].name);
    await form.getByRole('option', { name: data.facets[0].name, exact: true }).click();
    await settled(page);
    results.push(...await contrast(page));
    await form.getByRole('combobox', { name: 'Search tags' }).fill('zz-no-such-subject');
    await expect(form.locator('.composer-tag-empty')).toBeVisible();
    results.push(...await contrast(page));
    // More tags: with JavaScript it sits inside the hidden native list.
    const native = await plain.newPage();
    await signInAs(native, data.members.default);
    await native.goto(`/compose?board=${data.boards.open.slug}`);
    await dark(native);
    results.push(...await contrast(native));
    // The Topic Tools error after a rejected six-tag save.
    const topic = data.topics.tools;
    await page.goto(`/t/${topic.id}-${topic.slug}`);
    await page.getByRole('button', { name: /^Topic tools/ }).click();
    const tags = page.locator('.topic-tools details[data-topic-tools-section="tags"]');
    if (!await tags.evaluate((node) => (node as HTMLDetailsElement).open)) await tags.locator(':scope > summary').click();
    for (const tag of [...data.primary, data.facets[2]]) await tags.getByRole('checkbox', { name: tag.name }).check();
    await tags.getByRole('button', { name: 'Save tags' }).click();
    await expect(page.locator(`#err-thread-tags-${topic.id}`)).toBeVisible();
    await dark(page);
    await settled(page);
    results.push(...await contrast(page));
    await resetDrafts(page);
    return results.map((pair) => ({ appearance, ...pair }));
  } finally {
    await plain.close();
    await context.close();
  }
}

test('every picker, hint and Topic Tools cue keeps its contrast in each appearance', async ({ browser, baseURL }) => {
  test.setTimeout(300000);
  const all = [
    ...await measureAppearance(browser, baseURL, 'light', 'light', false),
    ...await measureAppearance(browser, baseURL, 'explicit dark', 'light', true),
    ...await measureAppearance(browser, baseURL, 'system dark', 'dark', false),
  ];
  // An active package with operator branding, as branding-palettes.spec.ts sets it up.
  const admin = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  try {
    const ap = await admin.newPage();
    await signInAs(ap, 'admin');
    await activatePackage(ap);
    await publishPrimary(ap, '#005fcc');
    all.push(...await measureAppearance(browser, baseURL, 'package and branding', 'light', false));
  } finally {
    await admin.close();
    theming('theming-remediation-fixture.php');
    theming('branding-identity-fixture.php');
  }
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE, `contrast-${ENGINE}.json`), JSON.stringify(all, null, 2) + '\n');
  for (const appearance of ['light', 'explicit dark', 'system dark', 'package and branding']) {
    const measured = new Set(all.filter((pair) => pair.appearance === appearance).map((pair) => pair.name));
    for (const [name] of CONTRAST) {
      expect(measured.has(name), `${appearance}: ${name} was measured`).toBe(true);
    }
  }
  for (const appearance of ['light', 'explicit dark', 'system dark']) {
    expect(all.filter((pair) => pair.appearance === appearance && pair.onImage), `${appearance} has no background image`).toEqual([]);
  }
  // Image-backed pairs are scored against the sampled texture too. A null ratio
  // means the image was not one uniform pixel and must not disappear silently.
  for (const pair of all) {
    const detail = `${pair.appearance}: ${pair.name} ${pair.foreground} on ${pair.background}${pair.onImage ? ' (image-backed)' : ''}`;
    expect(pair.ratio, `${detail} has a measurable background`).not.toBeNull();
    if (pair.ratio !== null) expect(pair.ratio, detail).toBeGreaterThanOrEqual(pair.minimum);
  }

  if (ENGINE === 'chromium') {
    // Playwright emulates forced colours only in Chromium.
    const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
    try {
      const page = await context.newPage();
      await signInAs(page, data.members.default);
      await resetDrafts(page);
      await page.goto(`/compose?board=${data.boards.open.slug}`);
      const form = page.locator('#compose-topic-form');
      await openTopicDetails(form);
      await form.locator('.composer-tag-quickpicks').getByRole('button', { name: data.primary[0].name, exact: true }).click();
      await page.emulateMedia({ forcedColors: 'active' });
      const forced = await page.evaluate(() => {
        const pressed = document.querySelector('.composer-tag-quickpick[aria-pressed="true"]')!;
        // The pill is drawn by a layer behind its words.
        const border = getComputedStyle(pressed, '::before');
        return {
          pressedBorder: border.borderTopStyle === 'none' ? 0 : parseFloat(border.borderTopWidth),
          dots: Array.from(document.querySelectorAll('.composer-tag-quickpick .primary-tag-dot')).map((dot) => {
            const style = getComputedStyle(dot);
            const box = dot.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && (parseFloat(style.borderTopWidth) >= 1 || !/rgba\(0, 0, 0, 0\)|transparent/.test(style.backgroundColor));
          }),
        };
      });
      expect(forced.pressedBorder).toBeGreaterThanOrEqual(1);
      expect(forced.dots.length).toBeGreaterThan(0);
      expect(forced.dots.every(Boolean)).toBe(true);
      await resetDrafts(page);
    } finally { await context.close(); }
  }
});

test('only an eligible editor sees the tag form and a staff save appears in the audit log', async ({ page }) => {
  const { id, slug } = data.topics.tools;
  const topic = `/t/${id}-${slug}`;
  const action = `/t/${id}/tags`;
  const form = page.locator(`form[action="${action}"]`);
  await signInAs(page, data.members.large);
  await page.goto(topic);
  await expect(form).toHaveCount(0);

  await page.context().clearCookies();
  await signInAs(page, 'admin');
  await page.goto(topic);
  await page.getByRole('button', { name: /^Topic tools/ }).click();
  await page.locator('[data-topic-tools-section="tags"] > summary').click();
  await expect(form).toBeVisible();
  await form.getByRole('checkbox', { name: data.primary[0].name }).check();
  const saved = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === action);
  await form.getByRole('button', { name: 'Save tags' }).click();
  expect((await saved).status()).toBe(303);

  await page.goto(`/admin/audit?action=update_thread_tags&target_type=thread&target_id=${id}`);
  const audit = page.getByRole('row').filter({ hasText: 'Updated topic tags' });
  await expect(audit).toHaveCount(1);
  await expect(audit).toContainText(`Thread #${id}`);
  await expect(audit).toContainText('Tag IDs');
});

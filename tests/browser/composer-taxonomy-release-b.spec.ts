import AxeBuilder from '@axe-core/playwright';
import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openTopicDetails } from './composer-discussion-helpers';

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

  test('quick-picks, chips and the five-tag limit stay in step with the checkboxes', async ({ page }) => {
    const { form, picks, limit, search } = await picker(page);
    const [first, second] = data.primary.map((tag) => picks.getByRole('button', { name: tag.name, exact: true }));
    await expect(limit).toHaveText('Optional · choose up to 5 tags.');
    await expect(form.locator('.composer-tags-hint')).toBeHidden();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByRole('button', { name: 'Remove ' + data.primary[0].name })).toBeVisible();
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
    await form.getByRole('button', { name: 'Remove ' + name(0) }).click();
    await expect(limit).toHaveText('4 of 5 tags selected.');
    await expect(second).toBeEnabled();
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
    await openTopicDetails(form);
    await expect(form.locator('.composer-tag-chips button')).toHaveCount(6);
    await expect(limit).toHaveText('6 of 5 tags selected — remove 1 to create this topic.');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(picks.getByRole('button', { name: data.primary[0].name, exact: true })).toBeEnabled();
    await search.fill(name(4));
    await expect(form.getByRole('option', { name: name(4), exact: true })).toHaveAttribute('aria-disabled', 'true');
  });

  test('aliases match, a miss says so, and Enter never submits', async ({ page }) => {
    const { form, search } = await picker(page);
    await search.fill(data.alias.slug);
    await expect(form.getByRole('option', { name: `${data.facets[1].name} (matches “${data.alias.slug}”)` })).toBeVisible();
    await search.fill('zz-no-such-subject');
    await expect(form.locator('.composer-tag-empty')).toHaveText('No existing tag matches “zz-no-such-subject”. Tags are curated by staff — pick a broad subject above or continue without another tag.');
    await expect(form.getByRole('listbox')).toBeHidden();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/compose\?/);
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

  test('a resumed draft redraws the quick-picks and chips', async ({ page }) => {
    const { form, picks } = await picker(page);
    await picks.getByRole('button', { name: data.primary[1].name, exact: true }).click();
    await form.locator('[name=title]').fill('Bench resume the picker ' + Date.now());
    const id = await form.locator(`[data-tag-slug="${data.primary[1].slug}"] input`).inputValue();
    await expect.poll(async () => (await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft?.metadata?.state?.fields?.tag_ids?.map(String)).toEqual([id]);
    await page.goto('/drafts');
    await page.getByRole('link', { name: 'Resume', exact: true }).first().click();
    await openTopicDetails(form);
    await expect(picks.getByRole('button', { name: data.primary[1].name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByRole('button', { name: 'Remove ' + data.primary[1].name })).toBeVisible();
  });

  test('the picker passes axe in dark mode with Large text', async ({ page }) => {
    await picker(page, data.members.large);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await capture(page, 'picker-dark-large');
  });
});

/** Save six tags from Topic Tools and check the rejection keeps every choice on screen. */
async function rejectSixTopicTags(page: Page, width: number, js: boolean) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
  await signInAs(page, data.members.default);
  const topic = data.topics.tools;
  await page.goto(`/t/${topic.id}-${topic.slug}`);
  const tools = page.locator('.topic-tools');
  if (js) {
    await page.getByRole('button', { name: /^Topic tools/ }).click();
  } else if (width === 390) {
    await page.locator('[data-topic-tools-fallback]').click();
  } // Without JavaScript at 1280 px, Topic Tools is shown inline and its fallback link is hidden.
  const tags = tools.locator('details[data-topic-tools-section="tags"]');
  if (!await tags.evaluate((node) => (node as HTMLDetailsElement).open)) await tags.locator(':scope > summary').click();
  // The topic carries two facets; four more make six.
  for (const tag of [...data.primary, data.facets[2]]) await tags.getByRole('checkbox', { name: tag.name }).check();
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && /^\/t\/\d+\/tags$/.test(new URL(r.url()).pathname));
  await tags.getByRole('button', { name: 'Save tags' }).click();
  expect((await saved).status()).toBe(422);
  const error = page.locator(`#err-thread-tags-${topic.id}`);
  await expect(tools).toBeVisible();
  expect(await tags.evaluate((node) => (node as HTMLDetailsElement).open)).toBe(true);
  await expect(error).toHaveText('Remove one tag to save tags.');
  await expect(tools.locator('input[name="tag_ids[]"]:checked')).toHaveCount(6);
  if (js) await expect(error).toBeFocused();
  await capture(page, `topic-tools-422-${width}-${js ? 'js' : 'nojs'}`);
}

test.describe('Topic Tools tag limit', () => {
  for (const width of [390, 1280]) {
    test(`a six-tag save stays on screen with JavaScript at ${width} px`, async ({ page }) => {
      await rejectSixTopicTags(page, width, true);
    });
  }
});

test.describe('Topic Tools tag limit without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  for (const width of [390, 1280]) {
    test(`a six-tag save stays on screen without JavaScript at ${width} px`, async ({ page }) => {
      await rejectSixTopicTags(page, width, false);
    });
  }
});


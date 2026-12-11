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


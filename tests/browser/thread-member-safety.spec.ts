import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Member safety in the thread view — Stage 1 of the 9 December 2026 audit.
 *
 *   D1  Delete asks before it submits; Keep it and Escape cancel to ⋯.
 *   D8  Deleting a reply returns to the page that held it, with focused feedback.
 *   D2  Discard empties the reply box but keeps both draft copies until its
 *       Undo window closes.
 *
 * Runs against tests/browser/thread-view-fixture.php and
 * tests/browser/thread-member-safety-fixture.php (a three-page topic with the
 * member's replies on page 3). Both reseed before every test.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-member-safety.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-member-safety.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/thread-view-stage1-2026-12-08');
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';

type Safety = {
  ledger: string;
  ledger_id: number;
  elladan_posts: number[];
  unread_post: number;
  own_topic: string;
  last_word: string;
  last_word_post: number;
};

function seed(): Safety {
  const env = { ...process.env, DB_DATABASE: database };
  execFileSync('php', ['tests/browser/thread-view-fixture.php'], { cwd: repoRoot, env });
  return JSON.parse(execFileSync('php', ['tests/browser/thread-member-safety-fixture.php'], { cwd: repoRoot, env }).toString().trim()) as Safety;
}

function setWysiwygComposer(enabled: boolean): void {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$settings = new \\App\\Repository\\SettingRepository($db);
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
$features['wysiwyg_composer'] = ${enabled ? 'true' : 'false'};
$settings->set('features', $features);
`;
  execFileSync('php', ['-r', php], { cwd: repoRoot, env: { ...process.env, DB_DATABASE: database } });
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', 'elladan@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const scheme = process.env.RB_COLOR_SCHEME === 'dark' ? 'dark' : 'light';
  const dir = path.join(OUT, `${info.project.name}-${scheme}`);
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running')).catch(() => undefined);
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

let safety: Safety;

test.beforeEach(() => {
  safety = seed();
});

/**
 * A one-page topic that ends in the member's one-line reply: that reply stands
 * directly above the sticky reply box, so its menu runs down into the box. Opens
 * the confirmation there and proves its button takes the pointer. A trial click
 * runs every actionability check, including that the button itself receives the
 * click rather than the reply box drawn over it.
 */
async function expectLastPostConfirmationReachable(page: Page): Promise<void> {
  const target = safety.last_word_post;
  await page.goto(`${safety.last_word}#p${target}`);
  await expect(page.locator('article[data-post]').last()).toHaveAttribute('id', `p${target}`);
  const post = page.locator(`#p${target}`);
  await post.locator('[data-post-menu] > summary').click({ timeout: 5000 });
  await post.locator('[data-post-delete] > summary').click({ timeout: 5000 });
  await post.getByRole('button', { name: 'Delete reply' }).click({ trial: true, timeout: 5000 });
}

test.describe('D1 · delete asks first', () => {
  test('Delete opens a confirmation and submits nothing; Keep it and Escape return to ⋯', async ({ page }, info) => {
    const deletes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/posts\/\d+\/delete$/.test(request.url())) deletes.push(request.url());
    });
    await signIn(page);
    const target = safety.elladan_posts[0];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    const more = post.locator('[data-post-menu] > summary');
    const confirm = post.locator('[data-post-delete]');

    await more.click();
    await confirm.locator(':scope > summary').click();
    await expect(confirm.locator('.post-delete-question')).toHaveText('Delete this reply? You can’t undo this.');
    await expect(confirm.getByRole('button', { name: 'Delete reply' })).toBeVisible();
    await expect(confirm.getByRole('button', { name: 'Keep it' })).toBeVisible();
    await shot(page, info, 'd1-delete-confirmation');
    expect(deletes, 'opening the confirmation posts nothing').toEqual([]);

    await confirm.getByRole('button', { name: 'Keep it' }).click();
    await expect(post.locator('[data-post-menu]')).not.toHaveAttribute('open', '');
    await expect(more).toBeFocused();

    // The menu forgets the half-made delete, and Escape cancels as Keep it does.
    await more.click();
    await expect(confirm).not.toHaveAttribute('open', '');
    await confirm.locator(':scope > summary').click();
    await expect(confirm).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(post.locator('[data-post-menu]')).not.toHaveAttribute('open', '');
    await expect(more).toBeFocused();
    await expect(post).toBeVisible();
    expect(deletes).toEqual([]);
  });

  test('without JavaScript Delete is still a two-step disclosure', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one no-JavaScript pass covers both layouts');
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await signIn(page);
    const target = safety.elladan_posts[1];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    await post.locator('[data-post-menu] > summary').click();
    const submit = post.getByRole('button', { name: 'Delete reply' });
    await expect(submit).toBeHidden();
    await post.locator('[data-post-delete] > summary').click();
    await expect(submit).toBeVisible();
    await expect(post.getByRole('button', { name: 'Keep it' })).toBeHidden();
    await submit.click();
    await expect(page).toHaveURL(new RegExp(`${safety.ledger}\\?page=3#post-delete-feedback$`));
    await expect(page.locator('#post-delete-feedback')).toHaveText('Reply deleted.');
    await expect(page.locator(`#p${target}`)).toHaveCount(0);
    await context.close();
  });

  test('the last post’s confirmation stands above the reply box', async ({ page }) => {
    await signIn(page);
    await expectLastPostConfirmationReachable(page);
    await page.locator(`#p${safety.last_word_post}`).getByRole('button', { name: 'Keep it' }).click({ trial: true, timeout: 5000 });
  });

  test('without JavaScript the last post’s confirmation stands above the reply box too', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one no-JavaScript pass covers both layouts');
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await signIn(page);
    await expectLastPostConfirmationReachable(page);
    await context.close();
  });
});

test.describe('D8 · deleting keeps your place', () => {
  test('Delete reply on page 3 lands on page 3 with the feedback focused where the reply was', async ({ page }, info) => {
    await signIn(page);
    const target = safety.elladan_posts[0];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    await post.locator('[data-post-menu] > summary').click();
    await post.locator('[data-post-delete] > summary').click();
    await post.getByRole('button', { name: 'Delete reply' }).click();

    await expect(page).toHaveURL(new RegExp(`${safety.ledger}\\?page=3#post-delete-feedback$`));
    const feedback = page.locator('#post-delete-feedback');
    await expect(feedback).toHaveText('Reply deleted.');
    await expect(feedback).toBeFocused();
    await expect(page.locator(`#p${target}`)).toHaveCount(0);
    // It stands where the reply stood: directly before the post that followed it.
    const next = await feedback.evaluate((el) => el.nextElementSibling?.id ?? '');
    expect(next).toBe(`p${safety.elladan_posts[0] + 1}`);
    const box = await feedback.boundingBox();
    expect(box && box.y >= 0 && box.y < (page.viewportSize()?.height ?? 0), 'the feedback is on screen').toBeTruthy();
    await shot(page, info, 'd8-after-delete');
  });
});

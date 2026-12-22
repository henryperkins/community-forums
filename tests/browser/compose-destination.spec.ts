import { openPostingIdentity } from './composer-discussion-helpers';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/browser/compose-destination');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });

type Destination = { id: number; slug: string; name: string };
let destination: Destination;
let session: Awaited<ReturnType<BrowserContext['cookies']>> | undefined;

test.beforeAll(() => {
  destination = JSON.parse(execFileSync('php', ['tests/browser/compose-destination-fixture.php'], {
    cwd: ROOT,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString());
});

async function signIn(page: Page) {
  if (session) {
    await page.context().addCookies(session);
    return;
  }
  await page.goto('/login');
  await page.fill('input[name="email"]', 'compose-destination-reader@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  session = await page.context().cookies();
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? 'with JavaScript' : 'without JavaScript', () => {
    test.use({ javaScriptEnabled });

    if (!javaScriptEnabled) {
      test('server-rendered anonymity follows the selected board without JavaScript', async ({ page }, info) => {
        await signIn(page);
        const dir = path.join(OUT, info.project.name);
        fs.mkdirSync(dir, { recursive: true });
        for (const [slug, name, allowed] of [['feedback', 'Feedback', false], ['general', 'General', true]] as const) {
          const response = await page.goto('/compose?board=' + slug);
          expect(response?.status()).toBe(200);
          await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText(name);
          await expect(page.locator('[data-compose-board-name]')).toHaveText('Posting to ' + name);
          const anonymous = page.locator('input[name="is_anonymous"]');
          if (allowed) {
            await openPostingIdentity(page.locator('#compose-topic-form'));
            await expect(page.locator('.composer-anonymous-chip')).toBeVisible();
            await expect(page.locator('.composer-anonymous-disclosure')).toBeVisible();
            await expect(anonymous).toBeEnabled();
          } else {
            await expect(page.locator('.composer-anonymous-chip')).toBeHidden();
            await expect(page.locator('.composer-anonymous-disclosure')).toBeHidden();
            await expect(anonymous).toBeDisabled();
          }
          const submit = page.getByRole('button', { name: 'Create topic', exact: true });
          await submit.scrollIntoViewIfNeeded();
          await expect(submit).toBeInViewport();
          await page.screenshot({ path: path.join(dir, 'anonymity-' + slug + '-no-js.png'), fullPage: true, animations: 'disabled' });
        }
      });
    }

    test('shared creation keeps a numeric board slug as the posting destination', async ({ page }, info) => {
      await signIn(page);
      const boardResponse = await page.goto('/c/' + destination.slug);
      expect(boardResponse?.status()).toBe(200);
      const newTopic = page.locator('[data-create-menu]:visible a[href^="/compose"]');
      const composeUrl = '/compose?board=' + destination.slug + '&return=' + encodeURIComponent('/c/' + destination.slug);
      await expect(newTopic).toHaveAttribute('href', composeUrl);
      await page.locator('[data-create-trigger]:visible').click();
      await expect(newTopic).toHaveAccessibleName('New topic');

      await newTopic.click();

      await expect(page).toHaveURL(composeUrl);
      await expect(page.locator('select[name="board_id"]')).toHaveValue(String(destination.id));
      await expect(page.locator('select[name="board_id"] option:checked')).toHaveText(destination.name);
      await expect(page.locator('[data-compose-board-name]')).toHaveText('Posting to ' + destination.name);
      const dir = path.join(OUT, info.project.name);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({
        path: path.join(dir, javaScriptEnabled ? 'numeric-board-js.png' : 'numeric-board-no-js.png'),
        fullPage: true,
        animations: 'disabled',
      });
    });
  });
}

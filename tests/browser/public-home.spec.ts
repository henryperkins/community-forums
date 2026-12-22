import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const engine = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? `docs/evidence/public-home/${engine}`);
const boards = '/?pane=boards';

function fixture(action: 'setup' | 'tags-off' | 'restore') {
  execFileSync('php', ['tests/browser/public-home-fixture.php', action], {
    cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.locator('[name=email]').fill(username + '@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/inbox$/);
}

async function saveHome(admin: Page, value: string) {
  await admin.getByLabel('Guest landing page').selectOption(value);
  await admin.getByRole('button', { name: 'Save public home' }).click();
  await expect(admin.getByRole('status')).toContainText('Public home updated.');
  await expect(admin.getByLabel('Guest landing page')).toHaveValue(value);
}

async function capture(page: Page, target: Locator, filename: string) {
  await target.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(target).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  fs.mkdirSync(evidence, { recursive: true });
  await page.screenshot({ path: path.join(evidence, filename), animations: 'disabled' });
}

test.use({ browserName: engine });
test.beforeEach(() => fixture('setup'));
test.afterEach(() => fixture('restore'));

for (const [width, js, scheme] of [[320, false, 'dark'], [390, true, 'light']] as const) {
  const options = { viewport: { width, height: 844 }, javaScriptEnabled: js, colorScheme: scheme };
  test.describe(`Public home at ${width} px`, () => {
    test.use(options);

    test('switches guest home in both directions while members keep Boards and Inbox', async ({ browser, page: guest, baseURL }) => {
      const admin = await browser.newPage({ ...options, baseURL });
      const member = await browser.newPage({ ...options, baseURL });
      const directory = '[data-directory-pane="boards"]';
      try {
        await login(admin, 'admin');
        await admin.goto('/admin/settings');
        await expect(admin.getByLabel('Guest landing page')).toHaveValue('boards');
        await guest.goto('/');
        await expect(guest).toHaveURL('/');
        await expect(guest.locator(directory)).toBeVisible();
        await login(member, 'alice');
        await member.goto('/');
        await expect(member.locator(directory)).toBeVisible();

        await saveHome(admin, 'discussions');
        await capture(admin, admin.getByRole('region', { name: 'Public home' }), `admin-${width}-public-home.png`);
        const response = await guest.request.get('/', { maxRedirects: 0 });
        expect(response.status()).toBe(302);
        expect(response.headers().location).toBe('/discussions');
        expect(response.headers()['cache-control']).toBe('private, no-store');
        await guest.goto('/');
        await expect(guest).toHaveURL('/discussions');
        // A phone's header names the section, so its page reads the heading out and starts with the topics (ADR 0077).
        const heading = guest.getByRole('heading', { name: 'Discussions', exact: true });
        await expect(heading).toHaveCount(1);
        await capture(guest, guest.locator('.discussion-title').first(), `guest-${width}-discussions.png`);
        await expect(guest.locator('[data-primary-route="boards"]')).toHaveAttribute('href', boards);
        await guest.locator('.discussion-title').first().click();
        await expect(guest.locator('.breadcrumb-back')).toHaveAttribute('href', boards);
        // A topic leads back to where its reader came from, and a board back to the boards.
        const board = (await guest.locator('.breadcrumb-board').getAttribute('href'))!;
        await guest.getByRole('link', { name: 'Back to Discussions', exact: true }).click();
        await expect(guest).toHaveURL(/\/discussions#discussion-\d+$/);
        await guest.goto(board);
        const index = guest.getByRole('link', { name: 'Back to Boards', exact: true });
        await expect(index).toHaveAttribute('href', boards);
        await index.click();
        await expect(guest).toHaveURL(boards);
        await capture(guest, guest.locator(directory).getByRole('heading', { level: 1 }), `guest-${width}-boards.png`);

        await member.reload();
        await expect(member).toHaveURL('/');
        await expect(member.locator(directory)).toBeVisible();
        await guest.goto('/inbox');
        const readBoards = guest.getByRole('link', { name: 'read the boards' });
        await expect(readBoards).toHaveAttribute('href', boards);
        await readBoards.click();
        await expect(guest).toHaveURL(boards);
        await guest.goto('/?sort=newest&peek=0');
        await expect(guest.locator('[data-directory-sort="newest"][data-directory-peek="0"]')).toBeVisible();

        fixture('tags-off');
        await guest.locator('.forum-bar-brand').click();
        await expect(guest).toHaveURL('/discussions');
        await expect(heading).toHaveCount(1);
        await expect(guest.locator('.discussion-title').first()).toBeVisible();
        await saveHome(admin, 'boards');
        await guest.goto('/');
        await expect(guest).toHaveURL('/');
        await expect(guest.locator(directory)).toBeVisible();
      } finally {
        await member.close();
        await admin.close();
      }
    });
  });
}

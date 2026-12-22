import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const LONG_NAME = 'Unbroken'.repeat(10);
const TAG_PATH = '/tags/shared-subheader-long-context';
const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/shared-subheader-2026-10-07/long-contexts');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });
let fixture: { user: number; tag: number; feed: number; previousFlags: Record<string, unknown> };
let memberCookies: Awaited<ReturnType<BrowserContext['cookies']>> | undefined;

function php(code: string) {
  if (!/^retroboards_e2e_[a-z0-9_]+$/.test(process.env.DB_DATABASE ?? '')) {
    throw new Error('Use an explicit private retroboards_e2e_* database for long-context fixtures.');
  }
  return execFileSync('php', ['-r', `require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd().'/.env'); $config=\\App\\Core\\Config::fromFile(getcwd().'/config/config.php');
if (!preg_match('/^retroboards_e2e_[a-z0-9_]+$/',$config->get('db.database'))) throw new RuntimeException('Use a private browser database.');
$db=new \\App\\Core\\Database($config->get('db')); ${code}`], { cwd: ROOT, env: process.env }).toString().trim();
}

test.beforeAll(() => {
  fixture = JSON.parse(php(`
$settings=new \\App\\Repository\\SettingRepository($db);
$previousFlags=$settings->get('features',[]); if (!is_array($previousFlags)) $previousFlags=[];
$settings->set('features',array_merge($previousFlags,['tags'=>true,'expanded_feeds'=>true,'saved_feeds'=>true]));
$users=new \\App\\Repository\\UserRepository($db);
$member=$users->findByUsername('shared_long_context_member');
$user=$member['id'] ?? $users->create(['username'=>'shared_long_context_member','email'=>'shared_long_context_member@retro.test','display_name'=>'Long context member','password_hash'=>(new \\App\\Security\\PasswordHasher())->hash('password123')]);
$db->run("UPDATE users SET status='active',role='user',onboarded_at=UTC_TIMESTAMP(),email_verified_at=UTC_TIMESTAMP(),post_count=1 WHERE id=?",[$user]);
$tags=new \\App\\Repository\\TagRepository($db); $name=str_repeat('Unbroken',10);
$tag=$tags->findBySlug('shared-subheader-long-context');
if (!$tag) { $id=$tags->create('shared-subheader-long-context',$name,'Long-name shared row regression.',(int)$user); $tag=$tags->find($id); }
$tags->update((int)$tag['id'],'shared-subheader-long-context',$name,'Long-name shared row regression.',true,'public');
$feeds=new \\App\\Repository\\SavedFeedRepository($db); $owned=$feeds->forUser((int)$user);
$feed=$owned[0]['id'] ?? $feeds->create((int)$user,$name,json_encode(['board_ids'=>[],'sort'=>'latest']),false);
$feeds->update((int)$user,(int)$feed,$name,json_encode(['board_ids'=>[],'sort'=>'latest']),false);
(new \\App\\Repository\\FollowRepository($db))->unfollowTarget((int)$user,'tag',(int)$tag['id']);
echo json_encode(['user'=>(int)$user,'tag'=>(int)$tag['id'],'feed'=>(int)$feed,'previousFlags'=>$previousFlags],JSON_THROW_ON_ERROR);`));
});

test.afterAll(() => {
  if (fixture) {
    const flags = Buffer.from(JSON.stringify(fixture.previousFlags)).toString('base64');
    php(`(new \\App\\Repository\\SettingRepository($db))->set('features',json_decode(base64_decode('${flags}'),true,512,JSON_THROW_ON_ERROR));`);
  }
});

async function login(page: Page) {
  if (memberCookies) {
    await page.context().addCookies(memberCookies);
    return;
  }
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('shared_long_context_member@retro.test');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: /log in/i }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  memberCookies = await page.context().cookies();
}

async function largeAppearance(page: Page, theme: string) {
  await page.goto('/settings/appearance');
  await page.locator(`input[name="theme"][value="${theme}"]`).check({ force: true });
  await page.locator('select[name="font_size"]').selectOption('large');
  const saved = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/settings/appearance');
  await page.getByRole('button', { name: 'Save appearance' }).click();
  expect([302, 303]).toContain((await saved).status());
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
}

async function expectTarget(target: Locator) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  expect(box.width, target.toString()).toBeGreaterThanOrEqual(44);
  expect(box.height, target.toString()).toBeGreaterThanOrEqual(44);
}

async function expectLongContext(page: Page, action: Locator) {
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  const row = page.locator('[data-subheader]');
  await expect(row).toHaveCount(1);
  await expect(page.locator('main h1')).toHaveCount(1);
  const heading = row.locator('h1');
  await expect(heading).toHaveText(LONG_NAME);
  await expect(heading).toBeVisible();
  await expectTarget(action);
  const phone = page.viewportSize()!.width <= 860;
  const trigger = page.locator('.forum-bar [data-create-trigger]');
  await expectTarget(trigger);
  const bounds = await row.evaluate(element => {
    const row = element.getBoundingClientRect();
    const heading = element.querySelector('h1')!;
    const title = heading.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(heading);
    return {
      viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
      client: element.clientWidth, scroll: element.scrollWidth,
      row: { x: row.left, right: row.right, y: row.top, bottom: row.bottom },
      heading: { x: title.left, right: title.right, y: title.top, bottom: title.bottom },
      text: Array.from(range.getClientRects()).map(rect => ({ x: rect.left, right: rect.right, y: rect.top, bottom: rect.bottom })),
    };
  });
  expect(bounds.page, JSON.stringify(bounds)).toBeLessThanOrEqual(bounds.viewport);
  expect(bounds.scroll, JSON.stringify(bounds)).toBeLessThanOrEqual(bounds.client + 1);
  for (const text of bounds.text) {
    expect(text.x).toBeGreaterThanOrEqual(bounds.heading.x - 1);
    expect(text.right).toBeLessThanOrEqual(bounds.heading.right + 1);
    expect(text.y).toBeGreaterThanOrEqual(bounds.heading.y - 1);
    expect(text.bottom).toBeLessThanOrEqual(bounds.heading.bottom + 1);
  }
  const actionBox = (await action.boundingBox())!;
  const createBox = (await trigger.boundingBox())!;
  expect(actionBox.x).toBeGreaterThanOrEqual(bounds.row.x - 1);
  expect(actionBox.x + actionBox.width).toBeLessThanOrEqual(bounds.row.right + 1);
  expect(actionBox.y).toBeGreaterThanOrEqual(bounds.row.y - 1);
  expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(bounds.row.bottom + 1);
  // Beside the name, or under it where a phone's line has no room for both (ADR 0077).
  const beside = bounds.heading.right <= actionBox.x + 1;
  expect(beside || (phone && bounds.heading.bottom <= actionBox.y + 1), JSON.stringify({ bounds, actionBox })).toBe(true);
  expect(createBox.y + createBox.height).toBeLessThanOrEqual(bounds.row.y + 1);
}

async function capture(page: Page, project: string, name: string) {
  const directory = path.join(OUT, process.env.E2E_LAYOUT_BROWSER ?? 'chromium', project);
  fs.mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `${name}.png`), animations: 'disabled' });
}

for (const javaScriptEnabled of [true, false]) {
  test(`80-character tag names keep Follow and Unfollow reachable ${javaScriptEnabled ? 'enhanced' : 'native'}`, async ({ browser, baseURL }, info) => {
    test.setTimeout(90000);
    php(`(new \\App\\Repository\\FollowRepository($db))->unfollowTarget(${fixture.user},'tag',${fixture.tag});`);
    const { viewport, isMobile, hasTouch, deviceScaleFactor } = info.project.use;
    const context = await browser.newContext({ baseURL, javaScriptEnabled, viewport, isMobile, hasTouch, deviceScaleFactor });
    try {
      const page = await context.newPage();
      await login(page);
      for (const theme of ['light', 'dark']) {
        await largeAppearance(page, theme);
        for (const width of info.project.name === 'mobile' ? [320, 390, 860] : [320, 390, 861, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          await page.goto(TAG_PATH);
          await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          const form = page.locator(`[data-subheader] form[action="${TAG_PATH}/follow"]`);
          await expect(form.locator('input[name="_token"]')).toHaveCount(1);
          expect(await form.locator('input[name="_token"]').inputValue()).not.toBe('');
          // A phone's button says how things stand and reads out what a tap does (ADR 0077).
          const follow = /^Follow tag$/, unfollow = width <= 860 ? /^Following ?\. Unfollow tag$/ : /^Unfollow tag$/;
          for (const [current, next] of [[follow, unfollow], [unfollow, follow]]) {
            const button = form.getByRole('button', { name: current });
            await expectLongContext(page, button);
            const token = await form.locator('input[name="_token"]').inputValue();
            const submitted = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === `${TAG_PATH}/follow`);
            await button.click();
            const response = await submitted;
            expect(new URLSearchParams(response.request().postData()!).get('_token')).toBe(token);
            expect([302, 303]).toContain(response.status());
            await expect(form.getByRole('button', { name: next })).toBeVisible();
            expect(new URL(page.url()).pathname).toBe(TAG_PATH);
          }
          await expectLongContext(page, form.getByRole('button', { name: 'Follow tag', exact: true }));
          const pageCreate = page.locator('.tag-view').getByRole('link', { name: 'New topic', exact: true });
          if (width <= 860) {
            // A signed-in phone creates from the header's menu (ADR 0077); the in-page button gives way.
            await expect(pageCreate).toBeHidden();
          } else {
            await expectTarget(pageCreate);
            const createBox = (await pageCreate.boundingBox())!;
            const rowBox = (await page.locator('[data-subheader]').boundingBox())!;
            const viewport = page.viewportSize()!;
            expect(createBox.y).toBeGreaterThanOrEqual(rowBox.y + rowBox.height - 1);
            expect(createBox.x).toBeGreaterThanOrEqual(0);
            expect(createBox.y).toBeGreaterThanOrEqual(0);
            expect(createBox.x + createBox.width).toBeLessThanOrEqual(viewport.width + 1);
            expect(createBox.y + createBox.height).toBeLessThanOrEqual(viewport.height + 1);
          }
          await capture(page, info.project.name, `tag-${width}-${theme}-large-${javaScriptEnabled ? 'js' : 'native'}`);
        }
      }
    } finally {
      await context.close();
    }
  });

  test(`80-character saved-feed names retain a native Manage destination ${javaScriptEnabled ? 'enhanced' : 'native'}`, async ({ browser, baseURL }, info) => {
    test.setTimeout(90000);
    const { viewport, isMobile, hasTouch, deviceScaleFactor } = info.project.use;
    const context = await browser.newContext({ baseURL, javaScriptEnabled, viewport, isMobile, hasTouch, deviceScaleFactor });
    try {
      const page = await context.newPage();
      await login(page);
      for (const theme of ['light', 'dark']) {
        await largeAppearance(page, theme);
        for (const width of info.project.name === 'mobile' ? [320, 390, 860] : [320, 390, 861, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          await page.goto(`/feeds/saved/${fixture.feed}`);
          await expect(page.locator('html')).toHaveAttribute('data-font-size', 'large');
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          const manage = page.locator('[data-subheader]').getByRole('link', { name: 'Manage saved feeds', exact: true });
          await expect(manage).toHaveAttribute('href', '/settings/boards');
          await expectLongContext(page, manage);
          await capture(page, info.project.name, `saved-feed-${width}-${theme}-large-${javaScriptEnabled ? 'js' : 'native'}`);
          await manage.click();
          await expect(page).toHaveURL(/\/settings\/boards$/);
          await expect(page.locator('main h1')).toHaveAccessibleName(width <= 860 ? 'Boards' : 'Account settings');
        }
      }
    } finally {
      await context.close();
    }
  });

  test(`tag and filtered Discussions creation preserve the subject and return URL ${javaScriptEnabled ? 'enhanced' : 'native'}`, async ({ browser, baseURL }, info) => {
    test.setTimeout(120000);
    const { viewport, isMobile, hasTouch, deviceScaleFactor } = info.project.use;
    const context = await browser.newContext({ baseURL, javaScriptEnabled, viewport, isMobile, hasTouch, deviceScaleFactor });
    const flags = php(`echo json_encode((new \\App\\Repository\\SettingRepository($db))->get('features', []));`);
    try {
      const page = await context.newPage();
      await login(page);
      const width = info.project.name === 'mobile' ? 860 : 861;
      await page.setViewportSize({ width, height: 844 });
      await largeAppearance(page, 'dark');
      for (const dms of [true, false]) {
        const settings = Buffer.from(JSON.stringify({ ...JSON.parse(flags), dms })).toString('base64');
        php(`(new \\App\\Repository\\SettingRepository($db))->set('features',json_decode(base64_decode('${settings}'),true));`);
        for (const origin of [TAG_PATH, '/discussions?tag=shared-subheader-long-context&sort=newest']) {
          await page.goto(origin);
          const owner = page.locator('.forum-bar-right');
          const trigger = owner.locator('[data-create-trigger]');
          await expect(page.locator('[data-create-trigger]:visible')).toHaveCount(1);
          const action = page.locator('.discussion-create');
          if (width <= 860) {
            await expect(action).toBeHidden();
          } else {
            await expectTarget(action);
            const row = (await page.locator('[data-subheader]').boundingBox())!;
            expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual(row.y + row.height - 1);
          }
          const expected = '/compose?tag=shared-subheader-long-context&return=' + encodeURIComponent(origin);
          await expect(action).toHaveAttribute('href', expected);
          if (dms) {
            await trigger.focus();
            await page.keyboard.press('Enter');
            await page.keyboard.press('Tab');
          }
          const link = dms ? owner.getByRole('link', { name: 'New topic', exact: true }) : trigger;
          if (dms) await expect(link).toBeFocused();
          await expect(link).toHaveAttribute('href', expected);
          await link.click();
          const form = page.locator('form[data-composer-context="new_thread"]');
          await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveCount(1);
          await expect(form.locator('input[name="tag_ids[]"]:checked')).toHaveValue(String(fixture.tag));
          await page.locator('[data-compose-cancel]').click();
          await expect(page).toHaveURL(origin);
        }
      }
    } finally {
      const saved = Buffer.from(flags).toString('base64');
      php(`(new \\App\\Repository\\SettingRepository($db))->set('features',json_decode(base64_decode('${saved}'),true));`);
      await context.close();
    }
  });
}

test('a guest retains the original tag heading and no empty shared row', async ({ browser, baseURL }, info) => {
  const { isMobile, hasTouch, deviceScaleFactor } = info.project.use;
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 844 }, isMobile, hasTouch, deviceScaleFactor });
  try {
    const page = await context.newPage();
    await page.goto(TAG_PATH);
    await expect(page.locator('[data-subheader]')).toHaveCount(0);
    await expect(page.locator('[data-create-trigger]')).toHaveCount(0);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('.tag-view .board-header h1')).toHaveText(LONG_NAME);
    await expect(page.locator('.tag-view .board-header h1')).toBeVisible();
    await expect(page.locator(`form[action="${TAG_PATH}/follow"]`)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

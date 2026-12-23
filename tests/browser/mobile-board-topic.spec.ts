import { openPostingIdentity, openTopicDetails } from './composer-discussion-helpers';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const title = 'Share your favourite keyboard shortcuts';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /email/i }).fill('bob@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL(url => url.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible()) await skip.click();
}

async function listedFixtureTopic(page: Page) {
  const board = page.locator('.board-view');
  const topic = board.getByRole('link', { name: title, exact: true });
  const nextPage = board.locator('nav.pagination-board a[rel=next]');
  // The draft families can publish enough topics to move this seed to page two.
  while (!(await topic.count()) && await nextPage.count()) {
    await nextPage.click();
  }
  await expect(topic).toBeVisible();
  return topic;
}

function fixture(code: string, ...args: string[]): string {
  const bootstrap = String.raw`
require 'vendor/autoload.php';
\App\Core\Env::load(getcwd() . '/.env');
$config = \App\Core\Config::fromFile(getcwd() . '/config/config.php');
$db = new \App\Core\Database($config->get('db'));
`;
  return execFileSync('php', ['-r', bootstrap + code, ...args], { cwd: root, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' } }).toString();
}

function richEditor(value: 'on' | 'off' | 'default'): 'on' | 'off' | 'default' {
  return fixture(String.raw`
$settings = new \App\Repository\SettingRepository($db);
$features = $settings->get('features', []);
echo array_key_exists('wysiwyg_composer', $features) ? ($features['wysiwyg_composer'] ? 'on' : 'off') : 'default';
if ($argv[1] === 'default') {
    unset($features['wysiwyg_composer']);
} else {
    $features['wysiwyg_composer'] = $argv[1] === 'on';
}
$settings->set('features', $features);
`, value) as 'on' | 'off' | 'default';
}

function clearFixtureDraft() {
  fixture(String.raw`
$topic = $db->fetchValue('SELECT id FROM threads WHERE title = ?', [$argv[1]]);
$db->run('DELETE FROM server_drafts WHERE user_id = (SELECT id FROM users WHERE username = ?) AND context_key = ?',
    ['bob', '~2Ft~2F' . $topic . '~2Freply']);
`, title);
}
test.beforeEach(clearFixtureDraft);
test.afterEach(clearFixtureDraft);

for (const [width, height] of [[320, 667], [360, 800], [390, 844], [430, 932]]) {
  test(`directory, board, opening paragraph and reply at ${width} × ${height}`, async ({ page, browserName }) => {
    const previous = richEditor('on');
    const directory = process.env.MOBILE_CAPTURE_DIR;
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name + ' overflow').toBeLessThanOrEqual(1);
      if (directory) await page.screenshot({ path: path.join(directory, browserName, width + '-' + name + '.png'), animations: 'disabled' });
    };
    try {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await capture('directory');
      const firstBoard = (await page.locator('[data-brow] > a').first().boundingBox())!;
      await login(page);
      await page.goto('/c/general');
      await capture('board');
      const firstRow = (await page.locator('.thread-row-board').first().boundingBox())!;
      const secondRow = (await page.locator('.thread-row-board').nth(1).boundingBox())!;
      // New is in the header, so nothing floats over the rows (ADR 0077).
      await expect(page.locator('.board-view .fab')).toHaveCount(0);
      const createButton = (await page.locator('.forum-bar [data-create-trigger]').boundingBox())!;
      const topicUrl = new URL(await (await listedFixtureTopic(page)).getAttribute('href') as string, page.url());
      await page.goto(topicUrl.pathname);
      const reply = page.locator('#reply');
      await expect(reply.locator('.ProseMirror')).toBeAttached();
      await expect(reply).not.toHaveClass(/is-expanded/);
      await capture('reading');
      const paragraph = (await page.locator('.post-body p').first().boundingBox())!;
      const dock = page.locator('.thread-dock');
      const collapsed = (await dock.boundingBox())!;
      await reply.locator('.ProseMirror').click();
      await expect(reply).toHaveClass(/is-expanded/);
      await capture('reply');
      const expanded = (await dock.boundingBox())!;
      const metrics = { firstBoard: firstBoard.y, secondRowBottom: secondRow.y + secondRow.height, newTopicBottom: createButton.y + createButton.height,
        paragraphBottom: paragraph.y + paragraph.height, dockTop: collapsed.y, expandedHeight: expanded.height };
      if (directory) fs.writeFileSync(path.join(directory, browserName, width + '-metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
      if (width === 390) expect.soft(metrics.firstBoard).toBeLessThanOrEqual(390);
      expect.soft(metrics.newTopicBottom).toBeLessThanOrEqual(firstRow.y);
      if (width === 360) expect.soft(metrics.secondRowBottom).toBeLessThanOrEqual(height);
      if (width === 320) {
        expect.soft(metrics.paragraphBottom).toBeLessThanOrEqual(metrics.dockTop);
        expect.soft(metrics.expandedHeight).toBeLessThanOrEqual(height / 2);
        const word = reply.locator('.composer-send-word');
        await expect(word).toHaveText('Reply');
        expect((await word.boundingBox())!.width).toBeGreaterThan(20);
      }
    } finally {
      richEditor(previous);
    }
  });
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? 'enhanced navigation' : 'native navigation', () => {
    test.use({ javaScriptEnabled });

    test('page two returns to the same title and keyboard position', async ({ page, context }) => {
      await page.goto('/c/ti-briefs?page=2');
      const rows = page.locator('.thread-row-board .thread-title');
      const topic = rows.first();
      const href = new URL((await topic.getAttribute('href'))!, page.url());
      expect(href.searchParams.get('board_page')).toBe('2');
      const anchor = await topic.getAttribute('id');
      expect(anchor).toMatch(/^board-topic-\d+$/);
      await topic.click();
      const other = await context.newPage();
      await other.goto(href.pathname);
      await expect(other.locator('.thread-head .phone-back')).toHaveAttribute('href', '/c/ti-briefs');
      await other.close();
      await page.bringToFront();
      const back = page.getByRole('link', { name: /Back to / });
      expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await back.click();
      await expect(page).toHaveURL(url => url.pathname === '/c/ti-briefs' && url.searchParams.get('page') === '2' && url.hash === '#' + anchor);
      await expect(topic).toBeInViewport();
      await expect(topic).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(rows.nth(1)).toBeFocused();
    });

    test('guest reply invitation follows the stream and opens login for this topic', async ({ page }) => {
      await page.goto('/c/general');
      const topic = await listedFixtureTopic(page);
      const boardPage = new URL(page.url()).searchParams.get('page') ?? '1';
      const topicUrl = new URL((await topic.getAttribute('href'))!, page.url());
      expect(topicUrl.searchParams.get('board_page')).toBe(boardPage);
      await topic.click();
      const invite = page.getByRole('link', { name: 'Log in to reply', exact: true });
      await expect(invite).toHaveCount(1);
      expect(await invite.evaluate(a => !!(document.querySelector('.post-stream')!.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
      await expect(page.locator('.thread-dock')).toHaveCount(0);
      await invite.click();
      await expect(page).toHaveURL(url => {
        const next = url.searchParams.get('next');
        if (url.pathname !== '/login' || !next) return false;
        const destination = new URL(next, url);
        return destination.pathname === topicUrl.pathname && destination.searchParams.get('board_page') === boardPage;
      });
      const destination = new URL(page.url()).searchParams.get('next')!;
      await page.getByLabel('Email', { exact: true }).fill('bob@retro.test');
      await page.getByLabel('Password', { exact: true }).fill('password123');
      await page.locator('.auth-form button[type=submit]').click();
      await expect(page).toHaveURL(new URL(destination, page.url()).toString());
    });
  });
}

// The star is the head's own control at every width since the thread-view
// audit's U1 (ADR 0074): Topic tools no longer carries a second one, and still
// returns focus to its button when Escape closes it.
test('the head keeps the star, and topic tools restore focus alongside the responsive roster', async ({ page }, info) => {
  await login(page);
  await page.goto('/c/general');
  const href = await (await listedFixtureTopic(page)).getAttribute('href');
  await page.goto(new URL(href!, page.url()).pathname);
  const participants = page.locator('details').filter({ has: page.locator('.thread-participants') });
  const summary = participants.locator('summary');
  const roster = participants.getByRole('list', { name: 'Participants' });
  if (info.project.name === 'mobile') {
    await expect(summary).toBeVisible();
    await expect(roster).toBeHidden();
    await summary.click();
    await expect(roster).toBeVisible();
    await summary.click();
    await expect(roster).toBeHidden();
  } else {
    await expect(summary).toBeHidden();
    await expect(roster).toBeVisible();
  }
  const headStar = page.locator('.thread-facts-actions').getByRole('button', { name: /^Star(red)?$/ });
  await expect(headStar).toBeVisible();
  const tools = page.locator('[data-topic-tools-open]').first();
  await tools.click();
  await expect(page.locator('[data-topic-tools]')).toBeVisible();
  await expect(page.locator('[data-topic-tools]').getByRole('button', { name: /^Star(red)?$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(tools).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(headStar).toBeVisible();
  await expect(page.getByRole('list', { name: 'Participants' })).toBeVisible();
});

test('reply formatting respects saved choices and attachments disclose the file limit', async ({ page }) => {
  // Inspect canonical source newlines independently of the rich renderer;
  // the viewport matrix above exercises the mounted rich control.
  const previous = richEditor('off');
  try {
    await page.setViewportSize({ width: 320, height: 667 });
    await login(page);
    await page.goto('/c/general');
    const href = (await (await listedFixtureTopic(page)).getAttribute('href'))!;
    await page.goto(new URL(href, page.url()).pathname);
    const reply = page.locator('#reply');
    const editor = reply.locator('textarea[name=body]');
    await editor.click();
    const formats = reply.getByRole('button', { name: 'Format', exact: true });
    const pin = reply.getByRole('button', { name: 'Show formatting row' });
    await formats.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'false');
    await pin.click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('rb-composer:format-row'))).toBe('open');
    await page.reload();
    await expect(reply).toHaveAttribute('data-composer-format-row', 'open');
    await editor.click();
    await expect(reply).toHaveClass(/is-expanded/);
    await expect(reply.locator('.composer-toolbar')).toBeVisible();
    const toolbar = reply.locator('.composer-toolbar');
    await toolbar.locator('[data-composer-action="task"]').scrollIntoViewIfNeeded();
    expect(await toolbar.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const expand = page.locator('[data-reply-expand-disclosure] > summary');
    await expand.click();
    await expect(reply).toHaveAttribute('data-writing-layout', 'page');
    await formats.click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await expand.click();
    await expect(reply).toHaveAttribute('data-writing-layout', 'inline');
    await editor.click();
    await formats.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await pin.click();
    await page.reload();
    await editor.click();
    await expect(reply.locator('.composer-toolbar')).toBeHidden();
    const insert = reply.getByRole('button', { name: 'Insert', exact: true });
    await insert.click();
    await expect(reply.locator('[data-composer-tool="image"]')).toBeVisible();
    await expect(reply.locator('.composer-tool-help')).toContainText(/per image/i);
    await insert.click();
    await expect(editor).toHaveValue('');
    await editor.pressSequentially('Reply draft');
    await editor.press('Enter');
    await expect(reply.locator('textarea')).toHaveValue('Reply draft\n');
    const anonymous = reply.getByLabel('Anonymous', { exact: true });
    await anonymous.dispatchEvent('change');
    await expect(editor).toBeFocused();
    await openPostingIdentity(reply);
    const anonymousRow = reply.locator('.composer-anonymous-chip label');
    expect((await anonymousRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await anonymousRow.tap();
    await expect(anonymous).toBeChecked();
    const preview = reply.locator('.composer-preview-toggle');
    if (await preview.getAttribute('aria-expanded') !== 'true') await preview.click();
    await expect(reply.locator('.composer-preview')).toContainText('Reply draft');
    await reply.getByRole('button', { name: 'Minimize reply' }).click();
    await expect(reply).not.toHaveClass(/is-expanded/);
    await editor.click();
    await expect(reply.getByText('Posting anonymously', { exact: true })).toBeVisible();
    await expect(reply.locator('textarea')).toHaveValue('Reply draft\n');
  } finally { richEditor(previous); }
});

test.describe('native posting on a phone', () => {
  test.use({ javaScriptEnabled: false });
  test('board eligibility and the visible reply label follow the native form', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    await login(page);
    await page.goto('/compose?board=general');
    const compose = page.locator('.compose-topic-form');
    await openPostingIdentity(compose);
    await compose.getByLabel('Anonymous', { exact: true }).check();
    await expect(compose.getByText('Posting anonymously', { exact: true })).toBeVisible();
    await openTopicDetails(compose);
    await compose.locator('select').selectOption({ label: 'Feedback' });
    await expect(compose.locator('[name=is_anonymous]')).toBeHidden();
    await expect(compose.getByText(/Posting as Bob/)).toBeVisible();
    await page.goto('/c/general');
    await (await listedFixtureTopic(page)).click();
    const form = page.locator('#reply');
    await expect(page.locator('.thread-dock')).toHaveCSS('position', 'static');
    await expect(form.getByText('Reply', { exact: true })).toBeVisible();
    expect((await form.locator('.composer-send-word').boundingBox())!.width).toBeGreaterThan(20);
    const anonymous = form.getByLabel('Anonymous', { exact: true });
    await openPostingIdentity(form);
    const label = form.locator('label[for="composer-anonymous-' + await form.getAttribute('data-composer-instance') + '"]');
    await label.scrollIntoViewIfNeeded();
    const targets = await form.evaluate(f => {
      const nodes = Array.from(f.querySelectorAll('textarea, .composer-actions-bar, .composer-anonymous-chip, [name=is_anonymous], .composer-anonymous-chip label'));
      return nodes.map(node => {
        const r = node.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return [node.tagName, node.className, r.top, r.bottom, hit?.tagName, hit?.className];
      });
    });
    const directory = process.env.RB_EVIDENCE_DIR;
    if (directory) {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'native-identity-' + test.info().project.name + '.json'), JSON.stringify(targets));
    }
    await label.click();
    await expect(anonymous).toBeChecked();
    await expect(form.getByText('Posting anonymously', { exact: true })).toBeVisible();
    // Without scripts Topic tools opens as the link's target and closes by its own link.
    // (Star is in the topic head now, so the drawer's Status row is what shows it opened.)
    const tools = page.locator('a[data-topic-tools-fallback]');
    const status = page.locator('[data-topic-tools] [data-topic-tools-section="standing"]');
    await expect(status).toBeHidden();
    await tools.click();
    await expect(status).toBeVisible();
    await page.locator('a[data-topic-tools-fallback-close]').click();
    await expect(status).toBeHidden();
    await expect(page.locator('.thread-facts-actions .star-btn')).toBeVisible();
  });
});

test('enlarged text and short landscape keep the editor controls reachable', async ({ page }) => {
  await login(page);
  await page.goto('/c/general');
  await (await listedFixtureTopic(page)).click();
  const form = page.locator('#reply');
  const editor = form.locator('textarea:visible, .ProseMirror:visible').first();
  await page.setViewportSize({ width: 320, height: 667 });
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '32px', 'important'));
  await editor.fill('An enlarged reply');
  await expect(form.getByText(/Posting as Bob/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.thread-dock')).toHaveCSS('position', 'static');
  const preview = form.locator('.composer-preview-toggle');
  if (await preview.getAttribute('aria-expanded') !== 'true') await preview.click();
  await expect(form.locator('.composer-preview')).toContainText('An enlarged reply');
  for (const button of [form.getByRole('button', { name: 'Reply', exact: true }), form.getByRole('button', { name: 'Minimize reply' })]) {
    await button.scrollIntoViewIfNeeded();
    await button.click({ trial: true });
  }
});

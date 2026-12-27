import { chooseInsert, openBoardTopic, switchEditorMode } from './composer-discussion-helpers';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..', '..');
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';

function runPhp(code: string): string {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$settings = new \\App\\Repository\\SettingRepository($db);
${code}
`;
  return execFileSync('php', ['-r', php], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString();
}

function setWysiwygComposer(enabled: boolean | null): void {
  // null removes the override so the FeatureFlags DEFAULTS value applies —
  // used to prove the GA default mounts Milkdown without any features row.
  const mutation = enabled === null
    ? "unset($features['wysiwyg_composer']);"
    : `$features['wysiwyg_composer'] = ${enabled ? 'true' : 'false'};`;
  runPhp(`
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
${mutation}
$settings->set('features', $features);
`);
}

function setComposingPrefs(email: string, prefs: { enterToSend?: boolean; showPreview?: boolean; smartLists?: boolean }): void {
  const email64 = Buffer.from(email, 'utf8').toString('base64');
  runPhp(`
$email = base64_decode('${email64}');
$user = $db->fetch('SELECT id FROM users WHERE email = ?', [$email]);
if ($user) {
    $repo = new \\App\\Repository\\UserPreferenceRepository($db);
    $repo->merge((int) $user['id'], [
        '__v' => \\App\\Support\\PreferenceSchema::VERSION,
        'enter_to_send' => ${prefs.enterToSend ? 'true' : 'false'},
        'show_preview' => ${prefs.showPreview === false ? 'false' : 'true'},
        'smart_lists' => ${prefs.smartLists === false ? 'false' : 'true'},
    ]);
}
`);
}

function resetWysiwygTestState(): void {
  runPhp(`
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
unset($features['rich_composer']);
$features['wysiwyg_composer'] = false;
$settings->set('features', $features);
$userIds = $db->fetchAll("SELECT id FROM users WHERE email IN ('alice@retro.test', 'bob@retro.test')");
$ids = array_map(static fn (array $row): int => (int) $row['id'], $userIds);
$previewLimiter = new \\App\\Security\\FileRateLimiter($config->get('paths.ratelimit'));
foreach ($ids as $uid) { $previewLimiter->clear('rl:composer_preview:u' . $uid); }
if ($ids !== []) {
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $db->run('DELETE FROM server_drafts WHERE user_id IN (' . $placeholders . ')', $ids);
    $db->run('DELETE FROM user_preferences WHERE user_id IN (' . $placeholders . ')', $ids);
}
`);
}

async function visit(page: Page, url: string): Promise<void> {
  const resp = await page.goto(url);
  expect(resp, `no response for ${url}`).not.toBeNull();
  expect(resp!.status(), `GET ${url} should not be an error`).toBeLessThan(400);
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));
  await dismissTour(page);
}

async function dismissTour(page: Page): Promise<void> {
  // The first signed-in visit can start its tour after navigation resolves.
  // Wait for completion before moving on, including on a fresh Firefox profile.
  if (await page.locator('html.has-js body[data-tour="1"]').count()) {
    const tour = page.locator('.tour-popover');
    const complete = page.waitForResponse(response => new URL(response.url()).pathname === '/onboarding/complete');
    await tour.getByRole('button', { name: 'Skip', exact: true }).click();
    expect((await complete).ok()).toBeTruthy();
    await expect(tour).toHaveCount(0);
  }
}

async function openNewTopicComposer(page: Page) {
  await visit(page, '/c/general');
  return openBoardTopic(page);
}

async function dropTinyPngOn(page: Page, target: Locator): Promise<void> {
  const dataTransfer = await page.evaluateHandle((base64) => {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'tiny.png', { type: 'image/png' }));
    return dt;
  }, PNG_1X1);
  await target.dispatchEvent('drop', { dataTransfer });
}

async function unsupportedFileDropWasPrevented(target: Locator): Promise<boolean> {
  return target.evaluate((el) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['plain text'], 'notes.txt', { type: 'text/plain' }));
    const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

function postByTitle(title: string): { id: number; body: string } {
  const title64 = Buffer.from(title, 'utf8').toString('base64');
  return JSON.parse(runPhp(`
$title = base64_decode('${title64}');
$row = $db->fetch(
    'SELECT p.id, p.body
       FROM posts p
       JOIN threads t ON t.id = p.thread_id
      WHERE t.title = ? AND p.is_op = 1
      ORDER BY p.id DESC
      LIMIT 1',
    [$title],
);
echo json_encode($row ?: null);
`));
}

test.beforeEach(() => {
  resetWysiwygTestState();
});

test.afterEach(() => {
  resetWysiwygTestState();
});

test('the default thread reply shows its prompt, reading type and keyboard focus', async ({ page }, info) => {
  setWysiwygComposer(null);
  await login(page, 'bob@retro.test');
  await visit(page, '/t/1');
  const form = page.locator('#reply');
  const name = 'Reply to “' + await page.locator('h1').innerText() + '”';
  const editor = form.locator('.ProseMirror');
  const source = form.locator('textarea[name="body"]');
  const prompt = 'Reply to this topic…';
  await expect(editor).toBeVisible();
  await expect(form.getByRole('textbox', { name, exact: true })).toHaveCount(1);
  await expect(editor).toHaveAccessibleName(name);
  await expect(source).toBeHidden();
  await expect(editor).toHaveAttribute('aria-placeholder', prompt);
  const empty = editor.locator('p[data-placeholder]');
  await expect(empty).toHaveAttribute('data-placeholder', prompt);
  expect(await empty.evaluate(p => getComputedStyle(p, '::before').content)).toContain(prompt);
  await expect(form).not.toHaveClass(/is-expanded/);
  await expect.poll(() => editor.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('compact-reply.png') });
  const post = page.locator('.post-body.formatted-content').first();
  for (const property of ['font-family', 'font-size', 'line-height']) {
    await expect(editor).toHaveCSS(property, await post.evaluate((p, key) => getComputedStyle(p).getPropertyValue(key), property));
  }
  const box = form.locator('.composer-box');
  await page.keyboard.press('Tab');
  await editor.focus();
  await expect(editor).toBeFocused();
  for (const forcedColors of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors });
    await expect(box).toHaveCSS('outline-style', 'solid');
    await expect(box).toHaveCSS('outline-width', '3px');
    await expect(box).toHaveCSS('outline-offset', '3px');
    await expect(form.locator('.composer-send')).toHaveCSS('min-width', '44px');
    const ring = await box.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const margin = parseFloat(getComputedStyle(el).outlineOffset) + parseFloat(getComputedStyle(el).outlineWidth);
      return { left: rect.left - margin, top: rect.top - margin, right: rect.right + margin, bottom: rect.bottom + margin };
    });
    const viewport = page.viewportSize()!;
    expect(ring.left).toBeGreaterThanOrEqual(0);
    expect(ring.bottom).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({ path: info.outputPath('reply-focus-' + forcedColors + '.png'),
      clip: { x: ring.left, y: ring.top, width: ring.right - ring.left, height: ring.bottom - ring.top } });
  }
  await page.emulateMedia({ forcedColors: 'none' });
  await editor.fill('Draft from the rich editor');
  await expect(empty).toHaveCount(0);
  await switchEditorMode(form);
  await expect(source).toHaveAccessibleName(name);
  await expect(source).toHaveAttribute('placeholder', prompt);
  await expect(source).toHaveValue('Draft from the rich editor');
  await source.fill('');
  await switchEditorMode(form, 'Rich text');
  await expect(empty).toHaveAttribute('data-placeholder', prompt);
});

test('textarea composer inserts @ mention from keyboard picker', async ({ page }) => {
  setWysiwygComposer(false);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const body = form.locator('textarea.composer-input');
  const slash = form.locator('.composer-slash-menu[role="listbox"]');
  const references = form.locator('.composer-reference-menu[role="listbox"]');
  await expect(body).toHaveRole('textbox');
  await expect(body).not.toHaveAttribute('role', /.*/);
  await expect(body).not.toHaveAttribute('aria-expanded', /.*/);

  // Moving from slash to reference suggestions transfers the controlled popup.
  await body.fill('/');
  await expect(slash).toBeVisible();
  await expect(body).toHaveAttribute('aria-controls', (await slash.getAttribute('id'))!);
  await body.fill('@ali');
  await expect(slash).toBeHidden();
  await expect(references).toBeVisible();
  await expect(body).toHaveAttribute('aria-controls', (await references.getAttribute('id'))!);
  await expect(body).toHaveAttribute('aria-autocomplete', 'list');
  const option = references.getByRole('option').first();
  await expect(option).toHaveAttribute('aria-selected', 'true');
  const activeId = (await option.getAttribute('id'))!;
  await expect(body).toHaveAttribute('aria-activedescendant', activeId);
  await expect(body).toBeFocused();

  // An inactive slash picker also receives input events. Its cleanup must not
  // erase the reference picker's active descendant when its query is unchanged.
  await body.dispatchEvent('input');
  await expect(body).toHaveAttribute('aria-activedescendant', activeId);
  await expect(option).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(body).toHaveValue('@alice ');
  await expect(references).toBeHidden();
  await expect(body).not.toHaveAttribute('aria-activedescendant', /.*/);
  await expect(body).toBeFocused();

  await body.fill('@ali');
  await expect(references).toBeVisible();
  await body.press('Escape');
  await expect(references).toBeHidden();
  await expect(body).toHaveValue('@ali');
  await expect(body).not.toHaveAttribute('aria-activedescendant', /.*/);
  await expect(body).not.toHaveAttribute('aria-expanded', /.*/);
  await expect(body).toBeFocused();
});

test('textarea # picker inserts board reference and does not steal headings', async ({ page }) => {
  setWysiwygComposer(false);
  await login(page, 'bob@retro.test');
  const body = (await openNewTopicComposer(page)).locator('textarea.composer-input');
  await body.fill('# ');
  await expect(page.locator('.composer-reference-menu[role="listbox"]')).toBeHidden();
  await body.fill('#gen');
  await expect(page.getByRole('option', { name: /#general/i })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(body).toHaveValue('[#general](/c/general)');
});

test('wysiwyg kill switch keeps textarea composer fallback', async ({ page }) => {
  setWysiwygComposer(false);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);

  await expect(page.locator('body')).not.toHaveAttribute('data-wysiwyg-composer', '1');
  await expect(form.locator('.wysiwyg-composer')).toHaveCount(0);
  await expect(form.locator('textarea.composer-input')).toBeVisible();
});

test('wysiwyg assets load under strict CSP without violations', async ({ page }) => {
  setWysiwygComposer(null); // no override: proves the GA default mounts Milkdown
  const violations: string[] = [];
  const pageErrors: string[] = [];
  const loadedAssets: string[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (/Content Security Policy|Refused to apply inline style|Refused to execute inline script/i.test(text)) {
      violations.push(text);
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('response', (response) => {
    const pathname = new URL(response.url()).pathname;
    if (/^\/assets\/dist\/wysiwyg-composer-[A-Za-z0-9_-]+\.(js|css)$/.test(pathname)) {
      loadedAssets.push(pathname);
    }
  });

  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);

  await expect(page.locator('body')).toHaveAttribute('data-wysiwyg-composer', '1');
  await expect(form.locator('.wysiwyg-composer .ProseMirror')).toBeVisible();
  expect(loadedAssets.some((asset) => asset.endsWith('.js'))).toBe(true);
  expect(loadedAssets.some((asset) => asset.endsWith('.css'))).toBe(true);
  expect(pageErrors).toEqual([]);
  expect(violations).toEqual([]);
});

test('pages without a composer do not fetch Milkdown, including a later inbox insertion', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'inbox insertion is a desktop reading-pane interaction');
  setWysiwygComposer(null);
  const chunks: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (/\/(?:milkdown-adapter|wysiwyg-composer)-[^/]+\.js$/.test(new URL(request.url()).pathname)) chunks.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  await visit(page, '/login');
  await expect(page.locator('form.composer')).toHaveCount(0);
  expect(chunks).toEqual([]);
  await login(page, 'bob@retro.test');
  await visit(page, '/settings/appearance');
  await expect(page.locator('form.composer')).toHaveCount(0);
  expect(chunks).toEqual([]);
  await visit(page, '/inbox?scope=all');
  await expect(page.locator('form.composer')).toHaveCount(0);
  expect(chunks).toEqual([]);
  await page.locator('[data-inbox-row] .thread-title').first().click();
  const form = page.locator('.inbox-reading form.composer');
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();
  expect(chunks.filter((url) => url.includes('/milkdown-adapter-'))).toHaveLength(1);
  expect(chunks.filter((url) => url.includes('/wysiwyg-composer-'))).toHaveLength(1);
  const reply = `Lazy inbox editor ${Date.now()}`;
  await editor.fill(reply);
  const rail = page.getByRole('button', { name: 'Board rail', exact: true });
  const drawer = page.locator('[data-nav-toggle]');
  const reading = page.getByRole('button', { name: 'Reading pane', exact: true });
  // In the editor, formatting shortcuts must leave both the temporary
  // navigation at laptop widths and the wider permanent rail alone.
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(drawer).toBeVisible({ visible: width === 1280 });
    for (const shortcut of ['Control+b', 'Control+j', 'Meta+b', 'Meta+j']) {
      await page.keyboard.press(shortcut);
      await expect(editor).toBeFocused();
      if (width === 1280) {
        await expect(drawer).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('[data-sidebar]')).toBeHidden();
      } else {
        await expect(rail).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-sidebar]')).toBeVisible();
      }
      await expect(reading).toHaveAttribute('aria-pressed', 'true');
    }
  }
  await page.screenshot({ path: info.outputPath('lazy-inbox-composer.png') });
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.locator('.post-body').filter({ hasText: reply })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const asset of ['entry', 'chunk']) {
test(`a failed editor ${asset} leaves enhanced textarea controls and a working submit`, async ({ page }, info) => {
  setWysiwygComposer(true);
  await page.route(asset === 'entry' ? '**/wysiwyg-composer-*.js' : '**/milkdown-adapter-*.js', (route) => route.abort());
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await expect(textarea).toBeVisible();
  await expect(textarea).toHaveAttribute('data-rb-enhanced', '1');
  const title = `${asset} fallback ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await textarea.fill('Submitted with the rich editor unavailable.');
  await textarea.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await form.locator('[data-composer-action="bold"]').click();
  await expect(textarea).toHaveValue('**Submitted with the rich editor unavailable.**');
  await expect(form.locator('input[name="idempotency_key"]')).not.toHaveValue('');
  await expect(form.locator('[data-composer-action="bold"]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath(`failed-${asset}-textarea.png`) });
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.locator('.post-op .post-body')).toContainText('Submitted with the rich editor unavailable.');
  await expect(page.locator('.post-op .post-body strong')).toHaveText('Submitted with the rich editor unavailable.');
});
}

test('fingerprinted styles preserve a JavaScript-disabled composer submit', async ({ browser }, info) => {
  setWysiwygComposer(true);
  const context = await browser.newContext({ ...info.project.use, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await login(page, 'bob@retro.test');
    await visit(page, '/c/general');
    const form = await openBoardTopic(page);
    const title = `No JavaScript ${Date.now()}`;
    await form.locator('input[name="title"]').fill(title);
    await form.locator('textarea.composer-input').fill('Server-rendered **Markdown** still submits.');
    await page.screenshot({ path: info.outputPath('no-js-composer.png') });
    await form.locator('button[type="submit"]').click();
    await page.waitForURL(/\/t\/\d+-/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.locator('.post-op .post-body strong')).toHaveText('Markdown');
  } finally {
    await context.close();
  }
});

test('new topic WYSIWYG compose and submit', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();
  await expect(form.locator('textarea.composer-input')).toHaveClass(/is-wysiwyg-source-hidden/);

  const title = `WYSIWYG topic ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await editor.fill('WYSIWYG topic body');
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.locator('.post-op .post-body')).toContainText('WYSIWYG topic body');
});

test('rich upload reordering is preserved in canonical Markdown on submit', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'rich upload ordering is verified once');
  setWysiwygComposer(true);
  let uploadId = 9100;
  await page.route(/\/media\/910[12]$/, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64') }));
  await page.route('**/upload', async (route) => {
    uploadId++;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, id: uploadId, url: `/media/${uploadId}`, width: 1, height: 1 }),
    });
  });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  await expect(form.locator('.wysiwyg-composer .ProseMirror')).toBeVisible();
  const input = form.locator('input[type="file"][data-composer-upload-input]');
  const chips = form.locator('.composer-upload-chip');

  await input.setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
  await expect(chips).toHaveCount(1);
  await expect(chips.nth(0).locator('.composer-upload-status')).toContainText('Uploaded image');
  await input.setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(1).locator('.composer-upload-status')).toContainText('Uploaded image');

  await chips.nth(1).getByRole('button', { name: 'Up' }).click();
  await expect(chips.nth(0).locator('.composer-upload-name')).toHaveText('second.png');
  await expect.poll(() => form.evaluate((element) => {
    const adapter = (element as HTMLFormElement & { _rbComposerAdapter?: { getMarkdown?: () => string } })._rbComposerAdapter;
    return adapter?.getMarkdown?.() ?? '';
  })).toMatch(/\/media\/9102[\s\S]*\/media\/9101/);

  const title = `WYSIWYG reordered uploads ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  expect(postByTitle(title).body).toMatch(/\/media\/9102[\s\S]*\/media\/9101/);
});

test('source mode edits canonical Markdown and switches back', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();

  await switchEditorMode(form);
  await expect(textarea).not.toHaveClass(/is-wysiwyg-source-hidden/);
  await textarea.fill('## Source Heading\n\n- [x] done');
  await switchEditorMode(form, 'Rich text');
  await expect(editor).toBeVisible();
  await expect(editor).toContainText('Source Heading');

  const title = `Source mode ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.locator('.post-op .post-body h2')).toContainText('Source Heading');
  await expect(page.locator('.post-op .post-body input[type="checkbox"]')).toBeChecked();
});

test('wysiwyg toolbar actions update the rich editor canonical markdown', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  await editor.fill('toolbar text');
  await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await form.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true }).click();

  await switchEditorMode(form);
  await expect(form.locator('textarea.composer-input')).toHaveValue('**toolbar text**');
});

test('wysiwyg bold toolbar toggles bold typing at an empty caret without inserting a rule', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  await editor.click();
  await form.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true }).click();
  await editor.type('bold from caret');

  const strong = editor.locator('strong');
  await expect(strong).toHaveText('bold from caret');
  await expect(strong).toHaveCSS('font-weight', '700');
  await expect(editor.locator('hr')).toHaveCount(0);
  await expect(form.locator('textarea.composer-input')).toHaveValue('**bold from caret**');
});

test('wysiwyg inline mark toolbar toggles rich typing at an empty caret', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  const cases = [
    { label: 'Italic (Ctrl+I)', text: 'italic from caret', selector: 'em', markdown: '*italic from caret*' },
    { label: 'Strike', text: 'strike from caret', selector: 'del', markdown: '~~strike from caret~~' },
    { label: 'Inline code (Ctrl+E)', text: 'code from caret', selector: 'code', markdown: '`code from caret`' },
  ];

  for (const current of cases) {
    await form.evaluate((element) => {
      const adapter = (element as HTMLFormElement & {
        _rbComposerAdapter?: { setMarkdown?: (markdown: string) => void };
      })._rbComposerAdapter;
      adapter?.setMarkdown?.('');
    });
    await expect(editor).toHaveText('');
    await editor.click();
    const icon = form.locator('.composer-toolbar').getByRole('button', { name: current.label, exact: true });
    if (await icon.isVisible()) await icon.click();
    else {
      await form.getByRole('button', { name: 'Format', exact: true }).click();
      await form.getByRole('group', { name: 'Format', exact: true }).getByRole('button', { name: current.label, exact: true }).click();
    }
    await editor.type(current.text);

    await expect(editor.locator(current.selector)).toHaveText(current.text);
    await expect(form.locator('textarea.composer-input')).toHaveValue(current.markdown);
  }
});

test('wysiwyg reference selections become chips and serialize to markdown', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  await editor.fill('#gen');
  await expect(form.getByRole('option', { name: /#general/i })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(form.locator('.composer-chip')).toContainText('#general');

  await switchEditorMode(form);
  await expect(form.locator('textarea.composer-input')).toHaveValue('[#general](/c/general)');
});

test('wysiwyg slash menu inserts snippets and GIPHY media', async ({ page }) => {
  setWysiwygComposer(true);
  await page.route('https://api.giphy.com/v1/gifs/search**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            title: 'Evidence cat',
            images: {
              fixed_height_small: { url: 'https://media4.giphy.com/media/cat/100.gif' },
              original: { url: 'https://media4.giphy.com/media/cat/giphy.gif' },
            },
          },
        ],
      }),
    });
  });
  await page.route('https://media4.giphy.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(PNG_1X1, 'base64'),
    });
  });

  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();

  await editor.fill('/table');
  const tableOption = page.getByRole('option', { name: 'Insert table' });
  await expect(tableOption).toBeVisible();
  await editor.press('Enter');
  await expect(tableOption).toHaveCount(0);
  await switchEditorMode(form);
  await expect(textarea).toHaveValue(/\| Heading \| Heading \|/);

  await textarea.fill('');
  await switchEditorMode(form, 'Rich text');
  await editor.fill('/gif cat');
  await page.getByRole('option', { name: 'Search GIPHY' }).click();
  await expect(page.getByRole('option', { name: 'Insert GIF Evidence cat' })).toBeVisible();
  await page.getByRole('option', { name: 'Insert GIF Evidence cat' }).click();
  await switchEditorMode(form);
  await expect(textarea).toHaveValue('![Evidence cat](https://media4.giphy.com/media/cat/giphy.gif)');
});

test('wysiwyg image drop uploads and inserts markdown at the rich selection', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();

  await editor.click();
  await dropTinyPngOn(page, editor);
  await expect(form.locator('.composer-upload-status')).toContainText('Uploaded image', { timeout: 5000 });

  await switchEditorMode(form);
  await expect(textarea).toHaveValue(/!\[\]\(\/media\/\d+(?:\/tiny\.png)?\)/);
});

test('unsupported file drops are cancelled in rich and source composer modes', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();

  await expect.poll(() => unsupportedFileDropWasPrevented(editor)).toBe(true);

  await switchEditorMode(form);
  await expect(textarea).not.toHaveClass(/is-wysiwyg-source-hidden/);
  await expect.poll(() => unsupportedFileDropWasPrevented(textarea)).toBe(true);
});

test('wysiwyg Enter sends from a plain rich paragraph on desktop', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop Enter-to-send contract');
  setWysiwygComposer(true);
  setComposingPrefs('bob@retro.test', { enterToSend: true });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(page.locator('body')).toHaveAttribute('data-enter-to-send', '1');
  await expect(editor).toBeVisible();

  const title = `WYSIWYG enter send ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await editor.fill('Submitted by Enter from rich mode');
  await editor.press('Enter');

  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.locator('.post-op .post-body')).toContainText('Submitted by Enter from rich mode');
});

test('wysiwyg colon autocomplete and emoji dialog insert at the rich remembered caret', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'rich emoji contract is verified once');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const menu = form.locator('.composer-reference-menu');

  await editor.fill('10:30');
  await expect(menu).toBeHidden();
  await editor.fill(':p');
  await page.waitForTimeout(300);
  await expect(menu).toBeHidden();
  await editor.fill(':sm');
  await expect(menu).toBeVisible();
  await menu.getByRole('option', { name: /Smiling face with open mouth/i }).click();
  await expect(editor).toContainText('😄');

  await editor.fill(':+1');
  await expect(menu.getByRole('option', { name: /thumbs up/i })).toHaveAttribute('aria-selected', 'true');
  await editor.press('Enter');
  await expect(editor).toContainText('👍');

  await editor.fill('before after');
  await editor.press('End');
  for (let index = 0; index < 5; index++) await editor.press('ArrowLeft');
  await chooseInsert(form, 'emoji');
  const dialog = form.getByRole('dialog', { name: 'Emoji' });
  await expect(dialog.getByRole('searchbox', { name: 'Search emoji' })).toBeFocused();
  await dialog.getByRole('gridcell', { name: 'Smiling face with open mouth' }).click();
  await expect(editor).toContainText('before 😄after');

  await switchEditorMode(form);
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill('`code :sm');
  await expect(menu).toBeHidden();
  await textarea.fill('```\n:sm');
  await expect(menu).toBeHidden();
});

test('wysiwyg Enter preserves list authoring blockquote and code editing before sending', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop rich Enter contract');
  setWysiwygComposer(true);
  setComposingPrefs('bob@retro.test', { enterToSend: true, smartLists: true });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  const title = `WYSIWYG Enter matrix ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);

  async function loadRichMarkdown(markdown: string, selector: string): Promise<Locator> {
    await switchEditorMode(form);
    await textarea.fill(markdown);
    await switchEditorMode(form, 'Rich text');
    const target = editor.locator(selector);
    await expect(target).toBeVisible();
    await editor.focus();
    await editor.press('Control+End');
    return target;
  }

  await editor.fill('');
  await editor.pressSequentially('1. first');
  await expect(editor.locator('ol li')).toHaveCount(1);
  await editor.press('Enter');
  await expect(editor.locator('ol li')).toHaveCount(2);
  await editor.press('Enter');
  await expect(editor.locator('ol li')).toHaveCount(1);

  await loadRichMarkdown('> quoted', 'blockquote p');
  await editor.press('Enter');
  await expect(editor.locator('blockquote')).toBeVisible();
  await expect(page).toHaveURL(/\/compose\?board=general&/);
  await editor.press('Enter');
  await expect(page).toHaveURL(/\/compose\?board=general&/);
  await expect(editor).toContainText('quoted');

  await loadRichMarkdown('```\ncode block\n```', 'pre code');
  await editor.press('Enter');
  await expect(editor.locator('pre')).toBeVisible();

  await loadRichMarkdown('`inline code`', 'p code');
  await editor.press('Enter');
  await expect(editor).toBeVisible();

  await editor.fill('hard break');
  await editor.press('Shift+Enter');
  await expect(editor.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(1);

  await editor.fill('');
  await editor.pressSequentially('- final item');
  await expect(editor.locator('ul li')).toHaveCount(1);
  await editor.press('Enter');
  await expect(editor.locator('ul li')).toHaveCount(2);
  await editor.press('Enter');
  await expect(editor.locator('ul li')).toHaveCount(1);
  await editor.press('Enter');
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('wysiwyg Meta+Enter sends from a list when the preference is off', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop modifier contract');
  setWysiwygComposer(true);
  setComposingPrefs('bob@retro.test', { enterToSend: false });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const title = `WYSIWYG forced send ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await editor.pressSequentially('- forced from list');
  await expect(editor.locator('ul li')).toHaveCount(1);
  await editor.press('Meta+Enter');
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('wysiwyg mobile Enter edits and the send button submits', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile soft-Enter contract');
  setWysiwygComposer(true);
  setComposingPrefs('bob@retro.test', { enterToSend: true });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const title = `WYSIWYG mobile Enter ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await editor.fill('first line');
  await editor.press('Enter');
  await editor.pressSequentially('second line');
  await expect(editor).toContainText('first line');
  await expect(editor).toContainText('second line');
  await form.locator('.composer-send').click();
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('wysiwyg in-flight Enter produces one POST and announces sending', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop in-flight keyboard contract');
  setWysiwygComposer(true);
  setComposingPrefs('bob@retro.test', { enterToSend: true });
  let releaseRoute = () => {};
  const routeGate = new Promise<void>((resolve) => { releaseRoute = resolve; });
  let postCount = 0;
  let submitState: { busy: string | null; disabled: boolean; status: string | null } | null = null;
  page.on('console', (message) => {
    if (!message.text().startsWith('__rb_submit_state__')) return;
    submitState = JSON.parse(message.text().slice('__rb_submit_state__'.length));
  });
  await page.route('**/threads', async (route) => {
    if (route.request().method() === 'POST') {
      postCount++;
      await routeGate;
    }
    await route.continue();
  });
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await form.locator('input[name="title"]').fill(`WYSIWYG in-flight ${Date.now()}`);
  await editor.fill('One rich request only');
  await form.evaluate((element) => {
    element.addEventListener('submit', () => {
      console.log('__rb_submit_state__' + JSON.stringify({
        busy: element.getAttribute('aria-busy'),
        disabled: (element.querySelector('.composer-send') as HTMLButtonElement).disabled,
        status: element.querySelector('[data-composer-submit-status]')!.textContent,
      }));
      window.setTimeout(() => {
        element.querySelector('.ProseMirror')!.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      }, 0);
    }, { once: true });
  });
  try {
    await editor.press('Enter', { noWaitAfter: true });
    await expect.poll(() => postCount).toBe(1);
    await expect.poll(() => submitState).toEqual({ busy: 'true', disabled: true, status: 'Sending…' });
    await page.waitForTimeout(150);
    expect(postCount).toBe(1);
  } finally {
    releaseRoute();
  }
  await page.waitForURL(/\/t\/\d+-/);
});

test('wysiwyg Escape blurs unless an open suggestion menu consumes it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'shared rich keyboard precedence is verified once');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await editor.focus();
  await editor.press('Escape');
  await expect(editor).not.toBeFocused();

  await editor.fill('@ali');
  await expect(form.locator('.composer-reference-menu')).toBeVisible();
  await editor.press('Escape');
  await expect(form.locator('.composer-reference-menu')).toBeHidden();
  await expect(editor).toBeFocused();
});

test('pasted internal topic url becomes canonical markdown chip', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  await visit(page, '/c/general');
  const firstTopic = await page.locator('a[href^="/t/"]').first().getAttribute('href');
  expect(firstTopic).not.toBeNull();
  const form = await openBoardTopic(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  await editor.click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await page.evaluate(async (text) => navigator.clipboard.writeText(`${location.origin}${text}`), firstTopic);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(form.locator('.composer-chip')).toBeVisible();

  await switchEditorMode(form);
  await expect(form.locator('textarea.composer-input')).toHaveValue(/\/t\/\d+-/);
});

async function pasteText(page: Page, target: Locator, text: string): Promise<void> {
  await target.click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await page.evaluate(async (value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
}

test('pasted HTML slice contexts reject invalid list and image attributes', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  for (const [type, attrs] of [
    ['list_item', { label: ['img', { src: '/invalid-clipboard-image' }], listType: 'bullet', spread: false }],
    ['ordered_list', { order: 'invalid', spread: false }],
    ['image', { src: ['img', { src: '/invalid-clipboard-image' }], alt: '', title: '' }],
  ] as const) {
    await editor.fill('');
    await editor.evaluate((element, context) => {
      const paragraph = document.createElement('p');
      paragraph.setAttribute('data-pm-slice', `1 1 ${JSON.stringify(context)}`);
      paragraph.textContent = 'Safe clipboard text';
      const clipboard = new DataTransfer();
      clipboard.setData('text/html', paragraph.outerHTML);
      clipboard.setData('text/plain', 'Safe clipboard text');
      element.dispatchEvent(new ClipboardEvent('paste', {
        clipboardData: clipboard, bubbles: true, cancelable: true,
      }));
    }, [type, attrs]);
    await expect(editor).toContainText('Safe clipboard text');
    await expect(editor.locator('ul, ol, li, img')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('pasted markdown source becomes rich structure, not literal text', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  const markdown = [
    '## Pasted Heading',
    '',
    'Intro paragraph with `inline code`.',
    '',
    '- **bold item**',
    '- second item',
    '',
    '> quoted line',
  ].join('\n');

  await pasteText(page, editor, markdown);

  await expect(editor.locator('h2')).toHaveText('Pasted Heading');
  await expect(editor.locator('ul li')).toHaveCount(2);
  await expect(editor.locator('ul li strong').first()).toHaveText('bold item');
  await expect(editor.locator('blockquote')).toContainText('quoted line');
  await expect(editor.locator('p code').first()).toHaveText('inline code');

  // Canonical Markdown must round-trip without backslash-escaping what the author
  // pasted — an escaped body is what renders as literal `##` in the final post.
  const title = `Pasted markdown ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);

  expect(postByTitle(title).body).not.toMatch(/\\[#*`>-]/);
  const post = page.locator('.post-op .post-body');
  await expect(post.locator('h2')).toHaveText('Pasted Heading');
  await expect(post.locator('ul li')).toHaveCount(2);
  await expect(post.locator('blockquote')).toContainText('quoted line');
  await expect(post.locator('code').first()).toHaveText('inline code');
});

test('pasted text stays literal inside a code fence and under paste-as-plain-text', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'paste escape hatches are verified once');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();

  // A fence holds code, so Markdown syntax pasted into it is content, not syntax.
  await switchEditorMode(form);
  await textarea.fill('```\n\n```');
  await switchEditorMode(form, 'Rich text');
  await editor.locator('pre').click();
  await pasteText(page, editor.locator('pre'), '# not a heading');
  await expect(editor.locator('pre')).toContainText('# not a heading');
  await expect(editor.locator('h2')).toHaveCount(0);

  // Cmd/Ctrl+Shift+V is the documented plain-text escape hatch (COMPOSER.md §12).
  await switchEditorMode(form);
  await textarea.fill('');
  await switchEditorMode(form, 'Rich text');
  await editor.click();
  await page.evaluate(async () => navigator.clipboard.writeText('## still literal'));
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+V' : 'Control+Shift+V');
  await expect(editor).toContainText('## still literal');
  await expect(editor.locator('h2')).toHaveCount(0);
});

test('switching to rich text keeps exact Source Markdown until the first rich edit', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  const original = 'Walk notes\n\n- first stop\n- last stop';
  await expect(editor).toBeVisible();
  await switchEditorMode(form);
  await textarea.fill(original);
  await switchEditorMode(form, 'Rich text');
  await expect(editor.locator('li')).toHaveCount(2);
  await switchEditorMode(form);
  await expect(textarea).toHaveValue(original);

  await switchEditorMode(form, 'Rich text');
  await editor.locator('li').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' by the river');
  await switchEditorMode(form);
  await expect(textarea).toHaveValue(/last stop by the river$/);
});

test('formatting just after a Source change survives an immediate switch back', async ({ page }) => {
  setWysiwygComposer(true);
  await page.clock.install();
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.ProseMirror');
  const textarea = form.locator('textarea.composer-input');
  await expect(editor).toBeVisible();
  await switchEditorMode(form);
  await textarea.fill('Walk notes');
  await switchEditorMode(form, 'Rich text');
  await expect(editor).toHaveText('Walk notes');
  await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');

  // Switch while Milkdown's delayed change listener is still pending.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10000));
  await form.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true }).click();
  await expect(editor.locator('strong')).toHaveText('Walk notes');
  await switchEditorMode(form);
  await expect(textarea).toHaveValue('**Walk notes**');

  // The pending listener must also leave a subsequent Source change alone.
  const replacement = 'Sunday walk\n\n- first stop';
  await textarea.fill(replacement);
  await switchEditorMode(form, 'Rich text');
  await expect(editor.locator('li')).toHaveText('first stop');
  await page.clock.runFor(500);
  await switchEditorMode(form);
  await expect(textarea).toHaveValue(replacement);
});

for (const [surface, url, selector, action] of [
  ['reply', '/t/2', '#reply', '/t/2/reply'],
  ['message', '/messages/new', 'form[data-composer-instance="dm-new-page"]', '/messages'],
  ['topic', '/compose?board=general', '#compose-topic-form', '/threads'],
]) {
  test('resuming a ' + surface + ' with a heading keeps newer offline words', async ({ page }) => {
    setWysiwygComposer(null);
    await login(page, 'bob@retro.test');
    await visit(page, url);
    const form = page.locator(selector);
    const rich = form.locator('.ProseMirror');
    const source = form.locator('textarea[name=body]');
    const endpoint = '/api/drafts/' + encodeURIComponent(action).replace(/%/g, '~');
    const account = async () => {
      const response = await page.request.get(endpoint);
      expect(response.status()).toBe(200);
      return (await response.json()).draft;
    };
    const accountBody = async () => (await account())?.body.replace(/\r\n/g, '\n');
    const device = () => page.evaluate(key => localStorage.getItem(key), 'rb-draft:bob:' + action);
    const original = '## Walk notes\n\nMeet at nine.';
    const extra = 'Bring a map and a spare bottle.';
    const newer = original + '\n\n' + extra;
    await expect(rich).toBeVisible();
    if (surface === 'topic') await form.locator('input[name=title]').fill('Walk notes');
    if (surface === 'message') await form.locator('.dm-to-input').fill('alice');
    await rich.click();
    await switchEditorMode(form);
    await source.fill(original);
    await expect.poll(accountBody).toBe(original);
    const saved = await account();
    await expect(form.locator('[data-composer-draft-message]')).toHaveText('Saved to your account');

    // The account still holds the first version on the next page load.
    const offline = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === endpoint);
    await page.route('**' + endpoint, route => route.abort('internetdisconnected'), { times: 1 });
    await source.fill(newer);
    await offline;
    await expect.poll(device).toBe(newer);
    await visit(page, '/drafts');
    await page.locator('[data-server-drafts] a[href*="draft=' + saved.id + '"]').click();

    await expect(rich.locator('h2')).toHaveText('Walk notes');
    await expect(rich).toContainText(extra);
    await expect(source).toHaveValue(newer);
    if (surface === 'topic') {
      // Explicit topic recovery requires a decision even with a common base.
      const conflict = page.getByRole('region', { name: 'Draft conflict' });
      await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText(extra);
      await expect(conflict.getByRole('region', { name: 'On the server' })).not.toContainText(extra);
      expect(await account()).toMatchObject({ body: saved.body, revision: saved.revision });
    } else {
      await expect.poll(accountBody).toBe(newer);
    }
    expect(await device()).toBe(newer);

    if (surface === 'reply') {
      // The bookkeeping filter must still publish real typing and Undo.
      await rich.locator('h2').click();
      await page.keyboard.press('End');
      await page.keyboard.type(' today');
      await expect.poll(device).toBe(newer.replace('Walk notes', 'Walk notes today'));
      await page.keyboard.press('ControlOrMeta+z');
      await expect(rich.locator('h2')).toHaveText('Walk notes');
      await expect(source).toHaveValue(newer);
      await expect.poll(device).toBe(newer);
    }
  });
}

async function openPublishedPost(page: Page, originalBody: string) {
  setWysiwygComposer(false);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const title = `No op WYSIWYG ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('textarea.composer-input').fill(originalBody);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  const before = postByTitle(title);
  expect(before.body.replace(/\r\n/g, '\n')).toBe(originalBody);

  setWysiwygComposer(true);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-wysiwyg-composer', '1');
  const post = page.locator('#p' + before.id);
  await expect(post.locator('[data-edit-published-body] .ProseMirror')).toBeAttached();
  return { post, before, title };
}

async function editPublishedPost(post: Locator, id: number) {
  // Edit is in the post's pill under a mouse (thread-view audit U2) and in the
  // post menu on touch, where the menu opens first.
  await post.hover();
  if (!(await post.locator(`.post-toolbar-quick > [data-post-disclosure-open="post-edit-${id}"]`).isVisible())) {
    await post.locator('[data-post-menu] > summary').click();
  }
  await post.locator(`[data-post-disclosure-open="post-edit-${id}"]`).filter({ visible: true }).click();
}

test('cancelling an untouched heading does not ask to discard an edit', async ({ page }) => {
  const { post, before } = await openPublishedPost(page, '## Map\n\n[Walk](https://example.com)');
  await editPublishedPost(post, before.id);
  const details = post.locator('#post-edit-' + before.id);
  await expect(details.locator('.ProseMirror h2')).toHaveText('Map');
  await details.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(details.locator('[data-edit-dirty-confirm]')).toBeHidden();
  await expect(details).toHaveJSProperty('open', false);
});

test('reading a post with a heading and a dash list leaves no unsaved correction', async ({ page }) => {
  const { post } = await openPublishedPost(page, '## Packing list\n\n- Map\n- Water');
  await expect(post.locator('[data-edit-published-body] .ProseMirror h2')).toHaveText('Packing list');
  // Check the handler directly too. Browsers can suppress a dialog without a user gesture.
  const prevented = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  const prompts: string[] = [];
  page.on('dialog', async dialog => { prompts.push(dialog.type()); await dialog.accept(); });
  await post.locator('.post-body').click();
  await visit(page, '/discussions');
  expect(prompts).toEqual([]);
});

for (const heading of ['', '## Walk notes\n\n']) test('no-op edit does not rewrite body' + (heading ? ' with a heading' : ''), async ({ page }) => {
  const originalBody = heading + 'Legacy [link](https://example.com)\n\n- item';
  const { post, before, title } = await openPublishedPost(page, originalBody);
  await editPublishedPost(post, before.id);
  const mode = post.locator('.wysiwyg-source-toggle');
  await expect(mode).toBeAttached();
  // A fast load opens in rich mode. A late load keeps the focused Source field.
  // In either case, show the existing Markdown in both modes without editing it.
  if (await mode.textContent() === 'Source') await switchEditorMode(post);
  await expect(post.locator('textarea.composer-input')).toHaveValue(originalBody);
  await switchEditorMode(post, 'Rich text');
  await expect(post.locator('.wysiwyg-composer .ProseMirror')).toBeVisible();
  const [saved] = await Promise.all([
    page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/posts/' + before.id + '/edit'),
    post.locator(`form[action="/posts/${before.id}/edit"] button[type="submit"]`).click(),
  ]);
  expect(saved.status()).toBe(303);
  await page.waitForLoadState('domcontentloaded');

  expect(postByTitle(title).body).toBe(before.body);
});

test('server preview matches final rendered post for supported syntax', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const markdown = [
    '## Preview Heading',
    '**bold**',
    '| A | B |\n| - | - |\n| 1 | 2 |',
    '||secret||',
  ].join('\n\n');

  await switchEditorMode(form);
  await form.locator('textarea.composer-input').fill(markdown);
  await form.getByRole('button', { name: 'Preview', exact: true }).click();
  const preview = form.locator('.composer-preview');
  await expect(preview).toHaveClass(/formatted-content/);
  await expect(preview.locator('h2')).toContainText('Preview Heading', { timeout: 5000 });
  await expect(preview.getByRole('region', { name: 'Scrollable table' })).toBeVisible();
  await expect(preview.locator('.spoiler')).toContainText('secret');
  const previewHtml = await preview.innerHTML();

  const title = `Preview parity ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/t\/\d+-/);
  const post = page.locator('.post-op .post-body');
  await expect(post).toHaveClass(/formatted-content/);
  await expect(post.locator('h2')).toContainText('Preview Heading');
  await expect(post.getByRole('region', { name: 'Scrollable table' })).toBeVisible();
  await expect(post.locator('.spoiler')).toContainText('secret');
  expect((await post.innerHTML()).trim()).toBe(previewHtml.trim());
});

test('mobile WYSIWYG edits and submits through rich mode without textarea fallback', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile-specific smoke');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  const textarea = form.locator('textarea.composer-input');

  await expect(page.locator('body')).toHaveAttribute('data-wysiwyg-composer', '1');
  await expect(editor).toBeVisible();
  await expect(textarea).toHaveClass(/is-wysiwyg-source-hidden/);
  await expect(form.locator('.wysiwyg-source-toggle')).toHaveText('Source');

  const title = `Mobile WYSIWYG ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await editor.fill('Posted from the mobile rich editor');
  await form.locator('button[type="submit"]').click();

  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.locator('.post-op .post-body')).toContainText('Posted from the mobile rich editor');
});

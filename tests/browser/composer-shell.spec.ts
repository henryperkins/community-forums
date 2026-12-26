import { chooseInsert, emulateSoftwareKeyboard, openBoardTopic, openPostingIdentity, openTopicDetails } from './composer-discussion-helpers';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { seed as seedThreadFixtures } from './thread-member-safety-helpers';

const repoRoot = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/browser');
const TEST_EMAIL = 'alice@retro.test';
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';

function contrastRatio(first: string, second: string): number {
  const luminance = (color: string): number => {
    const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    if (!channels || channels.length !== 3) throw new Error(`Unsupported CSS color: ${color}`);
    const [red, green, blue] = channels.map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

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

function setWysiwygComposer(enabled: boolean): void {
  runPhp(`
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
$features['rich_composer'] = true;
$features['wysiwyg_composer'] = ${enabled ? 'true' : 'false'};
$settings->set('features', $features);
`);
}

function setComposingPrefs(prefs: { enterToSend?: boolean; showPreview?: boolean; smartLists?: boolean }): void {
  const email64 = Buffer.from(TEST_EMAIL, 'utf8').toString('base64');
  runPhp(`
$email = base64_decode('${email64}');
$user = $db->fetch('SELECT id FROM users WHERE email = ?', [$email]);
if ($user) {
    $repo = new \\App\\Repository\\UserPreferenceRepository($db);
    $repo->merge((int) $user['id'], [
        '__v' => \\App\\Support\\PreferenceSchema::VERSION,
        'enter_to_send' => ${prefs.enterToSend === false ? 'false' : 'true'},
        'show_preview' => ${prefs.showPreview === false ? 'false' : 'true'},
        'smart_lists' => ${prefs.smartLists === false ? 'false' : 'true'},
    ]);
}
`);
}

function setDisplayName(displayName: string): void {
  const email64 = Buffer.from(TEST_EMAIL, 'utf8').toString('base64');
  const name64 = Buffer.from(displayName, 'utf8').toString('base64');
  runPhp(`
$db->run('UPDATE users SET display_name = ? WHERE email = ?', [base64_decode('${name64}'), base64_decode('${email64}')]);
`);
}

function seedComposerCustomEmoji(): void {
  runPhp(`
$db->run(
    "INSERT INTO custom_emoji (shortcode, name, image_path, mime, is_enabled, allow_reactions, created_at)
     VALUES ('party_blob', 'Party Blob', '/emoji/party-blob.webp', 'image/webp', 1, 0, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE name = VALUES(name), image_path = VALUES(image_path), is_enabled = 1"
);
`);
}

function resetComposerOverrides(): void {
  const email64 = Buffer.from(TEST_EMAIL, 'utf8').toString('base64');
  runPhp(`
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
unset($features['rich_composer']);
$features['wysiwyg_composer'] = false;
$settings->set('features', $features);
$email = base64_decode('${email64}');
$user = $db->fetch('SELECT id FROM users WHERE email = ?', [$email]);
if ($user) {
    $db->run('UPDATE users SET display_name = ? WHERE id = ?', ['Alice Avery', (int) $user['id']]);
    $repo = new \\App\\Repository\\UserPreferenceRepository($db);
    $repo->merge((int) $user['id'], [
        '__v' => \\App\\Support\\PreferenceSchema::VERSION,
        'enter_to_send' => true,
        'show_preview' => true,
        'smart_lists' => true,
    ]);
    $db->run('DELETE FROM server_drafts WHERE user_id = ?', [(int) $user['id']]);
}
$db->run("DELETE FROM custom_emoji WHERE shortcode = 'party_blob'");
`);
}

function serverDraftCount(): number {
  return Number(runPhp(`
$row = $db->fetch('SELECT id FROM users WHERE email = ?', ['${TEST_EMAIL}']);
echo $row ? (string) $db->fetchValue('SELECT COUNT(*) FROM server_drafts WHERE user_id = ?', [(int) $row['id']]) : '0';
`).trim());
}

function seededThreadPath(title: string): string {
  const title64 = Buffer.from(title, 'utf8').toString('base64');
  return runPhp(`
$title = base64_decode('${title64}');
$row = $db->fetch('SELECT id, slug FROM threads WHERE title = ? ORDER BY id DESC LIMIT 1', [$title]);
echo $row ? '/t/' . (int) $row['id'] . '-' . $row['slug'] : '';
`).trim();
}

test.beforeEach(() => {
  resetComposerOverrides();
});

test.afterEach(() => {
  resetComposerOverrides();
});

async function dismissTour(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible({ timeout: 1000 }).catch(() => false)) {
    await skip.click();
    await expect(page.locator('.tour-popover')).toHaveCount(0);
  }
}

async function login(page: Page, email = TEST_EMAIL): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith('/login'));
  await dismissTour(page);
}

async function visit(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response, `no response for ${url}`).not.toBeNull();
  expect(response!.status(), `GET ${url} should not be an error`).toBeLessThan(400);
}

async function openEnhancedBoardComposer(page: Page): Promise<void> {
  await openBoardTopic(page);
}

async function openBoardComposer(page: Page): Promise<Locator> {
  await visit(page, '/c/general');
  await openEnhancedBoardComposer(page);
  const form = page.locator('#compose-topic-form').first();
  await expect(form).toBeVisible();
  return form;
}

async function openReplyComposer(page: Page): Promise<Locator> {
  const path = seededThreadPath('Share your favourite keyboard shortcuts');
  expect(path).toMatch(/^\/t\/\d+-/);
  await visit(page, path);
  const form = page.locator('form.reply-composer.composer-shell');
  await expect(form).toBeVisible();
  return form;
}

async function expectNoSeriousA11yViolations(page: Page, include: string): Promise<void> {
  const result = await new AxeBuilder({ page })
    .include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const violations = result.violations.filter((violation) =>
    violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(violations, `${include} serious/critical axe violations`).toEqual([]);
}

test('contained anatomy uses the format row and named action slots', async ({ page, isMobile }) => {
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const box = form.locator('.composer-box');
  const toolbarSlot = isMobile ? '.composer-actions-start' : '[data-composer-format-slot]';
  const toolbar = box.locator(toolbarSlot).locator('.composer-toolbar');

  await expect(toolbar).toBeVisible();
  const bodyOrder = ['textarea.composer-input', '[data-composer-upload-tray]', '.composer-actions-bar'];
  const ordered = await box.evaluate((element, selectors) => {
    const nodes = selectors.map((selector) => element.querySelector(selector));
    return nodes.every(Boolean) && nodes.slice(0, -1).every((node, index) =>
      Boolean(node!.compareDocumentPosition(nodes[index + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
  }, isMobile ? [...bodyOrder, '.composer-toolbar'] : ['.composer-toolbar', ...bodyOrder]);
  expect(ordered).toBe(true);

  const actionOrder = await toolbar.locator('[data-composer-action]').evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('data-composer-action')),
  );
  expect(actionOrder).toEqual([
    'bold', 'italic', 'strike', 'code', 'quote', 'h2', 'list', 'orderedList', 'codeblock', 'spoiler', 'link', 'task',
  ]);

  const bold = toolbar.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true });
  await expect(bold).toHaveAttribute('aria-keyshortcuts', 'Control+B Meta+B');
  expect((await bold.textContent())!.trim()).toBe('');
  const groups = form.locator('.composer-tool-toggle');
  await expect(groups).toHaveText(['Format', 'Insert']);
  const previewSlot = isMobile ? '[data-composer-actions-end-slot]' : '[data-writing-header-submit]';
  await expect(form.locator(previewSlot).locator('.composer-preview-toggle')).toBeVisible();
  const insert = form.getByRole('button', { name: 'Insert', exact: true });
  await insert.click();
  await expect(form.locator('[data-composer-tool="emoji"]')).toBeVisible();
  await expect(form.locator('[data-composer-tool="image"]')).toBeVisible();
  await insert.click();
  await expect(form.locator('.composer-send')).toBeDisabled();
  await expect(form.locator('.composer-count')).toBeHidden();

  const surfaces = await page.locator('html').evaluate(async (html) => {
    const values: string[] = [];
    for (const theme of ['light', 'dark']) {
      html.setAttribute('data-theme', theme);
      // On a phone the words stand on the page itself.
      let ground: Element | null = document.querySelector('.composer-box');
      while (ground?.parentElement && getComputedStyle(ground).backgroundColor === 'rgba(0, 0, 0, 0)') ground = ground.parentElement;
      values.push(getComputedStyle(ground!).backgroundColor);
    }
    return values;
  });
  expect(surfaces[0]).not.toBe(surfaces[1]);
  await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);
});

test('submit state keeps canonical markdown successful and announces sending', async ({ page }) => {
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  const send = form.locator('.composer-send');

  await form.locator('input[name="title"]').fill('Contained submit state');
  await textarea.fill('Canonical markdown stays successful.');
  await expect(send).toBeEnabled();
  await form.evaluate((element) => {
    element.addEventListener('submit', (event) => event.preventDefault(), { once: true });
  });
  await send.click();

  await expect(form).toHaveAttribute('aria-busy', 'true');
  await expect(form).toHaveClass(/\bis-submitting\b/);
  await expect(send).toBeDisabled();
  await expect(textarea).toBeEnabled();
  await expect(form.locator('[data-composer-submit-status]')).toHaveText('Sending…');
  await expect(form.getByRole('button', { name: 'Format', exact: true })).toBeEnabled();
});

test('textarea Enter keeps list authoring quote and code contexts editorial before sending', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop Enter-to-send contract');
  setWysiwygComposer(false);
  setComposingPrefs({ enterToSend: true, smartLists: true });
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  const title = `Textarea Enter matrix ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);

  await textarea.fill('1. first');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('1. first\n2. ');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('1. first\n');

  await textarea.fill('> quoted');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('> quoted\n> ');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('> quoted\n');

  await textarea.fill('```\ncode');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('```\ncode\n');
  await textarea.fill('`inline');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('`inline\n');
  await textarea.fill('hard break');
  await textarea.press('Shift+Enter');
  await expect(textarea).toHaveValue('hard break\n');

  await textarea.fill('- final item');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('- final item\n- ');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('- final item\n');
  await textarea.press('Enter');
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('textarea list Enter stays editorial when smart continuation is off', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop Enter-to-send contract');
  setWysiwygComposer(false);
  setComposingPrefs({ enterToSend: true, smartLists: false });
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  const before = page.url();
  await form.locator('input[name="title"]').fill('No smart continuation');
  await textarea.fill('- item');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('- item\n');
  expect(page.url()).toBe(before);
});

test('textarea Ctrl+Enter sends from a list when the preference is off', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop modifier contract');
  setWysiwygComposer(false);
  setComposingPrefs({ enterToSend: false });
  await login(page);
  const form = await openBoardComposer(page);
  const title = `Textarea forced send ${Date.now()}`;
  await form.locator('input[name="title"]').fill(title);
  await form.locator('textarea.composer-input').fill('- forced from list');
  await form.locator('textarea.composer-input').press('Control+Enter');
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('textarea mobile Enter edits and the send button submits', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile soft-Enter contract');
  setWysiwygComposer(false);
  setComposingPrefs({ enterToSend: true });
  await login(page);
  const form = await openBoardComposer(page);
  const title = `Textarea mobile send ${Date.now()}`;
  const textarea = form.locator('textarea.composer-input');
  await form.locator('input[name="title"]').fill(title);
  await textarea.fill('first line');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('first line\n');
  await textarea.type('second line');
  await form.locator('.composer-send').click();
  await page.waitForURL(/\/t\/\d+-/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

test('textarea in-flight Enter produces one POST and announces sending', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop in-flight keyboard contract');
  setWysiwygComposer(false);
  setComposingPrefs({ enterToSend: true });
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
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await form.locator('input[name="title"]').fill(`Textarea in-flight ${Date.now()}`);
  await textarea.fill('One request only');
  await form.evaluate((element) => {
    element.addEventListener('submit', () => {
      console.log('__rb_submit_state__' + JSON.stringify({
        busy: element.getAttribute('aria-busy'),
        disabled: (element.querySelector('.composer-send') as HTMLButtonElement).disabled,
        status: element.querySelector('[data-composer-submit-status]')!.textContent,
      }));
      window.setTimeout(() => {
        element.querySelector('textarea.composer-input')!.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      }, 0);
    }, { once: true });
  });
  try {
    await textarea.press('Enter', { noWaitAfter: true });
    await expect.poll(() => postCount).toBe(1);
    await expect.poll(() => submitState).toEqual({ busy: 'true', disabled: true, status: 'Sending…' });
    await page.waitForTimeout(150);
    expect(postCount).toBe(1);
  } finally {
    releaseRoute();
  }
  await page.waitForURL(/\/t\/\d+-/);
});

test('Escape blurs the textarea unless an open suggestion menu consumes it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'shared keyboard precedence is verified once');
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await textarea.focus();
  await textarea.press('Escape');
  await expect(textarea).not.toBeFocused();

  await textarea.fill('@ali');
  await expect(form.locator('.composer-reference-menu')).toBeVisible();
  await textarea.press('Escape');
  await expect(form.locator('.composer-reference-menu')).toBeHidden();
  await expect(textarea).toBeFocused();
});

test('format row toggle persists and icon tooltips work for pointer and keyboard', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'tooltip register is verified once on desktop');
  setWysiwygComposer(false);
  await login(page);
  let form = await openBoardComposer(page);
  let toggle = form.getByRole('button', { name: 'Format', exact: true });
  let toolbar = form.locator('.composer-toolbar');

  await expect(toolbar).toBeVisible();
  await toggle.click();
  const pin = form.getByRole('button', { name: 'Show formatting row' });
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await pin.click();
  await expect(toolbar).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('rb-composer:format-row'))).toBe('closed');
  await page.reload();
  await expect(toolbar).toBeHidden();
  await toggle.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await pin.click();
  await expect(toolbar).toBeVisible();

  const bold = toolbar.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true });
  await bold.hover();
  await expect.poll(() => bold.evaluate((button) => getComputedStyle(button, '::after').opacity)).toBe('1');
  await page.keyboard.press('Tab');
  await bold.focus();
  expect(await bold.evaluate((button) => button.matches(':focus-visible'))).toBe(true);
  await expect.poll(() => bold.evaluate((button) => getComputedStyle(button, '::after').opacity)).toBe('1');
});

test('an open tool toggle cannot be reopened by WebKit focus ordering', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'WebKit focus ordering is simulated once');
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const toggle = form.getByRole('button', { name: 'Format', exact: true });
  const panel = form.getByRole('group', { name: 'Format', exact: true });
  // WebKit's native second mousedown focuses main before click. Reproduce that
  // default only when the component did not cancel it, so this fails without
  // the toggle guard even though Chromium itself focuses the button.
  await toggle.evaluate((button) => {
    document.addEventListener('mousedown', (event) => {
      if (event.defaultPrevented || !(event.target instanceof Node) || !button.contains(event.target)) return;
      document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    });
  });
  await toggle.click();
  await expect(panel).toBeVisible();
  await toggle.press('ArrowDown');
  await expect(panel.getByRole('button', { name: /^Bold/ })).toBeFocused();
  await toggle.click();
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
});

test('a reply box grows with its text up to its limit', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone keeps the box to what the keyboard leaves');
  // A lower window has no room for the box to grow: about 40% of it, and never
  // under 23rem, is the box's from the start.
  await page.setViewportSize({ width: 1280, height: 1080 });
  setWysiwygComposer(false);
  await login(page);
  const form = await openReplyComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill('One line.');
  const heights = async () => Promise.all([textarea, form.locator('.composer-input-wrap')].map((box) => box.evaluate((element) => element.getBoundingClientRect().height)));
  const [short] = await heights();
  await textarea.fill(Array.from({ length: 24 }, (_, line) => `Line ${line + 1}`).join('\n'));
  await expect.poll(async () => (await heights())[0]).toBeGreaterThan(short + 40);
  const [words, pane] = await heights();
  expect(words, 'the words have the whole box, which scrolls once').toBeCloseTo(pane, 0);
  const grown = await textarea.evaluate((element) => ({
    max: parseFloat(getComputedStyle(element).maxBlockSize),
    supported: CSS.supports('field-sizing', 'content'),
    mode: getComputedStyle(element).getPropertyValue('field-sizing'),
    heightOverride: element.style.height,
  }));
  expect(words).toBeLessThanOrEqual(grown.max + 0.5);
  if (grown.supported) {
    expect(grown).toMatchObject({ mode: 'content', heightOverride: '' });
  } else {
    expect(grown.heightOverride).toMatch(/^\d+px$/);
  }
});

test('draft counter preview and long text stay inside the shell', async ({ page, isMobile }, info) => {
  setWysiwygComposer(false);
  setComposingPrefs({ showPreview: true });
  await login(page);
  let form = await openBoardComposer(page);
  let textarea = form.locator('textarea.composer-input');
  let acknowledge!: () => void;
  const accountResponse = new Promise<void>(resolve => { acknowledge = resolve; });
  await page.route('**/api/drafts/*', async route => {
    if (route.request().method() === 'POST') await accountResponse;
    await route.continue();
  });
  const initialHeight = await textarea.evaluate((element) => element.getBoundingClientRect().height);
  const floor = await textarea.evaluate((element) => parseFloat(getComputedStyle(element).minBlockSize));
  // The writing page gives the words all that is left of the screen from the
  // start, so a longer text scrolls there and the page stays.
  expect(initialHeight).toBeGreaterThanOrEqual(floor - 0.5);
  await textarea.fill(Array.from({ length: 48 }, (_, line) => `Line ${line + 1}`).join('\n'));
  await expect.poll(() => textarea.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  expect(await textarea.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(initialHeight);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);

  await textarea.fill('a'.repeat(18_000));
  await expect(form.locator('.composer-count')).toBeVisible();
  await expect(form.locator('.composer-count')).toHaveText('18000 / 20000');
  const draftMeta = form.locator('[data-composer-draft-slot]');
  await expect(draftMeta).toHaveText('Saved on this device', { useInnerText: true });
  const discard = form.locator('[data-composer-discard-slot]').getByRole('button', { name: 'Discard draft' });
  await expect(discard).toHaveText('Discard');
  acknowledge();
  await expect(draftMeta).toHaveText('Saved to your account', { useInnerText: true, timeout: 5000 });
  expect(serverDraftCount()).toBeGreaterThan(0);
  await page.clock.install();
  await discard.click();
  await expect(textarea).toHaveValue('');
  const undo = form.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeFocused();
  expect(serverDraftCount()).toBeGreaterThan(0);
  await textarea.focus();
  await page.clock.fastForward(10_000);
  await expect.poll(serverDraftCount).toBe(0);

  const previewToggle = form.locator('.composer-preview-toggle');
  const preview = form.locator('.composer-preview');
  // Preview takes the words' place on a phone's page, so there it opens when
  // asked and never by itself.
  await expect(previewToggle).toHaveAttribute('aria-expanded', String(!isMobile));
  await textarea.fill('**preview shell**\n\n`inline code`\n\n```text\npreview code block\n```');
  if (isMobile) await previewToggle.click();
  await expect(preview.locator('strong')).toHaveText('preview shell', { timeout: 5000 });
  await expect(preview.locator('pre code')).toContainText('preview code block');

  // A computer shows it under the words and a phone in their place. Its words
  // break where the typed ones do; code has the whole column, as in a post.
  const lines = (part: Locator) => part.evaluate((element) => {
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    return [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)].map(Math.round);
  });
  const [shell, shown] = [await lines(form.locator('.composer-box')), await lines(preview)];
  expect(shown[0], 'the preview stays inside the shell').toBeGreaterThanOrEqual(shell[0] - 1);
  expect(shown[1], 'the preview stays inside the shell').toBeLessThanOrEqual(shell[1] + 1);
  if (!isMobile) { expect(await lines(preview.locator('p').first())).toEqual(await lines(textarea)); }

  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, nextTheme) => element.setAttribute('data-theme', nextTheme), theme);
    const colors = await preview.evaluate((element) => {
      const previewStyle = getComputedStyle(element);
      const preStyle = getComputedStyle(element.querySelector('pre')!);
      return {
        previewFill: previewStyle.backgroundColor,
        codeFill: preStyle.backgroundColor,
        codeBorder: preStyle.borderTopColor,
      };
    });
    expect(colors.codeFill, `${theme} preview code should not disappear into its container`).not.toBe(colors.previewFill);
    expect(
      contrastRatio(colors.codeBorder, colors.codeFill),
      `${theme} code border ${colors.codeBorder} should remain distinct from ${colors.codeFill}`,
    ).toBeGreaterThanOrEqual(1.9);
    await form.screenshot({
      path: path.join(
        EVIDENCE_DIR,
        info.project.name,
        theme === 'light' ? '87-composer-preview-light.png' : '88-composer-preview-dark.png',
      ),
      animations: 'disabled',
    });
  }
  await previewToggle.click();
  await expect(preview).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('rb-composer:preview'))).toBe(isMobile ? null : 'closed');

  await visit(page, '/messages/new');
  form = page.locator('form[data-composer-instance="dm-new-page"]');
  textarea = form.locator('textarea.composer-input');
  await textarea.fill('d'.repeat(4500));
  await expect(form.locator('.composer-count')).toHaveText('4500 / 5000');
});

test('rich preview defaults closed and fetches only when opened', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'lazy rich preview is verified once');
  setWysiwygComposer(true);
  setComposingPrefs({ showPreview: true });
  let previewRequests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/composer/preview') previewRequests++;
  });
  await login(page);
  const form = await openBoardComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();
  const toggle = form.getByRole('button', { name: 'Preview' });
  const preview = form.locator('.composer-preview');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(preview).toBeHidden();
  await editor.fill('lazy preview');
  await page.waitForTimeout(500);
  expect(previewRequests).toBe(0);
  await toggle.click();
  await expect(preview).toContainText('lazy preview', { timeout: 5000 });
  expect(previewRequests).toBeGreaterThan(0);
});

test('slash and reference popovers do not reflow the composer box', async ({ page }, info) => {
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const box = form.locator('.composer-box');
  const textarea = form.locator('textarea.composer-input');

  await textarea.fill('/task');
  const slash = form.locator('.composer-slash-menu');
  await expect(slash).toBeVisible();
  // Measure layout height independently of the New Topic opening animation.
  const slashHeight = await box.evaluate(element => (element as HTMLElement).offsetHeight);
  await expect(slash).toHaveCSS('position', 'fixed');
  if (info.project.name === 'desktop') { await expect(slash).toHaveAttribute('popover', 'manual'); }
  await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);

  await page.keyboard.press('Escape');
  await expect(slash).toBeHidden();
  expect(await slash.getAttribute('popover')).toBeNull();
  await expect.poll(async () => Math.abs(slashHeight - await box.evaluate(element => (element as HTMLElement).offsetHeight))).toBeLessThanOrEqual(1);
  await textarea.fill('@ali');
  const reference = form.locator('.composer-reference-menu');
  await expect(reference).toBeVisible();
  const referenceHeight = await box.evaluate(element => (element as HTMLElement).offsetHeight);
  await expect(reference).toHaveCSS('position', 'fixed');
  if (info.project.name === 'desktop') { await expect(reference).toHaveAttribute('popover', 'manual'); }
  await page.keyboard.press('Escape');
  await expect(reference).toBeHidden();
  expect(await reference.getAttribute('popover')).toBeNull();
  await expect.poll(async () => Math.abs(referenceHeight - await box.evaluate(element => (element as HTMLElement).offsetHeight))).toBeLessThanOrEqual(1);
});

test('textarea colon autocomplete respects boundaries and inserts unicode and custom emoji', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'source autocomplete behavior is verified once');
  setWysiwygComposer(false);
  seedComposerCustomEmoji();
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-reference-menu');

  await textarea.fill('10:30');
  await expect(menu).toBeHidden();
  await textarea.fill(':p');
  await page.waitForTimeout(300);
  await expect(menu).toBeHidden();
  await textarea.fill('`code :sm');
  await expect(menu).toBeHidden();
  await textarea.fill('```\n:sm');
  await expect(menu).toBeHidden();

  await textarea.fill(':sm');
  await expect(menu).toBeVisible();
  await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);
  await menu.getByRole('option', { name: /Smiling face with open mouth/i }).click();
  await expect(textarea).toHaveValue('😄');

  await textarea.fill(':+1');
  await expect(menu.getByRole('option', { name: /thumbs up/i })).toHaveAttribute('aria-selected', 'true');
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('👍');

  await textarea.fill(':party_blob');
  await expect(menu).toBeVisible();
  await menu.getByRole('option', { name: /Party Blob/i }).click();
  await expect(textarea).toHaveValue(':party_blob:');
});

test('emoji dialog traps focus, remembers the caret, persists capped recents, and captures evidence', async ({ page }, info) => {
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill('before after');
  await textarea.evaluate((element: HTMLTextAreaElement) => {
    element.selectionStart = element.selectionEnd = 7;
    element.focus();
  });

  const trigger = form.getByRole('button', { name: 'Insert', exact: true });
  await chooseInsert(form, 'emoji');
  const dialog = form.getByRole('dialog', { name: 'Emoji' });
  const search = dialog.getByRole('searchbox', { name: 'Search emoji' });
  const catalogGroups = [
    'Smileys & emotion',
    'People & body',
    'Animals & nature',
    'Food & drink',
    'Activities',
    'Travel & places',
    'Objects',
    'Symbols',
    'Flags',
  ];
  async function expectCatalogGroups(): Promise<void> {
    for (const group of catalogGroups) {
      await expect(dialog.getByRole('grid', { name: group, exact: true })).toBeVisible();
    }
  }
  await expect(dialog).toBeVisible();
  await expect(search).toBeFocused();
  await expect(dialog.getByRole('grid', { name: 'Smileys & emotion' })).toBeVisible();
  await expectCatalogGroups();
  const placement = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      className: element.className,
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      viewportHeight: window.innerHeight,
      fullyVisible: rect.top >= 8 && rect.bottom <= window.innerHeight - 8,
    };
  });
  expect(placement.fullyVisible, JSON.stringify(placement)).toBe(true);
  await search.fill('tada');
  await expect(dialog.getByRole('gridcell', { name: 'Party popper' })).toBeVisible();
  await search.fill('');
  await expectCatalogGroups();
  await expectNoSeriousA11yViolations(page, '.composer-emoji-dialog');
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, info.project.name, '82-composer-emoji.png'),
    fullPage: true,
  });

  const smileys = dialog.getByRole('grid', { name: 'Smileys & emotion' });
  const cells = smileys.getByRole('gridcell');
  await cells.first().focus();
  await cells.first().press('ArrowRight');
  await expect(cells.nth(1)).toBeFocused();
  await cells.nth(1).press('ArrowDown');
  expect(await cells.evaluateAll((items) => items.findIndex((item) => item === document.activeElement))).toBeGreaterThan(1);

  await search.focus();
  await search.press('Shift+Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await dialog.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.evaluate(() => {
    const rows = Array.from({ length: 25 }, (_, index) => ({
      type: 'emoji',
      label: `Recent ${index}`,
      token: `:recent_${index}:`,
      markdown: String.fromCodePoint(0x2460 + (index % 20)),
      url: '',
      group: 'Recent',
    }));
    localStorage.setItem('rb-composer:emoji-recents', JSON.stringify(rows));
  });
  await textarea.evaluate((element: HTMLTextAreaElement) => {
    element.selectionStart = element.selectionEnd = 7;
    element.focus();
  });
  await chooseInsert(form, 'emoji');
  await expect(dialog.getByRole('grid', { name: 'Recent' })).toBeVisible();
  const smile = dialog.getByRole('gridcell', { name: 'Smiling face with open mouth' });
  await smile.focus();
  await smile.press('Space');
  await expect(dialog).toBeHidden();
  await expect(textarea).toHaveValue('before 😄after');
  const recents = await page.evaluate(() => JSON.parse(localStorage.getItem('rb-composer:emoji-recents') || '[]'));
  expect(recents).toHaveLength(24);
  expect(recents[0].token).toBe(':smile:');

  await chooseInsert(form, 'emoji');
  await expect(dialog.getByRole('grid', { name: 'Recent' }).getByRole('gridcell', { name: 'Smiling face with open mouth' })).toBeVisible();
  await dialog.press('Escape');
  await expect(trigger).toBeFocused();
});

// Headless Chromium has no software keyboard. A phone's keyboard shrinks only
// the visual viewport: the layout viewport, 100dvh and every `bottom` offset
// stay where they were, so a fixed bottom sheet stays behind it. This double
// reproduces exactly that while a text control has focus, and fires the same
// visualViewport resize a phone does; app.js and the stylesheet respond to it
// as they would on a device.

const PHONE_KEYBOARD_HEIGHT = 336; // an iPhone's portrait keyboard with its suggestion bar

// Use the existing keyboard double: a visible Playwright locator alone does not
// prove a member could see or tap it through the software keyboard.
async function expectPhoneSuggestion(menu: Locator, option: Locator, keyboardHeight = PHONE_KEYBOARD_HEIGHT): Promise<void> {
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate((element, keyboardHeight) => {
    const vv = window.visualViewport!;
    const rect = element.getBoundingClientRect();
    return {
      raised: Math.round(window.innerHeight - vv.height - vv.offsetTop) === keyboardHeight,
      fits: rect.top >= vv.offsetTop + 7 && rect.bottom <= vv.offsetTop + vv.height - 7,
      bounds: [Math.round(rect.top), Math.round(rect.bottom)],
      topLayer: element.matches(':popover-open'),
      inForm: !!element.closest('form.composer'),
    };
  }, keyboardHeight), 'the suggestion sheet fits above the keyboard').toMatchObject({
    raised: true, fits: true, topLayer: true, inForm: true,
  });
  await expect(menu).toHaveAttribute('popover', 'manual');
  await option.evaluate(element => {
    const sheet = element.closest('[role=listbox]')!;
    const row = element.getBoundingClientRect(), bounds = sheet.getBoundingClientRect();
    if (row.bottom > bounds.bottom) sheet.scrollTop += row.bottom - bounds.bottom + 1;
    else if (row.top < bounds.top) sheet.scrollTop -= bounds.top - row.top + 1;
  });
  await expect.poll(() => option.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const vv = window.visualViewport!;
    const ok = rect.top >= vv.offsetTop && rect.bottom <= vv.offsetTop + vv.height && !!hit && element.contains(hit);
    return ok ? 'reachable' : { option: element.textContent, y: rect.y, height: rect.height, hit: hit?.className,
      sheet: element.parentElement?.getBoundingClientRect().toJSON() };
  }), 'option must be visible and hit-testable above the keyboard').toBe('reachable');
}

async function expectSuggestionClosed(menu: Locator): Promise<void> {
  await expect(menu).toBeHidden();
  await expect.poll(() => menu.getAttribute('popover')).toBeNull();
  expect(await menu.evaluate(element => element.matches(':popover-open'))).toBe(false);
}

for (const mount of ['reply dock', 'dedicated topic'] as const) {
  for (const rich of [false, true]) {
    test(`phone suggestions stay above the keyboard (${mount}, ${rich ? 'rich' : 'textarea'})`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'phone bottom-sheet geometry');
      setWysiwygComposer(rich);
      seedComposerCustomEmoji();
      // Do not depend on a real provider credential for snippet coverage.
      await page.route('**/composer/giphy-config', route => route.fulfill({ json: {
        ok: true, enabled: true, public_key: 'test-only', rating: 'pg',
        allowed_inserts: ['table', 'task_list', 'poll', 'custom_emoji', 'giphy'],
      } }));
      await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
      await login(page);
      const form = mount === 'reply dock' ? await openReplyComposer(page) : await openBoardComposer(page);
      const editor = rich ? form.locator('.wysiwyg-composer .ProseMirror') : form.locator('textarea.composer-input');
      const textarea = form.locator('textarea.composer-input');
      const reference = form.locator('.composer-reference-menu');
      const slash = form.locator('.composer-slash-menu');
      await editor.tap();

      if (mount === 'reply dock' && !rich) {
        await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
        await textarea.fill('Short reply.');
        const shortHeight = await textarea.evaluate(element => element.getBoundingClientRect().height);
        await textarea.fill('Longer reply.\n'.repeat(40));
        // The compact keyboard layout gives the writer one flex-sized region and
        // sets field-sizing: fixed on purpose, so long text scrolls inside it
        // instead of growing the sheet. A status line may appear below and take
        // a few pixels, so the area must stay close to its short-text height
        // rather than collapse, and the send control must stay above the
        // software keyboard.
        const compact = await textarea.evaluate(element => ({
          sizing: getComputedStyle(element).getPropertyValue('field-sizing'),
          height: element.getBoundingClientRect().height,
          scrolls: element.scrollHeight > element.clientHeight,
        }));
        expect(compact.sizing).toBe('fixed');
        expect(compact.scrolls).toBe(true);
        expect(compact.height).toBeGreaterThanOrEqual(shortHeight * 0.85);
        expect(await form.evaluate(node => {
          const button = node.querySelector('.composer-send') as HTMLElement;
          const rect = button.getBoundingClientRect();
          const vv = window.visualViewport!;
          return rect.top >= vv.offsetTop && rect.bottom <= vv.offsetTop + vv.height;
        })).toBe(true);
      }

      await editor.fill('@bo');
      const bob = reference.getByRole('option').filter({ hasText: '@bob' });
      await expectPhoneSuggestion(reference, bob);
      await expect(editor).toBeFocused();
      await bob.tap();
      await expectSuggestionClosed(reference);
      await expect(textarea).toHaveValue(/^@bob(?:\s|$)/);
      await expect(editor).toBeFocused();

      await editor.fill(':thumbs');
      const thumbs = reference.getByRole('option', { name: /thumbs up/i });
      await expectPhoneSuggestion(reference, thumbs);
      await thumbs.tap();
      await expectSuggestionClosed(reference);
      await expect(textarea).toHaveValue(/👍/);
      await expect(editor).toBeFocused();

      if (!rich) {
        await editor.fill(':party_blob');
        const custom = reference.getByRole('option', { name: /Party Blob/i });
        await expectPhoneSuggestion(reference, custom);
        await custom.tap();
        await expectSuggestionClosed(reference);
        await expect(textarea).toHaveValue(':party_blob:');
      }

      // The December 7 probe found a long list as well as short, hidden lists.
      await editor.fill(':smi');
      const options = reference.locator('[role=option]:not([aria-disabled=true])');
      await expect(options.first()).toHaveAttribute('aria-selected', 'true');
      await expectPhoneSuggestion(reference, options.first());
      expect(await reference.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
      await reference.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expectPhoneSuggestion(reference, options.last());
      await editor.press('Escape');
      await expectSuggestionClosed(reference);
      await expect(editor).toBeFocused();

      await editor.fill('/table');
      const table = slash.getByRole('option', { name: 'Insert table' });
      await expectPhoneSuggestion(slash, table);
      await table.tap();
      await expectSuggestionClosed(slash);
      await expect(textarea).toHaveValue(/\| Heading \| Heading \|/);
      await expect(editor).toBeFocused();
      if (mount === 'reply dock') { await expect(form).toHaveClass(/\bis-expanded\b/); }

      if (!rich) {
        for (const [query, name, expected] of [
          ['/task', 'Insert task list', '- [ ] Task'],
          ['/poll', 'Insert poll outline', 'Poll: Question?\n- Option A\n- Option B'],
          ['/emoji', 'Insert custom emoji shortcode', ':shortcode:'],
        ]) {
          await editor.fill(query);
          const option = slash.getByRole('option', { name, exact: true });
          await expectPhoneSuggestion(slash, option);
          await option.tap();
          await expectSuggestionClosed(slash);
          await expect(textarea).toHaveValue(expected);
        }
      }
    });
  }
}

test('phone suggestion height follows live visual viewport changes', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone visual viewport cap');
  setWysiwygComposer(false);
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
  await login(page);
  const form = await openReplyComposer(page);
  const editor = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-reference-menu');
  await editor.fill(':smi');
  const first = menu.locator('[role=option][aria-selected=true]').first();
  await expectPhoneSuggestion(menu, first);
  const active = await editor.getAttribute('aria-activedescendant');
  const setInset = async (inset: number) => page.evaluate(value => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', {
      configurable: true,
      get: () => window.innerHeight - vv.offsetTop - value,
    });
    vv.dispatchEvent(new Event('resize'));
  }, inset);
  // A 500px keyboard leaves 344px. The old 50dvh cap would be 422px.
  await setInset(500);
  await expectPhoneSuggestion(menu, first, 500);
  await expect.poll(() => menu.evaluate(element => element.getBoundingClientRect().height)).toBeLessThanOrEqual(328);
  await setInset(0);
  await expectPhoneSuggestion(menu, first, 0);
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Reflect.deleteProperty(vv, 'height');
    vv.dispatchEvent(new Event('resize'));
  });
  await expectPhoneSuggestion(menu, first);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveAttribute('aria-activedescendant', active!);
  await editor.press('Escape');
  await expectSuggestionClosed(menu);
});

test('phone suggestions retain keyboard-aware CSS without the Popover API', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'legacy phone fallback');
  setWysiwygComposer(false);
  await page.addInitScript(() => {
    Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: undefined });
  });
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
  await login(page);
  const form = await openReplyComposer(page);
  const editor = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-reference-menu');
  await editor.fill('@bo');
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS('position', 'fixed');
  await expect.poll(() => menu.evaluate(element => parseFloat(getComputedStyle(element).bottom))).toBeGreaterThanOrEqual(PHONE_KEYBOARD_HEIGHT + 8);
  expect(await menu.getAttribute('popover')).toBeNull();
  await editor.press('Escape');
  await expectSuggestionClosed(menu);
});

async function holdReferenceResponse(page: Page, trigger: string, query: string) {
  let release = () => {};
  let started = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requested = new Promise<void>(resolve => { started = resolve; });
  await page.route('**/composer/suggest?**', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('trigger') === trigger && url.searchParams.get('q') === query) {
      started();
      await pending;
    }
    await route.continue();
  });
  return { requested, release };
}

for (const [key, rich] of [['Escape', false], ['Tab', false], ['Tab', true]] as const) {
  test(`phone reference request dismissed with ${key} cannot reopen (${rich ? 'rich' : 'textarea'})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'pending phone reference lifecycle');
    setWysiwygComposer(rich);
    await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
    const { requested, release } = await holdReferenceResponse(page, '@', 'bo');
    await login(page);
    const form = key === 'Escape' ? await openReplyComposer(page) : await openBoardComposer(page);
    const textarea = form.locator('textarea.composer-input');
    const editor = rich ? form.locator('.wysiwyg-composer .ProseMirror') : textarea;
    const menu = form.locator('.composer-reference-menu');
    await editor.fill('@bo');
    await requested;
    await expect(menu).toContainText('Loading suggestions');
    await expect(menu.locator('[role=option][aria-selected=true]')).toHaveCount(0);
    await editor.press(key);
    if (key === 'Tab') { await expect(editor).not.toBeFocused(); }
    const response = page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.pathname === '/composer/suggest' && url.searchParams.get('q') === 'bo';
    });
    release();
    await (await response).finished();
    await page.waitForTimeout(200);
    await expectSuggestionClosed(menu);
    expect(await textarea.getAttribute('aria-activedescendant')).toBeNull();
  });
}

test('phone reference request makes previous options unavailable while a new query loads', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'pending phone reference replacement');
  setWysiwygComposer(false);
  const { requested, release } = await holdReferenceResponse(page, ':', 'smi');
  await login(page);
  const form = await openBoardComposer(page);
  const editor = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-reference-menu');
  await editor.fill('@bo');
  await expect(menu.getByRole('option').filter({ hasText: '@bob' })).toBeVisible();
  try {
    await editor.fill(':smi');
    await requested;
    await editor.press('Enter');
    await expect(editor).toHaveValue(/^:smi/);
    await expect(menu.locator('[role=option][aria-selected=true]')).toHaveCount(0);
    await expect(menu).not.toContainText('@bob');
  } finally {
    release();
  }
});

test('phone suggestion lifecycle repositions on resize and closes on dismissal and teardown', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone promotion lifecycle');
  setWysiwygComposer(false);
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
  await login(page);
  const form = await openBoardComposer(page);
  const editor = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-reference-menu');
  await editor.fill('@bo');
  const option = menu.getByRole('option').filter({ hasText: '@bob' });
  await expectPhoneSuggestion(menu, option);
  const active = await editor.getAttribute('aria-activedescendant');
  expect(active).toBeTruthy();
  await page.setViewportSize({ width: 800, height: 844 });
  await expect(menu).toHaveCSS('position', 'fixed');
  await expect(menu).toHaveAttribute('popover', 'manual');
  await expect(menu).toBeVisible();
  await expect(editor).toHaveAttribute('aria-activedescendant', active!);
  await expect(editor).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectPhoneSuggestion(menu, option);

  // Focus inside a listbox option is also internal to the form. Escape must
  // peel this popup, not the surrounding New Topic disclosure.
  await option.focus();
  await option.press('Escape');
  await expectSuggestionClosed(menu);
  await expect(editor).toBeFocused();
  await expect(form).toBeVisible();
  await expect(page).toHaveURL(/\/compose\?/);
  expect(await editor.getAttribute('aria-activedescendant')).toBeNull();

  // Empty the body first. An Escaped query stays dismissed until the composer
  // sees a different one, and fill() selects and retypes the same '@bo' so
  // quickly that Chromium can report the selection only after the new text.
  await editor.fill('');
  await editor.fill('@bo');
  await expectPhoneSuggestion(menu, option);
  await form.locator('input[name="title"]').tap();
  await expectSuggestionClosed(menu);
  await editor.fill(':thumbs');
  await expectPhoneSuggestion(menu, menu.getByRole('option', { name: /thumbs up/i }));
  await editor.press('Escape');
  await expectSuggestionClosed(menu);
  await editor.fill('@bo');
  await expectPhoneSuggestion(menu, option);
  await form.evaluate(element => {
    const composer = (window as unknown as { RetroBoardsComposer: { destroyWithin(root: Element): void } }).RetroBoardsComposer;
    composer.destroyWithin(element);
  });
  await expectSuggestionClosed(menu);
  expect(await editor.getAttribute('aria-activedescendant')).toBeNull();
});

test('phone slash GIPHY status and results fit; dismissed requests cannot reopen', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone slash lifecycle');
  setWysiwygComposer(false);
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
  // Use the browser suite's seeded GIPHY config (and matching CSP) and
  // intercept provider traffic; never contact GIPHY or use a real key.
  let release = () => {};
  let started = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requested = new Promise<void>(resolve => { started = resolve; });
  const result = { data: [{ title: 'Evidence cat', images: {
    original: { url: 'https://media4.giphy.com/media/cat/giphy.gif' },
    fixed_height_small: { url: 'https://media4.giphy.com/media/cat/100.gif' },
  } }] };
  await page.route('https://api.giphy.com/v1/gifs/search**', async route => {
    started();
    await pending;
    await route.fulfill({ json: result, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('https://media4.giphy.com/**', route => route.fulfill({
    contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64'),
  }));
  await login(page);
  const form = await openReplyComposer(page);
  const editor = form.locator('textarea.composer-input');
  const menu = form.locator('.composer-slash-menu');
  await editor.fill('/gif cat');
  const search = menu.getByRole('option', { name: 'Search GIPHY' });
  await expectPhoneSuggestion(menu, search);
  await search.tap();
  await requested;
  await expectPhoneSuggestion(menu, menu.getByText('Searching GIPHY…', { exact: true }));
  await editor.press('Escape');
  await expectSuggestionClosed(menu);
  const response = page.waitForResponse(r => r.url().startsWith('https://api.giphy.com/v1/gifs/search'));
  release();
  await response;
  // The response must have time to reach the fetch continuation; this is a
  // negative assertion against a deliberately late response, not a setup wait.
  await page.waitForTimeout(200);
  await expectSuggestionClosed(menu);

  await editor.fill('/gif cats');
  await expectPhoneSuggestion(menu, search);
  await search.tap();
  const gif = menu.getByRole('option', { name: 'Insert GIF Evidence cat' });
  await expectPhoneSuggestion(menu, gif);
  await gif.tap();
  await expectSuggestionClosed(menu);
  await expect(editor).toHaveValue('![Evidence cat](https://media4.giphy.com/media/cat/giphy.gif)');
});

for (const scenario of [
  { mount: 'reply dock', rich: false },
  { mount: 'reply dock', rich: true },
  { mount: 'dedicated topic', rich: false },
] as const) {
  test(`phone emoji sheet stays usable above the software keyboard (${scenario.mount}, ${scenario.rich ? 'rich' : 'textarea'})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the bottom sheet is the phone layout');
    setWysiwygComposer(scenario.rich);
    await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
    await login(page);
    const form = scenario.mount === 'reply dock' ? await openReplyComposer(page) : await openBoardComposer(page);
    const editor = scenario.rich ? form.locator('.wysiwyg-composer .ProseMirror') : form.locator('textarea.composer-input');
    await editor.tap();

    await chooseInsert(form, 'emoji');
    const dialog = form.getByRole('dialog', { name: 'Emoji' });
    await expect(dialog).toBeVisible();
    // Opening the sheet puts the caret in its search field, which raises the keyboard.
    await expect(dialog.getByRole('searchbox', { name: 'Search emoji' })).toBeFocused();

    // 844 - 336: everything below this line is keyboard.
    const keyboardTop = page.viewportSize()!.height - PHONE_KEYBOARD_HEIGHT;
    await expect.poll(() => dialog.evaluate((element, keyboardLine) => {
      const rect = element.getBoundingClientRect();
      // A part under something else (the sticky top bar, say) loses its taps to it.
      const unusable = ['.composer-emoji-title', '.composer-emoji-close', '.composer-emoji-search', '.composer-emoji-cell']
        .filter((selector) => {
          const part = element.querySelector(selector);
          if (!part) return true;
          const box = part.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return !hit || !part.contains(hit);
        });
      return {
        keyboardRaised: Math.round(window.visualViewport!.offsetTop + window.visualViewport!.height) === keyboardLine,
        sheet: [Math.round(rect.top), Math.round(rect.bottom)],
        onScreenAboveKeyboard: rect.top >= 0 && rect.bottom <= keyboardLine,
        unusable,
      };
    }, keyboardTop), 'the whole sheet sits between the top of the screen and the keyboard, under nothing')
      .toEqual({ keyboardRaised: true, sheet: [expect.any(Number), expect.any(Number)], onScreenAboveKeyboard: true, unusable: [] });
    const grid = await dialog.locator('.composer-emoji-groups').boundingBox();
    expect(grid!.height, 'the grid keeps room for three rows of 44px emoji').toBeGreaterThanOrEqual(3 * 44);
    if (scenario.mount === 'reply dock') {
      // An empty dock folds once focus leaves its form. The sheet is drawn in
      // the top layer but stays in the form, so focusing its search is not
      // leaving.
      await expect(form, 'opening the sheet must not fold the reply dock').toHaveClass(/\bis-expanded\b/);
    }

    await dialog.getByRole('gridcell', { name: 'Smiling face with open mouth' }).tap();
    await expect(dialog).toBeHidden();
    await expect(form.locator('textarea.composer-input')).toHaveValue(/😄/);
    if (scenario.mount === 'dedicated topic') {
      const trigger = form.getByRole('button', { name: 'Insert', exact: true });
      const sheet = form.locator('.composer-emoji-dialog');
      await chooseInsert(form, 'emoji');
      await expect(sheet).toHaveAttribute('popover', 'manual');
      await dialog.getByRole('button', { name: /close/i }).click();
      await expectSuggestionClosed(sheet);
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expectSuggestionClosed(sheet);
    }
  });
}

// What a member can see and tap while a reply tool menu is open in the phone
// writing view: the menu opens above its own toggle, inside the visual
// viewport, and draws over none of the action bar's controls.
async function replyMenuPlacement(form: Locator, name: string) {
  return form.evaluate((element, name) => {
    const vv = window.visualViewport!;
    const top = vv.offsetTop, bottom = vv.offsetTop + vv.height;
    const toggles = Array.from(element.querySelectorAll<HTMLElement>('.composer-tool-toggle'));
    const toggle = toggles.find(button => button.textContent!.trim() === name)!;
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    const reachable = (node: Element | null) => {
      if (!node) return false;
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.top < top - 1 || rect.bottom > bottom + 1) return false;
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!hit && node.contains(hit);
    };
    const controls: [string, Element | null][] = [
      ...toggles.map(button => [button.textContent!.trim(), button] as [string, Element]),
      ['Preview', element.querySelector('.composer-preview-toggle')],
      ['Reply', element.querySelector('.composer-send')],
      ['first item', panel.querySelector('button')],
    ];
    const menu = panel.getBoundingClientRect(), opener = toggle.getBoundingClientRect();
    const style = getComputedStyle(panel);
    const visibleTop = menu.top + parseFloat(style.borderTopWidth);
    const visibleBottom = visibleTop + panel.clientHeight;
    const clipped = Array.from(panel.querySelectorAll<HTMLElement>('.composer-tool-action, .wysiwyg-source-toggle, .composer-discard'))
      .filter((row) => {
        const box = row.getBoundingClientRect();
        if (box.height < 1) return false;
        const overlaps = box.bottom > visibleTop + 1 && box.top < visibleBottom - 1;
        const fully = box.top >= visibleTop - 1 && box.bottom <= visibleBottom + 1;
        return overlaps && !fully;
      })
      .map((row) => (row.querySelector('.composer-tool-label')?.textContent || row.textContent || '').trim());
    return {
      aboveToggle: menu.bottom <= opener.top + 1,
      onScreen: menu.top >= top - 1 && menu.bottom <= bottom + 1,
      unreachable: controls.filter(([, node]) => !reachable(node)).map(([label]) => label),
      clipped,
    };
  }, name);
}

for (const rich of [false, true]) {
  for (const [width, height, keyboard] of [[390, 844, PHONE_KEYBOARD_HEIGHT], [320, 568, 260], [844, 390, 0]] as const) {
    test(`phone reply Format and Insert open above the action bar at ${width}x${height}${keyboard ? ' with the keyboard' : ''} (${rich ? 'rich' : 'textarea'})`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'the compact writing view is a phone layout');
      setWysiwygComposer(rich);
      if (keyboard) await emulateSoftwareKeyboard(page, keyboard);
      await page.setViewportSize({ width, height });
      await login(page);
      const form = await openReplyComposer(page);
      const editor = rich ? form.locator('.wysiwyg-composer .ProseMirror') : form.locator('textarea.composer-input');
      const root = page.locator('html');
      await editor.tap();
      // Both the raised keyboard and a short touch screen select the compact writing view.
      await expect(root).toHaveAttribute('data-compact-writing');
      if (keyboard) await expect(root).toHaveAttribute('data-keyboard-open');

      for (const name of ['Format', 'Insert']) {
        const toggle = form.getByRole('button', { name, exact: true });
        const menu = form.getByRole('group', { name, exact: true });
        await toggle.tap();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(menu).toBeVisible();
        await expect.poll(() => replyMenuPlacement(form, name), name + ' opens above the action bar without covering it')
          .toEqual({ aboveToggle: true, onScreen: true, unreachable: [], clipped: [] });
        if (keyboard) {
          // Opening a menu must not take focus from the editor: that drops the
          // keyboard and collapses the writing view under the member's finger.
          await expect(root).toHaveAttribute('data-keyboard-open');
          await expect(editor).toBeFocused();
        }
        await toggle.tap();
        await expect(menu).toBeHidden();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      }

      await form.getByRole('button', { name: 'Format', exact: true }).tap();
      await form.getByRole('group', { name: 'Format', exact: true }).getByRole('button', { name: 'Bold (Ctrl+B)', exact: true }).tap();
      await expect(form.getByRole('group', { name: 'Format', exact: true })).toBeHidden();
      if (keyboard) await expect(root).toHaveAttribute('data-keyboard-open');
      await expect(editor).toBeFocused();
      await page.keyboard.type('bold');
      await expect(form.locator('textarea.composer-input')).toHaveValue(/\*\*bold\*\*/);
    });
  }
}

test('320px Format menu keeps its lower edge clear of rows after scrolling and resizing', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'short phone writing view');
  await page.setViewportSize({ width: 320, height: 568 });
  await emulateSoftwareKeyboard(page, 260);
  await login(page);
  const form = await openReplyComposer(page);
  await form.locator('textarea.composer-input').tap();
  await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');

  const toggle = form.getByRole('button', { name: 'Format', exact: true });
  const menu = form.getByRole('group', { name: 'Format', exact: true });
  await toggle.tap();
  await expect(menu).toBeVisible();
  const scrollOffset = 63;
  const initialHeight = await menu.evaluate((panel, offset) => {
    panel.scrollTop = offset;
    return panel.clientHeight;
  }, scrollOffset);
  await expect.poll(() => menu.evaluate(panel => panel.scrollTop)).toBe(scrollOffset);

  await page.setViewportSize({ width: 320, height: 522 });
  await expect.poll(() => menu.evaluate(panel => panel.clientHeight)).toBeLessThan(initialHeight);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => menu.evaluate((panel) => {
    const box = panel.getBoundingClientRect();
    const opener = panel.previousElementSibling!.getBoundingClientRect();
    const bottom = box.top + panel.clientTop + panel.clientHeight;
    const clipped = [...panel.children].filter((row) => {
      const rowBox = row.getBoundingClientRect();
      return rowBox.top < bottom - 1 && rowBox.bottom > bottom + 1;
    }).map(row => row.textContent?.trim());
    return { scrollTop: panel.scrollTop, anchored: box.bottom <= opener.top + 1, clipped };
  })).toEqual({ scrollTop: scrollOffset, anchored: true, clipped: [] });
  await page.screenshot({ path: info.outputPath('format-scrolled-resized.png') });

  await menu.evaluate(panel => { panel.scrollTop = panel.scrollHeight; });
  await expect(menu.getByRole('button', { name: 'Show formatting row' })).toBeInViewport({ ratio: 1 });
});

test('phone Format menu stays on its toggle when the visual viewport is offset', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the compact writing view is a phone layout');
  const offsetTop = 96;
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT, offsetTop);
  await login(page);
  const form = await openReplyComposer(page);
  const editor = form.locator('textarea.composer-input');
  await editor.tap();
  await expect.poll(() => page.evaluate(() => Math.round(window.visualViewport!.offsetTop))).toBe(offsetTop);
  const toggle = form.getByRole('button', { name: 'Format', exact: true });
  const menu = form.getByRole('group', { name: 'Format', exact: true });
  await toggle.tap();
  await expect(menu).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const viewport = window.visualViewport!;
    const opener = document.querySelector<HTMLElement>('.composer-tool-toggle[aria-expanded="true"]')!;
    const panel = document.getElementById(opener.getAttribute('aria-controls')!)!;
    const menuBox = panel.getBoundingClientRect();
    const openerBox = opener.getBoundingClientRect();
    const top = viewport.offsetTop;
    const bottom = viewport.offsetTop + viewport.height;
    const gap = openerBox.top - menuBox.bottom;
    // The custom property is a length token (0.25rem), not a used pixel value.
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;block-size:var(--space-1)';
    document.documentElement.appendChild(probe);
    const space = probe.getBoundingClientRect().height;
    probe.remove();
    return {
      offset: Math.round(top),
      anchored: Math.abs(gap - space) <= 2,
      inside: menuBox.top >= top - 1 && menuBox.bottom <= bottom + 1,
      clearOfToggle: menuBox.bottom <= openerBox.top + 1,
    };
  })).toEqual({ offset: offsetTop, anchored: true, inside: true, clearOfToggle: true });
});

// On an iPhone the menus were narrow, text-only lists: wrapped labels centred,
// one-line labels left-aligned, and the list cut off mid-row. Each item is now
// its Fluent icon and a one-line label, read from the start edge, and both
// menus fit above the keyboard without scrolling.
test('phone Format and Insert menus list icon rows that fit above the keyboard', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the compact writing view is a phone layout');
  setWysiwygComposer(false);
  await emulateSoftwareKeyboard(page, PHONE_KEYBOARD_HEIGHT);
  await login(page);
  const form = await openReplyComposer(page);
  await form.locator('textarea.composer-input').tap();
  await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
  for (const name of ['Format', 'Insert']) {
    const toggle = form.getByRole('button', { name, exact: true });
    const menu = form.getByRole('group', { name, exact: true });
    await toggle.tap();
    await expect(menu).toBeVisible();
    const layout = await menu.evaluate((panel) => ({
      scrolls: panel.scrollHeight > panel.clientHeight + 1,
      items: Array.from(panel.querySelectorAll<HTMLElement>('button:not([hidden])')).map((button) => {
        const label = button.querySelector<HTMLElement>(':scope > .composer-tool-label');
        const icon = button.firstElementChild?.matches('svg.icon') ? button.firstElementChild.getBoundingClientRect() : null;
        const style = getComputedStyle(button);
        const row = button.getBoundingClientRect();
        const text = label?.getBoundingClientRect();
        return {
          label: label?.textContent ?? button.textContent!.trim(),
          icon: !!icon,
          // Read from the start edge, whatever the alignment properties say:
          // the icon sits on the row's padding and the label follows it.
          fromStart: !!icon && !!text && Math.abs(icon.left - (row.left + parseFloat(style.paddingLeft))) <= 1
            && Math.abs(text.left - (icon.right + parseFloat(style.columnGap))) <= 1,
          oneLine: !!text && text.height < parseFloat(style.fontSize) * 2,
        };
      }),
    }));
    expect(layout.scrolls, name + ' fits without scrolling').toBe(false);
    expect(layout.items.length, name + ' items').toBeGreaterThan(4);
    for (const item of layout.items) {
      expect(item, `${name}: ${item.label}`).toEqual({ label: item.label, icon: true, fromStart: true, oneLine: true });
    }
    await toggle.tap();
    await expect(menu).toBeHidden();
  }
});

// On a desktop the writing view's tools sit near the top of the screen, so
// their menus open below the toggle, where the room is, rather than under the
// header above it. On a phone they are the page's last line, so the menus open
// above it.
test('writing view Format and Insert menus open where the room is and fit', async ({ page, isMobile }) => {
  setWysiwygComposer(false);
  await login(page);
  let form: Locator;
  if (isMobile) {
    form = await openReplyComposer(page);
    await form.locator('textarea.composer-input').tap();
    await page.locator('[data-reply-expand-disclosure] > summary').tap();
  } else {
    await visit(page, '/c/general');
    form = await openBoardTopic(page);
  }
  await expect(form).toHaveAttribute('data-writing-layout', 'page');
  for (const name of ['Format', 'Insert']) {
    const toggle = form.getByRole('button', { name, exact: true });
    const menu = form.getByRole('group', { name, exact: true });
    await (isMobile ? toggle.tap() : toggle.click());
    await expect(menu).toBeVisible();
    await expect.poll(() => menu.evaluate((panel) => {
      const opener = document.querySelector(`[aria-controls="${panel.id}"]`)!.getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      const viewport = window.visualViewport!;
      return {
        side: box.top >= opener.bottom - 1 ? 'below' : box.bottom <= opener.top + 1 ? 'above' : 'over',
        onScreen: box.top >= viewport.offsetTop - 1 && box.bottom <= viewport.offsetTop + viewport.height + 1,
        scrolls: panel.scrollHeight > panel.clientHeight + 1,
      };
    }), name).toEqual({ side: isMobile ? 'above' : 'below', onScreen: true, scrolls: false });
    await (isMobile ? toggle.tap() : toggle.click());
    await expect(menu).toBeHidden();
  }
});

test('Attach images uses the upload pipeline and renders one accessible compact chip', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'file chooser contract is verified once');
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await form.getByRole('button', { name: 'Insert', exact: true }).click();
  const attach = form.locator('[data-composer-tool="image"]');
  const input = form.locator('input[type="file"][data-composer-upload-input]');
  await expect(attach).toBeVisible();
  await expect(input).toBeAttached();
  await expect(input).toHaveAttribute('accept', '.png,.jpg,.jpeg,.webp,.gif');
  await expect(input).toHaveAttribute('multiple', '');

  let releaseUpload = () => {};
  const uploadGate = new Promise<void>((resolve) => { releaseUpload = resolve; });
  let uploadRequests = 0;
  await page.route('**/upload', async (route) => {
    uploadRequests++;
    await uploadGate;
    await route.continue();
  });

  try {
    const chooserPromise = page.waitForEvent('filechooser');
    await attach.click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
    await expect(textarea).toHaveValue(/!\[uploading…\]\(rbup-/);
    await expect(form.locator('[data-composer-upload-tray]')).toHaveAttribute('aria-live', 'polite');
    const chip = form.locator('.composer-upload-chip');
    await expect(chip).toHaveCount(1);
    await expect(chip.locator('.composer-upload-name')).toHaveText('tiny.png');
    await expect(chip.locator('.composer-upload-status')).toContainText('Uploading');
    await expect(chip.locator('progress')).toBeVisible();
    await expect(chip.locator('progress')).toHaveCSS('height', '6px');
    await expect(chip.getByRole('textbox', { name: 'Image alt text' })).toBeDisabled();
    await expect(chip.getByRole('button', { name: 'Up' })).toBeVisible();
    await expect(chip.getByRole('button', { name: 'Down' })).toBeVisible();
    await expect(chip.getByRole('button', { name: 'Remove' })).toBeVisible();
    expect(await input.evaluate((element: HTMLInputElement) => element.value)).toBe('');
    expect(await chip.evaluate((element) => Boolean(element.closest('.composer-box')))).toBe(true);

    releaseUpload();
    await expect(chip.locator('.composer-upload-status')).toContainText('Uploaded image', { timeout: 5000 });
    await expect(textarea).toHaveValue(/!\[\]\(\/media\/\d+\)/);
    await expect(chip.locator('.composer-upload-thumb')).toHaveCSS('width', '48px');
    await expect(chip.locator('.composer-upload-thumb')).toHaveCSS('height', '48px');
    await expect(chip.getByRole('textbox', { name: 'Image alt text' })).toBeEnabled();
    await chip.getByRole('textbox', { name: 'Image alt text' }).fill('Tiny test image');
    await expect(textarea).toHaveValue(/!\[Tiny test image\]\(\/media\/\d+\)/);
    expect(uploadRequests).toBe(1);
    await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);
  } finally {
    releaseUpload();
  }
});

test('reduced motion keeps composer transitions and sending state static', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'reduced-motion contract is verified once');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  setWysiwygComposer(false);
  await login(page);
  const form = await openBoardComposer(page);
  await form.locator('input[name="title"]').fill('Reduced motion state');
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill('Static sending state');
  const trigger = form.getByRole('button', { name: 'Insert', exact: true });
  await chooseInsert(form, 'emoji');
  const dialog = form.getByRole('dialog', { name: 'Emoji' });
  await expect(dialog).toBeVisible();
  expect(parseFloat(await dialog.evaluate((element) => getComputedStyle(element).transitionDuration))).toBeLessThan(0.001);
  await dialog.press('Escape');
  await expect.poll(() => form.locator('.composer-box').evaluate((element) => getComputedStyle(element).transitionProperty)).toBe('none');

  await form.evaluate((element) => element.addEventListener('submit', (event) => event.preventDefault(), { once: true }));
  await form.locator('.composer-send').click();
  await expect(form).toHaveClass(/\bis-submitting\b/);
  expect(await form.locator('.composer-send .icon').evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  await expect(form.locator('[data-composer-submit-status]')).toHaveText('Sending…');
});

test('mobile compact dock expands to a contained formatting overflow and anonymous disclosure', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile compact contract');
  setWysiwygComposer(false);
  setDisplayName('Alice Avery of the Extremely Long Community Identity Fixture');
  await login(page);
  const form = await openReplyComposer(page);
  const send = form.locator('.composer-send');
  await expect(form).not.toHaveClass(/\bis-expanded\b/);
  await expect(form.locator('.writing-rest-mark')).toBeVisible();
  await expect(send).toBeHidden();
  await expect(form.locator('.composer-format-slot')).toBeHidden();
  await expect(form.locator('.composer-meta-row')).toBeHidden();
  await expect(form.locator('.composer-identity')).toBeHidden();
  await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);

  const textarea = form.locator('textarea.composer-input');
  await textarea.focus();
  await expect(form).toHaveClass(/\bis-expanded\b/);
  await expect(send).toBeVisible();
  await expect(form.getByRole('button', { name: 'Format', exact: true })).toBeVisible();
  await expect(form.locator('.composer-meta-row')).toBeVisible();

  const formats = form.getByRole('button', { name: 'Format', exact: true });
  await formats.click();
  const group = form.getByRole('group', { name: 'Format', exact: true });
  for (const key of ['bold', 'italic', 'list', 'h2', 'task']) await expect(group.locator('[data-composer-tool="' + key + '"]')).toBeVisible();
  await formats.click();
  const insert = form.getByRole('button', { name: 'Insert', exact: true });
  await insert.click();
  await expect(form.locator('[data-composer-tool="link"]')).toBeVisible();
  await insert.click();
  await expect(group).toBeHidden();

  await openPostingIdentity(form);
  const disclosure = form.locator('.composer-anonymous-disclosure');
  const anonymous = form.getByRole('checkbox', { name: 'Anonymous' });
  await expect(disclosure).toBeVisible();
  const named = form.locator('.composer-identity-copy');
  await expect(named).toBeVisible();
  await expect(named).toContainText('Alice Avery of the Extremely Long Community Identity Fixture');
  expect(await named.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await anonymous.check();
  await expect(form.locator('details.writing-identity')).toHaveJSProperty('open', false);
  await openPostingIdentity(form);
  await expect(disclosure).toBeVisible();
  await expect(named).toBeHidden();
  await expect(form.locator('.composer-identity-named .monogram')).toBeHidden();
  await expect(form.getByText('Posting anonymously', { exact: true })).toBeVisible();
  const contained = await form.evaluate((element) => {
    const formRect = element.getBoundingClientRect();
    const identityRect = element.querySelector('.composer-identity')!.getBoundingClientRect();
    return identityRect.left >= formRect.left - 1
      && identityRect.right <= formRect.right + 1
      && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  });
  expect(contained).toBe(true);
  await expectNoSeriousA11yViolations(page, `[data-composer-instance="${await form.getAttribute('data-composer-instance')}"]`);

  await page.setViewportSize({ width: 195, height: 422 });
  const narrowComposer = await form.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      left: rect.left,
      right: rect.right,
      viewportWidth: document.documentElement.clientWidth,
    };
  });
  expect(narrowComposer.scrollWidth, JSON.stringify(narrowComposer)).toBeLessThanOrEqual(narrowComposer.clientWidth + 1);
  expect(narrowComposer.left, JSON.stringify(narrowComposer)).toBeGreaterThanOrEqual(-1);
  expect(narrowComposer.right, JSON.stringify(narrowComposer)).toBeLessThanOrEqual(narrowComposer.viewportWidth + 1);
});

test.describe('native posting identity', () => {
  test.use({ javaScriptEnabled: false });

  test('checkbox changes the identity and both guest bylines agree', async ({ page, browser, baseURL }) => {
    // The ordinary member and guest share the public post order on every page.
    await login(page, 'bob@retro.test');
    await visit(page, '/c/general');
    const boardForm = await openBoardTopic(page);
    await openPostingIdentity(boardForm);
    await boardForm.getByLabel('Anonymous', { exact: true }).check();
    await expect(boardForm.getByText('Posting anonymously', { exact: true })).toBeVisible();
    await boardForm.getByLabel('Title', { exact: true }).fill('Posting identities ' + Date.now());
    await boardForm.locator('textarea').fill('An anonymous opening post starts a new byline group.');
    await boardForm.getByRole('button', { name: 'Create topic' }).click();
    await page.waitForURL(/\/t\/\d+-/);
    const form = page.locator('#reply');
    const input = form.locator('textarea');
    const guest = await browser.newContext({ baseURL, javaScriptEnabled: false });
    try {
      for (const masked of [false, true]) {
        const reader = await guest.newPage();
        const message = 'Identity check ' + Date.now() + (masked ? ' anonymous' : ' named');
        await input.fill(message);
        await openPostingIdentity(form);
        await form.getByLabel('Anonymous', { exact: true }).setChecked(masked);
        await expect(form.locator('.composer-identity')).toHaveText(masked ? /Posting anonymously/ : /Posting as\s+Bob Brooks/, { useInnerText: true });
        if (masked) {
          await expect(form.locator('.composer-identity')).not.toContainText('Bob Brooks', { useInnerText: true });
          await input.fill('   ');
          await form.getByRole('button', { name: 'Reply', exact: true }).click();
          await expect(form.locator('[aria-invalid=true]')).toBeVisible();
          await expect(form.getByLabel('Anonymous', { exact: true })).toBeChecked();
          await expect(form.getByText('Posting anonymously', { exact: true })).toBeVisible();
          await input.fill(message);
        }
        await form.getByRole('button', { name: 'Reply', exact: true }).click();
        const accepted = page.locator('article.post').filter({ has: page.locator('.post-body', { hasText: message }) });
        await expect(accepted).toBeVisible();
        const id = (await accepted.getAttribute('id'))!.match(/^p(\d+)$/)![1];
        // The guest's page length can differ from the author's. The post URL resolves both.
        const read = await reader.goto('/posts/' + id);
        expect(read?.status()).toBe(200);
        const post = reader.locator('article#p' + id);
        await expect(post.locator('.post-body')).toContainText(message);
        await expect(post.locator('.post-author').first()).toHaveText(masked ? 'Anonymous' : 'Bob Brooks');
        await expect(post.locator('a[href="/u/bob"]')).toHaveCount(masked ? 0 : 1);
      }
    } finally {
      await guest.close();
    }
  });
});

test('restored anonymous draft and board switches show the active identity', async ({ page }) => {
  await login(page);
  const form = await openReplyComposer(page);
  await form.locator('textarea').fill('A saved identity choice');
  await openPostingIdentity(form);
  await form.getByLabel('Anonymous', { exact: true }).check();
  await page.reload();
  await expect(form.locator('textarea')).toHaveValue('A saved identity choice');
  await expect(form.getByLabel('Anonymous', { exact: true })).toBeChecked();
  await expect(form.getByText('Posting anonymously', { exact: true })).toBeVisible();
  await visit(page, '/compose?board=general');
  const composer = page.locator('form.compose-topic-form');
  const choice = composer.getByLabel('Anonymous', { exact: true });
  await openPostingIdentity(composer);
  await choice.check();
  await expect(composer.getByText('Posting anonymously', { exact: true })).toBeVisible();
  await openTopicDetails(composer);
  await composer.locator('select').selectOption({ label: 'Feedback' });
  await expect(composer.locator('[name=is_anonymous]')).not.toBeChecked();
  await expect(composer.getByText('Posting as Alice Avery')).toBeVisible();
  await openTopicDetails(composer);
  await composer.locator('select').selectOption({ label: 'General' });
  await expect(choice).not.toBeChecked();
});

test('the Inbox reply shows the same posting identity as the full topic', async ({ page }) => {
  await login(page);
  const topic = seededThreadPath('Share your favourite keyboard shortcuts');
  const id = topic.match(/^\/t\/(\d+)-/)![1];
  await visit(page, '/inbox?scope=all&order=active');
  const entry = page.locator('[data-inbox-row][data-thread-id="' + id + '"] a.thread-title');
  const next = page.locator('a[rel="next"]');
  while (!(await entry.count()) && await next.count()) { await next.click(); }
  await entry.click();
  const form = page.locator('[data-inbox-preview] form.reply-composer');
  await form.locator('textarea').focus();
  await expect(form.getByText('Posting as Alice Avery')).toBeVisible();
  await openPostingIdentity(form);
  await form.getByLabel('Anonymous', { exact: true }).check();
  await expect(form.getByText('Posting anonymously', { exact: true })).toBeVisible();
  await expect(form.locator('.composer-identity-named .monogram')).toBeHidden();
  await openPostingIdentity(form);
  await form.getByLabel('Anonymous', { exact: true }).uncheck();
  await expect(form.getByText('Posting as Alice Avery')).toBeVisible();
});

/**
 * Quote — D3 of the 9 December 2026 thread-view audit. Under "Quoted from
 * Glorfindel" the reply box received the line Glorfindel's reply quotes from
 * Erestor, then Glorfindel's words, cut at 120 characters mid-word and studded
 * with backslashes. The excerpt is now the quoted author's own words: the
 * reader's selection when it lies inside that post, otherwise the post's text
 * without the lines it quotes, cut at a sentence or word boundary, and escaped
 * only where Markdown would read it.
 */
async function quotePost(post: Locator, mobile: boolean): Promise<void> {
  if (mobile) {
    const opener = post.locator('[data-post-menu] > summary');
    await opener.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await opener.click();
  } else {
    const head = post.locator('.post-byline');
    await head.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await head.hover();
  }
  await post.getByRole('button', { name: 'Quote in your reply' }).click();
}

async function replyQuote(page: Page, rich: boolean): Promise<{ markdown: string; shown: string; excerpt: string }> {
  const form = page.locator('#reply');
  const read = () => form.evaluate((element) =>
    ((element as HTMLFormElement & { _rbComposerAdapter?: { getMarkdown?: () => string } })._rbComposerAdapter?.getMarkdown?.() ?? ''));
  await expect.poll(read).toContain('Quoted from');
  const markdown = await read();
  const shown = rich
    ? await form.locator('.wysiwyg-composer .ProseMirror').innerText()
    : await form.locator('textarea[name="body"]').inputValue();
  const excerpt = markdown.split('\n')
    .filter((line) => line.startsWith('> ') && !line.includes('Quoted from'))
    .map((line) => line.slice(2))
    .join(' ');
  return { markdown, shown, excerpt };
}

async function selectText(post: Locator, text: string): Promise<void> {
  await post.evaluate((article, wanted) => {
    const walker = document.createTreeWalker(article.querySelector('.post-body')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(wanted);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + wanted.length);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    throw new Error(`no text node holds ${JSON.stringify(wanted)}`);
  }, text);
}

for (const rich of [false, true]) {
  const editor = rich ? 'rich' : 'textarea';

  test(`quote puts only the quoted author's own words under their name (${editor})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    const fixture = seedThreadFixtures();
    await login(page, 'elladan@retro.test');
    await visit(page, fixture.study);
    const post = page.locator('article[data-quote-author="Glorfindel"]');
    const url = await post.getAttribute('data-quote-url');
    await quotePost(post, info.project.name === 'mobile');

    const { markdown, shown, excerpt } = await replyQuote(page, rich);
    expect(markdown).toContain(`[Quoted from Glorfindel](${url})`);
    // Erestor's line, which Glorfindel quotes, is not Glorfindel's to be quoted.
    expect(shown).not.toContain('Nothing records which decision supersedes which');
    // The last whole sentence inside the budget: no cut mid-word, no ellipsis.
    expect(excerpt).toBe('This is the sharp end. The guard solved it years ago for watch-orders: every standing order carries the name of the order it replaces, and the replaced one is struck through within the hour.');
    expect(shown, 'no Markdown escape shows in the reply').not.toMatch(/\\[-.:,!()#]/);
  });

  test(`quote prefers the reader's selection inside the post (${editor})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    const fixture = seedThreadFixtures();
    await login(page, 'elladan@retro.test');
    await visit(page, fixture.study);
    const mobile = info.project.name === 'mobile';
    const post = page.locator('article[data-quote-author="Glorfindel"]');

    await selectText(post, 'Two rules, kept forever.');
    await quotePost(post, mobile);
    const chosen = await replyQuote(page, rich);
    expect(chosen.excerpt).toBe('Two rules, kept forever.');
    expect(chosen.shown).not.toContain('This is the sharp end');

    const clearQuote = () => page.locator('#reply').evaluate((element) =>
      (element as HTMLFormElement & { _rbComposerAdapter: { setMarkdown: (value: string) => void } })._rbComposerAdapter.setMarkdown(''));

    // A selection wholly inside a nested quote has no words of this author.
    await clearQuote();
    await selectText(post, 'Nothing records which decision supersedes which.');
    await quotePost(post, mobile);
    const nested = await replyQuote(page, rich);
    expect(nested.excerpt).toMatch(/^This is the sharp end\./);
    expect(nested.shown).not.toContain('Nothing records which decision supersedes which');

    // A selection in another post says nothing about this one.
    await clearQuote();
    await selectText(page.locator('article[data-quote-author="Arwen"]'), 'Let the decision be an artifact, not a memory.');
    await quotePost(post, mobile);
    const elsewhere = await replyQuote(page, rich);
    expect(elsewhere.excerpt).toMatch(/^This is the sharp end\./);
    expect(elsewhere.shown).not.toContain('Let the decision be an artifact');
  });

  test(`quote cuts a long opening sentence at a word boundary (${editor})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    const fixture = seedThreadFixtures();
    await login(page, 'elladan@retro.test');
    await visit(page, fixture.last_word);
    const opener = page.locator('article.post-op');
    const own = (await opener.locator('.post-body').innerText()).replace(/\s+/g, ' ').trim();
    await quotePost(opener, info.project.name === 'mobile');

    const { excerpt } = await replyQuote(page, rich);
    expect(excerpt.endsWith('…'), excerpt).toBe(true);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(200);
    const kept = excerpt.slice(0, -1);
    expect(kept.length).toBeGreaterThanOrEqual(120);
    expect(own.startsWith(kept), `${JSON.stringify(kept)} is where the post begins`).toBe(true);
    expect(own.slice(kept.length), 'the cut falls between words').toMatch(/^[\s,;:.!?—–-]/);
  });

  test(`quote bounds a long multibyte selection across paragraphs at 600 characters (${editor})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    const fixture = seedThreadFixtures();
    await login(page, 'elladan@retro.test');
    await visit(page, fixture.last_word);
    const opener = page.locator('article.post-op');
    const continuation = Array.from({ length: 70 }, () => '東京🌒 lantern').join(' ');
    const first = await opener.locator('.post-body').evaluate((body, continued) => {
      const opening = Array.from({ length: 12 }, () => '🌒 council').join(' ');
      const firstParagraph = document.createElement('p');
      const secondParagraph = document.createElement('p');
      firstParagraph.textContent = opening;
      secondParagraph.textContent = continued;
      body.replaceChildren(firstParagraph, secondParagraph);
      const range = document.createRange();
      range.setStart(firstParagraph.firstChild!, 0);
      range.setEnd(secondParagraph.firstChild!, secondParagraph.textContent!.length);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return opening;
    }, continuation);

    await quotePost(opener, info.project.name === 'mobile');
    const { markdown, excerpt } = await replyQuote(page, rich);
    expect(Array.from(excerpt).length).toBeGreaterThan(400);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(600);
    expect(excerpt.startsWith(first)).toBe(true);
    expect(excerpt.endsWith('…'), excerpt).toBe(true);
    const kept = excerpt.slice(0, -1);
    const selected = `${first} ${continuation}`;
    expect(selected.startsWith(kept)).toBe(true);
    expect(selected.slice(kept.length), 'the cut falls between whole words').toMatch(/^\s/);
    expect(markdown).toContain(`> ${first}\n>\n> 東京🌒 lantern`);
    expect(() => encodeURIComponent(excerpt)).not.toThrow();
  });

  test(`quote bounds an unpunctuated selection at a word inside 600 characters (${editor})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    const fixture = seedThreadFixtures();
    await login(page, 'elladan@retro.test');
    await visit(page, fixture.last_word);
    const opener = page.locator('article.post-op');
    // No sentence or paragraph ends inside the budget, so only a word boundary can cut it.
    const selected = Array.from({ length: 120 }, () => '東京🌒 lantern').join(' ');
    await opener.locator('.post-body').evaluate((body, text) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      body.replaceChildren(paragraph);
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    }, selected);

    await quotePost(opener, info.project.name === 'mobile');
    const { excerpt } = await replyQuote(page, rich);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(600);
    expect(Array.from(excerpt).length).toBeGreaterThan(550);
    expect(excerpt.endsWith('…'), excerpt).toBe(true);
    const kept = excerpt.slice(0, -1);
    expect(selected.startsWith(kept)).toBe(true);
    expect(selected.slice(kept.length), 'the cut falls between whole words').toMatch(/^\s/);
    expect(() => encodeURIComponent(excerpt)).not.toThrow();
  });
}

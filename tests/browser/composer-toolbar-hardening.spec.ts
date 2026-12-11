import { openBoardTopic } from './composer-discussion-helpers';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..', '..');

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
$features['wysiwyg_composer'] = ${enabled ? 'true' : 'false'};
$settings->set('features', $features);
`);
}

function resetToolbarTestState(): void {
  setWysiwygComposer(false);
  runPhp(`
$db->run("DELETE FROM server_drafts WHERE user_id = (SELECT id FROM users WHERE email = 'bob@retro.test')");
`);
}

test.beforeEach(() => {
  resetToolbarTestState();
});

test.afterEach(() => {
  resetToolbarTestState();
});

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible().catch(() => false)) { await skip.click(); }
}

async function openNewTopicComposer(page: Page) {
  await page.goto('/c/general');
  return openBoardTopic(page);
}

test('toolbar reflects active marks across rich and source modes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mode semantics are viewport-independent');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();

  const bold = form.locator('[data-composer-tool="bold"]');
  await editor.fill('bold');
  await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await form.getByRole('button', { name: 'Format', exact: true }).click();
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');

  // Switching modes refreshes from the textarea selection without relying on a
  // document-wide selectionchange listener.
  await form.getByRole('button', { name: 'Source' }).click();
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  const textarea = form.locator('textarea.composer-input');
  await textarea.evaluate((element: HTMLTextAreaElement) => {
    element.setSelectionRange(2, 6);
    element.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await expect(bold).toHaveAttribute('aria-pressed', 'true');

  await form.getByRole('button', { name: 'Rich text' }).click();
  await editor.locator('strong').click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');

  // A collapsed selection uses stored marks when a keyboard shortcut toggles
  // the format for subsequent typing, even before the document changes.
  await editor.press(process.platform === 'darwin' ? 'Meta+B' : 'Control+B');
  await expect.poll(() => form.evaluate((f: any) => f._rbComposerAdapter.isActionActive('bold', {}))).toBe(false);
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await editor.press(process.platform === 'darwin' ? 'Meta+B' : 'Control+B');
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
});

test('source toolbar tells a task line from a bullet', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'selection semantics are viewport-independent');
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill(['- bullet', '- [ ] open', '- [x] done', '- [X] done too', '  - nested'].join('\n'));
  for (const [line, bullet, task] of [
    ['- bullet', true, false],
    ['- [ ] open', false, true],
    ['- [x] done', false, true],
    ['- [X] done too', false, true],
    ['  - nested', false, false],
  ] as const) {
    await test.step(line, async () => {
      await textarea.evaluate((element: HTMLTextAreaElement, text) => {
        const start = element.value.indexOf(text);
        element.setSelectionRange(start + 2, start + 2);
        element.dispatchEvent(new Event('select', { bubbles: true }));
      }, line);
      for (const [key, pressed] of [['list', bullet], ['task', task]] as const) {
        const controls = form.locator(`[data-composer-action="${key}"], [data-composer-tool="${key}"]`);
        await expect(controls).toHaveCount(2);
        for (const control of await controls.all()) {
          await expect(control, `${key} on "${line}"`).toHaveAttribute('aria-pressed', String(pressed));
        }
      }
    });
  }
});

test('rich toolbar tells a task item from a bullet', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'selection semantics are viewport-independent');
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  await form.getByRole('button', { name: 'Source' }).click();
  await form.locator('textarea.composer-input').fill(['- bullet', '', '- [ ] open', '', '- [x] done'].join('\n'));
  await form.getByRole('button', { name: 'Rich text' }).click();
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor.locator('li[data-item-type="task"]')).toHaveCount(2);

  async function placeCaret(selector: string): Promise<void> {
    await editor.locator(selector).evaluate((element) => {
      element.closest<HTMLElement>('[contenteditable]')!.focus();
      const text = element.firstChild;
      if (!text || text.nodeType !== Node.TEXT_NODE) throw new Error('expected a text caret');
      window.getSelection()!.setBaseAndExtent(text, 1, text, 1);
    });
  }

  for (const [name, selector, bullet, task] of [
    ['bullet', 'li:not([data-item-type="task"]) p', true, false],
    ['open task', 'li[data-checked="false"] p', false, true],
    ['done task', 'li[data-checked="true"] p', false, true],
  ] as const) {
    await test.step(name, async () => {
      await placeCaret(selector);
      for (const [key, pressed] of [['list', bullet], ['task', task]] as const) {
        const controls = form.locator(`[data-composer-action="${key}"], [data-composer-tool="${key}"]`);
        await expect(controls).toHaveCount(2);
        for (const control of await controls.all()) {
          await expect(control, `${key} on ${name}`).toHaveAttribute('aria-pressed', String(pressed));
        }
      }
    });
  }
});

test('source toolbar tells italic stars from bold ones', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'selection semantics are viewport-independent');
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const textarea = form.locator('textarea.composer-input');
  await textarea.fill('**bold** *italic* ***both***');
  for (const [word, bold, italic] of [['bold', true, false], ['italic', false, true], ['both', true, true]] as const) {
    await test.step(word, async () => {
      await textarea.evaluate((element: HTMLTextAreaElement, text) => {
        const start = element.value.indexOf(text);
        element.setSelectionRange(start, start + text.length);
        element.dispatchEvent(new Event('select', { bubbles: true }));
      }, word);
      // The formatting row and the Format menu report the same state.
      for (const [key, pressed] of [['bold', bold], ['italic', italic]] as const) {
        const controls = form.locator(`[data-composer-action="${key}"], [data-composer-tool="${key}"]`);
        await expect(controls).toHaveCount(2);
        for (const control of await controls.all()) {
          await expect(control, `${key} on "${word}"`).toHaveAttribute('aria-pressed', String(pressed));
        }
      }
    });
  }
});

test('rich toolbar follows caret movement through every supported format', async ({ page }) => {
  setWysiwygComposer(true);
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const editor = form.locator('.wysiwyg-composer .ProseMirror');
  await expect(editor).toBeVisible();
  await form.getByRole('button', { name: 'Source' }).click();
  await form.locator('textarea.composer-input').fill([
    '**bold**', '*italic*', '~~strike~~', '`||literal||`', '> quote', '## heading',
    '- bullet', '1. numbered', '```\n||fenced||\n```', '[linked](https://example.com)',
    '||secret||', 'plain',
  ].join('\n\n'));
  await form.getByRole('button', { name: 'Rich text' }).click();
  await expect(editor.locator('h2')).toHaveText('heading');

  async function placeCaret(selector: string, offset = 1): Promise<void> {
    await editor.locator(selector).evaluate((element, position) => {
      element.closest<HTMLElement>('[contenteditable]')!.focus();
      const text = element.firstChild!;
      window.getSelection()!.setBaseAndExtent(text, position, text, position);
    }, offset);
  }

  for (const [key, selector, offset] of [
    ['bold', 'strong', 1], ['italic', 'em', 1], ['strike', 'del', 1],
    ['code', 'p > code', 3], ['quote', 'blockquote p', 1], ['h2', 'h2', 1],
    ['list', 'ul li p', 1], ['orderedList', 'ol li p', 1],
    ['codeblock', 'pre code', 3], ['link', 'a', 1], ['spoiler', 'p:text-is("||secret||")', 3],
  ] as const) {
    await test.step(key, async () => {
      await placeCaret(selector, offset);
      // Both the full row and its labelled group must report this selection.
      const controls = form.locator(`[data-composer-action="${key}"], [data-composer-tool="${key}"]`);
      await expect(controls).toHaveCount(2);
      for (const control of await controls.all()) {
        await expect(control).toHaveAttribute('aria-pressed', 'true');
      }
      if (key === 'code' || key === 'codeblock') {
        for (const control of await form.locator('[data-composer-action="spoiler"]').all()) {
          await expect(control).toHaveAttribute('aria-pressed', 'false');
        }
      }
      await placeCaret('p:text-is("plain")');
      for (const control of await controls.all()) {
        await expect(control).toHaveAttribute('aria-pressed', 'false');
      }
    });
  }
});

test('Escape dismisses the active tool group and restores its toggle', async ({ page }) => {
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const toggle = form.getByRole('button', { name: 'Format', exact: true });
  await toggle.click();
  const panel = form.getByRole('group', { name: 'Format', exact: true });
  await expect(panel).toBeVisible();
  await toggle.focus();
  await toggle.press('Escape');
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(page).toHaveURL(/\/compose\?/);
});

test('format and insert groups remain visible and reachable by keyboard', async ({ page }, info) => {
  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const format = form.getByRole('button', { name: 'Format', exact: true });
  const insert = form.getByRole('button', { name: 'Insert', exact: true });
  await expect(format).toHaveText('Format');
  await expect(insert).toHaveText('Insert');
  await format.focus();
  await format.press('Tab');
  await expect(insert).toBeFocused();
  await insert.press('Shift+Tab');
  await expect(format).toBeFocused();
  await expect(format).toHaveAttribute('aria-expanded', 'false');
  await format.press('ArrowDown');
  const first = form.locator('[data-composer-tool="bold"]');
  await expect(first).toBeFocused();
  await expect(format).toHaveAttribute('aria-expanded', 'true');
  const bounds = await first.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await first.evaluate(node => node.matches(':focus-visible'))).toBeTruthy();
  await page.screenshot({ path: info.outputPath('format-keyboard-focus.png') });
  await first.press('Escape');
  await expect(format).toBeFocused();
  await expect(first).toBeHidden();
});

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC';

test('upload card does not change height while the upload is in flight', async ({ page }, info) => {
  await page.route('**/media/777', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64') }));
  setWysiwygComposer(false);
  // Hold the response open so the in-flight state can actually be measured.
  await page.route('**/upload', async (route) => {
    await new Promise((r) => setTimeout(r, 2000));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, id: 777, url: '/media/777', markdown: '![](/media/777)', width: 1, height: 1 }),
    });
  });

  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const card = form.locator('.composer-upload-card');
  const progress = form.locator('.composer-upload-card progress');

  await form.locator('input[type="file"][data-composer-upload-input]')
    .setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
  await expect(card).toHaveCount(1);
  await page.waitForTimeout(400);

  const during = await card.first().boundingBox();
  const duringProgress = await progress.first().boundingBox();
  expect(during, 'card should be measurable mid-upload').not.toBeNull();

  // The thumbnail is [hidden] until the upload resolves. If it drops out of the
  // grid flow the meta block falls into the 48px thumb track, wraps, and the card
  // stands ~120px taller than its settled height — a visible jump on completion.
  expect(duringProgress!.width, 'progress bar must span the meta track while uploading')
    .toBeGreaterThan(during!.width / 2);

  await expect(form.locator('.composer-upload-status')).toContainText('Uploaded image', { timeout: 10000 });
  await page.waitForTimeout(400);

  const after = await card.first().boundingBox();
  expect(Math.abs(after!.height - during!.height),
    `card height moved ${during!.height} -> ${after!.height} when the upload landed`).toBeLessThanOrEqual(1);
  await expect(form.locator('.composer-upload-thumb')).toBeVisible();
});

test('a second in-flight upload stacks without disturbing the first card', async ({ page }, info) => {
  await page.route(/\/media\/80[12]$/, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64') }));
  test.skip(info.project.name !== 'desktop', 'stacking geometry verified once');
  setWysiwygComposer(false);
  let n = 0;
  await page.route('**/upload', async (route) => {
    n++;
    await new Promise((r) => setTimeout(r, 1200));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, id: 800 + n, url: `/media/${800 + n}`, markdown: `![](/media/${800 + n})`, width: 1, height: 1 }),
    });
  });

  await login(page, 'bob@retro.test');
  const form = await openNewTopicComposer(page);
  const input = form.locator('input[type="file"][data-composer-upload-input]');
  const cards = form.locator('.composer-upload-card');

  await input.setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
  await expect(cards).toHaveCount(1);
  await expect(form.locator('.composer-upload-status').first()).toContainText('Uploaded image', { timeout: 10000 });
  const settled = await cards.nth(0).boundingBox();

  await input.setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1X1, 'base64') });
  await expect(cards).toHaveCount(2);
  await page.waitForTimeout(400);

  const firstDuringSecond = await cards.nth(0).boundingBox();
  expect(Math.abs(firstDuringSecond!.height - settled!.height),
    'a settled card must not resize because a sibling is uploading').toBeLessThanOrEqual(1);
  const second = await cards.nth(1).boundingBox();
  expect(Math.abs(second!.height - settled!.height),
    'an in-flight card must already match its settled height').toBeLessThanOrEqual(1);
});

// --- Inline image preview sizing (COMPOSER.md §7; option "B") ---------------
// Inline media is a PREVIEW: it fits the editor column and is capped, so it stays
// at its insertion point without swallowing the surface. Preview stays full
// fidelity. Fixtures are generated so the shapes are explicit.
const SHAPES: Array<{ name: string; w: number; h: number }> = [
  { name: 'wide', w: 1600, h: 600 },
  { name: 'tall', w: 900, h: 1600 },
  { name: 'small', w: 120, h: 90 },
];
const EDITOR_IMAGE_MAX_HEIGHT = 240;

function makeImage(w: number, h: number): Buffer {
  const out = execFileSync('php', ['-r', `
$im = imagecreatetruecolor(${w}, ${h});
for ($y = 0; $y < ${h}; $y++) { imageline($im, 0, $y, ${w}, $y, imagecolorallocate($im, 60 + intval(150 * $y / ${h}), 90, 160)); }
ob_start(); imagepng($im); echo base64_encode(ob_get_clean());
`], { cwd: repoRoot });
  return Buffer.from(out.toString(), 'base64');
}

for (const shape of SHAPES) {
  test(`inline ${shape.name} image is a capped in-place preview, Preview stays full size`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sizing rules are viewport-independent');
    setWysiwygComposer(true);
    await login(page, 'bob@retro.test');
    const form = await openNewTopicComposer(page);
    const editor = form.locator('.wysiwyg-composer .ProseMirror');
    await expect(editor).toBeVisible();

    // Server drafts persist across tests; start from an empty document.
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Text before. ');

    await form.locator('input[type="file"][data-composer-upload-input]')
      .setInputFiles({ name: `${shape.name}.png`, mimeType: 'image/png', buffer: makeImage(shape.w, shape.h) });
    await expect(form.locator('.composer-upload-status').first()).toContainText('Uploaded image', { timeout: 15000 });
    await page.waitForTimeout(700);

    // Milkdown leaves a transient empty img (src="null", 0x0) beside the real
    // node; target the uploaded media explicitly.
    const img = editor.locator('img[src^="/media/"]').last();
    const box = (await img.boundingBox())!;
    const editorBox = (await editor.boundingBox())!;

    expect(box.width, `${shape.name}: must not overflow the editor column`).toBeLessThanOrEqual(editorBox.width + 1);
    expect(box.height, `${shape.name}: must respect the ${EDITOR_IMAGE_MAX_HEIGHT}px preview cap`)
      .toBeLessThanOrEqual(EDITOR_IMAGE_MAX_HEIGHT + 1);
    // Aspect ratio preserved - a squashed preview misreports the post.
    const ratio = (box.width / box.height) / (shape.w / shape.h);
    expect(Math.abs(ratio - 1), `${shape.name}: aspect ratio must be preserved`).toBeLessThan(0.02);
    // Never upscale something already smaller than the cap.
    expect(box.width, `${shape.name}: must not be upscaled past natural width`).toBeLessThanOrEqual(shape.w + 1);
  });
}

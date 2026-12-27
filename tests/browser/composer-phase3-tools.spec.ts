import { expect, test, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { signIn } from './thread-member-safety-helpers';

const repoRoot = path.resolve(__dirname, '..', '..');
const endpoint = '/compose?board=general&origin=board';

function fixture(code: string): string {
  return execFileSync('php', ['-r', [
    "require 'vendor/autoload.php';",
    "\\App\\Core\\Env::load(getcwd() . '/.env');",
    "$db = new \\App\\Core\\Database(\\App\\Core\\Config::fromFile(getcwd() . '/config/config.php')->get('db'));",
    "$settings = new \\App\\Repository\\SettingRepository($db);",
    "$member = (int) $db->fetchValue('SELECT id FROM users WHERE username = ?', ['bob']);",
    code,
  ].join('\n')], { cwd: repoRoot, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' } }).toString().trim();
}
function phpString(value: string) { return "base64_decode('" + Buffer.from(value, 'utf8').toString('base64') + "')"; }
function configure(rich: boolean, enter = false) {
  fixture([
    "$flags = $settings->get('features', []);",
    "$flags['wysiwyg_composer'] = " + (rich ? 'true;' : 'false;'),
    "$flags['rich_composer'] = true; $flags['drafts'] = false; $settings->set('features', $flags);",
    "(new \\App\\Repository\\UserPreferenceRepository($db))->merge($member, ['enter_to_send' => "
      + (enter ? 'true' : 'false') + ", 'show_preview' => false, 'smart_lists' => true]);",
  ].join('\n'));
}
let original: string;
test.beforeEach(() => {
  original = fixture("echo json_encode([$settings->get('features', []), $db->fetchValue('SELECT prefs FROM user_preferences WHERE user_id=?', [$member])]);");
});
test.afterEach(() => {
  fixture("$original = json_decode(" + phpString(original) + ", true); $settings->set('features', $original[0]);"
    + " if ($original[1] === false || $original[1] === null) { $db->run('DELETE FROM user_preferences WHERE user_id=?', [$member]); }"
    + " else { $db->run('UPDATE user_preferences SET prefs=? WHERE user_id=?', [$original[1], $member]); }");
});
async function topic(page: Page, rich: boolean, enter = false) {
  configure(rich, enter);
  await signIn(page, 'bob');
  await page.goto(endpoint);
  const form = page.locator('#compose-topic-form');
  const input = form.locator('textarea.composer-input');
  await expect(input).toHaveAttribute('data-rb-enhanced', '1');
  const editor = rich ? form.locator('.ProseMirror') : input;
  await expect(editor).toBeVisible();
  return { form, input, editor, title: form.locator('[name=title]'), send: form.locator('.composer-send') };
}
async function selectRange(control: Locator, start: number, end = start) {
  await control.evaluate((el, range) => {
    el.focus();
    if (el instanceof HTMLTextAreaElement) { el.setSelectionRange(...range); }
    else {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode(), base = 0;
      while (node && base + node.textContent!.length < range[0]) {
        base += node.textContent!.length; node = walker.nextNode();
      }
      if (!node) { throw new Error('Selection outside editor'); }
      getSelection()!.setBaseAndExtent(node, range[0] - base, node, range[1] - base);
    }
    el.dispatchEvent(new Event('select', { bubbles: true }));
  }, [start, end] as [number, number]);
}
function saved(title: string) {
  return JSON.parse(fixture("echo json_encode($db->fetch('SELECT t.title, p.body, p.body_html FROM threads t JOIN posts p ON p.thread_id=t.id AND p.is_op=1 WHERE t.title=? AND p.user_id=? ORDER BY t.id DESC LIMIT 1', [" + phpString(title) + ", $member]));"));
}
function countPosts(page: Page) {
  const posts: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/threads') posts.push(req.url());
  });
  return posts;
}
const shortcut = process.platform === 'darwin' ? 'Meta' : 'Control';

function lengthOnWire(body: string) { return Array.from(body.replace(/\r\n?|\n/g, '\r\n')).length; }

for (const mode of ['native', 'source', 'rich'] as const) {
  test.describe('T09 ' + mode, () => {
    test.use({ javaScriptEnabled: mode !== 'native' });
    test('checks N−1, N and N+1 with PHP title trimming, Unicode and line endings', async ({ page }) => {
      configure(mode === 'rich');
      await signIn(page, 'bob');
      for (const delta of [-1, 0, 1]) {
        await page.goto(endpoint);
        const form = page.locator('#compose-topic-form');
        const input = form.locator('.composer-input');
        const title = form.locator('[name=title]');
        const send = form.locator('.composer-send');
        const editor = mode === 'rich' ? form.locator('.ProseMirror') : input;
        await expect(editor).toBeVisible();
        if (mode !== 'native') { await expect(input).toHaveAttribute('data-rb-enhanced', '1'); }
        const limit = Number(await input.getAttribute('data-body-max'));
        const titleLimit = Number(await title.getAttribute('data-title-max'));
        const prefix = '😀e\u0301' + Date.now().toString(36);
        const trimmedTitle = prefix + 't'.repeat(titleLimit + delta - Array.from(prefix).length);
        const submittedTitle = '  ' + trimmedTitle + '   ';
        await title.fill(submittedTitle);
        const start = '😀e\u0301A\n\nB';
        if (mode === 'rich') {
          await editor.fill('😀e\u0301A');
          await editor.press('End');
          await editor.press('Shift+Enter');
          await page.keyboard.insertText('B');
          await editor.press('Shift+Enter');
          await page.keyboard.insertText('C');
        } else { await editor.fill(start); }
        await expect(input).toHaveValue(mode === 'rich' ? /C$/ : /B$/);
        const original = await input.inputValue();
        expect(original).toContain('\n');
        await page.keyboard.insertText('x'.repeat(limit + delta - lengthOnWire(original) - 1)
          + (mode === 'rich' ? 'z' : ' '));
        await expect.poll(async () => lengthOnWire(await input.inputValue())).toBe(limit + delta);
        const canonical = await input.inputValue();
        if (mode !== 'native') {
          await expect(form.locator('.composer-count')).toHaveText((limit + delta) + ' / ' + limit);
          await expect(form.locator('[data-compose-title-count]')).toHaveText((titleLimit + delta) + ' / ' + titleLimit);
          if (delta > 0) { await expect(send).toBeDisabled(); } else { await expect(send).toBeEnabled(); }
        }
        const pending = page.waitForResponse(r => new URL(r.url()).pathname === '/threads' && r.request().method() === 'POST');
        if (delta > 0 && mode !== 'native') {
          // Bypass enhancement to exercise the independent, field-preserving server rejection.
          await form.evaluate((f: HTMLFormElement) => HTMLFormElement.prototype.submit.call(f));
        } else { await send.click(); }
        const result = await pending;
        if (delta <= 0) {
          expect(result.status()).toBe(303);
          await page.waitForURL(/\/t\/\d+/);
          expect(saved(trimmedTitle).body).toBe(canonical.replace(/\r\n?|\n/g, '\r\n'));
        } else {
          expect(result.status()).toBe(422);
          await expect(input).toHaveValue(canonical);
          await expect(title).toHaveValue(submittedTitle);
          expect(saved(trimmedTitle)).toBeFalsy();
        }
      }
    });
  });
}

test('T09 effective send preference, touch, structured Enter and IME reach the correct POST once', async ({ page }, info) => {
  const touch = !!info.project.use.hasTouch;
  const controls = await topic(page, false, true);
  const posts = countPosts(page);
  await controls.title.fill('Input path ' + Date.now());
  const cue = controls.form.locator('[data-composer-send-cue]');
  await expect(cue).toHaveText(touch ? 'Enter adds a line' : 'Enter sends · Shift+Enter adds a line');
  await controls.editor.fill('Paragraph');
  await controls.editor.press('Shift+Enter');
  await expect(controls.input).toHaveValue('Paragraph\n');
  await controls.editor.fill('- item'); await controls.editor.press('Enter');
  await expect(controls.input).toHaveValue(touch ? '- item\n' : '- item\n- ');
  await controls.editor.fill('~~~\ncode'); await controls.editor.press('Enter');
  await expect(controls.input).toHaveValue('~~~\ncode\n');
  await controls.editor.fill('> quote'); await controls.editor.press('Enter');
  await expect(controls.input).toHaveValue(touch ? '> quote\n' : '> quote\n> ');
  await controls.editor.fill('\x60\x60\x60\ncode'); await controls.editor.press('Enter');
  await expect(controls.input).toHaveValue('\x60\x60\x60\ncode\n');
  await controls.editor.fill('An IME candidate');
  await controls.editor.dispatchEvent('compositionstart');
  await controls.editor.press(shortcut + '+Enter');
  await controls.editor.dispatchEvent('compositionend');
  expect(posts).toHaveLength(0);
  await controls.editor.fill('Explicit input path');
  const title = await controls.title.inputValue();
  if (touch) {
    await controls.editor.press('Enter'); await expect(controls.input).toHaveValue('Explicit input path\n');
    expect(posts).toHaveLength(0);
  }
  await controls.editor.press(touch ? shortcut + '+Enter' : 'Enter');
  await page.waitForURL(/\/t\/\d+/);
  expect(posts).toHaveLength(1);
  expect(saved(title).body).toBe(touch ? 'Explicit input path\r\n' : 'Explicit input path');

  configure(false, false);
  await page.goto(endpoint);
  const form = page.locator('#compose-topic-form');
  const body = form.locator('.composer-input');
  await expect(body).toHaveAttribute('data-rb-enhanced', '1');
  await expect(form.locator('[data-composer-send-cue]')).toHaveText(touch ? 'Enter adds a line' : 'Ctrl/⌘+Enter sends');
  await form.locator('[name=title]').fill('Second input path ' + Date.now());
  await body.fill('Second line');
  await body.press('Enter');
  await expect(body).toHaveValue('Second line\n');
  expect(posts).toHaveLength(1);
  await body.press(shortcut + '+Enter');
  await page.waitForURL(/\/t\/\d+/);
  expect(posts).toHaveLength(2);
});

test('T11 DM and wiki keep their own submit, identity, draft and revision fields', async ({ page, browser }) => {
  const { form, editor, title, send } = await topic(page, false);
  const subject = 'Wiki tools ' + Date.now();
  await title.fill(subject);
  await editor.fill('Published wiki fixture');
  await send.click(); await page.waitForURL(/\/t\/\d+/);
  const topicPath = new URL(page.url()).pathname;
  const state = JSON.parse(fixture("echo json_encode($db->fetch('SELECT p.id, b.id AS board_id, b.wiki_enabled FROM posts p JOIN threads t ON p.thread_id=t.id JOIN boards b ON t.board_id=b.id WHERE t.title=? AND p.is_op=1', [" + phpString(subject) + "]));"));
  fixture("$flags = $settings->get('features', []); $flags['drafts'] = true; $flags['server_drafts'] = false; $flags['community_memory'] = true; $settings->set('features', $flags);"
    + "$db->run('UPDATE posts SET is_wiki=1 WHERE id=?', [" + Number(state.id) + "]);"
    + "$db->run('UPDATE boards SET wiki_enabled=1 WHERE id=?', [" + Number(state.board_id) + "]);");
  const staff = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    await page.goto('/messages/new?to=alice');
    const dm = page.locator('form[data-composer-instance=dm-new-page]');
    await expect(dm).toHaveAttribute('action', '/messages');
    await expect(dm.locator('.composer-identity')).toContainText(/bob/i);
    await expect(dm.locator('input[name=draft_source]')).toHaveCount(1);
    await expect(dm.locator('.composer-tool-toggle')).toHaveCount(0);
    const dmBody = 'Message tool scope ' + Date.now();
    await dm.locator('.composer-input').fill(dmBody);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('rb-draft:bob:/messages'))).toBe(dmBody);
    await dm.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForURL(/\/messages\/\d+/);
    expect(Number(fixture("echo $db->fetchValue('SELECT COUNT(*) FROM dm_messages WHERE user_id=? AND body=?', [$member, " + phpString(dmBody) + "]);"))).toBe(1);

    const curator = await staff.newPage();
    await signIn(curator, 'admin');
    await curator.goto(topicPath);
    const wiki = curator.locator('form[action="/posts/' + state.id + '/wiki/edit"]');
    await wiki.locator('..').locator('summary').first().click();
    await expect(wiki).toHaveAttribute('data-no-draft', '');
    await expect(wiki.locator('[name=edit_base], .composer-tool-toggle, [name=draft_source]')).toHaveCount(0);
    const key = await wiki.locator('[name=idempotency_key]').inputValue();
    const text = 'Curated wiki wording ' + Date.now();
    const source = wiki.locator('.composer-input');
    await source.fill(text);
    await source.press('End');
    await source.press('x');
    await source.press(shortcut + '+z');
    await expect(source).toHaveValue(text);
    await wiki.getByLabel('Reason for wiki edit').fill('Shared tool regression');
    expect(await wiki.locator('[name=idempotency_key]').inputValue()).toBe(key);
    const result = curator.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/wiki/edit'));
    await wiki.getByRole('button', { name: 'Save wiki edit' }).click();
    expect([302, 303]).toContain((await result).status());
    const revision = JSON.parse(fixture("echo json_encode($db->fetch('SELECT body, reason FROM post_revisions WHERE post_id=? ORDER BY id DESC LIMIT 1', [" + Number(state.id) + "]));"));
    expect(revision).toEqual({ body: text, reason: 'Shared tool regression' });
    expect(saved(subject).body).toBe(text);
  } finally {
    await staff.close();
    fixture("$db->run('UPDATE boards SET wiki_enabled=? WHERE id=?', [" + Number(state.wiki_enabled) + "," + Number(state.board_id) + "]);");
  }
});

test('T11 missing rich module keeps keyboard tools and the native posting form', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.route(/\/assets\/dist\/wysiwyg[^/]*\.js$/, route => route.abort());
  configure(true);
  await signIn(page, 'bob');
  await page.goto(endpoint);
  const form = page.locator('#compose-topic-form'), input = form.locator('textarea.composer-input');
  await expect(input).toHaveAttribute('data-rb-enhanced', '1');
  await expect(input).toBeVisible();
  await expect(form.locator('.ProseMirror')).toHaveCount(0);
  const title = 'Fallback form ' + Date.now();
  await form.locator('[name=title]').fill(title);
  await input.fill('Keyboard path');
  await selectRange(input, 0, 8);
  const format = form.getByRole('button', { name: 'Format', exact: true });
  await format.focus(); await format.press('ArrowDown');
  await expect(form.locator('[data-composer-tool=bold]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('**Keyboard** path');
  await input.press(shortcut + '+Enter'); await page.waitForURL(/\/t\/\d+/);
  expect(saved(title).body_html).toContain('<strong>Keyboard</strong>');
});

for (const rich of [false, true]) {
  const mode = rich ? 'rich' : 'source';
  test('T08 ' + mode + ' confirms and edits a literal link and persists the server rendering', async ({ page }) => {
    const { form, editor, title, send } = await topic(page, rich);
    const name = 'Link tools ' + mode + ' ' + Date.now();
    await title.fill(name);
    const label = 'several [literal] *words*';
    await editor.fill('Before ' + label + ' after');
    await selectRange(editor, 7, 7 + label.length);
    await editor.press(shortcut + '+k');
    const dialog = form.getByRole('dialog');
    await expect(dialog.getByLabel('Link text')).toHaveValue(label);
    const href = dialog.getByLabel('Destination');
    await href.fill('ftp://example.test/file');
    await dialog.getByRole('button', { name: 'Insert link' }).click();
    await expect(href).toBeFocused();
    await expect(href).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByRole('alert')).toContainText('relative path');
    await href.fill('/guide(a)?x=1&y=2');
    await href.press('Enter');
    await expect(dialog).toBeHidden();

    if (rich) {
      await editor.locator('a').evaluate(el => {
        el.closest<HTMLElement>('[contenteditable]')!.focus();
        getSelection()!.collapse(el.firstChild, 2);
      });
    } else { await selectRange(editor, 11); }
    await form.getByRole('button', { name: 'Insert', exact: true }).click();
    await form.locator('[data-composer-tool=link]').click();
    await expect(dialog.getByLabel('Destination')).toHaveValue('/guide(a)?x=1&y=2');
    await href.fill('/manual(v2)?x=1&y=2');
    await dialog.getByRole('button', { name: 'Update link' }).click();
    await selectRange(editor, 0, 6);
    await editor.press(shortcut + '+k');
    await dialog.getByLabel('Link text').fill('Uncommitted');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(editor).toBeFocused();
    expect(await editor.evaluate(el => el instanceof HTMLTextAreaElement
      ? el.value.slice(el.selectionStart, el.selectionEnd) : getSelection()!.toString())).toBe('Before');
    await editor.press(shortcut + '+z');
    const wire = form.locator('textarea.composer-input');
    if (rich) await expect(editor.locator('a')).toHaveAttribute('href', '/guide(a)?x=1&y=2');
    await expect(wire).toHaveValue(/guide/);
    await editor.press(shortcut + '+Shift+z');
    if (rich) await expect(editor.locator('a')).toHaveAttribute('href', '/manual(v2)?x=1&y=2');
    await expect(wire).toHaveValue(/manual/);
    if (!rich) {
      const linkedBody = await wire.inputValue();
      await editor.press('End');
      await editor.press('x');
      await editor.press(shortcut + '+z');
      await expect(wire).toHaveValue(linkedBody);
      await editor.press(shortcut + '+Shift+z');
      await expect(wire).toHaveValue(linkedBody + 'x');
      await editor.press(shortcut + '+z');
      await editor.press('y');
      await editor.press(shortcut + '+Shift+z');
      await expect(wire).toHaveValue(linkedBody + 'y');
      await editor.press(shortcut + '+z');
      await expect(wire).toHaveValue(linkedBody);
      await editor.press(shortcut + '+Shift+z');
      await editor.press(shortcut + '+Shift+z');
      await expect(wire).toHaveValue(linkedBody + 'y');
      await editor.press(shortcut + '+z');
      await expect(wire).toHaveValue(linkedBody);
    }
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/threads' && r.request().method() === 'POST');
    await send.click();
    expect((await response).status()).toBe(303);
    await page.waitForURL(/\/t\/\d+/);
    await page.reload();
    const persisted = saved(name);
    expect(persisted.body_html).toContain('href="/manual(v2)?x=1&amp;y=2"');
    const published = page.locator('.post-body, .post-content').getByRole('link', { name: label, exact: true });
    await expect(published.first()).toHaveAttribute('href', '/manual(v2)?x=1&y=2');
  });

  test('T06 ' + mode + ' owns one exact suggestion range and restores the typing position', async ({ page }) => {
    const violations: string[] = [];
    await page.exposeFunction('recordToolCspViolation', (directive: string) => violations.push(directive));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
      (window as unknown as { recordToolCspViolation: (d: string) => void }).recordToolCspViolation(event.violatedDirective);
    }));
    const { form, editor, input, title } = await topic(page, rich, true);
    await title.fill('Eligible suggestion path ' + Date.now());
    const posts = countPosts(page);
    async function token(text: string, cursor = text.length) {
      await editor.fill(text);
      await selectRange(editor, cursor);
      await editor.dispatchEvent('keyup', { key: 'i' });
    }
    async function ownsActive(list: Locator) {
      await expect(editor).toBeFocused();
      await expect(editor).toHaveAttribute('aria-controls', (await list.getAttribute('id'))!);
      const chosen = list.locator('[aria-selected=true]');
      await expect(chosen).toHaveCount(1);
      await expect(editor).toHaveAttribute('aria-activedescendant', (await chosen.getAttribute('id'))!);
      if (rich) { await expect(input).not.toHaveAttribute('aria-controls', /.+/); }
    }
    const refs = form.locator('.composer-reference-menu');
    const slash = form.locator('.composer-slash-menu');
    await token('left @ali right', 9);
    await expect(refs.getByRole('option', { name: /alice/i }).first()).toBeVisible();
    await ownsActive(refs);
    const a11y = await new AxeBuilder({ page }).include('.composer-reference-menu:not([hidden])')
      .withRules(['aria-required-children', 'aria-valid-attr-value', 'scrollable-region-focusable']).analyze();
    expect(a11y.violations).toEqual([]);
    await form.evaluate((f: HTMLFormElement) => f.requestSubmit(f.querySelector('.composer-send')));
    await expect(editor).toBeFocused();
    await editor.press('Tab');
    await page.keyboard.insertText('!');
    await expect(input).toHaveValue(/left @alice! right/i);
    await token('left #gen right', 9);
    await expect(refs.getByRole('option', { name: /general/i }).first()).toBeVisible();
    await ownsActive(refs);
    await editor.press('Enter');
    await page.keyboard.insertText('!');
    await expect(input).toHaveValue(/\/c\/general\)! right/);
    await token('left :wa right', 8);
    const emoji = refs.getByRole('option').first();
    await expect(emoji).toHaveAttribute('aria-label', /./);
    await ownsActive(refs);
    await emoji.click();
    await page.keyboard.insertText('!');
    await expect(input).toHaveValue(/^left .+! right$/);
    await token('/task');
    await expect(slash.getByRole('option', { name: 'Insert task list' })).toBeVisible();
    await ownsActive(slash);
    await editor.press('Tab');
    await expect(slash).toBeHidden();
    await expect(input).toHaveValue('/task');
    await editor.focus();
    await editor.press('ArrowDown');
    await ownsActive(slash);
    await editor.press('Enter');
    await expect(input).toHaveValue(/[*-] \[ \] Task/);
    expect(posts).toHaveLength(0);
    expect(violations).toEqual([]);
  });

  test('T08 ' + mode + ' withdraws stale previews and retries the latest canonical body', async ({ page, isMobile }) => {
    const { form, editor } = await topic(page, rich);
    let finishA!: () => void;
    const heldA = new Promise<void>(resolve => { finishA = resolve; });
    let sawA!: () => void;
    const beganA = new Promise<void>(resolve => { sawA = resolve; });
    let failedB = false;
    await page.route('**/composer/preview', async route => {
      const req = route.request().postData() || '';
      if (req.includes('Delayed version A')) {
        const response = await route.fetch();
        sawA(); await heldA;
        await route.fulfill({ response });
      } else if (req.includes('Current version B') && !failedB) {
        failedB = true;
        await route.fulfill({ status: 503, body: 'Temporarily unavailable' });
      } else { await route.continue(); }
    });
    const pane = form.locator('.composer-preview');
    await editor.fill('Previous visible preview');
    const preview = form.getByRole('button', { name: 'Preview', exact: true });
    await preview.evaluate(button => button.scrollIntoView({ block: 'end' }));
    await preview.click();
    await expect(pane).toContainText('Previous visible preview');
    await expect(pane).toBeInViewport();
    // On a phone's page the words and their preview take turns; elsewhere they
    // stand together, and the button only puts the preview away.
    const write = form.getByRole('button', { name: isMobile ? 'Write' : 'Hide preview', exact: true });
    if (isMobile) await write.click();
    await editor.fill('Delayed version A');
    if (isMobile) await preview.click();
    await expect(pane).not.toContainText('Previous visible preview');
    await beganA;
    if (isMobile) await write.click();
    await editor.fill('Current version B');
    await selectRange(editor, 2, 6);
    if (isMobile) await preview.click();
    await expect(form.locator('.composer-preview-status')).toHaveText(/Preview unavailable/);
    const deliveredA = page.waitForResponse(r => r.url().endsWith('/composer/preview') && !!r.request().postData()?.includes('Delayed version A'));
    finishA(); await deliveredA;
    await expect(pane).toBeEmpty();
    await form.locator('.composer-preview-status').getByRole('button', { name: 'Retry' }).click();
    await expect(pane).toHaveText('Current version B');
    await write.click();
    await expect(editor).toBeFocused();
    expect(await editor.evaluate(el => el instanceof HTMLTextAreaElement
      ? el.value.slice(el.selectionStart, el.selectionEnd) : getSelection()!.toString())).toBe('rren');
  });
}

test('T08 Source Undo and Redo preserve a newer edit in the title', async ({ page }) => {
  const { form, input, title, send } = await topic(page, false);
  const subject = 'Separate history fields ' + Date.now();
  await title.fill(subject);
  await input.fill('A linked word.');
  await selectRange(input, 2, 8);
  await input.press(shortcut + '+k');
  const dialog = form.getByRole('dialog');
  await dialog.getByLabel('Destination').fill('/guide');
  await dialog.getByRole('button', { name: 'Insert link' }).click();
  const linked = await input.inputValue();
  await selectRange(input, 0, 1);
  await input.press(shortcut + '+k');
  await dialog.getByLabel('Link text').fill('Discarded label');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await title.press('End');
  await title.press('x');
  await expect(title).toHaveValue(subject + 'x');
  await input.focus();
  await input.press(shortcut + '+z');
  await expect(title).toHaveValue(subject + 'x');
  await input.press(shortcut + '+Shift+z');
  await expect(title).toHaveValue(subject + 'x');
  await expect(input).toHaveValue(linked);
  const replaceFromDraft = (body: string) => input.evaluate((element, markdown) => {
    (element as HTMLTextAreaElement).value = markdown;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, body);
  await replaceFromDraft(linked + ' restored');
  await input.press(shortcut + '+z');
  await expect(input).toHaveValue(linked + ' restored');
  await expect(title).toHaveValue(subject + 'x');
  await replaceFromDraft(linked);
  await selectRange(input, linked.length);
  await input.press('y');
  await input.press('ArrowLeft');
  await input.press('ArrowRight');
  await input.press('Backspace');
  await expect(input).toHaveValue(linked);
  await input.press(shortcut + '+z');
  await expect(input).toHaveValue(linked + 'y');
  await input.press(shortcut + '+z');
  await expect(input).toHaveValue(linked);
  await input.press(shortcut + '+z');
  await expect(title).toHaveValue(subject + 'x');
  await input.press(shortcut + '+Shift+z');
  await expect(input).toHaveValue(linked + 'y');
  await input.press(shortcut + '+z');
  await expect(input).toHaveValue(linked);
  await send.click();
  await page.waitForURL(/\/t\/\d+/);
  expect(saved(subject + 'x').body_html).toContain('href="/guide"');
});

test('T06 disabled slash and upload settings remove their Insert paths', async ({ page }) => {
  configure(false);
  fixture("$flags = $settings->get('features', []); $flags['slash_giphy'] = false; $flags['uploads'] = false; $settings->set('features', $flags);");
  await signIn(page, 'bob');
  const config = page.waitForResponse(r => r.url().endsWith('/composer/giphy-config'));
  await page.goto(endpoint);
  expect((await config).status()).toBe(404);
  const form = page.locator('#compose-topic-form'), editor = form.locator('textarea.composer-input');
  await form.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(form.locator('[data-composer-tool=link]')).toBeVisible();
  await expect(form.locator('[data-composer-tool=commands], [data-composer-tool=image]')).toHaveCount(0);
  await editor.fill('/task');
  await expect(form.locator('.composer-slash-menu')).toBeHidden();
  await editor.fill('@ali');
  await expect(form.locator('.composer-reference-menu').getByRole('option', { name: /alice/i })).toBeVisible();
});

test('T06 late references, empty results, retry, Escape and emoji dialog focus', async ({ page }) => {
  const { form, editor } = await topic(page, false, true);
  let finish!: () => void, began!: () => void;
  const held = new Promise<void>(r => { finish = r; }), started = new Promise<void>(r => { began = r; });
  let failRefs = true, failEmoji = true;
  await page.route('**/composer/suggest?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('q') === 'delay') {
      const response = await route.fetch();
      began(); await held; await route.fulfill({ response });
    } else if (params.get('q') === 'ali' && failRefs) {
      failRefs = false; await route.fulfill({ status: 503 });
    } else if (params.get('trigger') === ':' && !params.get('q') && failEmoji) {
      failEmoji = false; await route.fulfill({ status: 503 });
    } else { await route.continue(); }
  });
  const refs = form.locator('.composer-reference-menu'), slash = form.locator('.composer-slash-menu');
  await editor.fill('@delay'); await started;
  await editor.fill('/task');
  await expect(slash.getByRole('option', { name: 'Insert task list' })).toBeVisible();
  const response = page.waitForResponse(r => new URL(r.url()).searchParams.get('q') === 'delay');
  finish(); await response;
  await expect(refs).toBeHidden();
  await editor.fill('@nonexistentmember');
  await expect(refs).toContainText('No suggestions found.');
  await editor.fill('@ali');
  await refs.getByRole('option', { name: 'Retry' }).click();
  await expect(refs.getByRole('option', { name: /alice/i }).first()).toBeVisible();
  await selectRange(editor, 0);
  await expect(refs).toBeHidden();
  await expect(editor).not.toHaveAttribute('aria-controls', /.+/);
  await editor.fill('@ali');
  await editor.press('Escape');
  await expect(refs).toBeHidden();
  await expect(editor).toBeFocused();

  const insert = form.getByRole('button', { name: 'Insert', exact: true });
  await editor.fill('Before after'); await selectRange(editor, 7);
  await insert.click(); await form.locator('[data-composer-tool=emoji]').click();
  const dialog = form.getByRole('dialog', { name: 'Emoji' });
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  await expect(dialog.getByRole('status')).toContainText('Emoji unavailable');
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByRole('gridcell').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(insert).toBeFocused();
  await insert.click(); await form.locator('[data-composer-tool=emoji]').click();
  await dialog.getByRole('searchbox').fill('nonexistentname');
  await expect(dialog.getByRole('status')).toHaveText('No emoji found.');
  await dialog.getByRole('searchbox').fill('wave');
  await dialog.getByRole('gridcell').first().click();
  await expect(editor).toBeFocused();
  await page.keyboard.insertText('!');
  await expect(editor).toHaveValue(/^Before .+!after$/);
});

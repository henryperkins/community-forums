import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { emulateSoftwareKeyboard, openBoardTopic, openPostingIdentity, openTopicDetails } from './composer-discussion-helpers';

const root = path.resolve(__dirname, '../..');
const evidence = process.env.RB_EVIDENCE_DIR;
function fixture(rich: boolean) {
  return execFileSync('php', ['-r', String.raw`
    require 'vendor/autoload.php';
    \App\Core\Env::load('.env');
    $config = \App\Core\Config::fromFile('config/config.php');
    $db = new \App\Core\Database($config->get('db'));
    $settings = new \App\Repository\SettingRepository($db);
    $flags = $settings->get('features', []);
    $flags['rich_composer'] = true;
    $flags['wysiwyg_composer'] = $argv[1] === 'rich';
    $settings->set('features', $flags);
    $user = $db->fetchValue('SELECT id FROM users WHERE username = ?', ['bob']);
    $db->run('DELETE FROM server_drafts WHERE user_id = ?', [$user]);
    $limiter = new \App\Security\FileRateLimiter($config->get('paths.ratelimit'));
    $limiter->clear('rl:post:u' . $user);
    $t = $db->fetch('SELECT id, slug FROM threads WHERE title = ?', ['Share your favourite keyboard shortcuts']);
    echo '/t/' . $t['id'] . '-' . $t['slug'];
  `, rich ? 'rich' : 'source'], { cwd: root, env: process.env }).toString().trim();
}
async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('bob@retro.test');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL(url => url.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible()) await skip.click();
}
function record(info: TestInfo, name: string, data: unknown) {
  if (evidence) {
    const dir = path.resolve(evidence, info.project.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
  }
}

test('the dedicated topic writer keeps one publish action while moving from desktop to a phone keyboard', async ({ page }, info) => {
  fixture(true);
  await emulateSoftwareKeyboard(page, 336);
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  await page.goto('/c/general');
  const writer = await openBoardTopic(page);
  const box = writer.locator('.composer-box');
  const details = writer.locator('[data-compose-details]');
  await expect(details).toHaveJSProperty('open', true);
  // A computer asks for the board and the tags in lines over the words (ADR 0078).
  const bounds = (await box.boundingBox())!, asked = (await details.boundingBox())!;
  expect(asked.x).toBe(bounds.x);
  expect(asked.y + asked.height).toBeLessThanOrEqual(bounds.y);
  await expect(writer.locator('[data-writing-header-submit] .composer-send')).toBeVisible();
  const key = await writer.locator('[name=idempotency_key]').inputValue();
  await writer.getByLabel('Title', { exact: true }).fill('Mobile writing view ' + Date.now());
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(details).toHaveJSProperty('open', false);
  const body = writer.locator('.ProseMirror');
  const text = 'I can still write and publish after rotating the screen.';
  await body.fill(text);
  await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
  const button = writer.getByRole('button', { name: 'Create topic', exact: true });
  await expect(button).toHaveCount(1);
  await expect(button).toBeEnabled();
  const toolbar = (await writer.locator('.composer-actions-bar').boundingBox())!;
  const edit = (await body.boundingBox())!;
  const visible = await page.evaluate(() => visualViewport!.height + visualViewport!.offsetTop);
  expect((await button.boundingBox())!.y).toBeLessThan(12);
  expect(edit.height).toBeGreaterThan(150);
  expect(toolbar.y).toBeGreaterThanOrEqual(edit.y + edit.height - 1);
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(visible + 1);
  await expect(writer.locator('[name=idempotency_key]')).toHaveValue(key);
  record(info, 'responsive-topic-writer', { edit, toolbar, visible });
  await submit(page, button, 303);
  await page.waitForURL(/\/t\/\d+/);
  await readPage(page, page.url());
  await expect(page.locator('article.post .post-body').first()).toHaveText(text);
});

test('a 320px reply keeps both paragraphs, its attributed quote and the tools above the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The phone projects supply a touch keyboard.');
  const topic = fixture(true);
  await page.setViewportSize({ width: 320, height: 568 });
  await emulateSoftwareKeyboard(page, 260);
  await login(page);
  await readPage(page, topic);
  const form = page.locator('#reply');
  const rich = form.locator('.ProseMirror');
  await rich.click();
  await form.evaluate((f: any) => {
    const editor = f._rbComposerAdapter;
    editor.setMarkdown('> [Quoted from Alice Avery](/posts/1)\n>\n> Which passage should we open with on Friday?\n\nI’d start with the last paragraph in chapter three.\n\nThe margin note changes the opening line.');
    editor.focus();
  });
  await rich.press('Control+End');
  await rich.press('Space');
  await rich.press('Backspace');
  const source = form.locator('textarea[name="body"]');
  const draft = await source.inputValue();
  const fold = form.getByRole('button', { name: 'Quote from Alice Avery' });
  const expand = page.locator('[data-reply-expand-disclosure] > summary');
  for (const expanded of [false, true]) {
    if (expanded) { await expand.click(); await rich.focus(); }
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await expect(form.locator('[data-composer-draft-message]')).toContainText(/Saved/);
    const editorBox = (await form.locator('.composer-input-wrap').boundingBox())!;
    expect(editorBox.height).toBeGreaterThanOrEqual(140);
    expect(await rich.evaluate(el => {
      const box = el.getBoundingClientRect();
      const paragraphs = Array.from(el.querySelectorAll(':scope > p'));
      return [paragraphs[0], paragraphs.at(-1)!].every(p => {
        const lines = document.createRange();
        lines.selectNodeContents(p);
        const bounds = lines.getBoundingClientRect();
        return bounds.top >= box.top && bounds.bottom <= box.bottom;
      });
    })).toBe(true);
    await fold.click();
    await expect(rich.locator('blockquote')).toBeVisible();
    await fold.click();
    await rich.focus();
    await expect(source).toHaveValue(draft);
  }
  await form.getByRole('button', { name: 'Format', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Source', exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Discard draft' })).toBeVisible();
  // In the menu they read as its rows: the full width, labels on the format labels' edge.
  expect(await form.getByRole('group', { name: 'Format', exact: true }).evaluate((panel) => {
    const start = (node: Element) => {
      const text = document.createRange();
      text.selectNodeContents(node);
      return Math.round(text.getBoundingClientRect().left);
    };
    const row = Math.round(panel.querySelector('.composer-tool-setting')!.getBoundingClientRect().width);
    const edge = start(panel.querySelector('[data-composer-tool="bold"] .composer-tool-label')!);
    return ['.wysiwyg-source-toggle', '.composer-discard'].map((selector) => {
      const button = panel.querySelector(selector)!;
      return { fullWidth: Math.round(button.getBoundingClientRect().width) === row, labelEdge: start(button) === edge };
    });
  })).toEqual([{ fullWidth: true, labelEdge: true }, { fullWidth: true, labelEdge: true }]);
});

test('expanded correction keeps its target and text, with a reachable Save changes action', async ({ page }) => {
  fixture(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await emulateSoftwareKeyboard(page, 336);
  await login(page);
  await page.goto('/compose?board=general&origin=board');
  const writer = page.locator('#compose-topic-form');
  await writer.getByLabel('Title', { exact: true }).fill('A correction ' + Date.now());
  await writer.locator('textarea').fill('An initial reading.');
  await submit(page, writer.locator('.composer-send'), 303);
  await page.waitForURL(/\/t\/\d+/);
  const article = page.locator('article.post').first();
  const edit = await openEdit(article, true);
  const base = await edit.locator('[name=edit_base]').inputValue();
  const input = edit.locator('textarea');
  await input.fill('A more careful reading.');
  await edit.locator('.writing-edit-view summary').click();
  await input.focus();
  await expect(edit.locator('.writing-edit-view')).toHaveJSProperty('open', true);
  await expect(edit.locator('[data-writing-header-submit] .composer-send')).toBeEnabled();
  const tools = (await edit.locator('.composer-actions-bar').boundingBox())!;
  expect(tools.y + tools.height).toBeLessThanOrEqual(await page.evaluate(() => visualViewport!.height + visualViewport!.offsetTop + 1));
  const rect = (await edit.boundingBox())!;
  expect(rect.y).toBeLessThan(2);
  expect(rect.width).toBeGreaterThanOrEqual(375);
  await expect(edit.locator('[name=edit_base]')).toHaveValue(base);
  await edit.locator('.writing-edit-view summary').click();
  await expect(input).toHaveValue('A more careful reading.');
  await expect(article.locator('.post-body')).toHaveText('An initial reading.');
  await submit(page, edit.locator('.composer-send'), 303);
  await readPage(page, page.url());
  await expect(article.locator('.post-body')).toHaveText('A more careful reading.');
});
async function submit(page: Page, button: Locator, status: number) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().isNavigationRequest() && r.request().method() === 'POST'),
    button.click(),
  ]);
  expect(response.status(), response.url()).toBe(status);
  const location = response.headers().location;
  if (status === 303 && location) {
    const target = new URL(location, response.url());
    await page.waitForURL(url => url.pathname === target.pathname && url.search === target.search);
    await page.waitForLoadState('load');
  }
  return location;
}
async function readPage(page: Page, destination: string) {
  // A post fragment on the current document can resolve without making a GET.
  const options = { waitUntil: 'domcontentloaded' as const };
  const response = await page.goto(destination, options) ?? await page.reload(options);
  expect(response?.request().method()).toBe('GET');
  expect(response?.status()).toBe(200);
}
async function openEdit(article: Locator, enhanced: boolean) {
  const details = article.locator('[data-post-edit-disclosure]');
  if (enhanced) {
    // With JS, Edit is in the post's pill under a mouse (thread-view audit U2)
    // and in the post menu on touch, where the menu opens first.
    await article.hover();
    if (!(await article.locator('.post-toolbar-quick > [data-post-disclosure-open^="post-edit-"]').isVisible())) {
      await article.locator('[data-post-menu] > summary').click();
    }
    await article.locator('[data-post-disclosure-open^="post-edit-"]').filter({ visible: true }).click();
  } else {
    await details.locator(':scope > summary').click();
  }
  await expect(details).toHaveJSProperty('open', true);
  return details;
}

test.describe('native discussion writes', () => {
  test.use({ javaScriptEnabled: false });
  test('T01 T02 T04 fixed entry, typed board switch, reply and reviewed edit survive fresh reads', async ({ page, context }, info) => {
    fixture(false);
    await login(page);
    await page.goto('/c/general');
    const fixed = await openBoardTopic(page);
    await expect(fixed.locator('[name=board_id]')).toHaveAttribute('type', 'hidden');
    const title = 'Native discussion ' + Date.now();
    await fixed.getByLabel('Title', { exact: true }).fill(title);
    await fixed.locator('textarea').fill('   ');
    await submit(page, fixed.locator('.composer-send'), 422);
    await expect(fixed.getByLabel('Title', { exact: true })).toHaveValue(title);
    await expect(fixed.locator('[name=origin]')).toHaveValue('board');
    await page.goto('/compose?board=general');
    const form = page.locator('#compose-topic-form');
    await form.getByLabel('Title', { exact: true }).fill(title);
    await form.locator('textarea').fill('Initial published body.');
    await openTopicDetails(form);
    await form.locator('select[name=board_id]').selectOption({ label: 'Feedback' });
    await submit(page, form.getByRole('button', { name: 'Update board' }), 200);
    await expect(form.getByLabel('Title', { exact: true })).toHaveValue(title);
    await expect(form.locator('textarea')).toHaveValue('Initial published body.');
    await expect(page.locator('[data-compose-board-name]')).toHaveText('Posting to Feedback');
    await submit(page, form.getByRole('button', { name: 'Create topic' }), 303);
    await page.waitForURL(/\/t\/\d+-/);
    const topic = page.url();
    await readPage(page, topic);
    await expect(page.locator('article.post .post-body').first()).toHaveText('Initial published body.');
    const reply = page.locator('#reply');
    await reply.locator('textarea').fill('This reply was posted without JavaScript.');
    await submit(page, reply.getByRole('button', { name: 'Reply', exact: true }), 303);
    await readPage(page, topic);
    await expect(page.locator('article.post .post-body').filter({ hasText: 'This reply was posted without JavaScript.' })).toHaveCount(1);

    const other = await context.newPage();
    await other.goto(topic);
    const first = await openEdit(page.locator('article.post').first(), false);
    const second = await openEdit(other.locator('article.post').first(), false);
    await first.locator('textarea').fill('First published correction.');
    await second.locator('textarea').fill('Second reviewed correction.');
    await submit(page, first.getByRole('button', { name: 'Save changes' }), 303);
    await submit(other, second.getByRole('button', { name: 'Save changes' }), 409);
    const conflictHeading = second.locator('[data-edit-conflict]').getByRole('heading', { name: 'This post changed while you were editing' });
    await expect(conflictHeading).toBeFocused();
    await expect(conflictHeading).toBeInViewport();
    await expect(second.locator('[data-edit-conflict-current]')).toContainText('First published correction.');
    await expect(second.locator('[data-edit-conflict-proposed]')).toContainText('Second reviewed correction.');
    await readPage(page, topic);
    await expect(page.locator('.post-body').first()).toHaveText('First published correction.');
    await second.getByText('Resume my correction', { exact: true }).click();
    await submit(other, second.getByRole('button', { name: 'Save changes' }), 303);
    await readPage(page, topic);
    await expect(page.locator('.post-body').first()).toHaveText('Second reviewed correction.');
    record(info, 'native-writes', { topic, statuses: [422, 200, 303, 303, 303, 409, 303], freshReads: ['initial body', 'one reply', 'first correction', 'reviewed correction'] });
  });
});

for (const rich of [false, true]) {
  test('T02 one ' + (rich ? 'rich' : 'source') + ' reply retains its selection, identity and origin through Expand', async ({ page }, info) => {
    const topic = fixture(rich);
    await login(page);
    await readPage(page, topic);
    const form = page.locator('#reply');
    const editor = form.locator(rich ? '.ProseMirror' : 'textarea');
    const text = 'One writing view ' + Date.now();
    await editor.fill(text);
    await editor.press('End');
    await editor.press('Shift+ArrowLeft');
    const identity = await form.locator('[name=idempotency_key]').inputValue();
    const toggle = page.locator('[data-reply-expand-disclosure] > summary');
    await toggle.scrollIntoViewIfNeeded();
    const before = await form.evaluate((f: any) => {
      const trace = (window as any).phase3Trace = [] as any[];
      const disclosure = document.querySelector('[data-reply-expand-disclosure]') as HTMLDetailsElement;
      ['pointerdown', 'click', 'toggle'].forEach(type => disclosure.addEventListener(type, () => {
        trace.push({ type, open: disclosure.open, y: window.scrollY, focus: document.activeElement?.tagName });
      }, true));
      (window as any).phase3Original = [f, f._rbComposerAdapter, f._rbComposerAdapter.activeTextbox()];
      return { y: window.scrollY, range: f._rbComposerAdapter.rememberSelection() };
    });
    await toggle.click();
    await expect(page.getByRole('heading', { name: 'Write a reply' })).toBeVisible();
    await expect(toggle).toContainText('Back to topic');
    await toggle.click();
    await expect.poll(() => page.evaluate(() => (window as any).phase3Trace.filter((item: any) => item.type === 'toggle' && !item.open).length)).toBe(1);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(page.locator('[data-reply-expand-disclosure]')).not.toHaveAttribute('open');
    const after = await form.evaluate((f: any) => ({
      y: window.scrollY, range: f._rbComposerAdapter.rememberSelection(),
      trace: (window as any).phase3Trace, focus: document.activeElement === f._rbComposerAdapter.activeTextbox(),
      same: (window as any).phase3Original.every((v: any, i: number) => v === [f, f._rbComposerAdapter, f._rbComposerAdapter.activeTextbox()][i]),
    }));
    record(info, 'return-' + (rich ? 'rich' : 'source'), { before, after });
    expect(after.same).toBe(true);
    expect(after.range).toEqual(before.range);
    const readingPosition = after.trace.find((entry: any) => entry.type === 'pointerdown' && !entry.open).y;
    expect(Math.abs(after.y - readingPosition), JSON.stringify(after.trace)).toBeLessThanOrEqual(2);
    expect(after.focus).toBe(true);
    await expect(form.locator('[name=idempotency_key]')).toHaveValue(identity);
    const posted = await submit(page, form.locator('.composer-send'), 303);
    await readPage(page, posted);
    await expect(page.locator('article.post .post-body').filter({ hasText: text })).toHaveCount(1);
    record(info, 'continuity-' + (rich ? 'rich' : 'source'), { before, after, action: await form.getAttribute('action'), persisted: text });
  });
}

test('T05 dirty cancellation and reopen retain only the published correction', async ({ page }, info) => {
  const topic = fixture(false);
  await login(page);
  await readPage(page, topic);
  const message = 'Edit lifetime ' + Date.now();
  const reply = page.locator('#reply');
  await reply.locator('textarea').fill(message);
  const postedPage = await submit(page, reply.locator('.composer-send'), 303);
  await readPage(page, postedPage);
  const article = page.locator('article.post').filter({ has: page.locator('.post-body').filter({ hasText: message }) });
  const edit = await openEdit(article, true);
  await expect(edit.locator('[data-edit-lifetime-notice]')).toContainText('only in this tab');
  await edit.locator('textarea').fill('tab-only correction');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(edit.getByRole('button', { name: 'Copy my correction' })).toBeVisible();
  await edit.getByRole('button', { name: 'Keep editing' }).click();
  await expect(edit.locator('textarea')).toHaveValue('tab-only correction');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await edit.getByRole('button', { name: 'Discard changes' }).click();
  await openEdit(article, true);
  await expect(edit.locator('textarea')).toHaveValue(message);
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(edit).not.toHaveAttribute('open');
  await readPage(page, postedPage);
  await expect(article.locator('.post-body')).toHaveText(message);
  record(info, 'edit-lifetime', { persisted: message });
});

test('touch composer restores the reading position after Done and keeps the draft editable', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch viewport and software keyboard simulation.');
  const topic = fixture(false);
  await page.setViewportSize({ width: 390, height: 540 });
  await login(page);
  const root = page.locator('html');
  async function setViewport(heightLoss: number, offsetTop: number, scrollY?: number) {
    await page.evaluate(({ heightLoss, offsetTop, scrollY }) => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: window.innerHeight - heightLoss },
        offsetTop: { configurable: true, value: offsetTop },
      });
      if (scrollY !== undefined) window.scrollTo({ top: scrollY, behavior: 'instant' });
      viewport.dispatchEvent(new Event('resize'));
    }, { heightLoss, offsetTop, scrollY });
  }

  // New topic is one screen tall on a phone, so it has no other place to keep.
  await page.goto('/compose?board=general');
  const writer = page.locator('#compose-topic-form');
  const title = writer.getByRole('textbox', { name: 'Title', exact: true });
  const text = writer.locator('textarea.composer-input');
  const board = writer.locator('select[name=board_id]');
  await root.evaluate(el => { el.dataset.fontSize = 'small'; });
  for (const field of [title, text, board]) {
    expect(await field.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(16);
  }
  await root.evaluate(el => { el.dataset.fontSize = 'large'; });
  expect(await text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(16);
  await title.evaluate(el => el.focus({ preventScroll: true }));
  await setViewport(280, 24);
  await expect(root).toHaveAttribute('data-keyboard-open');

  // The accessory arrows move focus between fields while the keyboard stays up.
  await text.evaluate(el => el.focus({ preventScroll: true }));
  await expect(text).toBeFocused();
  await expect(root).toHaveAttribute('data-keyboard-open');
  await text.fill('Keep this topic through Done.');
  await text.blur();
  await expect(root).toHaveAttribute('data-keyboard-open');
  await setViewport(24, 24);
  await expect(root).not.toHaveAttribute('data-keyboard-open');
  await expect(text).toHaveValue('Keep this topic through Done.');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // A reply stands in the topic, whose page scrolls.
  await readPage(page, topic);
  const body = page.locator('#reply textarea.composer-input');
  const readPosition = await page.evaluate(() => {
    window.scrollTo({ top: 24, behavior: 'instant' });
    return window.scrollY;
  });
  expect(readPosition).toBeGreaterThan(0);
  await body.evaluate(el => el.focus({ preventScroll: true }));
  await setViewport(280, 24, 0);
  await expect(root).toHaveAttribute('data-keyboard-open');
  await expect(root).toHaveCSS('--visual-viewport-top', '24px');
  await expect(body).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const draft = 'Keep this draft through Done.';
  await body.fill(draft);
  await body.blur();
  await expect(root).toHaveAttribute('data-keyboard-open');
  await setViewport(24, 24, 0);
  await expect(root).not.toHaveAttribute('data-keyboard-open');
  await expect(root).toHaveCSS('--visual-viewport-top', '0px');
  await expect(root).toHaveCSS('--keyboard-inset', '0px');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(readPosition);
  await expect(body).toHaveValue(draft);

  // Re-selecting keeps the draft, and a subsequent user scroll owns the page.
  await page.clock.install();
  await body.evaluate(el => el.focus({ preventScroll: true }));
  await setViewport(280, 24, 0);
  await expect(body).toBeFocused();
  await expect(root).toHaveAttribute('data-keyboard-open');
  await expect(body).toHaveValue(draft);
  await page.evaluate(() => document.dispatchEvent(new Event('touchmove')));
  await body.blur();
  await setViewport(24, 24, 0);
  await page.clock.runFor(200);
  await expect(root).toHaveCSS('--visual-viewport-top', '0px');
  await expect(root).not.toHaveAttribute('data-keyboard-open');
  await expect(body).toHaveValue(draft);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

for (const [width, height, keyboard] of [[390, 844, 336], [320, 568, 260], [844, 390, 0]]) {
  test('T07 T11 reachable active line, suggestion and submit at ' + width + 'x' + height, async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'The simulated phone projects supply touch input.');
    const topic = fixture(true);
    await page.setViewportSize({ width, height });
    await emulateSoftwareKeyboard(page, keyboard);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await readPage(page, topic);
    const form = page.locator('#reply');
    const editor = form.locator('.ProseMirror');
    await editor.fill('First measured line');
    await editor.press('Shift+Enter');
    await editor.pressSequentially('Second measured line');
    await expect(editor).toContainText('Second measured line');
    if (keyboard) await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
    async function measure() {
      return editor.evaluate(el => {
        let top = Math.max(0, visualViewport!.offsetTop);
        let bottom = top + visualViewport!.height;
        const rect = el.getBoundingClientRect();
        for (let n: HTMLElement | null = el; n; n = n.parentElement) {
          if (/auto|scroll|hidden|clip/.test(getComputedStyle(n).overflowY) || n === el) {
            const r = n.getBoundingClientRect();
            top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom);
          }
        }
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const textNodes: Text[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.textContent?.length) textNodes.push(node as Text);
        }
        function glyphHit(node: Text, offset: number) {
          const glyph = document.createRange();
          glyph.setStart(node, offset);
          glyph.setEnd(node, offset + 1);
          const box = glyph.getBoundingClientRect();
          const exposed = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return box.width > 0 && box.height > 0 && box.top >= top - 1 &&
            box.bottom <= bottom + 1 && !!exposed && el.contains(exposed);
        }
        const first = textNodes[0], last = textNodes[textNodes.length - 1];
        const firstGlyph = !!first && glyphHit(first, 0);
        const lastGlyph = !!last && glyphHit(last, last.length - 1);
        const sel = getSelection()!;
        const range = sel.getRangeAt(0).cloneRange();
        if (range.startOffset > 0 && range.startContainer.nodeType === Node.TEXT_NODE) range.setStart(range.startContainer, range.startOffset - 1);
        const domLine = range.getBoundingClientRect();
        // WebKit may place the caret at the contenteditable paragraph boundary.
        // Measure the editor's current selection in that case, without moving it.
        const pmLine = (el.closest('form') as any)._rbComposerAdapter.selectionCoords();
        const line = domLine.height > 0 ? domLine : { ...pmLine, width: 1, height: pmLine.bottom - pmLine.top };
        const hit = document.elementFromPoint(line.left + Math.max(1, line.width / 2), line.top + line.height / 2);
        const button = el.closest('form')!.querySelector('.composer-send')!;
        const buttonRect = button.getBoundingClientRect();
        const sendHit = document.elementFromPoint(buttonRect.left + buttonRect.width / 2, buttonRect.top + buttonRect.height / 2);
        return { firstGlyph, lastGlyph, editorHeight: rect.height, clipped: bottom - top, lineHeight: parseFloat(getComputedStyle(el).lineHeight),
          active: line.top >= top - 1 && line.bottom <= bottom + 1 && !!hit && el.contains(hit),
          send: buttonRect.bottom <= visualViewport!.offsetTop + visualViewport!.height + 1 && button.contains(sendHit),
          sendHeight: buttonRect.height, sendWidth: buttonRect.width, viewport: visualViewport!.height, offsetTop: visualViewport!.offsetTop, top, bottom,
          line: [line.left, line.top, line.bottom], domLineHeight: domLine.height, focusNode: sel.focusNode?.nodeName, hit: hit?.className, sendHit: sendHit?.className,
          boxes: ['.thread-dock', '[data-reply-stage]', '.reply-expand-disclosure', '#reply', '#reply .composer-format-slot',
            '#reply .composer-input-wrap', '#reply .composer-actions-bar', '#reply .composer-meta-row', '#reply [data-composer-after-box]'].map(selector => {
            const node = document.querySelector(selector)!; const r = node.getBoundingClientRect(), cs = getComputedStyle(node);
            return [selector, node.className, r.top, r.height, cs.position, cs.display, cs.overflowY];
          }) };
      });
    }
    const closed = await measure();
    record(info, 'geometry-' + width + '-closed', closed);
    expect(closed.clipped, JSON.stringify(closed)).toBeGreaterThanOrEqual(2 * closed.lineHeight);
    expect(closed.firstGlyph, JSON.stringify(closed)).toBe(true);
    expect(closed.lastGlyph, JSON.stringify(closed)).toBe(true);
    expect(closed.active).toBe(true);
    expect(closed.send).toBe(true);
    expect(Math.min(closed.sendWidth, closed.sendHeight)).toBeGreaterThanOrEqual(44);
    await editor.pressSequentially(' @ali');
    const option = form.locator('.composer-reference-menu [role=option][aria-selected=true]').first();
    await expect(option).toBeVisible();
    const withList = await measure();
    const optionHit = await option.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { height: r.height, hit: r.bottom <= visualViewport!.height + visualViewport!.offsetTop + 1 &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
    });
    record(info, 'geometry-' + width + '-suggestion', { withList, optionHit });
    expect(withList.active, JSON.stringify(withList)).toBe(true);
    expect(withList.send).toBe(true);
    expect(optionHit.hit).toBe(true);
    expect(optionHit.height).toBeGreaterThanOrEqual(44);
    await editor.press('Escape');
    await expect(option).toBeHidden();
  });
}

test('T02 a delayed Inbox replacement keeps unconfirmed work in the outgoing thread', async ({ page, isMobile }, info) => {
  test.skip(isMobile, 'The desktop Inbox exposes its queue and editor together.');
  fixture(false);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('rb-draft:') || key.startsWith('rb-draft-state:')) throw new Error('Device full');
      write.call(this, key, value);
    };
  });
  await page.route('**/api/drafts/**', async route => {
    if (route.request().method() === 'POST') await route.fulfill({ status: 503, json: { error: 'unavailable' } });
    else await route.continue();
  });
  await login(page);
  await page.goto('/inbox?scope=all');
  const choices = page.locator('[data-inbox-row] a.thread-title');
  const a = await choices.nth(0).getAttribute('data-inbox-preview-url');
  const b = await choices.nth(1).getAttribute('data-inbox-preview-url');
  const first = page.locator('[data-inbox-preview="' + a!.split('/').pop() + '"]');
  const second = page.locator('[data-inbox-preview="' + b!.split('/').pop() + '"]');
  await choices.nth(0).click();
  const body = first.locator('#reply textarea');
  await expect(body).toBeVisible();
  const key = await first.locator('#reply [name=idempotency_key]').inputValue();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const request = page.waitForRequest(r => new URL(r.url()).pathname === b);
  await page.route('**' + b, async route => { await held; await route.continue(); }, { times: 1 });
  await choices.nth(1).click();
  await request;
  const text = 'Keep unsaved in thread A ' + Date.now();
  await body.fill(text);
  await expect(first.locator('[data-composer-draft-message]')).toHaveText('Unsaved in this tab');
  release();
  await expect(page.locator('[data-inbox-feedback]')).toContainText('Unsaved in this tab');
  await expect(body).toHaveValue(text);
  await expect(first.locator('[name=idempotency_key]')).toHaveValue(key);
  await expect(second).toHaveCount(0);
  await submit(page, first.locator('button.composer-send'), 303);
  await page.goto('/t/' + a!.split('/').pop());
  await expect(page.locator('.post-body').filter({ hasText: text })).toHaveCount(1);
  await page.goto('/t/' + b!.split('/').pop());
  await expect(page.locator('.post-body').filter({ hasText: text })).toHaveCount(0);
  record(info, 'inbox-handoff', { first: a, second: b, action: 'reply saved once on original thread' });
});

test('T11 keyboard entry through publish at 200 percent and in forced colors', async ({ page, browserName, isMobile }, info) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Chromium desktop supports the CDP visual zoom check.');
  fixture(false);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce', colorScheme: 'dark' });
  await login(page);
  await page.goto('/c/general');
  await page.locator('[data-create-trigger]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'New topic', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await expect(title).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  await expect.poll(() => page.evaluate(() => visualViewport?.scale)).toBe(2);
  const media = await page.evaluate(() => ({
    colors: matchMedia('(forced-colors: active)').matches,
    motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    zoom: visualViewport?.scale,
  }));
  expect(media).toEqual({ colors: true, motion: true, zoom: 2 });
  async function tabTo(control: Locator) {
    for (let i = 0; i < 180; i++) {
      if (await control.evaluate(node => node === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error('Keyboard traversal did not reach ' + await control.getAttribute('name'));
  }
  await tabTo(title);
  await expect(title).toBeFocused();
  // The line that holds it shows where the keyboard is.
  expect(await title.evaluate(el => getComputedStyle(el.closest('.compose-title-field')!).outlineStyle)).not.toBe('none');
  const label = 'Keyboard topic ' + Date.now();
  await page.keyboard.type(label);
  const body = page.locator('#compose-topic-form textarea');
  await tabTo(body);
  await page.keyboard.type('Keyboard discussion at visual zoom.');
  const send = page.locator('#compose-topic-form .composer-send');
  await tabTo(send);
  const written = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/threads');
  await page.keyboard.press('Enter');
  expect((await written).status()).toBe(303);
  await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('.post-body').first()).toContainText('Keyboard discussion at visual zoom.');
  await cdp.detach();
  record(info, 'keyboard-visual-zoom', media);
});

test('T02 a masked quote and pending upload stay in the reply while an ordinary edit is open', async ({ page }, info) => {
  const topic = fixture(false);
  await login(page);
  await readPage(page, topic);
  const reply = page.locator('#reply');
  const original = 'Original masked passage ' + Date.now();
  await reply.locator('textarea').fill(original);
  await openPostingIdentity(reply);
  await reply.getByLabel('Anonymous', { exact: true }).check();
  const acceptedPage = await submit(page, reply.locator('.composer-send'), 303);
  await expect(reply.locator('textarea')).toHaveValue('');
  await readPage(page, acceptedPage);
  const postId = new URL(acceptedPage, page.url()).hash.match(/\d+/)![0];
  const own = page.locator('article.post#p' + postId);
  const edit = await openEdit(own, true);
  await edit.locator('textarea').fill('Unpublished correction in this tab');
  const quote = own.getByRole('button', { name: 'Quote in your reply' });
  // The pill of your own post holds Edit, so Quote is a row of its post menu
  // at every width (thread-view audit U2).
  await own.locator('[data-post-menu] > summary').click();
  await quote.click();
  await expect(reply).toBeVisible();
  const source = reply.locator('textarea');
  await expect(source).toHaveValue(/Quoted from/);
  const markdown = await source.inputValue();
  expect(markdown).toContain(original);
  expect(markdown).toMatch(/anonymous/i);
  expect(markdown).toContain('](/posts/' + postId + ')');
  await expect(edit.locator('textarea')).toHaveValue('Unpublished correction in this tab');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await edit.getByRole('button', { name: 'Discard changes' }).click();
  await openPostingIdentity(reply);
  await reply.getByLabel('Anonymous', { exact: true }).check();
  const key = await reply.locator('[name=idempotency_key]').inputValue();
  const action = await reply.getAttribute('action');
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/upload', async route => {
    await wait;
    await route.fulfill({ status: 422, json: { ok: false, error: 'Choose another image.' } });
  });
  const started = page.waitForRequest(r => new URL(r.url()).pathname === '/upload');
  await reply.locator('[data-composer-upload-input]').setInputFiles({
    name: 'queued.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC', 'base64'),
  });
  await started;
  const waiting = await source.inputValue();
  await expect(reply.locator('.composer-send')).toBeDisabled();
  const toggle = page.locator('[data-reply-expand-disclosure] > summary');
  await toggle.click();
  await expect(page.getByRole('heading', { name: 'Write a reply' })).toBeVisible();
  await expect(reply.locator('.composer-send')).toBeDisabled();
  await expect(source).toHaveValue(waiting);
  await toggle.click();
  await expect(reply.locator('[name=idempotency_key]')).toHaveValue(key);
  await expect(reply).toHaveAttribute('action', action!);
  await expect(reply.getByLabel('Anonymous', { exact: true })).toBeChecked();
  release();
  await reply.getByRole('button', { name: 'Remove queued.png' }).click();
  await expect(source).toHaveValue(markdown);
  const result = await submit(page, reply.locator('.composer-send'), 303);
  await readPage(page, result);
  const posted = page.locator('article.post .post-body').filter({ has: page.locator('blockquote') }).filter({ hasText: original });
  await expect(posted).toHaveCount(1);
  await expect(posted.locator('a[href="/posts/' + postId + '"]')).toHaveCount(1);
  await readPage(page, acceptedPage);
  await expect(own.locator('.post-body')).toHaveText(original);
  record(info, 'pending-quote', { action, quoted: original, persistedOnce: true });
});

test('T04 T05 copying and resuming a correction publish only on explicit Save changes', async ({ page, context, isMobile, browserName }, info) => {
  test.skip(isMobile || browserName !== 'chromium', 'Desktop Chromium grants actual clipboard read-back for this case.');
  const thread = fixture(false);
  await login(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await page.goto(thread);
  const reply = page.locator('#reply');
  await reply.locator('textarea').fill('Correction review subject ' + Date.now());
  const posted = await submit(page, reply.locator('.composer-send'), 303);
  await readPage(page, posted);
  const article = new URL(posted, page.url()).hash;
  const other = await context.newPage();
  await other.goto(posted);
  const left = await openEdit(page.locator(article), true);
  const right = await openEdit(other.locator(article), true);
  await left.locator('textarea').fill('Published from the first tab');
  await right.locator('textarea').fill('My correction from the second tab');
  await submit(page, left.getByRole('button', { name: 'Save changes', exact: true }), 303);
  await submit(other, right.getByRole('button', { name: 'Save changes', exact: true }), 409);
  const review = other.locator('[data-edit-conflict]');
  const conflictHeading = review.getByRole('heading', { name: 'This post changed while you were editing' });
  await expect(conflictHeading).toBeFocused();
  await expect(conflictHeading).toBeInViewport();
  await expect(review.locator('[data-edit-conflict-current]')).toContainText('Published from the first tab');
  const copy = review.getByRole('button', { name: 'Copy my correction' });
  await copy.click();
  await expect.poll(() => other.evaluate(() => navigator.clipboard.readText())).toBe('My correction from the second tab');
  await review.locator('[data-edit-reconcile] > summary').click();
  await expect(right.locator('textarea')).toHaveValue('My correction from the second tab');
  await readPage(page, posted);
  await expect(page.locator(article + ' .post-body')).toHaveText('Published from the first tab');
  const updated = await submit(other, right.getByRole('button', { name: 'Save changes', exact: true }), 303);
  await readPage(page, updated);
  await expect(page.locator(article + ' .post-body')).toHaveText('My correction from the second tab');
  record(info, 'copy-and-review', { copiedExactly: true, statuses: [303, 409, 303] });
  await other.close();
});

function outcomeFixture(code: string, ...values: string[]): string {
  return execFileSync('php', ['-r', String.raw`
    require 'vendor/autoload.php';
    \App\Core\Env::load('.env');
    $config = \App\Core\Config::fromFile('config/config.php');
    $db = new \App\Core\Database($config->get('db'));
  ` + code, ...values], { cwd: root, env: process.env }).toString().trim();
}

test('T08 previews only the open reply or correction', async ({ page }, info) => {
  const topic = fixture(false);
  await login(page);
  await page.addInitScript(() => localStorage.setItem('rb-composer:preview', 'open'));
  const previewBodies: string[] = [];
  await page.route('**/composer/preview', async route => {
    previewBodies.push(route.request().postData() ?? '');
    await route.continue();
  });
  await readPage(page, topic);
  const owner = page.locator('article.post:has([data-post-edit-disclosure])').first();
  await expect(owner.locator('[data-post-edit-disclosure]')).not.toHaveAttribute('open');
  const reply = page.locator('#reply');
  const marker = 'A live reply preview with closed corrections';
  await reply.locator('textarea').fill(marker);
  await expect(reply.locator('.composer-preview')).toHaveText(marker);
  const closedCount = previewBodies.length;
  record(info, 'closed-correction-preview', { closedCount, replyPreviewed: true });
  expect(previewBodies).toHaveLength(1);
  const correction = await openEdit(owner, true);
  const published = await correction.locator('textarea').inputValue();
  await expect(correction.locator('.composer-preview')).not.toBeEmpty();
  expect(previewBodies).toHaveLength(2);
  expect(previewBodies[1]).toContain(published.split(/\r?\n/)[0]);
});

test('T10 real rate refusal and expired session retain the unsent reply', async ({ page, context }, info) => {
  const topic = fixture(false);
  await login(page);
  await readPage(page, topic);
  const form = page.locator('#reply');
  const proposed = 'Unsent during account recovery ' + Date.now();
  await form.locator('textarea').fill(proposed);
  await expect(form.locator('[data-composer-draft-message]')).toHaveText('Saved to your account', { timeout: 15000 });
  const action = await form.getAttribute('action');
  const key = 'rb-draft:bob:' + action;
  const setLimit = (blocked: boolean) => outcomeFixture(String.raw`
    $uid = (int) $db->fetchValue('SELECT id FROM users WHERE username = ?', ['bob']);
    $limiter = new \App\Security\FileRateLimiter($config->get('paths.ratelimit'));
    $key = 'rl:post:u' . $uid;
    $limiter->clear($key);
    if ($argv[1] === 'block') {
      [$max, $decay] = $config->get('rate_limits')['post'];
      for ($i = 0; $i < $max; $i++) $limiter->hit($key, $decay);
    }
  `, blocked ? 'block' : 'clear');
  const published = () => Number(outcomeFixture("echo $db->fetchValue('SELECT COUNT(*) FROM posts WHERE body = ?', [$argv[1]]);", proposed));
  setLimit(true);
  try {
    await submit(page, form.locator('.composer-send'), 429);
    await expect(page.getByRole('main')).toContainText('too quickly');
    expect(published()).toBe(0);
    await expect(page.locator('[data-composer-completion]')).toHaveCount(0);
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe(proposed);
  } finally {
    setLimit(false);
  }
  await readPage(page, topic);
  await expect(form.locator('textarea')).toHaveValue(proposed);
  await context.clearCookies({ name: 'rb_session' });
  await submit(page, form.locator('.composer-send'), 403);
  await expect(page.getByRole('main')).toContainText('That form has expired');
  expect(published()).toBe(0);
  await expect(page.locator('[data-composer-completion]')).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe(proposed);
  await login(page);
  await readPage(page, topic);
  await expect(form.locator('textarea')).toHaveValue(proposed);
  record(info, 'unsent-outcomes', { status: [429, 403], posts: published(), recovered: true });
});

test('T10 a held reply is acknowledged and stays out of the public thread', async ({ page, browser, baseURL }, info) => {
  const topic = fixture(false);
  const original = outcomeFixture("echo $db->fetchValue('SELECT require_approval FROM boards WHERE slug = ?', ['general']);");
  const approval = (value: string) => outcomeFixture("$db->run('UPDATE boards SET require_approval = ? WHERE slug = ?', [(int) $argv[1], 'general']);", value);
  const guest = await browser.newContext({ baseURL });
  const proposed = 'Awaiting review ' + Date.now();
  try {
    approval('1');
    await login(page);
    await readPage(page, topic);
    const form = page.locator('#reply');
    await form.locator('textarea').fill(proposed);
    const key = await form.locator('[name=idempotency_key]').inputValue();
    const landed = await submit(page, form.locator('.composer-send'), 303);
    await expect(page.getByRole('main')).toContainText('Your reply was submitted and is awaiting moderator approval.');
    const rows = JSON.parse(outcomeFixture("echo json_encode($db->fetchAll('SELECT id, is_pending FROM posts WHERE body = ?', [$argv[1]]));", proposed));
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].is_pending)).toBe(1);
    const reader = await guest.newPage();
    await readPage(reader, new URL(landed, page.url()).href);
    await expect(reader.locator('article#p' + rows[0].id)).toHaveCount(0);
    const receipt = JSON.parse(outcomeFixture(String.raw`
      $uid = (int) $db->fetchValue('SELECT id FROM users WHERE username = ?', ['bob']);
      $repo = new \App\Repository\IdempotencyRepository($db);
      echo json_encode($repo->findClaim($uid, hash('sha256', $argv[1])));
    `, key));
    expect(receipt.request_fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(receipt.result_id)).toBe(Number(rows[0].id));
    record(info, 'held-outcome', { response: 303, stored: rows.length, pending: true, guestVisible: false });
  } finally {
    approval(original);
    await guest.close();
  }
});

test('T05 a post starting with a newline stays clean on load and keeps its newline on save', async ({ page }, info) => {
  fixture(false);
  const leadingBody = '\nLeading newline published post ' + Date.now();
  await login(page);
  await page.goto('/compose?board=general');
  const form = page.locator('#compose-topic-form');
  await form.getByLabel('Title', { exact: true }).fill('Leading newline topic ' + Date.now());
  await form.locator('textarea[name=body]').fill(leadingBody);
  const landed = await submit(page, form.getByRole('button', { name: 'Create topic', exact: true }), 303);
  await readPage(page, new URL(landed!, page.url()).href);

  // Navigating away must not fire a false beforeunload dirty prompt.
  const beforeUnloadFired = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(beforeUnloadFired).toBe(false);

  // Opening Edit preserves the leading newline and lets the author cancel cleanly without a dirty prompt.
  const post = page.locator('article[data-post]').first();
  const details = await openEdit(post, true);
  const editForm = details.locator('form[data-edit-published-body]');
  await expect(editForm.locator('textarea[name=body]')).toHaveValue(leadingBody);
  await editForm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(details.locator('[data-edit-dirty-confirm]')).toBeHidden();
  await expect(details).toHaveJSProperty('open', false);

  // Re-opening and saving preserves the leading newline on the server too.
  const reopened = await openEdit(post, true);
  await submit(page, reopened.getByRole('button', { name: 'Save changes', exact: true }), 303);
  const stored = JSON.parse(outcomeFixture(String.raw`
    $tid = (int) preg_replace('/^\/t\/(\d+).*$/', '$1', $argv[1]);
    echo json_encode($db->fetchValue('SELECT body FROM posts WHERE thread_id = ? AND is_op = 1', [$tid]));
  `, new URL(landed!, page.url()).pathname));
  expect(stored.replace(/\r\n/g, '\n')).toBe(leadingBody);
  record(info, 'leading-newline-clean', { beforeUnloadFired, preserved: true });
});

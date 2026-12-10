// Captures the Format and Insert menus in each writing layout after main's
// responsive composer (2cdc48d7dc9cdcec, live) was merged into this branch.
//
// Usage (from the repo root, with the seeded e2e server on localhost:8011 and
// DB_DATABASE naming its database, as for the browser specs):
//   PHASE=main   node docs/evidence/composer-menu-polish-2026-12-10/capture-merge.cjs
//   PHASE=merged node docs/evidence/composer-menu-polish-2026-12-10/capture-merge.cjs
// Run `bash tests/browser/prepare.sh` before each phase. Set CHROMIUM to a
// Chromium binary when Playwright's own build is not installed.
//
// "main" draws the live release: the manifest retains its files, so requests
// for this build's stylesheets and composer bundle are answered with that
// release's copies. "merged" draws this build. The rich cases turn the rich
// editor on, as the journey specs' fixture does, and turn it off again.
//
// Headless Chromium has no software keyboard. As in the regression tests, a
// test double reports a shorter visualViewport while a text field has focus.
const { chromium } = require('../../../tests/browser/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PHASE = process.env.PHASE || 'merged';
const OUT = __dirname;
const ROOT = path.resolve(__dirname, '../../..');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:8011';
const TOPIC = 'Share your favourite keyboard shortcuts';
const LIVE = '2cdc48d7dc9cdcec';

const PHONE = { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SMALL = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const CASES = [
  { name: 'phone-keyboard-dark', device: PHONE, scheme: 'dark', keyboard: 336, where: 'reply', menus: ['Format', 'Insert'] },
  { name: 'phone-writing-view-dark', device: PHONE, scheme: 'dark', where: 'expanded', menus: ['Format'] },
  { name: 'phone-new-topic-dark', device: PHONE, scheme: 'dark', where: 'topic', menus: ['Format'] },
  { name: 'desktop-reply-light', device: DESKTOP, scheme: 'light', where: 'reply', menus: ['Format'] },
  { name: 'desktop-new-topic-light', device: DESKTOP, scheme: 'light', where: 'topic', menus: ['Format', 'Insert'] },
  // Bold and Bullet list apply to the selection, which keeps the semibold of a
  // format applied at the caret in view.
  { name: 'phone-pressed-dark', device: PHONE, scheme: 'dark', where: 'reply', pressed: true, menus: ['Format'] },
  // At 360px and narrower main moves Source and Discard into the Format menu.
  // The menu scrolls there; the capture shows its end.
  { name: 'small-rich-dark', device: SMALL, scheme: 'dark', where: 'reply', rich: true, draft: true, end: true, menus: ['Format'] },
  // A phone post edit in the writing view moves Source in as well.
  { name: 'phone-edit-rich-dark', device: PHONE, scheme: 'dark', where: 'edit', rich: true, menus: ['Format'] },
];

function keyboard({ height }) {
  const layoutHeight = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height').get;
  let raised = false;
  Object.defineProperty(VisualViewport.prototype, 'height', {
    configurable: true,
    get() { const full = layoutHeight.call(this); return raised ? Math.max(0, full - height) : full; },
  });
  const takesText = (node) => !!node && (node.matches('textarea, input:not([type="button"], [type="checkbox"], [type="radio"], [type="submit"], [type="hidden"])') || node.isContentEditable);
  const sync = () => {
    const next = takesText(document.activeElement);
    if (next === raised) return;
    raised = next;
    window.visualViewport.dispatchEvent(new Event('resize'));
  };
  document.addEventListener('focusin', () => window.setTimeout(sync, 0), true);
  document.addEventListener('focusout', () => window.setTimeout(sync, 0), true);
}

// The rich editor flag, set as composer-phase3-journeys.spec.ts sets it, and
// Bob's server drafts cleared.
function richEditor(on) {
  execFileSync('php', ['-r', String.raw`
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
  `, on ? 'rich' : 'source'], { cwd: ROOT, env: process.env });
}

// Requests for this build's changed files answered with the live release's copies.
function liveFiles() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/assets.json'), 'utf8'));
  const release = manifest.releases.find((r) => r.version === LIVE);
  if (!release) throw new Error(`release ${LIVE} is not retained in config/assets.json`);
  const swap = new Map();
  for (const [pattern, url] of [[/\/app-style-[^/]+\.css$/, 'app.css'], [/\/forum-theme-style-[^/]+\.css$/, 'forum-theme.css'], [/\/composer-[^/]+\.js$/, 'composer.js']]) {
    const file = release.files.find((f) => pattern.test(f));
    if (file !== manifest.urls[url]) swap.set(manifest.urls[url], file);
  }
  return swap;
}

async function measure(page, formSelector, menu) {
  return page.evaluate(({ formSelector, menu }) => {
    const form = document.querySelector(formSelector);
    const toggle = Array.from(form.querySelectorAll('.composer-tool-toggle')).find((b) => b.textContent.trim() === menu);
    const panel = document.getElementById(toggle.getAttribute('aria-controls'));
    const box = (node) => { const r = node.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    const rows = Array.from(panel.children).filter((node) => node.getClientRects().length).map((node) => {
      const button = node.matches('button') ? node : node.querySelector('button');
      const label = button && (button.querySelector('.composer-tool-label') || button);
      const range = document.createRange();
      if (label) range.selectNodeContents(label);
      const lines = label ? Array.from(range.getClientRects()).filter((r) => r.width > 0) : [];
      return {
        label: (button || node).textContent.trim().replace(/\s+/g, ' '),
        box: box(node),
        icon: !!(button && button.querySelector('svg.icon')),
        labelLeft: lines.length ? Math.round(lines[0].left) : null,
        lines: new Set(lines.map((r) => Math.round(r.top))).size,
        fontSize: button ? getComputedStyle(button).fontSize : null,
        fontWeight: button ? getComputedStyle(button).fontWeight : null,
        rule: button ? getComputedStyle(button).borderTopWidth : null,
        pressed: !!button && button.getAttribute('aria-pressed') === 'true',
      };
    });
    const menuBox = panel.getBoundingClientRect(), opener = toggle.getBoundingClientRect();
    return {
      layout: form.dataset.writingLayout,
      menu: box(panel),
      toggle: box(toggle),
      opens: menuBox.top >= opener.bottom - 1 ? 'below' : 'above',
      scrolls: panel.scrollHeight > panel.clientHeight + 1,
      scrollHeight: panel.scrollHeight,
      visible: [Math.round(window.visualViewport.offsetTop), Math.round(window.visualViewport.height)],
      rows,
    };
  }, { formSelector, menu });
}

async function login(page, who) {
  await page.goto(BASE + '/login');
  await page.getByLabel('Email', { exact: true }).fill(who + '@retro.test');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL((u) => u.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function openThread(page) {
  await page.goto(BASE + '/c/general');
  const href = await page.locator('.board-view').getByRole('link', { name: TOPIC, exact: true }).getAttribute('href');
  await page.goto(BASE + new URL(href, BASE).pathname);
  await page.locator('#reply textarea[name=body]').waitFor({ state: 'attached' });
}

async function main() {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const swap = PHASE === 'main' ? liveFiles() : null;
  const results = {};
  let rich = false;
  try {
    for (const c of CASES) {
      if (!!c.rich !== rich) { richEditor(!!c.rich); rich = !!c.rich; }
      const context = await browser.newContext({ ...c.device, colorScheme: c.scheme });
      const page = await context.newPage();
      const touch = !!c.device.hasTouch;
      const press = (locator) => (touch ? locator.tap() : locator.click());
      page.on('pageerror', (e) => { throw e; });
      if (swap) {
        await page.route((url) => swap.has(url.pathname), async (route) => {
          const file = swap.get(new URL(route.request().url()).pathname);
          await route.fulfill({ body: fs.readFileSync(path.join(ROOT, 'public', file)), contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript' });
        });
      }
      if (c.keyboard) await page.addInitScript(keyboard, { height: c.keyboard });
      await login(page, c.where === 'edit' ? 'alice' : 'bob');
      let formSelector = '#reply';
      if (c.where === 'topic') {
        await page.goto(BASE + '/c/general');
        await press(page.locator('[data-board-new-topic]:visible, [data-board-new-topic-fab]:visible').first());
        formSelector = '#compose-topic-form';
        await page.locator(formSelector).waitFor();
      } else if (c.where === 'edit') {
        // Alice owns the opening post; its menu holds Edit, and Expand opens the writing view.
        await openThread(page);
        const own = page.locator('.post-op').first();
        await press(own.locator('[data-post-menu] > summary'));
        await press(own.locator('[data-post-disclosure-open^="post-edit-"]'));
        const id = await page.locator('form[data-edit-post-id]').first().getAttribute('data-edit-post-id');
        formSelector = `form[data-edit-post-id="${id}"]`;
        await press(page.locator(formSelector + ' .writing-edit-view > summary'));
        await page.locator(formSelector + '[data-writing-layout="page"]').waitFor();
      } else {
        await openThread(page);
        // Expand appears once the reply dock opens for writing.
        if (c.where === 'expanded') {
          await press(page.locator('#reply textarea.composer-input'));
          await press(page.locator('[data-reply-expand-disclosure] > summary'));
          await page.locator('#reply[data-writing-layout="page"]').waitFor();
        }
      }
      await page.evaluate(() => document.fonts.ready);
      const form = page.locator(formSelector);
      const editor = form.locator(rich ? '.wysiwyg-composer .ProseMirror' : 'textarea.composer-input');
      await editor.scrollIntoViewIfNeeded();
      await press(editor);
      if (c.draft) {
        await page.keyboard.type('A quick note before the meeting.');
        await form.locator('[data-composer-draft-message]').filter({ hasText: /Saved/ }).waitFor();
      }
      if (c.pressed) {
        await editor.evaluate((node) => {
          node.focus();
          node.value = '- Some **bold** words';
          node.dispatchEvent(new Event('input', { bubbles: true }));
          node.setSelectionRange(9, 13);
        });
      }
      await page.waitForTimeout(400);
      for (const menu of c.menus) {
        const toggle = form.getByRole('button', { name: menu, exact: true });
        await press(toggle);
        await page.waitForTimeout(400);
        if (c.end) await form.getByRole('group', { name: menu, exact: true }).evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
        results[`${c.name} ${menu}`] = await measure(page, formSelector, menu);
        // The emulated pointer stays where an earlier tap left it, which can be
        // over a row of the open menu and draw that row's hover state.
        await page.mouse.move(1, 1);
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(OUT, `merge-${PHASE}-${c.name}-${menu.toLowerCase()}.png`) });
        await press(toggle);
        await page.waitForTimeout(200);
      }
      await context.close();
    }
  } finally {
    if (rich) richEditor(false);
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, `capture-merge-${PHASE}.json`), JSON.stringify(results, null, 1) + '\n');
}

main().catch((e) => { console.error(e); process.exit(1); });

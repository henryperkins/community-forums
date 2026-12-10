// Captures the reply composer's Format and Insert menus for this evidence folder.
//
// Usage (from the repo root, with the seeded e2e server on localhost:8011):
//   PHASE=before node docs/evidence/composer-menu-polish-2026-12-10/capture.cjs
//   PHASE=after  node docs/evidence/composer-menu-polish-2026-12-10/capture.cjs
// Run `bash tests/browser/prepare.sh` before each phase. Set CHROMIUM to a
// Chromium binary when Playwright's own build is not installed.
//
// "before" draws the live release, 2df53fb1a8c81d16: the manifest retains its
// files, so requests for this build's app-style and composer bundles are
// answered with that release's copies. "after" draws this build.
//
// Headless Chromium has no software keyboard. As in the regression tests, a
// test double reports a shorter visualViewport while a text field has focus.
// Captures are cropped to the menu and the composer, inside the visible area.
const { chromium } = require('../../../tests/browser/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

const PHASE = process.env.PHASE || 'after';
const OUT = __dirname;
const ROOT = path.resolve(__dirname, '../../..');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:8011';
const TITLE = 'Share your favourite keyboard shortcuts';
const LIVE = '2df53fb1a8c81d16';

const PHONE = { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const CASES = [
  { name: 'phone-dark', device: PHONE, scheme: 'dark', menus: ['format', 'insert'] },
  { name: 'phone-light', device: PHONE, scheme: 'light', menus: ['format'] },
  { name: 'phone-keyboard-dark', device: PHONE, scheme: 'dark', keyboard: 336, menus: ['format', 'insert'] },
  { name: 'desktop-light', device: DESKTOP, scheme: 'light', menus: ['format', 'insert'] },
  { name: 'desktop-dark', device: DESKTOP, scheme: 'dark', menus: ['insert'], only: 'after' },
  { name: 'phone-large-icons-dark', device: PHONE, scheme: 'dark', large: true, menus: ['insert'], only: 'after' },
  { name: 'landscape-light', device: { ...PHONE, viewport: { width: 844, height: 390 } }, scheme: 'light', menus: ['format'], only: 'after' },
  // Bold and Bullet list apply to the selection; the formatting row is pinned.
  // Last, because the typed text is kept as Bob's draft.
  { name: 'phone-pressed-dark', device: PHONE, scheme: 'dark', pressed: true, menus: ['format'], only: 'after' },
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

// Requests for this build's bundles answered with the live release's copies.
function liveBundles() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/assets.json'), 'utf8'));
  const release = manifest.releases.find((r) => r.version === LIVE);
  if (!release) throw new Error(`release ${LIVE} is not retained in config/assets.json`);
  const pick = (pattern) => release.files.find((file) => pattern.test(file));
  return new Map([
    [manifest.urls['app.css'], pick(/\/app-style-[^/]+\.css$/)],
    [manifest.urls['composer.js'], pick(/\/composer-[^/]+\.js$/)],
  ]);
}

async function measure(page, menu) {
  return page.evaluate((menu) => {
    const form = document.querySelector('#reply');
    const toggle = Array.from(form.querySelectorAll('.composer-tool-toggle')).find((b) => b.textContent.trim().toLowerCase() === menu);
    const panel = document.getElementById(toggle.getAttribute('aria-controls'));
    const box = (node) => { const r = node.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    const items = Array.from(panel.querySelectorAll('button:not([hidden])')).map((button) => {
      const style = getComputedStyle(button);
      const label = button.querySelector('.composer-tool-label') || button;
      // Rendered lines of the label: one client rect per line of its text.
      const range = document.createRange();
      range.selectNodeContents(label);
      const tops = new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      return {
        label: label.textContent.trim(),
        box: box(button),
        icon: !!button.querySelector('svg.icon'),
        textAlign: style.textAlign,
        lines: tops.size,
        pressed: button.getAttribute('aria-pressed') === 'true',
      };
    });
    return {
      menu: box(panel),
      toggle: box(toggle),
      scrolls: panel.scrollHeight > panel.clientHeight + 1,
      scrollHeight: panel.scrollHeight,
      clientHeight: panel.clientHeight,
      visibleHeight: Math.round(window.visualViewport.height),
      compactWritingView: document.documentElement.hasAttribute('data-compact-writing'),
      items,
    };
  }, menu);
}

async function login(page) {
  await page.goto(BASE + '/login');
  await page.getByRole('textbox', { name: /email/i }).fill('bob@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL((u) => u.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function openThread(page) {
  await page.goto(BASE + '/c/general');
  const href = await page.locator('.board-view').getByRole('link', { name: TITLE, exact: true }).getAttribute('href');
  await page.goto(BASE + new URL(href, BASE).pathname);
  await page.locator('#reply textarea[name=body]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}

async function main() {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const live = PHASE === 'before' ? liveBundles() : null;
  const results = {};
  for (const c of CASES) {
    if (c.only && c.only !== PHASE) continue;
    const context = await browser.newContext({ ...c.device, colorScheme: c.scheme });
    const page = await context.newPage();
    const touch = !!c.device.hasTouch;
    page.on('pageerror', (e) => { throw e; });
    if (live) {
      await page.route((url) => live.has(url.pathname), async (route) => {
        const file = live.get(new URL(route.request().url()).pathname);
        await route.fulfill({ body: fs.readFileSync(path.join(ROOT, 'public', file)), contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript' });
      });
    }
    if (c.keyboard) await page.addInitScript(keyboard, { height: c.keyboard });
    await login(page);
    await openThread(page);
    const form = page.locator('#reply');
    const ta = form.locator('textarea[name=body]');
    if (c.large) await page.evaluate(() => { document.documentElement.dataset.iconSize = 'large'; });
    if (touch) await ta.tap(); else await ta.click();
    await page.waitForTimeout(400);
    const press = (locator) => (touch ? locator.tap() : locator.click());
    if (c.pressed) {
      await press(form.getByRole('button', { name: 'Format', exact: true }));
      await press(form.getByRole('button', { name: 'Show formatting row' }));
      await ta.evaluate((node) => {
        node.focus();
        node.value = '- Some **bold** words';
        node.dispatchEvent(new Event('input', { bubbles: true }));
        node.setSelectionRange(9, 13);
      });
    }
    for (const menu of c.menus) {
      const toggle = form.getByRole('button', { name: menu[0].toUpperCase() + menu.slice(1), exact: true });
      await press(toggle);
      await page.waitForTimeout(400);
      const metrics = await measure(page, menu);
      results[`${c.name} ${menu}`] = metrics;
      const formBox = await form.locator('.composer-box').boundingBox();
      const vp = c.device.viewport;
      const top = Math.max(0, Math.min(metrics.menu[1], formBox.y) - 16);
      const bottom = Math.min(metrics.visibleHeight, vp.height, Math.max(metrics.menu[1] + metrics.menu[3], formBox.y + formBox.height) + 16);
      const left = touch ? 0 : Math.max(0, Math.min(metrics.menu[0], formBox.x) - 16);
      const right = touch ? vp.width : Math.min(vp.width, Math.max(metrics.menu[0] + metrics.menu[2], formBox.x + formBox.width) + 16);
      await page.screenshot({ path: path.join(OUT, `${PHASE}-${c.name}-${menu}.png`), clip: { x: left, y: top, width: right - left, height: bottom - top } });
      await press(toggle);
      await page.waitForTimeout(200);
    }
    await context.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, `capture-${PHASE}.json`), JSON.stringify(results, null, 1) + '\n');
}

main().catch((e) => { console.error(e); process.exit(1); });

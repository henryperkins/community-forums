// Captures the phone reply Format/Insert menus for this evidence folder.
//
// Usage (from the repo root, with the seeded e2e server on localhost:8011):
//   PHASE=before node docs/evidence/phone-reply-menus-2026-12-10/capture.cjs
//   PHASE=after  node docs/evidence/phone-reply-menus-2026-12-10/capture.cjs
// Set CHROMIUM to a Chromium binary when Playwright's own build is not installed.
//
// Headless Chromium has no software keyboard. As in the regression test, a test
// double reports a shorter visualViewport while a text field has focus, and here
// lowers it 250 ms after focus leaves, as a phone keyboard animates away.
// Keyboard captures are cropped to the visible area above that keyboard.
const { chromium } = require('../../../tests/browser/node_modules/playwright-core');
const path = require('path');

const PHASE = process.env.PHASE || 'after';
const OUT = __dirname;
const BASE = process.env.E2E_BASE_URL || 'http://localhost:8011';
const TITLE = 'Share your favourite keyboard shortcuts';

function keyboard({ height, lowerDelay }) {
  const layoutHeight = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height').get;
  let raised = false; let timer = 0;
  Object.defineProperty(VisualViewport.prototype, 'height', {
    configurable: true,
    get() { const full = layoutHeight.call(this); return raised ? Math.max(0, full - height) : full; },
  });
  const takesText = (node) => !!node && (node.matches('textarea, input:not([type="button"], [type="checkbox"], [type="radio"], [type="submit"], [type="hidden"])') || node.isContentEditable);
  const sync = () => {
    const next = takesText(document.activeElement);
    clearTimeout(timer);
    if (next === raised) return;
    if (next) { raised = true; window.visualViewport.dispatchEvent(new Event('resize')); return; }
    timer = setTimeout(() => { raised = false; window.visualViewport.dispatchEvent(new Event('resize')); }, lowerDelay);
  };
  document.addEventListener('focusin', () => window.setTimeout(sync, 0), true);
  document.addEventListener('focusout', () => window.setTimeout(sync, 0), true);
}

async function placement(page, name) {
  return page.evaluate((name) => {
    const form = document.querySelector('#reply');
    const toggle = Array.from(form.querySelectorAll('.composer-tool-toggle')).find(b => b.textContent.trim() === name);
    const panel = document.getElementById(toggle.getAttribute('aria-controls'));
    const round = (r) => [Math.round(r.top), Math.round(r.bottom)];
    const hit = (node) => { const r = node.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && node.contains(h); };
    return {
      keyboardOpen: document.documentElement.hasAttribute('data-keyboard-open'),
      visibleHeight: Math.round(visualViewport.height),
      menu: round(panel.getBoundingClientRect()), toggle: round(toggle.getBoundingClientRect()),
      togglesTappable: Array.from(form.querySelectorAll('.composer-tool-toggle')).every(hit),
      replyTappable: hit(form.querySelector('.composer-send')),
      focus: document.activeElement === form.querySelector('textarea.composer-input') ? 'editor' : document.activeElement.className || document.activeElement.tagName,
    };
  }, name);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const results = {};
  for (const [width, height, keyboardHeight] of [[844, 390, 0], [390, 844, 336], [320, 568, 260]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    if (keyboardHeight) await page.addInitScript(keyboard, { height: keyboardHeight, lowerDelay: 250 });
    await page.goto(BASE + '/login');
    await page.getByRole('textbox', { name: /email/i }).fill('bob@retro.test');
    await page.locator('[name=password]').fill('password123');
    await page.locator('.auth-form button[type=submit]').click();
    await page.waitForURL(u => u.pathname !== '/login');
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    if (await skip.isVisible()) await skip.click();
    await page.goto(BASE + '/c/general');
    const href = await page.locator('.board-view').getByRole('link', { name: TITLE, exact: true }).getAttribute('href');
    await page.goto(BASE + new URL(href, BASE).pathname);
    const form = page.locator('#reply');
    await form.locator('textarea[name=body]').tap();
    await page.waitForTimeout(500);
    const tag = `${width}x${height}${keyboardHeight ? '-keyboard' : ''}`;
    const shot = async (file) => {
      const visible = await page.evaluate(() => Math.round(visualViewport.height));
      await page.screenshot({ path: path.join(OUT, file), clip: { x: 0, y: 0, width, height: visible } });
    };
    await form.getByRole('button', { name: 'Format', exact: true }).tap();
    await page.waitForTimeout(40);
    results[tag + ' Format +40ms'] = await placement(page, 'Format');
    if (keyboardHeight && PHASE === 'before') await shot(`${PHASE}-${tag}-format-tapped.png`);
    await page.waitForTimeout(600);
    results[tag + ' Format settled'] = await placement(page, 'Format');
    await shot(`${PHASE}-${tag}-format.png`);
    await context.close();
  }
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error(e); process.exit(1); });

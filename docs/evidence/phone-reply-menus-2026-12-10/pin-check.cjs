// Pins and then unpins the formatting row from Format while the keyboard test
// double is up, and reports whether the keyboard and the editor's focus survive.
//
// Usage (from the repo root, with the seeded e2e server on localhost:8011):
//   node docs/evidence/phone-reply-menus-2026-12-10/pin-check.cjs
// Set CHROMIUM to a Chromium binary when Playwright's own build is not installed.
const { chromium } = require('../../../tests/browser/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');

const BASE = process.env.E2E_BASE_URL || 'http://localhost:8011';
const TITLE = 'Share your favourite keyboard shortcuts';
// The same keyboard test double as capture.cjs.
const source = fs.readFileSync(path.join(__dirname, 'capture.cjs'), 'utf8');
const keyboard = eval('(' + source.match(/function keyboard\([\s\S]*?\n}\n/)[0] + ')');

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript(keyboard, { height: 336, lowerDelay: 250 });
  await page.goto(BASE + '/login');
  await page.getByRole('textbox', { name: /email/i }).fill('bob@retro.test');
  await page.locator('[name=password]').fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL(u => u.pathname !== '/login');
  await page.evaluate(() => localStorage.removeItem('rb-composer:format-row'));
  await page.goto(BASE + '/c/general');
  const href = await page.locator('.board-view').getByRole('link', { name: TITLE, exact: true }).getAttribute('href');
  await page.goto(BASE + new URL(href, BASE).pathname);
  const form = page.locator('#reply');
  await form.locator('textarea[name=body]').tap();
  await page.waitForTimeout(500);
  const state = () => page.evaluate(() => {
    const reply = document.querySelector('#reply');
    const format = reply.querySelector('.composer-tool-toggle');
    return {
      keyboardOpen: document.documentElement.hasAttribute('data-keyboard-open'),
      focus: document.activeElement === reply.querySelector('textarea.composer-input') ? 'editor' : document.activeElement.className || document.activeElement.tagName,
      formatRow: reply.dataset.composerFormatRow,
      rowVisible: getComputedStyle(reply.querySelector('.composer-toolbar')).display !== 'none',
      menuOpen: !document.getElementById(format.getAttribute('aria-controls')).hidden,
    };
  });
  const results = {};
  for (const step of ['pin', 'unpin']) {
    await form.getByRole('button', { name: 'Format', exact: true }).tap();
    await page.waitForTimeout(300);
    await form.getByRole('button', { name: 'Show formatting row' }).tap();
    await page.waitForTimeout(600);
    results[step] = await state();
  }
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
})().catch(e => { console.error(e); process.exit(1); });

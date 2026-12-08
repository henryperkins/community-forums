// Captures the phone emoji sheet over an emulated software keyboard.
//
// Usage (from the repository root, with the browser-evidence server on :8011
// and its seeded retroboards_e2e database, as tests/browser/prepare.sh leaves it):
//   node docs/evidence/phone-emoji-sheet-2026-12-07/capture.cjs <label> <reply|new-topic>
// writes <label>-<mount>.png beside this script and prints the measurements.
// CAPTURE_BASE_URL points it at another server over the same database, such as
// one serving an earlier checkout's assets. CAPTURE_COLOR_SCHEME=dark renders
// the default (system) theme dark.
//
// Headless Chromium has no software keyboard, so this one is a test double, as
// in tests/browser/composer-shell.spec.ts: while a text field has focus,
// visualViewport.height shrinks by 336px and a dark band is drawn over the
// bottom 336px, which is where a phone keyboard would cover the page. Nothing
// else changes, as on a phone (Chrome resizes only the visual viewport).
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const BASE = process.env.CAPTURE_BASE_URL || 'http://localhost:8011';
const KEYBOARD = 336;

function runPhp(code) {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$settings = new \\App\\Repository\\SettingRepository($db);
${code}
`;
  return execFileSync('php', ['-r', php], { cwd: repoRoot, env: { ...process.env, DB_DATABASE: 'retroboards_e2e' } }).toString();
}

// The rich (Milkdown) composer, as the seeded GA default mounts it.
function useRichComposer() {
  runPhp(`
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
$features['rich_composer'] = true;
$features['wysiwyg_composer'] = true;
$settings->set('features', $features);
`);
}

function threadPath(title) {
  const encoded = Buffer.from(title).toString('base64');
  return runPhp(`
$row = $db->fetch('SELECT id, slug FROM threads WHERE title = ? ORDER BY id DESC LIMIT 1', [base64_decode('${encoded}')]);
echo $row ? '/t/' . (int) $row['id'] . '-' . $row['slug'] : '';
`).trim();
}

const KEYBOARD_DOUBLE = `(() => {
  const height = ${KEYBOARD};
  let raised = false;
  const layoutHeight = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height').get;
  Object.defineProperty(VisualViewport.prototype, 'height', {
    configurable: true,
    get() { const full = layoutHeight.call(this); return raised ? Math.max(0, full - height) : full; },
  });
  const takesText = (node) => !!node && node.nodeType === 1 && (node.matches('textarea, input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=hidden])') || node.isContentEditable);
  function sync() {
    // Off until sign-in is done, so the band never covers the login form.
    const next = sessionStorage.getItem('keyboard-double') === '1' && takesText(document.activeElement);
    if (next === raised) return;
    raised = next;
    let band = document.getElementById('keyboard-double');
    if (!band) {
      band = document.createElement('div');
      band.id = 'keyboard-double';
      band.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:' + height + 'px;background:rgba(30,30,30,.9);z-index:2147483647;pointer-events:none;';
      document.documentElement.appendChild(band);
    }
    band.style.display = raised ? 'block' : 'none';
    window.visualViewport.dispatchEvent(new Event('resize'));
  }
  document.addEventListener('focusin', () => setTimeout(sync, 0), true);
  document.addEventListener('focusout', () => setTimeout(sync, 0), true);
})();`;

async function login(page) {
  await page.goto(BASE + '/login');
  await page.fill('input[name="email"]', 'alice@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith('/login'));
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible({ timeout: 1000 }).catch(() => false)) { await skip.click(); }
}

async function openMount(page, mount) {
  if (mount === 'reply') {
    await page.goto(BASE + threadPath('Share your favourite keyboard shortcuts'));
    return page.locator('form.reply-composer.composer-shell').first();
  }
  if (mount === 'new-topic') {
    await page.goto(BASE + '/c/general');
    await page.locator('a.fab[href="#new-topic"]').click();
    return page.locator('form.composer-shell[data-composer-instance^="new-thread-board-"]').first();
  }
  throw new Error('unknown mount ' + mount);
}

(async () => {
  const [label, mount] = process.argv.slice(2);
  if (!label || !mount) { throw new Error('usage: capture.cjs <label> <reply|new-topic>'); }
  useRichComposer();
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    browserName: undefined,
    defaultBrowserType: undefined,
    colorScheme: process.env.CAPTURE_COLOR_SCHEME === 'dark' ? 'dark' : 'light',
  });
  await context.addInitScript(KEYBOARD_DOUBLE);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await page.evaluate(() => sessionStorage.setItem('keyboard-double', '1'));
  const form = await openMount(page, mount);
  await form.waitFor({ state: 'visible' });
  // A member taps into the editor before reaching for emoji. Milkdown hides the
  // textarea once it mounts, so wait for the rich editor itself.
  await form.locator('.wysiwyg-composer .ProseMirror').tap();
  await form.getByRole('button', { name: 'Emoji', exact: true }).tap();
  const dialog = form.locator('.composer-emoji-dialog');
  await dialog.waitFor({ state: 'visible' });
  await dialog.locator('.composer-emoji-cell').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(600);
  const measured = await dialog.evaluate((element, keyboard) => {
    const keyboardTop = window.innerHeight - keyboard;
    const rect = element.getBoundingClientRect();
    const reachable = (selector) => {
      const part = element.querySelector(selector);
      if (!part) return false;
      const box = part.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (y < 0 || y >= keyboardTop) return false;
      const hit = document.elementFromPoint(x, y);
      return !!hit && part.contains(hit);
    };
    const style = getComputedStyle(element);
    return {
      viewport: [window.innerWidth, window.innerHeight],
      keyboardTop,
      sheet: [Math.round(rect.top), Math.round(rect.bottom)],
      sheetOnScreenAboveKeyboard: rect.top >= 0 && rect.bottom <= keyboardTop,
      topLayer: element.matches(':popover-open'),
      colors: {
        sheetText: style.color,
        sheetSurface: style.backgroundColor,
        composerText: getComputedStyle(element.parentElement).color,
        title: getComputedStyle(element.querySelector('.composer-emoji-title')).color,
      },
      reachable: Object.fromEntries(['.composer-emoji-title', '.composer-emoji-close', '.composer-emoji-search', '.composer-emoji-cell']
        .map((selector) => [selector, reachable(selector)])),
    };
  }, KEYBOARD);
  console.log(JSON.stringify({ label, mount, ...measured, pageErrors: errors }));
  await page.screenshot({ path: path.join(__dirname, `${label}-${mount}.png`) });
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });

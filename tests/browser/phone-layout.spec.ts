import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The phone layout (ADR 0077).
 *
 * At 860px and narrower the header is one slim row above the four sections, and
 * only the sections stay when the page scrolls. The older header specs keep the
 * details this one does not repeat: counts, long names, logos, enlarged text,
 * no-JavaScript heights and the drawer's focus order.
 */

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/slimmer-phone-layout');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', reducedMotion: 'reduce' });

/** The row that scrolls away, and the row that stays under it with its rule. */
const NAME_ROW = 48;
const SECTIONS_ROW = 45;
const PHONES = [430, 390, 360, 320];

async function shot(page: Page, name: string, fullPage = false) {
  const dir = path.join(OUT, test.info().project.name);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage, animations: 'disabled' });
}

// One sign-in per account per run: login is rate-limited per account.
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
async function signInAs(page: Page, email: string) {
  const cached = sessions.get(email);
  if (cached) { await page.context().addCookies(cached); return; }
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.count()) { await skip.first().click(); await expect(skip.first()).toBeHidden(); }
  sessions.set(email, await page.context().cookies());
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
}

/** Tap where the control is drawn. Locator taps scroll it into view first, which hides a header that is not where it should be. */
async function tapAt(page: Page, selector: string) {
  const at = await page.locator(selector).evaluate((el) => {
    const { left, top, width, height, bottom } = el.getBoundingClientRect();
    const x = left + width / 2, y = (Math.max(top, 0) + bottom) / 2;
    return { x, y, exposed: height > 0 && el.contains(document.elementFromPoint(x, y)) };
  });
  expect(at.exposed, `${selector} is under a finger at ${at.x}, ${at.y}`).toBe(true);
  await page.touchscreen.tap(at.x, at.y);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

type Box = { name: string; left: number; right: number; top: number; bottom: number; width: number; height: number };

/** The first row's controls in drawn order, the sections, and the header itself, in viewport pixels. */
async function header(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.forum-bar')!;
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const box = (name: string, el: Element): Box => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { name, left, right, top, bottom, width, height };
    };
    const names: Array<[string, string]> = [
      ['opener', ':scope > .nav-toggle'], ['name', '.forum-bar-brand'], ['search', '.forum-bar-search'],
      ['new', '[data-create-trigger]'], ['bell', '[data-bell]'], ['account', '.forum-bar-user'],
      ['sign up', '.forum-bar-signup'], ['log in', '.forum-bar-signin'],
    ];
    const outer = bar.getBoundingClientRect();
    return {
      top: outer.top, bottom: outer.bottom, height: outer.height,
      first: names.flatMap(([name, selector]) => Array.from(bar.querySelectorAll(selector)).filter(shown).map((el) => box(name, el)))
        .sort((a, b) => a.left - b.left),
      sections: Array.from(bar.querySelectorAll('.forum-bar-surface')).filter(shown).map((el) => ({
        ...box(el.getAttribute('data-primary-route')!, el), font: parseFloat(getComputedStyle(el).fontSize),
      })),
      token: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
    };
  });
}

test.describe('the header', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

  test('is one slim row above the four sections, and only the sections stay', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/discussions');
      const where = `${width}px`;
      const at = await header(page);
      expect(at.height, `${where}: two rows and a rule`).toBe(NAME_ROW + SECTIONS_ROW);
      expect(at.token, `${where}: the measured height`).toBe(`${NAME_ROW + SECTIONS_ROW}px`);
      expect(at.first.map((box) => box.name), where).toEqual(['opener', 'name', 'search', 'new', 'bell', 'account']);
      for (const box of at.first) {
        expect(box.width, `${where}: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${where}: ${box.name} height`).toBeGreaterThanOrEqual(44);
        expect(box.bottom, `${where}: ${box.name} in the first row`).toBeLessThanOrEqual(NAME_ROW);
      }
      expect(at.sections.map((box) => box.name), where).toEqual(['discussions', 'boards', 'inbox', 'messages']);
      for (const box of at.sections) {
        expect(box.top, `${where}: ${box.name} in the second row`).toBe(NAME_ROW);
        expect(box.height, `${where}: ${box.name} height`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${where}: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.font, `${where}: ${box.name} type`).toBeGreaterThanOrEqual(14);
        expect(box.right, `${where}: ${box.name} inside the screen`).toBeLessThanOrEqual(width);
      }
      expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);

      await scrollTo(page, 600);
      const pinned = await header(page);
      expect(pinned.top, `${where}: the name's row has gone`).toBe(-NAME_ROW);
      expect(pinned.bottom, `${where}: the sections stay`).toBe(SECTIONS_ROW);
      expect(pinned.sections[0].top, where).toBe(0);
    }
  });

  test('keeps the sections in place when counts arrive', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    let counts = { unread: 0, dm_unread: 0 };
    await page.route('**/notifications/bell?format=json', (route) => route.fulfill({ json: { ...counts, items: [] } }));
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 844 });
      const places = async () => page.locator('.forum-bar-surface').evaluateAll((links) => links.map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link.firstChild!);
        const text = range.getBoundingClientRect(), target = link.getBoundingClientRect();
        return [text.left, text.top, target.left, target.right].map((n) => Math.round(n * 10) / 10);
      }));
      counts = { unread: 0, dm_unread: 0 };
      await page.goto('/discussions');
      await page.evaluate(() => document.querySelector('.forum-bar [data-inbox-unread-count]')?.remove());
      await expect(page.locator('.forum-bar [data-dm-unread-count]')).toBeHidden();
      const before = await places();

      counts = { unread: 105, dm_unread: 105 };
      await page.goto('/discussions');
      await expect(page.locator('.forum-bar [data-dm-unread-count]')).toHaveText('99+');
      await page.evaluate(() => {
        const link = document.querySelector('.forum-bar [data-primary-route="inbox"]')!;
        const count = link.querySelector('[data-inbox-unread-count]') ?? link.appendChild(Object.assign(document.createElement('span'), { className: 'forum-bar-count' }));
        count.setAttribute('data-inbox-unread-count', '105');
        count.textContent = '99+';
      });
      expect(await places(), `${width}px: labels and targets`).toEqual(before);

      // Each count is whole, beside or under its own label, and clear of the next one.
      const drawn = await page.evaluate(() => {
        const text = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
        return Array.from(document.querySelectorAll('.forum-bar-surface')).flatMap((link) => [link.firstChild!, ...Array.from(link.querySelectorAll('.forum-bar-count:not([hidden])'))])
          .map((node) => { const { left, right, top, bottom } = text(node); return { text: node.textContent!.trim(), left, right, top, bottom }; });
      });
      expect(drawn).toHaveLength(6);
      for (const [i, a] of drawn.entries()) {
        expect(a.right, `${width}px: ${a.text} inside the screen`).toBeLessThanOrEqual(width);
        for (const b of drawn.slice(i + 1)) {
          const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 3 || b.bottom <= a.top + 3;
          expect(apart, `${width}px: ${a.text} and ${b.text}`).toBe(true);
        }
      }
      await page.screenshot({ path: path.join(OUT, `header-counts-${width}.png`), clip: { x: 0, y: 0, width, height: NAME_ROW + SECTIONS_ROW } });
    }
  });

  test('brings the first row back for a keyboard reader', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.goto('/discussions');
    await scrollTo(page, 600);
    await page.locator('.forum-bar-surface').first().focus();
    expect((await header(page)).top).toBe(-NAME_ROW);
    expect(await page.evaluate(() => window.scrollY), 'focus in the header leaves the page where it was').toBe(600);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('.forum-bar-user')).toBeFocused();
    const shown = await header(page);
    expect(shown.top, 'the account control is on screen').toBe(0);
    expect(shown.first.at(-1)!.top).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Tab');
    await expect(page.locator('.forum-bar-surface').first()).toBeFocused();
    expect((await header(page)).top, 'the sections alone again').toBe(-NAME_ROW);
    expect(await page.evaluate(() => window.scrollY)).toBe(600);
  });

  test('stays whole while the drawer or a menu in it is open', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.goto('/discussions');
    await scrollTo(page, 30);
    expect((await header(page)).top).toBe(-30);
    await tapAt(page, '[data-nav-toggle]');
    await expect(page.locator('body')).toHaveClass(/nav-open/);
    await expect.poll(async () => (await header(page)).top).toBe(0);
    const edges = await page.evaluate(() => ['.app-shell > .board-rail', '[data-nav-scrim]'].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
    expect(edges, 'the drawer and its scrim start at the header').toEqual([NAME_ROW + SECTIONS_ROW, NAME_ROW + SECTIONS_ROW]);
    await expect.poll(() => page.locator('.app-shell > .board-rail').evaluate((rail) => Math.round(rail.getBoundingClientRect().left))).toBe(0);
    await tapAt(page, '[data-nav-close]');
    await expect(page.locator('body')).not.toHaveClass(/nav-open/);
    await expect.poll(async () => (await header(page)).top).toBe(-30);
    await scrollTo(page, 400);
    expect((await header(page)).top, 'a tap leaves the opener free to scroll away').toBe(-NAME_ROW);

    // A keyboard reader opens the drawer from anywhere and returns to its opener.
    await scrollTo(page, 600);
    await page.locator('.forum-bar-surface').first().focus();
    for (let i = 0; i < 12 && !(await page.locator('[data-nav-toggle]').evaluate((el) => el === document.activeElement)); i++) { await page.keyboard.press('Shift+Tab'); }
    await expect(page.locator('[data-nav-toggle]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('body')).toHaveClass(/nav-open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-nav-toggle]')).toBeFocused();
    expect((await header(page)).top, 'the opener is on screen').toBe(0);

    await scrollTo(page, 20);
    await tapAt(page, '.forum-bar-user');
    await expect(page.locator('.identity-menu')).toHaveAttribute('open', '');
    await expect.poll(async () => (await header(page)).top).toBe(0);
  });

  test('pins nothing on a short screen', async ({ page }) => {
    await signInAs(page, 'alice@retro.test');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/discussions');
    expect((await header(page)).top).toBe(0);
    await scrollTo(page, 300);
    expect((await header(page)).bottom).toBeLessThanOrEqual(0);
  });

  test('gives a guest the name, search and both account links on one row', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/discussions');
      const at = await header(page);
      expect(at.height).toBe(NAME_ROW + SECTIONS_ROW);
      expect(at.first.map((box) => box.name)).toEqual(['opener', 'name', 'search', 'sign up', 'log in']);
      for (const box of at.first) {
        expect(box.width, `${width}px: ${box.name} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${width}px: ${box.name} height`).toBeGreaterThanOrEqual(44);
      }
      expect(at.first.at(-1)!.right).toBeLessThanOrEqual(width);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    }
  });
});

test('the New control is printed once, in the header, on every page and at every width', async ({ page }) => {
  await signInAs(page, 'alice@retro.test');
  for (const url of ['/discussions', '/?pane=boards', '/c/ti-briefs', '/t/7', '/inbox', '/messages', '/notifications', '/feed', '/search', '/leaderboard']) {
    await page.goto(url);
    await expect(page.locator('[data-create-trigger]'), url).toHaveCount(1);
    await expect(page.locator('.forum-bar [data-create-trigger]'), url).toBeVisible();
  }
});

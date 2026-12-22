import { test, expect, Page, type BrowserContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The bar's unread marks and its current surface (2026-10-06 critique, owner
 * decision: the Inbox count leads; ADR 0032 follow-up).
 *
 * The Inbox count wears the thread row's accent dot with its 2px halo.
 * Messages, the bell and the account menu's Notifications row share one
 * quiet chip in the Forum metadata face with tabular
 * figures. The bell's count sits beside the glyph. The current surface carries
 * a rule that survives forced colours, and the pane toggles read filled when
 * shown and outlined when hidden.
 *
 * On a phone (ADR 0077) the counts of the sections are plain accent figures
 * beside their labels, and the bell's rides its corner on an accent ground.
 */

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/header-unread-marks-2026-10-06');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });

function shot(name: string, project: string) {
  const dir = path.join(OUT, project);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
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
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.count()) { await skip.first().click(); await expect(skip.first()).toBeHidden(); }
  sessions.set(email, await page.context().cookies());
}

/** chrome_reader with one unread topic in the Inbox (the chrome-consistency fixture). */
function unreadInbox() {
  execFileSync('php', ['tests/browser/chrome-consistency-fixture.php'], {
    cwd: ROOT, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

/** WCAG contrast of an element's colour property against its composited background. */
async function contrast(page: Page, selector: string, property: string, pseudo: string | null = null, against: string | null = null) {
  return page.evaluate(([sel, prop, ps, bgSel]) => {
    // Computed colours arrive as rgb()/rgba(), or as color(srgb …) where the
    // bar's own color-mix() wash resolves (channels 0–1).
    const parse = (c: string) => {
      const rgb = c.match(/^rgba?\(([^)]+)\)/);
      if (rgb) { const p = rgb[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
      const srgb = c.match(/^color\(srgb ([^)]+)\)/);
      if (srgb) { const p = srgb[1].split(/[ /]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
      throw new Error('Unparsed colour: ' + c);
    };
    const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
    const lum = (rgb: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
    const el = document.querySelector(sel)!;
    const fg = parse((getComputedStyle(el, ps) as unknown as Record<string, string>)[prop]);
    const layers: number[][] = [];
    for (let n: Element | null = bgSel ? document.querySelector(bgSel) : el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    let bg = parse(getComputedStyle(document.body).backgroundColor).slice(0, 3);
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    const fgOnBg = over(fg, bg);
    const [a, b] = [lum(fgOnBg), lum(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  }, [selector, property, pseudo, against] as const);
}

for (const theme of ['light', 'dark'] as const) {
  test(`the Inbox count leads and the other counts share one quiet chip (${theme === 'light' ? 'day' : 'twilight'})`, async ({ page }, info) => {
    unreadInbox();
    await signInAs(page, 'chrome-reader@retro.test');
    await page.route('**/notifications/bell?format=json', r => r.fulfill({ json: { unread: 12, dm_unread: 3, items: [] } }));
    await page.goto('/inbox');
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await expect(page.locator('.forum-bar [data-bell] .bell-count')).toHaveText('12');
    await expect(page.locator('.forum-bar [data-dm-unread-count]')).toHaveText('3');
    await page.waitForTimeout(450);

    const phone = page.viewportSize()!.width <= 860;
    // The Inbox: the thread row's dot and halo, no chip, numerals a step heavier. A phone draws the figures alone.
    const inbox = page.locator('.forum-bar .forum-bar-count[data-inbox-unread-count]');
    await expect(inbox).toHaveText('1');
    const lead = await inbox.evaluate((el) => {
      const c = getComputedStyle(el);
      const dot = getComputedStyle(el, '::before');
      return { background: c.backgroundColor, font: c.fontFamily, weight: c.fontWeight, size: c.fontSize, numerals: c.fontVariantNumeric,
        dot: { content: dot.content, width: dot.width, height: dot.height, background: dot.backgroundColor, halo: dot.boxShadow } };
    });
    expect(lead.background).toBe('rgba(0, 0, 0, 0)');
    expect(lead.font).toContain('system-ui');
    expect(lead.weight).toBe(phone ? '700' : '500');
    expect(lead.size).toBe('14px');
    expect(lead.numerals).toBe('tabular-nums');
    expect(lead.dot.content).toBe(phone ? 'none' : '""');
    if (!phone) {
      expect([lead.dot.width, lead.dot.height]).toEqual(['8px', '8px']);
      expect(lead.dot.background).toBe(theme === 'light' ? 'rgb(29, 78, 216)' : 'rgb(147, 197, 253)');
      expect(lead.dot.halo).toContain('2px');
    }
    expect(await contrast(page, '.forum-bar .forum-bar-count[data-inbox-unread-count]', 'color')).toBeGreaterThanOrEqual(4.5);

    // One quiet chip for Messages, the bell and the account menu's row. On a phone Messages matches the Inbox instead.
    const chips = ['.forum-bar [data-dm-unread-count]', '.forum-bar [data-bell] .bell-count', '.identity-menu-panel .notification-count'];
    const styles = await Promise.all([...chips, '.forum-bar [data-inbox-unread-count]'].map((selector) => page.locator(selector).last().evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.fontFamily.split(',')[0], c.fontWeight, c.fontSize, c.fontVariantNumeric, c.backgroundColor, c.color].join(' | ');
    })));
    if (phone) expect(styles[0], 'the sections count alike').toBe(styles[3]);
    else expect(new Set(styles.slice(0, 3)).size, `one chip: ${styles.join(' / ')}`).toBe(1);
    expect(styles[0]).toContain('system-ui');
    expect(styles[0]).toContain('tabular-nums');
    expect(styles[0]).not.toContain('rgb(194, 154, 68) |'); // never the solid gold disc
    for (const selector of chips.slice(0, 2)) {
      expect(await contrast(page, selector, 'color'), selector).toBeGreaterThanOrEqual(4.5);
    }

    // The bell's count sits beside the glyph, inside the bell's own target. On a phone it covers a corner of the glyph.
    const bell = await page.locator('.forum-bar [data-bell]').evaluate((el) => {
      const box = el.getBoundingClientRect();
      const glyph = el.querySelector('.icon')!.getBoundingClientRect();
      const chip = el.querySelector('.bell-count')!.getBoundingClientRect();
      return { box: { left: box.left, right: box.right, height: box.height }, glyph: { left: glyph.left, right: glyph.right, bottom: glyph.bottom }, chip: { left: chip.left, right: chip.right, bottom: chip.bottom } };
    });
    if (phone) {
      expect(bell.chip.left, 'the count leaves the start of the bell in sight').toBeGreaterThanOrEqual(bell.glyph.left + 5);
      expect(bell.chip.bottom, 'and its lower half').toBeLessThanOrEqual(bell.glyph.bottom - 8);
      expect(bell.chip.right).toBeLessThanOrEqual(bell.box.right + 1.5);
    } else {
      expect(bell.chip.left, 'the count never covers the glyph').toBeGreaterThanOrEqual(bell.glyph.right);
      expect(bell.chip.right).toBeLessThanOrEqual(bell.box.right + 0.5);
    }
    expect(bell.box.height).toBe(phone ? 48 : 44);

    // The current surface: a rule in the pill's own ink, on the current pill only. A phone draws it as a 2px bar on the header's edge.
    const rules = await page.locator('.forum-bar-surface').evaluateAll((pills, bar) => pills.map((pill) => {
      const after = getComputedStyle(pill, '::after');
      return { current: pill.getAttribute('aria-current') === 'page', rule: after.content === 'none' ? null : bar ? after.height + ' solid' : after.borderBottom };
    }), phone);
    expect(rules.filter((r) => r.rule !== null).map((r) => r.current)).toEqual([true]);
    expect(rules.find((r) => r.current)!.rule).toMatch(/^2px solid/);
    expect(await contrast(page, '.forum-bar-surface.is-active', phone ? 'backgroundColor' : 'borderBottomColor', '::after')).toBeGreaterThanOrEqual(3);

    const project = info.project.name;
    const width = page.viewportSize()!.width;
    await page.screenshot({ path: shot(`counts-${theme}.png`, project), clip: { x: 0, y: 0, width, height: width <= 860 ? 93 : 72 } });
    await page.locator('.identity-menu > summary').click();
    const panel = (await page.locator('.identity-menu-panel').boundingBox())!;
    await page.screenshot({ path: shot(`menu-${theme}.png`, project), clip: { x: panel.x - 8, y: panel.y - 8, width: panel.width + 16, height: Math.min(panel.height + 16, 200) } });
  });
}

test('the bell keeps its target when it has nothing to count', async ({ page }, info) => {
  await signInAs(page, 'chrome-reader@retro.test');
  await page.goto('/');
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.forum-bar [data-notification-count]').forEach((n) => { n.hidden = true; }));
  const box = (await page.locator('.forum-bar [data-bell]').boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBe(info.project.name === 'mobile' ? 48 : 44);
  if (info.project.name === 'mobile') {
    await page.locator('[data-bell] .bell-count').evaluate(el => { el.textContent = '99+'; el.removeAttribute('hidden'); });
    expect((await page.locator('.forum-bar [data-bell]').boundingBox())!.width).toBe(box.width);
  }
});

test('reading the last Inbox preview clears the badge without shifting navigation', async ({ page }) => {
  unreadInbox();
  await signInAs(page, 'chrome-reader@retro.test');
  await page.goto('/inbox?scope=unread');
  const inbox = page.locator('[data-primary-route=inbox]');
  await expect(inbox).toHaveAccessibleName('Inbox, 1 unread topic');
  const positions = () => page.locator('.forum-bar-surface').evaluateAll(links => links.map(link => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return { x, y, width, height };
  }));
  const initial = await positions();
  await page.locator('[data-inbox-row] a[data-inbox-preview-url]').first().click();
  await expect(page.locator('[data-inbox-reading-content]')).toContainText('Chrome regression body.');
  await expect(inbox).toHaveAccessibleName('Inbox');
  await expect(inbox.locator('[data-inbox-unread-count]')).toHaveCount(0);
  if (test.info().project.name === 'mobile') expect(await positions()).toEqual(initial);
});

test('the current surface stays distinguishable in forced colours', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ baseURL, forcedColors: 'active', ...(info.project.name === 'mobile' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }) });
  const page = await context.newPage();
  await signInAs(page, 'chrome-reader@retro.test');
  await page.goto('/');
  const pills = await page.locator('.forum-bar-surface').evaluateAll((all) => all.map((pill) => {
    // A wide bar rules the current pill; a phone outlines it, as every current route is outlined here.
    const own = getComputedStyle(pill);
    if (matchMedia('(max-width: 860px)').matches) return { current: pill.getAttribute('aria-current') === 'page', rule: own.outlineStyle !== 'none' ? `${own.outlineWidth} ${own.outlineStyle} ${own.outlineColor}` : null };
    const after = getComputedStyle(pill, '::after');
    return { current: pill.getAttribute('aria-current') === 'page', rule: after.content !== 'none' ? `${after.borderBottomWidth} ${after.borderBottomStyle} ${after.borderBottomColor}` : null };
  }));
  const current = pills.find((p) => p.current)!;
  expect(current.rule, 'the current pill keeps its rule when backgrounds are forced away').toMatch(/^2px solid rgb/);
  expect(current.rule).not.toContain('rgba(0, 0, 0, 0)');
  for (const other of pills.filter((p) => !p.current)) { expect(other.rule).toBeNull(); }
  await page.screenshot({ path: shot('forced-colours.png', info.project.name), clip: { x: 0, y: 0, width: page.viewportSize()!.width, height: info.project.name === 'mobile' ? 93 : 72 } });
  await context.close();
});

test('the pane toggles read filled when shown and outlined when hidden', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop', 'the persisted toggles are desktop chrome');
  // A 3x context, so the 16px glyphs in the evidence crops are legible.
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await signInAs(page, 'chrome-reader@retro.test');
  await page.goto('/inbox');
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    for (const shown of [true, false]) {
      await page.evaluate((on) => document.querySelectorAll('.forum-bar-railtoggle').forEach((button) => {
        button.classList.toggle('is-on', on); button.setAttribute('aria-pressed', on ? 'true' : 'false');
      }), shown);
      await page.waitForTimeout(400);
      for (const kind of ['rail', 'reading']) {
        const button = `[data-panel-form="${kind}"] .forum-bar-railtoggle`;
        // Fluent's Panel artwork (ADR 0060): Filled, its band solid, while the
        // pane is shown; Regular, the band an outlined divider, while hidden.
        const drawn = `${button} .forum-bar-toggle-${shown ? 'on' : 'off'}`;
        await expect(page.locator(drawn), `${kind} ${theme}: the glyph for the state is drawn`).toBeVisible();
        await expect(page.locator(`${button} .forum-bar-toggle-${shown ? 'off' : 'on'}`)).toBeHidden();
        const glyph = await page.locator(drawn).evaluate((el) => {
          const c = getComputedStyle(el);
          return { cls: el.getAttribute('class') ?? '', opacity: c.opacity, stroke: c.stroke, d: el.querySelector('path')?.getAttribute('d') ?? '' };
        });
        expect(glyph.cls).toContain(kind === 'rail' ? 'icon-panel-left' : 'icon-panel-right');
        expect(glyph.opacity).toBe('1');
        expect(glyph.stroke).toBe('none');
        const otherD = await page.locator(`${button} .forum-bar-toggle-${shown ? 'off' : 'on'} path`).first().getAttribute('d');
        expect(glyph.d, `${kind}: shown and hidden differ in shape`).not.toBe(otherD);
        expect(await contrast(page, drawn, 'fill', null, button), `${kind} ${theme}: ${shown ? 'filled' : 'outlined'} band`).toBeGreaterThanOrEqual(3);
      }
      const box = (await page.locator('.forum-bar-right').boundingBox())!;
      await page.screenshot({ path: shot(`toggles-${shown ? 'shown' : 'hidden'}-${theme}.png`, info.project.name), clip: { x: box.x - 6, y: 8, width: 120, height: 46 } });
    }
  }
  await context.close();
});

test('the bell hover keeps its glyph legible in twilight', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'hover is a pointer state');
  await signInAs(page, 'chrome-reader@retro.test');
  await page.goto('/');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.waitForTimeout(400);
  await page.locator('.forum-bar [data-bell]').hover();
  await page.waitForTimeout(300);
  expect(await contrast(page, '.forum-bar [data-bell]', 'color')).toBeGreaterThanOrEqual(4.5);
});

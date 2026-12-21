import { test, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Follow-ups to the icons work (ADR 0073): five display defects.
 *
 * 1. A board moderator's console tier holds one area, Moderation, and its
 *    shield shows at every desktop width. The full tier still leaves its marks
 *    out where they would make it scroll.
 * 2. Status history words the forum's own reasons and quotes a member's.
 * 3. On a phone the Messages heading keeps its one word whole, at Large text
 *    and at 200% text; the filters and search move under it instead.
 * 4. On a phone the floating New topic button gives way to the condensed
 *    board bar's New topic while that bar shows. Keyboard focus brings it
 *    back, and on a short screen, which hides the bar, it stays.
 * 5. Under enlarged text the signed-in desktop bar stays inside the window:
 *    its routes take a row of their own, in the reading order too, and the
 *    standard bar is unchanged.
 *
 * Runs against the seeded browser database. tests/browser/icons-follow-ups-fixture.php
 * adds five history entries and two separate conversations for the tests
 * that use them, then removes them.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test icons-follow-ups.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-follow-ups');

const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
const isolated = /^retroboards_e2e(?:_[a-z0-9_]+)?$/.test(database);
const fixture = (...args: string[]) => execFileSync(
  'php', ['tests/browser/icons-follow-ups-fixture.php', ...args],
  { cwd: repoRoot, env: { ...process.env, DB_DATABASE: database } },
).toString();

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${name}.png`);
}

const isPhone = (info: TestInfo) => info.project.name === 'mobile';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('form.auth-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // Fresh accounts carry data-tour even when scripting is off and no popover can open.
  if (await page.locator('html.has-js body[data-tour="1"]').count()) {
    await page.locator('.tour-popover').getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.locator('.tour-popover')).toBeHidden();
  }
}

type TextSize = 'standard' | 'large' | '150%' | '200%';

/** The member's Large setting is stamped on <html>; browser text at 150% or 200% is a 24 or 32 px root, as text-only zoom gives. */
async function setText(page: Page, size: TextSize) {
  await page.evaluate((s) => {
    const root = document.documentElement;
    root.dataset.fontSize = s === 'large' ? 'large' : 'medium';
    root.style.fontSize = s === '200%' ? '32px' : s === '150%' ? '24px' : '';
  }, size);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ---- 1. A board moderator's lone Moderation link -------------------------------

test('a board moderator keeps the Moderation shield at every desktop width', async ({ page }, info) => {
  test.skip(isPhone(info), 'The area tier is the wide console; phones use the Admin areas menu.');
  await signIn(page, 'alice@retro.test');
  const tier = page.locator('.admin-tier');
  const items = tier.locator('.admin-tier-item');
  for (const width of [880, 1000, 1200, 1293, 1294, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/mod/reports');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Moderation');
    await expect(items.first().locator('.label-mark'), `shield at ${width}`).toBeVisible();
    expect(await tier.evaluate((el) => el.scrollWidth - el.clientWidth), `tier scrolls at ${width}`).toBeLessThanOrEqual(1);
    if (width === 1000) await page.locator('.admin-bar').screenshot({ path: shot('moderator-tier-1000') });
  }
  // Larger icons have their own budget; one mark still fits.
  await page.setViewportSize({ width: 880, height: 800 });
  await page.goto('/mod/reports');
  await page.evaluate(() => { document.documentElement.dataset.iconSize = 'large'; });
  await expect(items.first().locator('.label-mark')).toBeVisible();
});

test('the full console tier still leaves its marks out where they would make it scroll', async ({ page }, info) => {
  test.skip(isPhone(info), 'The area tier is the wide console.');
  await signIn(page, 'admin@retro.test');
  const marks = page.locator('.admin-tier .admin-tier-item > .label-mark');
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/admin');
  expect(await marks.count()).toBeGreaterThan(1);
  for (const mark of await marks.all()) await expect(mark).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/admin');
  for (const mark of await marks.all()) await expect(mark).toBeVisible();
});

// ---- 2. Status history wording -------------------------------------------------

test.describe('Status history', () => {
  let topic = '';
  let rows: number[] = [];
  test.beforeAll(() => {
    if (!isolated) throw new Error(`icons-follow-ups.spec.ts needs an isolated retroboards_e2e database, not "${database}"; no fixture ran.`);
    ({ path: topic, ids: rows } = JSON.parse(fixture('setup')));
  });
  test.afterAll(() => {
    if (rows.length) fixture('cleanup', JSON.stringify(rows));
  });

  const expectWords = async (texts: string[]) => {
    const lines = texts.map((t) => t.replace(/\s+/g, ' ').trim());
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/^Open ← Solved · Site Admin · .+ · Cleared the accepted answer$/);
    expect(lines[1]).toMatch(/^Solved ← Open · Site Admin · .+ · Accepted an answer$/);
    expect(lines[2]).toMatch(/^Open ← Needs answer · Alice Avery · .+ “accepted_answer”$/);
    expect(lines[3]).toMatch(/^Needs answer ← Open · Alice Avery · .+ “Still checking the venue”$/);
    expect(lines[4]).toMatch(/^Open · System · .+ · Recorded when status history began$/);
    for (const i of [0, 1, 4]) expect(lines[i]).not.toMatch(/accepted_answer|phase4_backfill/);
  };

  test('a guest reads the forum\'s own reasons as words', async ({ page }, info) => {
    await page.goto(topic);
    const history = page.locator('.thread-head .thread-status-history');
    await history.locator('summary').click();
    await expectWords(await history.locator('li').allInnerTexts());
    await history.screenshot({ path: shot(`status-history-guest-${info.project.name}`) });
  });

  test('a member reads the same words in Topic tools', async ({ page }, info) => {
    test.skip(isPhone(info), 'Topic tools draws the same partial on every width.');
    await signIn(page, 'admin@retro.test');
    await page.goto(topic);
    await page.locator('[data-topic-tools-open]').first().click();
    await page.locator('[data-topic-tools-section="standing"] > summary').first().click();
    const history = page.locator('.topic-tools-section-body .thread-status-history').first();
    await history.scrollIntoViewIfNeeded();
    await history.locator('summary').click();
    await expectWords(await history.locator('li').allInnerTexts());
    await history.screenshot({ path: shot('status-history-topic-tools-desktop') });
  });
});

// An element can intersect the viewport but be painted under a sticky control.
// Check the leading edge too, where Back to topics can cover the start of a line.
async function expectExposed(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => target.evaluate(el => {
    const b = el.getBoundingClientRect();
    return [b.left + 8, b.left + b.width / 2].every(x =>
      [b.top + 2, b.bottom - 2].every(y => el.contains(document.elementFromPoint(x, y))));
  }), { message: `Both ends of ${target} should be exposed` }).toBe(true);
}

// ---- 3. The Messages heading on phones -------------------------------------------

test('the Messages heading keeps its word whole on phones', async ({ page }, info) => {
  test.skip(!isPhone(info), 'The heading shares its row with the filters and search below 861 px.');
  await signIn(page, 'alice@retro.test');
  for (const width of [320, 360, 390, 430]) {
    for (const size of ['standard', 'large', '200%'] as TextSize[]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/messages');
      await setText(page, size);
      const where = `${width} px, ${size} text`;
      const m = await page.locator('.forum-subheader').evaluate((sub) => {
        const heading = sub.querySelector('.dm-listpane-title')!;
        const range = document.createRange();
        range.selectNodeContents(heading);
        const box = (selector: string) => sub.querySelector(selector)?.getBoundingClientRect() ?? null;
        const filters = box('.dm-listpane-filters');
        const search = box('.dm-search-menu');
        const h = heading.getBoundingClientRect();
        const overlaps = (b: DOMRect | null) => !!b && b.width > 0 && b.left < h.right - 0.5 && b.right > h.left + 0.5 && b.top < h.bottom - 0.5 && b.bottom > h.top + 0.5;
        return {
          lines: new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size,
          clipped: heading.scrollWidth - heading.clientWidth,
          overlap: overlaps(filters) || overlaps(search),
          overflow: sub.scrollWidth - sub.clientWidth,
          controlsUnder: !!filters && filters.top >= h.bottom - 1,
        };
      });
      expect(m.lines, `${where}: one line`).toBe(1);
      expect(m.clipped, `${where}: whole word`).toBeLessThanOrEqual(0);
      expect(m.overlap, `${where}: clear of the filters and search`).toBe(false);
      expect(m.overflow, `${where}: inside the row`).toBeLessThanOrEqual(0);
      if (size === 'standard' && width >= 360) expect(m.controlsUnder, `${where}: one row`).toBe(false);
      if (size === '200%') expect(m.controlsUnder, `${where}: the controls move under the heading`).toBe(true);
      if ((width === 390 && size === 'standard') || (width === 320 && size === '200%')) {
        await page.locator('.forum-subheader').screenshot({ path: shot(`messages-heading-${width}-${size === '200%' ? '200-percent' : size}`) });
      }
    }
  }
  // A new conversation's list heading is an h2; it keeps one line too.
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/messages/new');
    await setText(page, 'standard');
    const heading = page.locator('.forum-subheader .dm-listpane-title');
    if (await heading.isVisible()) {
      const lines = await heading.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
      });
      expect(lines, `/messages/new at ${width} px`).toBe(1);
    }
  }
});

for (const javaScriptEnabled of [true, false]) {
  test(`a short Messages list keeps a whole conversation reachable (JS ${javaScriptEnabled})`, async ({ browser, baseURL }, info) => {
    test.skip(isPhone(info), 'This case sets its own landscape viewports.');
    if (!isolated) throw new Error('Use a private retroboards_e2e database.');
    const ids: number[] = JSON.parse(fixture('messages'));
    const page = await browser.newPage({ baseURL, javaScriptEnabled, viewport: { width: 896, height: 414 } });
    try {
      await signIn(page, 'admin@retro.test');
      await page.goto('/messages');
      const first = page.locator('.dm-list .dm-row').first();
      await expect(first).toBeVisible();
      await setText(page, '200%');
      for (const [width, height] of [[896, 414], [1024, 360], [667, 375], [390, 844]]) {
        await page.setViewportSize({ width, height });
        if (javaScriptEnabled) {
          await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        }
        const list = page.locator('.dm-list');
        const row = (await first.boundingBox())!;
        expect((await list.boundingBox())!.height, `room for a row at ${width}`).toBeGreaterThanOrEqual(row.height);
        if (width === 896 && javaScriptEnabled) {
          await expect(first).toBeInViewport({ ratio: 0.99 });
          await page.screenshot({ path: shot('messages-landscape-896-200-percent') });
        }
        await first.focus();
        await first.scrollIntoViewIfNeeded();
        await expectExposed(first);
      }
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/messages\/\d+/);

      // The standalone compose page also carries a list on wide screens.
      // It shares .reading with a conversation but has no message stream.
      await page.setViewportSize({ width: 1024, height: 360 });
      await page.goto('/messages/new');
      await setText(page, '200%');
      await expect(first).toBeVisible();
      await first.focus();
      await first.scrollIntoViewIfNeeded();
      await expectExposed(first);
      if (javaScriptEnabled) {
        await first.evaluate(el => el.scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: shot('messages-new-1024-200-percent') });
      }
      const to = page.locator('.dm-compose .dm-to-input:visible, .dm-compose [name="to"]:visible').first();
      await to.focus();
      await to.scrollIntoViewIfNeeded();
      await expectExposed(to);
      await first.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/messages\/\d+/);
    } finally {
      await page.close();
      fixture('cleanup-messages', JSON.stringify(ids));
    }
  });
}

// ---- 4. The phone's floating New topic button ----------------------------------

async function fab(page: Page) {
  return page.locator('[data-board-new-topic-fab]').evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      opacity: Number(s.opacity),
      pointerEvents: s.pointerEvents,
      hit: under === el || el.contains(under),
      condensed: document.querySelector('.board-view')!.classList.contains('is-condensed'),
      echo: (() => {
        const echo = document.querySelector<HTMLElement>('[data-board-new-topic-sticky]');
        return !!echo && !echo.hidden && echo.getClientRects().length > 0;
      })(),
    };
  });
}

test('a long breadcrumb keeps New topic available before and after a scroll jump', async ({ page }, info) => {
  test.skip(!isPhone(info), 'Touch hit testing uses the phone project.');
  await signIn(page, 'alice@retro.test');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/c/general');
  // Use the reported 79-character name without changing the shared seed.
  await page.locator('.board-identity-breadcrumb [aria-current], .board-identity h1, .board-identity-condensed h2')
    .evaluateAll(nodes => {
      for (const node of nodes) node.lastChild!.textContent = 'Small group hikes, trail news, day trips, bike rides, walks and more in Chicago';
    });
  await setText(page, '200%');
  const slab = page.locator('[data-board-identity]');
  const sticky = page.locator('[data-board-new-topic-sticky]');
  const button = page.locator('[data-board-new-topic-fab]');
  const beforeSlab = async () => {
    await expect.poll(() => slab.evaluate(el => el.getBoundingClientRect().top > innerHeight)).toBe(true);
    await expect.poll(() => fab(page)).toMatchObject({ condensed: false, hit: true, opacity: 1 });
    await expect(sticky).toBeHidden();
  };
  await beforeSlab();
  await page.screenshot({ path: shot('board-long-name-320-rest') });
  // Neither endpoint intersects the slab. An observer watching only the slab
  // can miss both jumps even when it recognises which side is above the bar.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => fab(page)).toMatchObject({ condensed: true, hit: false, opacity: 0 });
  await expectExposed(sticky);
  const topics = page.locator('.board-topics-heading');
  // The Inbox fixture can enable unread counts. Only the shorter heading
  // without that extra row fits above the pager at this height.
  if (await topics.locator('[data-board-unread]').count()) await expect(topics).not.toBeInViewport();
  else await expectExposed(topics);
  await expectExposed(page.locator('.pagination-board .pagination-count'));
  expect(await sideways(page)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: shot('board-long-name-320-scrolled') });
  await expect(sticky).toHaveAttribute('href', (await button.getAttribute('href'))!);
  // With enough room both headings stick, without covering one another.
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(topics).toHaveCSS('position', 'sticky');
  await expectExposed(sticky);
  const compact = (await page.locator('.board-identity-condensed').boundingBox())!;
  expect(compact.y + compact.height, 'New topic must leave the Topics heading clear').toBeLessThanOrEqual((await topics.boundingBox())!.y + 1);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => scrollTo(0, 0));
  await beforeSlab();
  await button.tap();
  await expect(page).toHaveURL(/\/compose\?board=general&origin=board/);
});

test('the floating New topic button gives way to the condensed bar on a phone', async ({ page }, info) => {
  test.skip(!isPhone(info), 'The floating button is the phone layout.');
  await signIn(page, 'alice@retro.test');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/c/ti-briefs');
  // At rest the board's identity shows and the button is the way to start a topic.
  await expect.poll(async () => (await fab(page)).opacity).toBe(1);
  expect((await fab(page)).condensed).toBe(false);
  expect((await fab(page)).hit).toBe(true);
  await page.screenshot({ path: shot('board-fab-390-rest') });
  // Scrolled, the condensed bar carries New topic; the button slides away and takes no taps.
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect.poll(async () => (await fab(page)).condensed).toBe(true);
  await expect.poll(async () => (await fab(page)).opacity).toBe(0);
  const scrolled = await fab(page);
  expect(scrolled.echo).toBe(true);
  expect(scrolled.pointerEvents).toBe('none');
  expect(scrolled.hit).toBe(false);
  await page.screenshot({ path: shot('board-fab-390-scrolled') });
  // The bar's copy is pointer-only, so the button stays the keyboard's way in.
  await page.evaluate(() => {
    const button = document.querySelector('[data-board-new-topic-fab]')!;
    const tabbable = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]'))
      .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && el.getClientRects().length > 0);
    tabbable[tabbable.indexOf(button as HTMLElement) - 1].focus({ preventScroll: true });
  });
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-board-new-topic-fab]')).toBeFocused();
  await expect.poll(async () => (await fab(page)).opacity).toBe(1);
  expect((await fab(page)).pointerEvents).not.toBe('none');
  // A short screen hides the condensed bar, so the button stays.
  await page.setViewportSize({ width: 390, height: 470 });
  await page.goto('/c/ti-briefs');
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(400);
  const short = await fab(page);
  expect(short.opacity).toBe(1);
  expect(short.hit).toBe(true);
});

// ---- 5. The signed-in desktop bar under enlarged text ---------------------------

test('the stacked header leaves a readable Inbox preview on short screens', async ({ page }, info) => {
  test.skip(isPhone(info), 'The desktop project covers both sides of the split-pane breakpoint.');
  await signIn(page, 'admin@retro.test');
  await page.setViewportSize({ width: 1024, height: 360 });
  await page.goto('/inbox');
  await setText(page, '200%');
  await expect(page.locator('.forum-bar')).toHaveAttribute('data-bar-stacked', '');
  const link = page.locator('[data-inbox-preview-url]', { hasText: 'Welcome to RetroBoards' });
  await link.focus();
  await page.keyboard.press('Enter');
  const reading = page.locator('[data-inbox-reading]');
  const back = reading.locator('[data-inbox-back]');
  const title = reading.locator('.inbox-preview-header h2');
  const paragraph = reading.locator('.inbox-preview-lede p').first();
  await expect(title).toBeFocused();
  await expectExposed(title);
  for (const [width, height] of [[1024, 360], [896, 414], [1280, 450], [1024, 360]]) {
    await page.setViewportSize({ width, height });
    if (width < 1280) await expect(back).toBeVisible();
    else await expect(back).toBeHidden();
    for (const block of [title, paragraph]) {
      await block.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await expectExposed(block);
      if (width === 1024 && block === title) await page.screenshot({ path: shot('inbox-preview-1024-200-percent') });
    }
    expect(await reading.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  }
  await back.click();
  await expect(link).toBeVisible();
  // Returning to ordinary dimensions must not add a document scrollbar.
  await setText(page, 'standard');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
});

test('without JavaScript the short Inbox queue still opens the full topic', async ({ browser, baseURL }, info) => {
  test.skip(isPhone(info), 'This case sets its own landscape viewport.');
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 1024, height: 360 } });
  try {
    await signIn(page, 'admin@retro.test');
    await page.goto('/inbox');
    await setText(page, '200%');
    const link = page.locator('[data-inbox-preview-url]', { hasText: 'Welcome to RetroBoards' });
    await link.focus();
    await link.scrollIntoViewIfNeeded();
    await expectExposed(link);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/t\/\d+/);
  } finally {
    await page.close();
  }
});

async function bar(page: Page) {
  return page.locator('.forum-bar').evaluate((header) => {
    const root = document.documentElement;
    // A closed menu's items are not drawn, though they keep their boxes.
    const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true });
    const controls = Array.from(header.querySelectorAll(':is(a, button, summary)')).filter(shown).map((el) => el.getBoundingClientRect());
    const routes = Array.from(header.querySelectorAll('.forum-bar-surface')).filter(shown).map((el) => el.getBoundingClientRect());
    const lockup = header.querySelector('.forum-bar-lockup')!.getBoundingClientRect();
    return {
      height: header.getBoundingClientRect().height,
      stacked: header.hasAttribute('data-bar-stacked'),
      token: parseFloat(getComputedStyle(root).getPropertyValue('--topbar-h')),
      inlineToken: root.style.getPropertyValue('--topbar-h'),
      left: Math.min(...controls.map((r) => r.left)),
      right: Math.max(...controls.map((r) => r.right)),
      viewport: root.clientWidth,
      overflow: root.scrollWidth - root.clientWidth,
      routesTop: Math.min(...routes.map((r) => r.top)),
      routeLines: new Set(routes.map((r) => Math.round(r.top))).size,
      lockupBottom: lockup.bottom,
      routesLast: header.lastElementChild!.classList.contains('forum-bar-surfaces'),
      routesAfterLockup: header.querySelector('.forum-bar-lockup')!.nextElementSibling!.classList.contains('forum-bar-surfaces'),
    };
  });
}

test('the signed-in desktop bar keeps its standard single row', async ({ page }, info) => {
  test.skip(isPhone(info), 'The single row is the desktop bar.');
  await signIn(page, 'admin@retro.test');
  for (const width of [861, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/discussions');
    const m = await bar(page);
    expect(m.stacked, `${width}: one row`).toBe(false);
    expect(m.height, `${width}: 72 px`).toBe(72);
    expect(m.token).toBe(72);
    expect(m.inlineToken, `${width}: the stylesheet's height stands`).toBe('');
    expect(m.routesAfterLockup).toBe(true);
    expect(m.overflow).toBeLessThanOrEqual(0);
  }
});

test('under enlarged text the signed-in desktop bar stays inside the window', async ({ page }, info) => {
  test.skip(isPhone(info), 'Phones already give the routes their own row.');
  await signIn(page, 'admin@retro.test');
  for (const size of ['large', '150%', '200%'] as TextSize[]) {
    for (const width of [861, 1024, 1280, 1440, 1920]) {
      const where = `${size} text at ${width} px`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/discussions');
      await setText(page, size);
      await expect.poll(() => sideways(page), { message: `${where}: no sideways scroll` }).toBeLessThanOrEqual(0);
      const m = await bar(page);
      expect(m.left, `${where}: controls start inside the window`).toBeGreaterThanOrEqual(0);
      expect(m.right, `${where}: controls end inside the window`).toBeLessThanOrEqual(m.viewport);
      if (m.stacked) {
        expect(m.routesTop, `${where}: routes under the first row`).toBeGreaterThanOrEqual(m.lockupBottom - 1);
        expect(m.routesLast, `${where}: routes last in the reading order`).toBe(true);
        expect(m.routeLines, `${where}: one row of routes`).toBe(1);
        await expect.poll(async () => (await bar(page)).token, { message: `${where}: offsets follow the bar` }).toBe(Math.ceil(m.height));
      } else {
        expect(m.routesAfterLockup, `${where}: routes beside the lockup`).toBe(true);
        expect(m.token, `${where}: offsets cover the bar`).toBeGreaterThanOrEqual(Math.ceil(m.height));
      }
      if (width === 1440 && size === '200%') {
        expect(m.stacked, 'at 200% text a 1440 px window stacks the bar').toBe(true);
        await page.screenshot({ path: shot('top-bar-1440-200-percent'), clip: { x: 0, y: 0, width, height: 320 } });
      }
      if (width === 861 && size === 'large') await page.screenshot({ path: shot('top-bar-861-large'), clip: { x: 0, y: 0, width, height: 240 } });
    }
  }
});

test('a stacked desktop bar keeps long names and search on the first row', async ({ page }, info) => {
  test.skip(isPhone(info), 'Desktop displays the name from 1280 px.');
  await signIn(page, 'admin@retro.test');
  await page.goto('/inbox');
  await setText(page, '200%');
  for (const name of ['Alexandra Montgomery-Kensington Smith', 'W'.repeat(64)]) {
    await page.locator('.forum-bar-username').evaluate((el, text) => { el.textContent = text; }, name);
    for (const width of [1280, 1360, 1440]) {
      await page.setViewportSize({ width, height: 720 });
      await expect.poll(async () => (await bar(page)).stacked).toBe(true);
      const m = await bar(page);
      expect(m.routeLines).toBe(1);
      expect(m.routesLast).toBe(true);
      expect(m.overflow).toBeLessThanOrEqual(0);
      const boxes = await page.locator('.forum-bar :is(.forum-bar-brand, .forum-bar-search, [data-create-trigger], .forum-bar-user)').evaluateAll(
        list => list.map(el => el.getBoundingClientRect()),
      );
      expect(boxes).toHaveLength(4);
      expect(Math.max(...boxes.map(b => b.top)), `controls share one row at ${width}`).toBeLessThan(Math.min(...boxes.map(b => b.bottom)));
      expect(Math.max(...boxes.map(b => b.bottom))).toBeLessThanOrEqual(m.routesTop);
      for (const box of boxes) {
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.right).toBeLessThanOrEqual(m.viewport);
      }
      if (width === 1280 && name.startsWith('Alexandra')) await page.locator('.forum-bar').screenshot({ path: shot('top-bar-1280-long-name') });
    }
  }
});

test('a stacked desktop bar reads row by row and returns to one row', async ({ page }, info) => {
  test.skip(isPhone(info), 'The stacked bar is the desktop one.');
  await signIn(page, 'admin@retro.test');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/discussions');
  await setText(page, '200%');
  await expect.poll(async () => (await bar(page)).stacked).toBe(true);
  // Keyboard order: the first row's controls, then the routes.
  await page.locator('.forum-bar-brand').focus();
  const order: string[] = [];
  for (let i = 0; i < 20; i++) {
    const name = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || !el.closest('.forum-bar')) return null;
      if (!el.classList.contains('forum-bar-surface')) return 'control';
      const label = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      return `route:${label ? label.textContent!.trim() : ''}`;
    });
    if (name === null) break;
    order.push(name);
    await page.keyboard.press('Tab');
  }
  const firstRoute = order.findIndex((n) => n.startsWith('route:'));
  expect(firstRoute, 'routes follow the first row').toBeGreaterThan(1);
  expect(order.slice(firstRoute)).toEqual(['route:Discussions', 'route:Boards', 'route:Inbox', 'route:Messages']);
  // Focus stays on a route while the window widens past the point where one row fits.
  await page.locator('.forum-bar-surface', { hasText: 'Inbox' }).focus();
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(async () => (await bar(page)).stacked).toBe(false);
  await expect(page.locator('.forum-bar-surface', { hasText: 'Inbox' })).toBeFocused();
  expect((await bar(page)).routesAfterLockup).toBe(true);
  // Standard text again: the 72 px row and the stylesheet's height.
  await page.setViewportSize({ width: 1440, height: 900 });
  await setText(page, 'standard');
  await expect.poll(async () => (await bar(page)).stacked).toBe(false);
  await expect.poll(async () => (await bar(page)).height).toBe(72);
  await expect.poll(async () => (await bar(page)).inlineToken).toBe('');
});

test('without JavaScript the desktop bar keeps its single row', async ({ browser, baseURL }, info) => {
  test.skip(isPhone(info), 'The single row is the desktop bar.');
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await signIn(page, 'admin@retro.test');
    await page.goto('/discussions');
    const m = await bar(page);
    expect(m.stacked).toBe(false);
    expect(m.height).toBe(72);
    expect(m.routesAfterLockup).toBe(true);
  } finally {
    await context.close();
  }
});

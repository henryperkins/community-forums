import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const engine = process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium';
test.use({ browserName: engine, reducedMotion: 'reduce' });
const root = path.resolve(__dirname, '../..');
const board = '/c/ti-briefs';
const bar = '.forum-bar';
const routes = '.forum-bar-surface';
/** On a phone this row scrolls away with the page and the sections under it stay (ADR 0077). */
const nameRow = 48;
const sectionsRow = 45;
const cookies = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
let members: { default: string; large: string };

function fixture(action: 'setup' | 'cleanup') {
  return execFileSync(process.env.PHP_BINARY || 'php', ['tests/browser/subject-discovery-release-a-fixture.php', action],
    { cwd: root, encoding: 'utf8' });
}
test.beforeAll(() => { members = JSON.parse(fixture('setup')).members; });
test.afterAll(() => { fixture('cleanup'); });

async function signIn(page: Page, size: 'default' | 'large' = 'default') {
  const session = cookies.get(size);
  if (session) return page.context().addCookies(session);
  await page.goto('/login');
  await page.fill('[name=email]', members[size] + '@retro.test');
  await page.fill('[name=password]', 'password123');
  await page.locator('form[action="/login"] button[type=submit]').click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'));
  cookies.set(size, await page.context().cookies());
}

async function capture(page: Page, name: string) {
  const dir = process.env.RB_EVIDENCE_DIR;
  if (dir) await page.screenshot({ path: path.join(dir, engine, 'forum-header', test.info().project.name, name + '.png'), animations: 'disabled' });
}

// Use viewport coordinates. Locator clicks scroll the control into view and can hide a sticky or focus bug.
async function center(target: Locator) {
  return target.evaluate(el => {
    const r = Array.from(el.getClientRects()).sort((a, b) => b.width - a.width)[0];
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { x, y, exposed: el.contains(document.elementFromPoint(x, y)) };
  });
}
async function pointAt(page: Page, x: number, y: number) {
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
async function tap(target: Locator) {
  const { x, y, exposed } = await center(target);
  expect(exposed, 'visible hit target at ' + x + ', ' + y).toBe(true);
  await pointAt(target.page(), x, y);
}
async function scroll(page: Page, y: number) {
  await page.evaluate(n => window.scrollTo(0, n), y);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
}

test('H1 long scroll and topic focus', async ({ page }) => {
  await signIn(page);
  for (const [width, height] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    for (const url of ['/discussions', board]) {
      await page.goto(url);
      const titles = page.locator(url === board ? '.thread-row-board .thread-title' : '.discussion-title');
      // The last of the three is the end of a list that is shorter than that.
      const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      for (const [i, y] of [550, 780, 900].map(n => Math.min(n, end)).entries()) {
        await scroll(page, y);
        if (i === 2) await capture(page, (url === board ? 'board' : 'discussions') + '-' + width);
        const box = (await page.locator(bar).boundingBox())!;
        expect.soft(Math.abs(box.y + nameRow), url + ' ' + width + 'px at ' + y).toBeLessThanOrEqual(1);
      }
      const title = titles.nth(12);
      await title.evaluate(el => { location.hash = el.id; });
      await expect.poll(async () => (await center(title)).exposed).toBe(true);
      await title.focus();
      await page.keyboard.press(url === board ? 'Shift+Tab' : 'j');
      const focused = page.locator(url === board ? '.unread-toggle:focus' : '.discussion-title:focus');
      await expect(focused).toHaveCount(1);
      expect((await center(focused)).exposed).toBe(true);
      if (url === board) {
        const header = (await page.locator(bar).boundingBox())!;
        // The sections are all that stays: the board's name and its topics' heading leave with the page.
        expect((await page.locator('.board-topics-heading').boundingBox())!.y).toBeLessThan(0);
        expect((await focused.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
      }
    }
  }
});

test('H1 enlarged unread boards leave room for Mark all read and the topics', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(board);
  const heading = page.locator('.board-topics-heading');
  const mark = heading.getByRole('button', { name: 'Mark all read' });
  const toggle = page.locator('.thread-row-board .unread-toggle').nth(10);
  await expect(heading.locator('[data-board-unread]')).toBeVisible();
  for (const [height, size] of [[568, 32], [481, 36], [844, 36]] as const) {
    await page.setViewportSize({ width: 320, height });
    await page.evaluate(size => { document.documentElement.style.fontSize = size + 'px'; }, size);
    await expect(heading).toHaveCSS('position', 'static');
    const context = `320×${height}, ${size}px root`;
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), context).toBeLessThanOrEqual(1);
    await mark.evaluate(el => el.scrollIntoView({ block: 'end' }));
    await expect(mark).toBeInViewport({ ratio: 0.99 });
    await expect.poll(async () => (await center(mark)).exposed).toBe(true);
    await capture(page, 'board-unread-' + height);
    await toggle.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await expect.poll(async () => (await center(toggle)).exposed).toBe(true);
    const topics = (await heading.boundingBox())!;
    expect(topics.y + topics.height, context).toBeLessThanOrEqual(0);
    const last = page.locator('.thread-row-board .unread-toggle').last();
    await last.evaluate(el => el.scrollIntoView({ block: 'start' }));
    // Move focus off Next between resizes. Focusing the same link again
    // leaves the page where it was after inspecting the count.
    await last.focus();
    await expect.poll(async () => (await center(last)).exposed).toBe(true);
    // At 481px the count and links together are taller than the reading area.
    const count = page.locator('.pagination-board .pagination-count');
    await count.evaluate(el => el.scrollIntoView({ block: 'end' }));
    await expect.poll(async () => (await center(count)).exposed).toBe(true);
    const next = page.locator('.pagination-board a[rel="next"]');
    await next.focus();
    await expect(next).toBeFocused();
    await expect.poll(async () => (await center(next)).exposed).toBe(true);
    await next.click({ trial: true });
    await capture(page, 'board-end-' + height);
  }
});

test('H1 board headings scroll away, and on short screens the header with them', async ({ page }) => {
  await page.goto(board);
  for (const [width, height] of [[667, 375], [844, 390], [320, 256], [390, 480], [390, 481]]) {
    await page.setViewportSize({ width, height });
    await scroll(page, 1080);
    const heading = (await page.locator('.board-topics-heading').boundingBox())!;
    const header = (await page.locator(bar).boundingBox())!;
    expect(heading.y + heading.height).toBeLessThanOrEqual(0);
    if (height <= 480) expect(header.y + header.height).toBeLessThanOrEqual(0);
    else expect(Math.abs(header.y + header.height - sectionsRow)).toBeLessThanOrEqual(1);
  }
});

/** The opener leaves with the header's first row, which comes back for a keyboard reader anywhere on the page. */
async function openByKeyboard(page: Page) {
  const opener = page.locator('[data-nav-toggle]');
  await page.locator(routes).first().focus();
  for (let i = 0; i < 12 && !(await opener.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Shift+Tab');
  await expect(opener).toBeFocused();
  await page.keyboard.press('Enter');
}

test('H2 drawer dismissal preserves position', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const opener = page.locator('[data-nav-toggle]');
  for (const url of ['/discussions', board, '/t/13-ti-source-safety-desktop']) {
    await page.goto(url);
    for (const [close, y] of [['button', 20], ['escape', 20], ['scrim', 20], ['escape', 400]] as const) {
      await scroll(page, y);
      if (y === 20) await tap(opener);
      else await openByKeyboard(page);
      await expect(opener).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#main')).toHaveJSProperty('inert', true);
      await page.locator('[data-sidebar]').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      if (close === 'button') await tap(page.locator('[data-nav-close]'));
      else if (close === 'escape') await page.keyboard.press('Escape');
      else await pointAt(page, 355, 350);
      await expect(opener).toHaveAttribute('aria-expanded', 'false');
      await expect(opener).toBeFocused();
      await expect(page.locator('#main')).toHaveJSProperty('inert', false);
      expect.soft(Math.abs(await page.evaluate(() => scrollY) - y), url + ' ' + close + ' at ' + y).toBeLessThanOrEqual(1);
    }
  }
  await scroll(page, 0);
  await tap(opener);
  await page.locator('[data-sidebar]').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await tap(page.locator('.identity-menu > summary'));
  await expect(page.locator('.identity-menu-panel')).toBeVisible();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await tap(opener);
  await page.setViewportSize({ width: 861, height: 844 });
  await expect(page.locator('[data-sidebar] :focus, #main:focus')).toBeVisible();
  await page.setViewportSize({ width: 860, height: 844 });
  await expect(opener).toBeFocused();
  await tap(opener);
  await page.locator('[data-sidebar]').getByRole('link', { name: 'Browse all tags', exact: true }).click();
  await expect(page).toHaveURL('/tags');
});

test('H2 rotation while open returns focus to visible content', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/discussions');
  await scroll(page, 550);
  const opener = page.locator('[data-nav-toggle]');
  await openByKeyboard(page);
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(opener).not.toBeInViewport();
  const afterRotation = await page.evaluate(() => scrollY);
  expect(afterRotation).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('#main')).toBeInViewport();
  expect(Math.abs(await page.evaluate(() => scrollY) - afterRotation)).toBeLessThanOrEqual(1);
});

async function cappedInbox(page: Page) {
  await page.locator('[data-primary-route=inbox]').evaluate(el => {
    const count = el.querySelector('span') || el.appendChild(document.createElement('span'));
    count.className = 'forum-bar-count';
    count.setAttribute('data-inbox-unread-count', '105');
    count.setAttribute('aria-hidden', 'true');
    count.textContent = '99+';
    el.setAttribute('aria-label', 'Inbox, 105 unread topics');
  });
}
async function widest(page: Page) {
  await page.route('**/notifications/bell?format=json', r => r.fulfill({ json: { unread: 105, dm_unread: 105, items: [] } }));
  await page.goto('/inbox');
  await expect(page.locator('.forum-bar [data-bell] [data-notification-count]')).toHaveText('99+');
  await cappedInbox(page);
}

async function checkInboxCountWidth(page: Page) {
  const before = await geometry(page);
  const badge = page.locator('.forum-bar [data-inbox-unread-count]');
  await badge.evaluate(el => { el.textContent = '99'; });
  expect((await geometry(page)).links).toEqual(before.links);
  await badge.evaluate(el => el.remove());
  expect((await geometry(page)).links).toEqual(before.links);
  await cappedInbox(page);
}

for (const touch of [false, true]) {
  test('H3 account survives desktop expansion ' + (touch ? 'touch' : 'mouse'), async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, hasTouch: touch, viewport: { width: 1081, height: 810 } });
    try {
      for (const size of ['large', 'default'] as const) {
        await page.context().clearCookies();
        await signIn(page, size);
        await widest(page);
        const opener = page.locator('.identity-menu > summary');
        for (const width of [1081, 861, 1023, 1024, 1080, 1100, 1120, 1180, 1280, 1440]) {
          await page.setViewportSize({ width, height: 810 });
          // From 861px the bar stacks its routes in its resize handler, before
          // the next frame paints (ADR 0073): measure the frame people see.
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const label = size + ' at ' + width;
          await checkInboxCountWidth(page);
          const box = (await opener.boundingBox())!;
          expect(box.width, label).toBeGreaterThanOrEqual(44);
          expect(box.height, label).toBeGreaterThanOrEqual(44);
          const home = page.locator('.forum-bar-brand');
          expect((await home.boundingBox())!.width, label).toBeGreaterThanOrEqual(44);
          const stub = await home.locator('.forum-bar-wordmark').evaluate(el =>
            el.clientWidth > 0 && el.clientWidth < parseFloat(getComputedStyle(el).fontSize) * 3 - 1 && el.scrollWidth > el.clientWidth);
          expect(stub, label).toBe(false);
          expect(await page.locator(bar).evaluate(el => el.scrollWidth - el.clientWidth), label).toBeLessThanOrEqual(1);
          const { x, y, exposed } = await center(opener);
          expect(exposed, label).toBe(true);
          if (touch) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
          const panel = page.locator('.identity-menu-panel');
          await expect(panel).toBeVisible();
          const bounds = (await panel.boundingBox())!;
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
          expect(bounds.x).toBeGreaterThanOrEqual(0);
          await expect(panel.getByRole('button', { name: 'Log out' })).toBeInViewport();
          if (width === 1081 && size === 'large') await capture(page, 'account-' + (touch ? 'touch' : 'mouse'));
          await opener.focus();
          await page.keyboard.press('Escape');
          await expect(panel).toBeHidden();
          await expect(page.locator('[data-panel-form=reading]')).toBeVisible({ visible: width >= 1280 });
          // At these widths the Inbox gives the queue priority over the rail
          // at 1280px. Larger type also needs a drawer at 861 and 1440px.
          const drawer = width === 1280 || (size === 'large' && (width === 861 || width === 1440));
          const toggle = page.locator('[data-nav-toggle]');
          const sidebar = page.locator('[data-sidebar]');
          await expect(page.locator('[data-panel-form=rail]'), label).toBeVisible({ visible: !drawer });
          await expect(toggle, label).toBeVisible({ visible: drawer });
          await expect(sidebar, label).toBeVisible({ visible: !drawer });
          if (drawer) {
            await toggle.press('Enter');
            await expect(sidebar).toBeInViewport();
            await page.keyboard.press('Escape');
            await expect(sidebar).toBeHidden();
            await expect(toggle).toBeFocused();
          }
        }
      }
    } finally { await page.close(); }
  });
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('.forum-bar')!.getBoundingClientRect();
    const links = Array.from(document.querySelectorAll('.forum-bar-surface'), el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    return { height: header.height, links, title: document.querySelector('.discussion-title')?.getBoundingClientRect().top };
  });
}

test('H4 live counts hold position', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install();
  let count = 0;
  await page.route('**/notifications/bell?format=json', r => r.fulfill({ json: { unread: count, dm_unread: count, items: [] } }));
  await page.goto('/discussions');
  const dm = page.locator('[data-primary-route=messages]');
  await expect(dm.locator('[data-dm-unread-count]')).toHaveText('0');
  await page.locator('.forum-bar [data-inbox-unread-count]').evaluateAll(nodes => nodes.forEach(el => el.remove()));
  const before = await geometry(page);
  await capture(page, 'before-count');
  for (count of [1, 12, 105, 0]) {
    await page.clock.fastForward(61000);
    await expect(dm).toHaveAccessibleName(count === 0 ? 'Messages' :
      'Messages, ' + count + ' unread conversation' + (count === 1 ? '' : 's'));
    const badge = dm.locator('[data-dm-unread-count]');
    if (count) await expect(badge).toHaveText(count > 99 ? '99+' : String(count));
    else await expect(badge).toBeHidden();
    const after = await geometry(page);
    if (count === 1 || count === 105) await capture(page, 'count-' + count);
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.title! - before.title!)).toBeLessThanOrEqual(1);
    expect(after.links).toEqual(before.links);
  }
  expect(before.height).toBe(nameRow + sectionsRow);
});

test('H4 doubled text fits both pairs and capped counts', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 667 });
  await widest(page);
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '32px', 'important'));
  await expect(page.locator(routes)).toHaveCount(4);
  expect(await page.locator('.forum-bar .bell-count').evaluate(el =>
    el.clientHeight >= parseFloat(getComputedStyle(el).fontSize))).toBe(true);
  for (const target of await page.locator('.forum-bar :is(a,button,summary):visible').all()) {
    const box = (await target.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect((await center(target)).exposed).toBe(true);
  }
  await capture(page, 'double-text');
});

for (const viewer of ['guest', 'default', 'large'] as const) {
  test('H5 community identity and actions ' + viewer, async ({ page }) => {
    if (viewer !== 'guest') {
      await signIn(page, viewer);
      await widest(page);
    } else await page.goto('/discussions');
    const brand = page.locator('.forum-bar-brand');
    const wordmark = brand.locator('.forum-bar-wordmark');
    await expect(brand).toHaveAccessibleName('RetroBoards');
    await expect(brand).toHaveAttribute('href', '/');
    for (const width of [375, 390, 320, 335, 336, 360, 412, 455, 456, 480, 511, 512, 860]) {
      await page.setViewportSize({ width, height: 844 });
      if ([320, 375, 390, 480].includes(width)) await capture(page, viewer + '-' + width);
      if (width >= 375 && viewer !== 'large') {
        await expect(wordmark).toBeVisible();
        expect(await wordmark.evaluate(el => el.scrollWidth - el.clientWidth), 'name at ' + width).toBeLessThanOrEqual(1);
      }
      for (const link of await page.locator('.forum-bar :is(a,button,summary):visible').all()) {
        const b = (await link.boundingBox())!;
        expect(b.width, 'target at ' + width).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width).toBeLessThanOrEqual(width);
        expect((await center(link)).exposed).toBe(true);
      }
      const { links, height } = await geometry(page);
      if (links.length === 4) {
        await checkInboxCountWidth(page);
        expect(links[0].y).toBe(links[1].y);
        expect(links[2].y).toBe(links[3].y);
        if (width >= 480 && viewer === 'default') expect(links[2].y).toBe(links[0].y);
      }
      await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')))).toBe(Math.ceil(height));
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await tap(page.locator('[data-nav-toggle]'));
    // The drawer says the community's name where the header has to cut it.
    const cut = await wordmark.evaluate(el => !el.getClientRects().length || el.scrollWidth > el.clientWidth);
    await expect(page.locator('[data-sidebar]').getByText('RetroBoards', { exact: true })).toBeVisible({ visible: cut });
    await capture(page, viewer + '-drawer');
  });
}

test('H6 directory heading and creation', async ({ page }) => {
  await signIn(page);
  await page.goto('/?pane=boards');
  await expect(page.locator('main h1')).toHaveCount(1);
  await expect(page.locator('[data-subheader] h1')).toHaveText('Community boards');
  for (const width of [320, 390, 860, 861, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const visible = page.locator('[data-create-trigger]:visible');
    await expect(visible).toHaveCount(1);
    await expect(page.locator(bar + ' [data-create-trigger]')).toBeVisible();
    expect((await center(visible)).exposed).toBe(true);
    if (width === 390 || width === 1280) await capture(page, 'directory-' + width);
  }
});

test('H6 long operator copy stays under creation across view changes', async ({ page, browser, baseURL }) => {
  await signIn(page);
  const identity = (...args: string[]) => JSON.parse(execFileSync(process.env.PHP_BINARY || 'php',
    ['tests/browser/branding-identity-fixture.php', ...args], { cwd: root, encoding: 'utf8' }));
  const previous = identity('state');
  const heading = 'B'.repeat(80);
  const site = 'Community' + 'x'.repeat(44);
  const copy = { brand_directory_heading: heading, brand_tagline: 'Welcome to the <board> & forum', site_name: site };
  const plain = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 720 } });
  try {
    identity('set', JSON.stringify(copy));
    await plain.addCookies(await page.context().cookies());
    for (const p of [page, await plain.newPage()]) {
      await p.setViewportSize({ width: 320, height: 720 });
      await p.goto('/?pane=boards&sort=category&peek=3');
      const row = p.locator('[data-subheader]');
      const verify = async () => {
        await expect(p.locator('main h1')).toHaveCount(1);
        await expect(row.locator('h1')).toHaveText(heading);
        await expect(row.locator('.forum-directory__tagline')).toHaveText(copy.brand_tagline);
        await expect(p.locator(bar + ' [data-create-trigger]')).toBeVisible();
        expect(await row.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      };
      await verify();
      await expect(p.locator('.forum-bar-brand')).toHaveAccessibleName(site);
      if (p === page) {
        await tap(p.locator('[data-nav-toggle]'));
        await expect(p.locator('.nav-drawer-heading')).toContainText(site);
        await p.keyboard.press('Escape');
        await capture(p, 'long-heading');
      }
      for (const [key, value] of [['sort', 'active'], ['peek', '5']]) {
        const sheet = p.locator('[data-directory-view-sheet]');
        if (!(await sheet.evaluate(el => el.hasAttribute('open')))) await sheet.locator('summary').click();
        await sheet.locator('[data-directory-' + key + '-option="' + value + '"]').click();
        await expect(p.locator('.forum-directory')).toHaveAttribute('data-directory-' + key, value);
        await verify();
      }
      // Enhanced view changes replace the current history entry. Leave the
      // directory and return to the selected view in both browser modes.
      await p.goto('/discussions');
      await p.goBack();
      await expect(p.locator('.forum-directory')).toHaveAttribute('data-directory-peek', '5');
      await expect(p.locator('.forum-directory')).toHaveAttribute('data-directory-sort', 'active');
      await verify();
    }
  } finally {
    identity('set', JSON.stringify(Object.fromEntries(Object.keys(copy).map(key => [key, previous[key]]))));
    await plain.close();
  }
});

import { expect, test, type Page } from '@playwright/test';
import {
  answers, crushedLines, drawn, enlarge, fixture, holdScripts, middle, quietPresence, rowsOf, sideways, signInAs, signInBeforeScripts, smallestText, splitWords,
  type Part, type Rect,
} from './phone-layout-helpers';

/**
 * A computer's layout (ADR 0078), 861px and wider: the header is one 56px line,
 * the side list is tags, then boards, then people, and each page has its
 * name and its tools on one line. Everything is measured where it is drawn.
 */

const engine = process.env.E2E_LAYOUT_BROWSER;
test.use({ browserName: engine === 'webkit' || engine === 'firefox' ? engine : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const HEADER = 56;
const LIST = 232;
const WINDOWS = [861, 1024, 1100, 1280, 1920];
const SIDE = '#sidebar-nav';

test.beforeAll(() => { fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'a computer\'s layout'); await quietPresence(page); });

/** The header's controls in the order they are read. */
const CONTROLS = {
  switch: '.forum-bar [data-panel-form="rail"] > button', name: '.forum-bar-brand',
  discussions: '[data-primary-route="discussions"]', boards: '[data-primary-route="boards"]', inbox: '[data-primary-route="inbox"]', messages: '[data-primary-route="messages"]',
  search: '.forum-bar-search', new: '.forum-bar [data-create-trigger]', bell: '.forum-bar [data-bell]', you: '.forum-bar-user',
};

/** Every count at once, as a poll writes them; null when there is nothing to count. */
const count = (page: Page, words: string | null) => page.evaluate((text) => {
  document.querySelectorAll('.forum-bar-surface[data-count-name]').forEach((link) => {
    const chip = link.querySelector<HTMLElement>('.forum-bar-count') ?? link.appendChild(Object.assign(document.createElement('span'), { className: 'forum-bar-count' }));
    chip.textContent = text ?? '';
    chip.hidden = text === null;
  });
  const bell = document.querySelector<HTMLElement>('.forum-bar .bell-count')!;
  bell.textContent = text ?? '';
  bell.hidden = text === null;
}, words);

const token = (page: Page, name: string) => page.evaluate((of) => getComputedStyle(document.documentElement).getPropertyValue(of).trim(), name);
/** What a color token is on this page, as a style reports it. */
const color = (page: Page, value: string) => page.evaluate((of) => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.setProperty('background-color', of);
  const seen = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return seen;
}, value);
const style = (page: Page, selector: string, of: string, pseudo?: string) => page.locator(selector).first().evaluate((el, [name, part]) => getComputedStyle(el, part || undefined).getPropertyValue(name!), [of, pseudo ?? '']);

test.describe('the header', () => {
  test('waits for the header styles before measuring a second line', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    // WebKit can run the deferred script before it applies the stylesheets.
    // Keep them inactive through the first resize observer callback.
    await page.route('**/settings/account', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll('<link rel="stylesheet"', '<link rel="stylesheet" media="not all"');
      await route.fulfill({ response, body });
    });
    await page.goto('/settings/account');
    const bar = page.locator('.forum-bar');
    await expect(page.locator('body')).toHaveAttribute('data-nav-ready', '1');
    await expect(bar).toHaveCSS('display', 'block');
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--topbar-h'))).toBe('');
    await expect(bar).not.toHaveAttribute('data-bar-stacked', '');
    await page.locator('link[rel="stylesheet"]').evaluateAll(links => links.forEach(link => link.removeAttribute('media')));
    await expect(bar).toHaveCSS('height', '56px');
    await expect(bar).not.toHaveAttribute('data-bar-stacked', '');
    await page.setViewportSize({ width: 861, height: 800 });
    await enlarge(page);
    await expect(bar).toHaveAttribute('data-bar-stacked', '');
  });

  test('is one 56px line from the side list\'s switch to your picture', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of WINDOWS) {
      const where = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/discussions');
      await count(page, '99+');
      await expect.poll(() => sideways(page), where).toBeLessThanOrEqual(0);
      await expect(page.locator('.forum-bar'), where).not.toHaveAttribute('data-bar-stacked', '');

      const at = await drawn(page, { ...CONTROLS, bar: '.forum-bar', words: '.forum-bar-wordmark', picture: '.forum-bar-user .monogram' });
      const names = Object.keys(CONTROLS) as Array<keyof typeof CONTROLS>;
      expect(names.filter((name) => at[name] === undefined), `${where}: nothing is missing`).toEqual([]);
      expect(at.bar!.height, where).toBe(HEADER);
      expect(await token(page, '--topbar-h'), where).toBe(`${HEADER}px`);
      names.forEach((name, i) => {
        const box = at[name]!, next = at[names[i + 1]];
        expect(middle(box), `${where}: ${name} is on the line`).toBeCloseTo(HEADER / 2, -0.3);
        expect(box.left >= 0 && box.right <= width, `${where}: ${name} is in the window`).toBe(true);
        if (next) { expect(box.right, `${where}: ${name} is clear of ${names[i + 1]}`).toBeLessThanOrEqual(next.left + .5); }
      });
      expect([at.new!.height, at.picture!.width], `${where}: what is drawn is small`).toEqual([36, 32]);
      // The name is cut last, and never to less than can be read.
      const whole = await page.locator('.forum-bar-wordmark').evaluate((el) => {
        // Integer scrollWidth/clientWidth miss a fraction of a pixel of clipping.
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().width <= el.getBoundingClientRect().width;
      });
      expect(whole || at.words!.width >= 96, `${where}: the forum's name is ${at.words!.width}px`).toBe(true);
      if (width >= 1024) { expect(whole, `${where}: the whole name`).toBe(true); }
      // Search is a field where there is room for one, and a mark where there is not.
      const field = width >= 1024;
      expect(at.search!.height, where).toBe(field ? 36 : 44);
      expect(at.search!.width >= (field ? 140 : 44) && at.search!.width <= (field ? 220 : 44), `${where}: search is ${at.search!.width}px wide`).toBe(true);
      expect(await page.locator('.forum-bar-search-label').isVisible(), `${where}: the field says what it is for`).toBe(field);
    }
  });

  test('has one filled control, and marks the section you are in by its color and a rule', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/?pane=boards');
    const accent = await color(page, 'var(--accent)');
    // A color that is still on its way when the page has just loaded is waited for.
    await expect.poll(() => page.locator('.forum-bar').evaluate((bar, blue) => Array.from(bar.querySelectorAll('a, button, summary'))
      .filter((el) => el.checkVisibility() && getComputedStyle(el).backgroundColor === blue).map((el) => el.textContent!.trim()), accent)).toEqual(['New']);

    expect(await style(page, CONTROLS.boards, 'color')).toBe(accent);
    expect(await style(page, CONTROLS.boards, 'background-color')).toBe('rgba(0, 0, 0, 0)');
    expect(await style(page, CONTROLS.discussions, 'color')).not.toBe(accent);
    const rule = await page.locator(CONTROLS.boards).evaluate((link) => {
      const words = document.createRange();
      words.selectNodeContents(link.firstChild!);
      const { left, width } = words.getBoundingClientRect(), box = link.getBoundingClientRect(), at = getComputedStyle(link, '::after');
      return { left, width, ruleLeft: box.left + parseFloat(getComputedStyle(link).paddingLeft) + parseFloat(at.left), ruleWidth: parseFloat(at.width), bottom: box.bottom - parseFloat(at.bottom), height: parseFloat(at.height) };
    });
    expect([rule.ruleLeft, rule.ruleWidth]).toEqual([expect.closeTo(rule.left, 0), expect.closeTo(rule.width, 0)]);
    expect([rule.bottom, rule.height], 'on the header\'s edge').toEqual([HEADER, 2]);
  });

  test('gives a count no room to push its neighbors', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/discussions');
      let first: Awaited<ReturnType<typeof where>> | null = null;
      const where = () => drawn(page, CONTROLS);
      for (const words of [null, '1', '42', '99+']) {
        await count(page, words);
        const at = await where();
        first ??= at;
        expect(at, `${width}px with ${words ?? 'nothing'}`).toEqual(first);
      }
      const chips = await page.locator('.forum-bar-surface[data-count-name]').evaluateAll((links) => links.map((link) => {
        const chip = link.querySelector('.forum-bar-count')!;
        const range = document.createRange();
        range.selectNodeContents(chip);
        return { end: Math.max(range.getBoundingClientRect().right, chip.getBoundingClientRect().right), room: link.getBoundingClientRect().right };
      }));
      for (const chip of chips) { expect(chip.end, `${width}px: "99+" is inside its link`).toBeLessThanOrEqual(chip.room); }
      const { bell, unread } = await drawn(page, { bell: '[data-bell] > .icon', unread: '[data-bell] > .bell-count' });
      expect(bell!.right <= unread!.left || bell!.top >= unread!.bottom, `${width}px: "99+" leaves the bell visible`).toBe(true);
    }
    // Where there is room to spare, the ones that never have a count keep the same room.
    const labels = await page.locator('.forum-bar-surface').evaluateAll((links) => links.map((link) => {
      const words = document.createRange();
      words.selectNodeContents(link.firstChild!);
      return words.getBoundingClientRect();
    }));
    const gaps = labels.slice(1).map((label, i) => label.left - labels[i].right);
    expect(Math.max(...gaps) - Math.min(...gaps), `1280px: ${gaps.map(Math.round).join(', ')}px between the labels`).toBeLessThan(1);
  });

  test('has full-size targets on a touch screen', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 1024, height: 768 }, hasTouch: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    await count(page, '99+');
    await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
    for (const [name, selector] of Object.entries(CONTROLS)) {
      const reach = await answers(page.locator(selector));
      expect(Math.min(reach.width, reach.height), `${name} answers ${reach.width} by ${reach.height}px`).toBeGreaterThanOrEqual(44);
    }
    await context.close();
  });

  test('cuts a long name and keeps every control', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/discussions');
      await count(page, '99+');
      await page.locator('.forum-bar-wordmark').evaluate((el) => { el.textContent = 'The Long Meadow Walkers and Cyclists Forum of the Western Marches'; });
      await expect.poll(() => sideways(page), `${width}px`).toBeLessThanOrEqual(0);
      const at = await drawn(page, CONTROLS);
      expect(Object.keys(at)).toEqual(Object.keys(CONTROLS));
      // The 10px end inset belongs to the bar. A scrollbar may take more of the window.
      const edge = await page.locator('.forum-bar').evaluate((bar) => bar.getBoundingClientRect().right);
      expect(edge - at.you!.right, `${width}px`).toBeCloseTo(10, 0);
      expect(at.name!.right, `${width}px`).toBeLessThanOrEqual(at.discussions!.left);
      if (width >= 1024) {
        const label = page.locator('.forum-bar-search-label');
        await expect(label).toBeVisible();
        expect(await label.evaluate(el => el.scrollWidth - el.clientWidth), `${width}px: Search still fits`).toBeLessThanOrEqual(0);
      }
      // Search has a wider margin once the sections have their full spacing.
      expect(at.search!.left - at.messages!.right, `${width}px: the last count is clear of the search`).toBeGreaterThanOrEqual(width === 1280 ? 12 : 0);
    }
  });

  test('fits a community name before expanding search at laptop widths', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const name = page.locator('.forum-bar-wordmark');
    const fullName = (await name.innerText()).trim();
    await expect(page.locator('.forum-bar-lockup')).toHaveAttribute('title', fullName);
    await expect(page.locator(CONTROLS.name)).toHaveAccessibleName(fullName);
    await count(page, '99+');
    // Check both sides of the changes to the marks, field and section spacing.
    for (const width of [861, 888, 889, 953, 954, 1017, 1018, 1024, 1050, 1066, 1068, 1083, 1093, 1094, 1100, 1145, 1146, 1177, 1178, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const clipped = await name.evaluate(el => {
        const words = document.createRange();
        return ['North Ridge Walkers', 'WordPress AI Forums'].filter(community => {
          el.textContent = community;
          words.selectNodeContents(el);
          return words.getBoundingClientRect().width > el.getBoundingClientRect().width;
        });
      });
      expect(clipped, `${width}px: no ellipsis`).toEqual([]);
    }
    // With a drawer, its menu button and the active section cost a few more pixels.
    for (const route of ['/messages', '/settings/account']) {
      await page.goto(route);
      await name.evaluate(el => { el.textContent = 'North Ridge Walkers'; });
      for (const width of [1049, 1050, 1051, 1065, 1066, 1067]) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => name.evaluate(el => el.scrollWidth - el.clientWidth), `${route} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('keeps the community name and all three counts through intermediate text sizes', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    await count(page, '99+');
    const name = page.locator('.forum-bar-wordmark');
    await name.evaluate(el => { el.textContent = 'North Ridge Walkers'; });
    for (const [width, size] of [[861, 18], [940, 20], [1024, 24], [1193, 28], [1280, 28], [1280, 32], [1330, 32], [1440, 32], [1920, 32], [861, 16]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(px => { document.documentElement.style.fontSize = px + 'px'; }, size);
      await expect.poll(() => name.evaluate(el => el.scrollWidth - el.clientWidth), `${width}px at ${size}px`).toBeLessThanOrEqual(0);
      await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
      const at = await drawn(page, { ...CONTROLS, inboxCount: '.forum-bar [data-primary-route="inbox"] .forum-bar-count', messageCount: '.forum-bar [data-primary-route="messages"] .forum-bar-count', bellCount: '.forum-bar .bell-count' });
      expect(at.inboxCount!.right).toBeLessThanOrEqual(at.messages!.left);
      expect(at.messageCount!.right).toBeLessThanOrEqual(at.messages!.right + 1);
      expect(at.bellCount!.right).toBeLessThanOrEqual(at.you!.left);
    }
    await expect(page.locator('.forum-bar')).toHaveCSS('height', '56px');
  });

  test('reduced motion keeps the enlarged header stable across consecutive frames', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const source of ['system', 'account']) {
      await page.emulateMedia({ reducedMotion: source === 'system' ? 'reduce' : 'no-preference' });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/settings/account');
      await page.evaluate(source => {
        if (source === 'account') { document.documentElement.dataset.reducedMotion = '1'; }
        document.querySelector('.forum-bar-wordmark')!.textContent = 'North Ridge Walkers';
      }, source);
      await enlarge(page);
      for (const width of [1280, 1024, 1440, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const height = width < 1440 ? '101px' : '56px';
        const bar = page.locator('.forum-bar'), where = source + ' at ' + width;
        await expect(bar, where).toHaveCSS('height', height);
        await expect(page.locator(SIDE), where).toBeHidden();
        // A single sample misses alternating one-line and two-line headers.
        const frames = await bar.evaluate(async header => {
          const word = header.querySelector<HTMLElement>('.forum-bar-wordmark')!;
          const samples = new Set<string>();
          for (let i = 0; i < 8; i++) {
            await new Promise(requestAnimationFrame);
            samples.add(getComputedStyle(header).height + '/' + (word.scrollWidth - word.clientWidth));
          }
          return Array.from(samples);
        });
        expect(frames, where).toEqual([height + '/0']);
      }
    }
  });

  test('gives the sections a line of their own when enlarged text leaves them no room', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/discussions');
    await count(page, '99+');
    await enlarge(page);
    await expect(page.locator('.forum-bar')).toHaveAttribute('data-bar-stacked', '');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const at = await drawn(page, { ...CONTROLS, switch: '[data-nav-toggle]', bar: '.forum-bar' });
    expect(Object.keys(at).length).toBe(Object.keys(CONTROLS).length + 1);
    expect(at.discussions!.top).toBeGreaterThanOrEqual(at.name!.bottom - 1);
    for (const name of ['name', 'search', 'new', 'bell', 'you'] as const) { expect(Math.abs(middle(at[name]!) - middle(at.switch!)), `${name} is on the first line`).toBeLessThan(4); }
    expect(await splitWords(page, '.forum-bar')).toEqual([]);
    // Read the sticky offset and the bar in the same layout after enlargement.
    await expect.poll(() => page.locator('.forum-bar').evaluate(bar => {
      const offset = getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim();
      return offset === Math.ceil(bar.getBoundingClientRect().height) + 'px';
    }), 'sticky offset matches the two-line header').toBe(true);
    const initials = await page.locator('.forum-bar-user .monogram').evaluate((picture) => {
      const words = document.createRange();
      words.selectNodeContents(picture);
      return words.getBoundingClientRect().width / picture.getBoundingClientRect().width;
    });
    expect(initials, 'the initials stay inside their circle').toBeLessThan(.9);
    const opener = page.locator('[data-nav-toggle]'), rail = page.locator(SIDE);
    await expect(rail).toBeHidden();
    await opener.click();
    await expect(rail).toBeVisible();
    expect(await splitWords(page, SIDE)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await expect(page.locator(CONTROLS.switch)).toBeFocused();
    await expect(rail).toBeVisible();
    await expect(page.locator('main')).not.toHaveAttribute('inert', '');
  });
});

test.describe('the side list', () => {
  for (const [route, content, width] of [
    ['/settings/account', '.settings-pane', 1024], ['/messages', '.dm-listpane', 1024], ['/inbox', '.inbox-list', 1280],
  ] as const) {
    test(`the board drawer on ${route} is available before scripts and keeps its place`, async ({ page, baseURL }) => {
      await signInBeforeScripts(page, 'perry@retro.test', baseURL);
      await page.setViewportSize({ width, height: 800 });
      const start = await holdScripts(page);
      const area = page.locator(content), close = page.locator('[data-nav-close]');
      try {
        await page.goto(route, { waitUntil: 'commit' });
        const fallback = page.locator('[data-nav-fallback]');
        await expect(fallback).toBeVisible();
        await expect(page.locator('body')).not.toHaveAttribute('data-nav-ready', '1');
        await expect(page.locator(SIDE)).toBeHidden();
        const before = await area.boundingBox();
        await fallback.click();
        await expect(close).toBeVisible();
        await close.focus();
        start();
        await expect(page.locator('[data-nav-toggle]')).toHaveAttribute('aria-expanded', 'true');
        await expect(close).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-nav-toggle]')).toBeFocused();
        expect(await area.boundingBox()).toEqual(before);
      } finally { start(); }
    });
  }

  type Row = { row: Part; mark: Rect; name: Part; count: Part | null };
  const rows = async (page: Page) => (await rowsOf(page, `${SIDE} .board-rail-item`, {
    row: '', mark: ':scope > :is(.label-mark, .primary-tag-dot)', name: '.board-rail-name', count: '.board-rail-unread',
  })).filter((row) => row.name !== null) as Row[];
  const center = (box: Rect) => (box.left + box.right) / 2;

  test('is tags, then boards, then people, in 34px rows', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of WINDOWS) {
      const where = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/tags/phone-questions');
      const at = await rows(page), names = at.map((row) => row.name.text);
      const order = ['Questions', 'Ideas', 'Accessibility and assistive technology', 'Browse all tags', 'Questions from the road', 'Field notes', 'Connections'];
      const places = order.map((name) => names.lastIndexOf(name));
      expect(Math.min(...places), `${where}: ${names.join(', ')}`).toBeGreaterThanOrEqual(0);
      expect(places, `${where}: ${names.join(', ')}`).toEqual([...places].sort((a, b) => a - b));
      expect(names.at(-1), `${where}: who is online closes the list`).toMatch(/^\d+ online$/);
      expect(names.filter((name) => ['Discussions', 'Boards', 'Tags', 'Inbox', 'Messages'].includes(name)), `${where}: what the header has is not repeated`).toEqual([]);

      const list = await drawn(page, { list: SIDE, switch: CONTROLS.switch, bar: '.forum-bar' }), left = Math.max(0, (list.bar!.width - 1440) / 2);
      expect([list.list!.left, list.list!.top, list.list!.width], where).toEqual([left, HEADER, LIST]);
      for (const { row, mark, name } of at) {
        expect(row.height, `${where}: ${name.text}`).toBeCloseTo(name.lines > 1 ? 47 : 34, -0.3);
        expect(name.left, `${where}: ${name.text} starts with the others`).toBeCloseTo(at[0].name.left, 1);
        expect(Math.abs(center(mark) - center(list.switch!)), `${where}: the mark of ${name.text} is under the switch`).toBeLessThan(.6);
        expect(Math.abs(middle(mark) - (name.top + (name.bottom - name.top) / name.lines / 2)), `${where}: the mark of ${name.text} is on its first line`).toBeLessThan(1.5);
      }
      expect(await page.locator(SIDE).evaluate((menu) => menu.scrollWidth - menu.clientWidth), `${where}: nothing is wider than the list`).toBe(0);
      expect(await smallestText(page, SIDE), where).toBeGreaterThanOrEqual(14);
    }
  });

  test('stands on the page\'s own ground, and fills the row you are on', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const [route, name] of [['/tags/phone-questions', 'Questions'], ['/tags', 'Browse all tags'], ['/c/phone-rows', 'Field notes'], ['/?pane=connections', 'Connections'], ['/users-online', /online$/]] as const) {
      await page.goto(route);
      const current = page.locator(`${SIDE} [aria-current="page"]:visible`);
      await expect(current, route).toHaveCount(1);
      await expect(current.locator('.board-rail-name'), route).toHaveText(name);
      expect(await current.evaluate((row) => getComputedStyle(row).backgroundColor), route).toBe(await color(page, 'var(--brand-subtle)'));
      expect(await current.evaluate((row) => getComputedStyle(row).borderInlineStartWidth), `${route}: selection doesn't shift the label`).toBe('0px');
      const edge = await current.evaluate(row => {
        const mark = getComputedStyle(row, '::before');
        return [mark.width, mark.backgroundColor];
      });
      expect(edge, route).toEqual(['3px', await color(page, 'var(--accent)')]);
      expect(await style(page, SIDE, 'background-color'), route).toBe(await color(page, 'var(--surface-page)'));
    }
  });

  test('a personal folder keeps its shortcut and count without repeating the current board', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/c/phone-rows');
    const rail = page.locator(SIDE), folder = rail.locator('.board-rail-folder').filter({ hasText: 'On the road' });
    const toggle = folder.locator('summary'), links = rail.locator('[href="/c/phone-rows"]');
    const current = rail.locator('.board-rail-item.is-active[aria-current="page"]');
    await expect(links).toHaveCount(2);
    await expect(current).toHaveCount(1);
    await expect(links.last()).toHaveAttribute('aria-current', 'page');
    await expect(links.first()).not.toHaveAttribute('aria-current');
    await expect(links.first()).not.toHaveClass(/is-active/);
    const count = await links.last().locator('.board-rail-unread').innerText();
    expect(count).toMatch(/^[1-9]\d*\+?$/);
    await expect(links.first().locator('.board-rail-unread')).toHaveText(count);
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(links.first()).toBeHidden();
    await expect(current).toBeVisible();
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(links.first()).toBeVisible();
    await expect(links.first().locator('.board-rail-unread')).toHaveText(count);
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    await expect(links.first()).toHaveCSS('outline-style', 'solid');
    await expect(links.first()).toHaveCSS('outline-offset', '-3px');
  });

  test('the six member colors keep initials readable in both themes', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    for (const mode of ['light', 'dark']) {
      const palette = await page.locator('.forum-bar-user .monogram').evaluate((face, theme) => {
        document.documentElement.dataset.theme = theme;
        const light = (color: string) => color.match(/\d+/g)!.slice(0, 3).reduce((value, channel, i) => {
          const c = Number(channel) / 255;
          return value + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]!;
        }, 0);
        return Array.from({ length: 10 }, (_, index) => {
          const sample = face.cloneNode(true) as HTMLElement;
          sample.className = 'monogram mono-' + index;
          face.after(sample);
          const { color, backgroundColor } = getComputedStyle(sample);
          const a = light(color), b = light(backgroundColor);
          sample.remove();
          return { backgroundColor, contrast: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
        });
      }, mode);
      expect(new Set(palette.map(({ backgroundColor }) => backgroundColor)).size, mode).toBe(6);
      for (const { contrast } of palette) { expect(contrast, mode).toBeGreaterThanOrEqual(4.5); }
    }
  });

  test('group names, first-line marks and counts keep their place as text and artwork grow', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/discussions');
    const group = page.locator(`${SIDE} .board-rail-cat`).first();
    await expect(group).toHaveCSS('font-weight', '700');
    await expect(group).toHaveCSS('font-size', '16px');
    for (const [root, icons, size] of [[16, 'standard', 18], [16, 'large', 22], [20, 'large', 25], [24, 'standard', 24]] as const) {
      await page.evaluate(([px, choice]) => {
        document.documentElement.dataset.iconSize = choice;
        document.documentElement.style.fontSize = px + 'px';
      }, [root, icons] as const);
      // The preference and rem change can be resolved on successive frames.
      await expect.poll(async () => (await rows(page)).find(r => r.name.text === 'Field notes')?.mark.width).toBe(size);
      const list = await rows(page);
      const board = list.find(r => r.name.text === 'Field notes')!;
      expect(board.mark.width).toBe(size);
      const counts = list.filter(r => r.count);
      expect(counts.length).toBeGreaterThan(0);
      for (const { mark, name, count } of list) {
        expect(center(mark), name.text).toBeCloseTo(center(board.mark), 0);
        expect(name.left, name.text).toBeCloseTo(board.name.left, 0);
        if (count) {
          expect(count.right).toBeCloseTo(counts[0]!.count!.right, 0);
          expect(count.left).toBeGreaterThanOrEqual(name.right);
        }
      }
    }
  });

  test('picks the board on New topic, and says so under the name', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/compose?board=phone-rows');
    const picked = `${SIDE} .compose-board-picker.is-active`;
    for (const board of ['General', 'Field notes']) {
      await page.locator(`${SIDE} .compose-board-picker`, { hasText: board }).click();
      await expect(page.locator(picked)).toHaveCount(1);
      const [{ row, mark, name, note }] = await rowsOf(page, picked, { row: '', mark: ':scope > .label-mark', name: '.board-rail-name', note: '.board-rail-note' }) as Array<Record<'row' | 'mark' | 'name' | 'note', Part>>;
      expect([name.text, note.text]).toEqual([board, 'posting here']);
      expect(note.left, `${board}: the note starts under the name`).toBeCloseTo(name.left, 1);
      expect(note.top, `${board}: the note has its own line`).toBeGreaterThanOrEqual(name.bottom - .5);
      expect(Math.abs(middle(mark) - middle(name)), `${board}: the mark is on the name's line`).toBeLessThan(1.5);
      expect(row.bottom, `${board}: the row holds both`).toBeGreaterThanOrEqual(note.bottom);
    }
  });

  test('closes and opens with its switch, by key, and stays as you left it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const button = page.locator(CONTROLS.switch), list = page.locator(SIDE);
    const title = async () => (await drawn(page, { title: '.main h1' })).title!.left;
    const open = await title();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const saved = page.waitForResponse((response) => response.url().endsWith('/settings/member-surfaces'));
    await button.click();
    await saved;
    await expect(list).toBeHidden();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(await title(), 'the page takes the room').toBe(open - LIST);
    await page.reload();
    await expect(list).toBeHidden();
    const again = page.waitForResponse((response) => response.url().endsWith('/settings/member-surfaces'));
    await page.locator('.main h1').click();
    await page.keyboard.press('Control+b');
    await again;
    await expect(list).toBeVisible();
    expect(await title()).toBe(open);
  });

  test('says who is online, with a name behind each picture', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    const member = (username: string, state: string) => ({ username, display_name: username[0].toUpperCase() + username.slice(1), state, mono: username === 'ada' ? 'mono-7' : 'mono-3', avatar_path: null, is_self: false, is_staff: false });
    let answer = { here: 2, away: 1, total: 3, capped: false, online: [member('wren', 'online'), member('oona', 'online'), member('bartholomew', 'away')] };
    await page.route('**/presence?format=json', (route) => route.fulfill({ json: answer }));
    await page.goto('/discussions');
    const line = page.locator(`${SIDE} a[data-presence]`), faces = line.locator('[data-presence-face]');
    const ask = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await expect(line).toHaveAccessibleName('2 online');
    await expect(faces).toHaveCount(2);
    expect(await faces.evaluateAll((all) => all.map((face) => (face as HTMLElement).title))).toEqual(['Wren', 'Oona Hale']);
    // A picture that is still there keeps its element, so its color stays.
    await faces.first().evaluate((face) => { face.setAttribute('data-kept', ''); });
    answer = { here: 7, away: 0, total: 7, capped: false, online: ['ada', 'wren', 'ben', 'cleo', 'dov', 'eli', 'fay'].map((name) => member(name, 'online')) };
    await ask();
    await expect(line).toHaveAccessibleName('7 online');
    await expect(faces.first().locator('.monogram')).toHaveClass(/\bmono-7\b/);
    expect(await faces.evaluateAll((all) => all.map((face) => [(face as HTMLElement).title, face.hasAttribute('data-kept')]))).toEqual([['Ada', false], ['Wren', true], ['Ben', false], ['Cleo', false], ['Dov', false]]);
    const shown = await line.evaluate((row) => {
      const box = row.querySelector('[data-presence-faces]')!.getBoundingClientRect();
      return Array.from(row.querySelectorAll('[data-presence-face] > .monogram')).map((face) => face.getBoundingClientRect()).filter((face) => face.top < box.bottom)
        .map((face) => [face.width, face.height, face.top - box.top, box.bottom - face.bottom]);
    });
    expect(shown.length, 'as many as the line has room for').toBeGreaterThanOrEqual(4);
    expect(shown, 'and whole').toEqual(shown.map(() => [24, 24, 0, 0]));
    answer = { here: 0, away: 1, total: 1, capped: false, online: [member('bartholomew', 'away')] };
    await ask();
    await expect(line).toHaveAccessibleName('No one online');
    await expect(faces).toHaveCount(0);
  });

  test('has full-size rows on a touch screen', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 1024, height: 768 }, hasTouch: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    for (const { row, name } of await rows(page)) { expect(row.height, name.text).toBeGreaterThanOrEqual(44); }
    await context.close();
  });

  test('keeps every name whole when the text is doubled', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    await enlarge(page);
    expect(await splitWords(page, SIDE)).toEqual([]);
    expect(await crushedLines(page, SIDE)).toEqual([]);
    expect(await page.locator(SIDE).evaluate((menu) => menu.scrollWidth - menu.clientWidth)).toBe(0);
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('doubled text keeps the account and every route on screen without scripts', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/settings/account');
      await enlarge(page);
      await count(page, '99+');
      // A wide bar is 56px at both sizes. Wait for the fields themselves.
      await expect(page.locator('.settings-pane')).toHaveCSS('font-size', '30px');
      await expect(page.locator('.forum-bar')).toHaveCSS('height', width <= 1280 ? '101px' : '56px');
      const compact = width < 39 * 32;
      const bar = await drawn(page, { ...CONTROLS, switch: '[data-nav-fallback]', header: '.forum-bar', section: compact ? '[data-settings-mobile-nav]' : '.settings-rail-desktop', fields: '.settings-pane' });
      const where = width + 'px at twice the text size';
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
      for (const name of Object.keys(CONTROLS)) {
        expect(bar[name]!.right, where + ' ' + name).toBeLessThanOrEqual(bar.header!.right);
        expect(bar[name]!.bottom, where + ' ' + name).toBeLessThanOrEqual(bar.header!.bottom);
      }
      expect(bar.section!.top, where).toBeGreaterThanOrEqual(bar.header!.bottom - 1);
      expect(bar.fields!.width, where + ' keeps room for the file picker and field labels').toBeGreaterThanOrEqual(780);
      if (compact) {
        await page.locator('[data-settings-mobile-nav] summary').click();
        await expect(page.locator('[data-settings-mobile-nav] a[href="/settings/security"]')).toBeVisible();
        expect(await sideways(page), where + ' with the sections open').toBeLessThanOrEqual(0);
      }
      if (width <= 1024) { expect(bar.discussions!.top, where).toBeGreaterThanOrEqual(bar.you!.bottom); }
    }
  });

  test('a native visit to the board list gives the room back to the page and keeps both sidebar preferences', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/settings/account');
    const side = page.locator(SIDE), menu = page.locator('[data-nav-fallback]');
    for (const open of [true, false]) {
      await expect(side).toBeVisible({ visible: open });
      await page.setViewportSize({ width: 861, height: 800 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
      await expect(side).toBeHidden();
      await expect(page.locator('.settings-rail-desktop')).toBeVisible();
      expect((await page.locator('.settings-pane').boundingBox())!.width).toBeGreaterThanOrEqual(520);
      await menu.focus();
      await page.keyboard.press('Enter');
      await expect(side).toBeVisible();
      await expect(side).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(side.locator('[data-nav-close]')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(side).toBeHidden();
      await expect(page.locator('#main')).toBeFocused();
      const at = await drawn(page, { bar: '.forum-bar', title: '.forum-subheader h1' });
      expect(at.title!.top).toBeGreaterThanOrEqual(at.bar!.bottom - 1);
      await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(side).toBeVisible({ visible: open });
      await page.locator(CONTROLS.switch).click();
      await expect(side).toBeVisible({ visible: !open });
    }
  });

  test('the header is the same line, and the side list still closes', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/discussions');
    const at = await drawn(page, { ...CONTROLS, bar: '.forum-bar' });
    expect(Object.keys(at).length).toBe(Object.keys(CONTROLS).length + 1);
    expect(at.bar!.height).toBe(HEADER);
    await page.locator(CONTROLS.switch).click();
    await expect(page).toHaveURL(/\/discussions$/);
    await expect(page.locator(SIDE)).toBeHidden();
    await page.locator(CONTROLS.switch).click();
    await expect(page.locator(SIDE)).toBeVisible();
  });
});

test.describe('a page', () => {
  test('starts with its name on a 56px line', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [route, name] of [['/notifications', 'Notifications'], ['/tags', 'Tags'], ['/leaderboard', 'Top contributors']]) {
        await page.goto(route);
        const where = `${route} at ${width}px`;
        await expect(page.locator('.forum-subheader h1'), where).toContainText(name);
        const [{ line, title }] = await rowsOf(page, '.forum-subheader', { line: '', title: 'h1' });
        const { list, page: room } = await drawn(page, { list: SIDE, page: '#main' }) as Record<'list' | 'page', Rect>;
        expect([line!.top, line!.height], where).toEqual([HEADER, 56]);
        // Its tools end where the page's own margin starts, or where the widest list does.
        expect([line!.left, line!.right], where).toEqual([room.left, Math.min(room.right, room.left + 1064)]);
        expect([title!.size, title!.weight], where).toEqual([24, 700]);
        expect(title!.left - list.right, where).toBe(width < 1024 ? 24 : 32);
      }
    }
  });

  const upright = { width: 820, height: 1180 }, aside = { width: 1180, height: 820 };
  for (const [from, to] of [[upright, aside], [aside, upright]] as const) {
    test(`turned from ${from.width}px to ${to.width}px, it has the layout it opens with there`, async ({ page }) => {
      // Safari before 26.5 kept the old width's styles until the next page (WebKit bug 310086).
      const made = fixture('setup');
      const look = () => page.evaluate((parts) => parts.map((part) => {
        const el = document.querySelector(part);
        const { left, top, width } = el?.checkVisibility() ? el.getBoundingClientRect() : new DOMRect();
        return `${part} ${left}, ${top}, ${width} wide`;
      }), ['.forum-bar-search', SIDE, '#main', '.forum-subheader', '.forum-subheader h1']);
      await signInAs(page, 'perry@retro.test');
      for (const path of ['/discussions', '/', '/c/phone-rows', '/tags', '/inbox', '/messages', made.solved, '/u/wren', '/search?q=notes', '/compose', '/settings']) {
        await page.setViewportSize(to);
        await page.goto(path);
        const opened = await look();
        await page.setViewportSize(from);
        await page.goto(path);
        await page.setViewportSize(to);
        await expect.poll(look, `${path}, ${from.width}px to ${to.width}px`).toEqual(opened);
      }
      expect(await page.evaluate(() => document.documentElement.style.minHeight), 'what makes Safari look again is gone').toBe('');
    });
  }
});

test.describe('menus and buttons', () => {
  type Words = { menu: string; words: string; size: number; weight: string };

  /** The words of every choice in every menu on the page, each opened in turn. */
  const choices = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLDetailsElement>('details')].flatMap((menu) => {
    const panel = menu.querySelector<HTMLElement>(':scope > :not(summary)');
    if (!panel || !menu.checkVisibility()) { return []; }
    const was = menu.open;
    menu.open = true;
    const floats = /absolute|fixed/.test(getComputedStyle(panel).position);
    const found = floats ? [...panel.querySelectorAll<HTMLElement>('a, button:not(.btn), summary')].flatMap((el) => {
      if (!el.checkVisibility() || el.matches('.menu-setting, .post-menu-reactions *')) { return []; }
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) => (node.textContent!.trim() && !node.parentElement!.closest('.sr-only') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)).nextNode();
      if (!words) { return []; }
      const { fontSize, fontWeight } = getComputedStyle(words.parentElement!);
      return [{ menu: panel.className.split(' ')[0]!, words: words.textContent!.trim(), size: parseFloat(fontSize), weight: fontWeight }];
    }) : [];
    menu.open = was;
    return found;
  }));

  test('every choice in every menu is as large as the words that open it', async ({ page }) => {
    const made = fixture('setup'), seen = new Set<string>(), wrong: string[] = [];
    await signInAs(page, 'perry@retro.test');
    for (const path of ['/discussions', '/', '/c/phone-rows', '/tags', '/inbox', made.solved, made.talk, '/u/wren', '/search?q=notes', '/leaderboard', '/notifications']) {
      await page.goto(path);
      const found: Words[] = await choices(page);
      expect(found.length, `${path} has menus`).toBeGreaterThan(5);
      for (const { menu, words, size, weight } of found) {
        seen.add(menu);
        if (size !== 15 || weight !== '400') { wrong.push(`${path} ${menu}: "${words}" is ${size}px, ${weight}`); }
      }
    }
    expect(wrong).toEqual([]);
    for (const menu of ['create-menu-panel', 'identity-menu-panel', 'inbox-menu-panel', 'thread-row-menu-panel', 'post-menu-pop', 'thread-watch-panel', 'dm-report-form', 'dm-menu-pop']) { expect([...seen], menu).toContain(menu); }

    await page.goto('/compose?board=phone-rows');
    for (const name of ['Format', 'Insert']) {
      await page.getByRole('button', { name, exact: true }).click();
      const sizes = await page.locator('.composer-tool-panel:not([hidden]) .composer-tool-action').evaluateAll((all) => all.filter((el) => el.checkVisibility()).map((el) => getComputedStyle(el).fontSize));
      expect(sizes.length, name).toBeGreaterThan(4);
      expect([...new Set(sizes)], name).toEqual(['15px']);
    }
  });

  test('a menu says each of its choices on one line', async ({ page }) => {
    const made = fixture('setup');
    await signInAs(page, 'perry@retro.test');
    await page.goto(made.solved);
    const menu = page.locator('.post-menu').nth(1);
    await menu.locator('xpath=ancestor::article[1]').locator('.post-body').hover();
    await menu.locator('> summary').click();
    const lines = await menu.locator('.post-menu-pop').evaluate((el) => [...el.querySelectorAll('a > span, button > span, summary > span')].filter((word) => word.checkVisibility()).map((word) => {
      const range = document.createRange();
      range.selectNodeContents(word);
      return [word.textContent!.trim(), new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size];
    }));
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.filter(([, count]) => count !== 1)).toEqual([]);
  });

  test('every button is as large as the tools beside it', async ({ page }) => {
    const made = fixture('setup'), wrong: string[] = [];
    await signInAs(page, 'perry@retro.test');
    for (const path of ['/c/phone-rows', '/messages', made.mine, '/u/wren', '/u/perry', '/compose?board=phone-rows', '/settings/account', '/settings/security', '/drafts']) {
      await page.goto(path);
      if (path === made.mine) {
        // With no hovering pointer the same answer action lives in the post menu.
        const reply = page.locator('.post-stream > .post').nth(1);
        if (await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)) {
          await reply.locator('.post-menu > summary').press('Enter');
        } else {
          await reply.locator('.post-body').hover();
        }
        await expect(reply.getByRole('button', { name: 'Accept answer', exact: true })).toBeVisible();
      }
      const found = await page.locator('.main').locator('.btn, .post-toolbar-labelled, .post-menu-touch button[form^="post-accept-"]').evaluateAll((all) => all.filter((el) => el.checkVisibility()).flatMap((el) => {
        const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (node) => (node.textContent!.trim() && !node.parentElement!.closest('.sr-only') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)).nextNode();
        return words ? [{ words: words.textContent!.trim(), size: parseFloat(getComputedStyle(words.parentElement!).fontSize), weight: Number(getComputedStyle(words.parentElement!).fontWeight) }] : [];
      }));
      expect(found.length, `${path} has buttons`).toBeGreaterThan(0);
      if (path === made.mine) expect(found.filter(button => button.words === 'Accept answer')).toHaveLength(1);
      for (const { words, size, weight } of found) { if (size !== 15 || weight > 600) { wrong.push(`${path}: "${words}" is ${size}px, ${weight}`); } }
    }
    expect(wrong).toEqual([]);
  });
});

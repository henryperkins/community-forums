import { expect, test, type Page } from '@playwright/test';
import { NAME_ROW, SECTIONS_ROW, crushedLines, drawn, enlarge, fixture, holdScripts, printedOver, sideways, signInAs, smallestText, splitWords, zoomedFields, type Fixture } from './phone-layout-helpers';

/**
 * What holds on every page of the forum in the phone layout (ADR 0077), whatever
 * the page is for: it starts right under the sections, which stay in sight to
 * its end, its name stands at the margin, no text is smaller than 14px, nothing
 * is wider than the screen, a reader who doubles the size of the text still gets
 * whole words, each on ground of its own, and no field is small enough for an
 * iPhone to zoom in on it.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

// Most of these open every page, some at four sizes.
test.describe.configure({ timeout: 120_000 });

const HEADER = NAME_ROW + SECTIONS_ROW;
const MARGIN = 16;

let made: Fixture;
test.beforeAll(() => { made = fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the phone layout');
  // Each page asks once who is online, and that shares a visit limit with
  // /users-online, which these checks would reach by opening so many pages.
  await page.route('**/presence?format=json', (route) => route.abort());
});

/** Pages anyone can open, then the ones that need an account. */
const everyone = () => [
  '/', '/?view=newest', '/discussions', '/discussions?sort=newest', made.board,
  made.locked, made.solved, made.mine, made.wiki,
  '/search?q=missing', '/search?q=nothingmatchesthis', '/tags', '/tags/phone-questions', '/tags/phone-access', '/leaderboard', '/leaderboard?window=week', '/users-online',
  '/u/wren', '/u/wren?tab=threads', '/u/wren?tab=posts', '/u/bartholomew', '/u/wren/followers', '/privacy',
];
const members = () => [
  '/c/phone-attic', '/inbox', '/inbox?filter=unread', '/inbox?scope=for_you&order=commended', '/inbox?scope=needs_answer&order=commended', '/messages', made.talk, made.group, made.long, '/messages/new', '/notifications', '/feed', made.saved,
  '/u/perry', '/u/perry?tab=connections', '/?pane=connections', '/compose', `/compose?board=${made.board.split('/').pop()}`,
];

const settings = () => ['account', 'account/email', 'account/lifecycle', 'security', 'privacy', 'appearance', 'preferences', 'composing', 'notifications', 'sessions', 'blocks', 'boards', 'connections'].map((name) => `/settings/${name}`);

async function whole(page: Page, routes: string[]) {
  const broken: string[] = [];
  for (const route of routes) {
    expect((await page.goto(route))!.status(), route).toBe(200);
    await enlarge(page);
    const [wide, crushed, split, over] = [await sideways(page), await crushedLines(page, '.main'), await splitWords(page, '.main'), await printedOver(page, '.main')];
    if (wide > 0) { broken.push(`${route}: ${wide}px wider than the screen`); }
    for (const line of crushed) { broken.push(`${route}: lines touch in ${line}`); }
    for (const word of split) { broken.push(`${route}: ${word}`); }
    for (const pair of over) { broken.push(`${route}: ${pair} are drawn over each other`); }
  }
  return broken;
}

for (const width of [390, 320]) {
  test(`keeps every word whole when a member doubles the text at ${width}px`, async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width, height: 664 });
    expect(await whole(page, [...everyone(), ...members()])).toEqual([]);
  });

  test(`keeps every word whole when a visitor doubles the text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 664 });
    expect(await whole(page, everyone())).toEqual([]);
  });
}

test('starts under the sections, at the margin, in readable text', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  for (const route of [...everyone(), ...members()]) {
    expect((await page.goto(route))!.status(), route).toBe(200);
    // Two phones held upright, a tablet, and a phone on its side.
    for (const [width, height] of [[390, 664], [320, 664], [768, 1024], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const where = `${route} at ${width}px`;
      expect(await sideways(page), where).toBe(0);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      const { name } = await drawn(page, { name: '.main h1' });
      if (!name) { continue; }
      expect(name.top, `${where}: the name comes first`).toBeLessThanOrEqual(HEADER + 60);
      expect(name.left, where).toBeGreaterThanOrEqual(MARGIN - 1);
    }
  }
});

// A word that only a computer prints is a part of its own. Beside other words in a row of parts it loses the space it starts with, or gains the row's gap.
test('leaves one space before every word that a computer adds', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  const apart: string[] = [];
  for (const route of [...everyone(), ...members(), ...settings()]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await page.goto(route))!.status(), route).toBe(200);
    apart.push(...await page.evaluate((where) => Array.from(document.querySelectorAll<HTMLElement>('.wide-word, .wide-label')).flatMap((word) => {
      let row = word.parentElement!;
      while (getComputedStyle(row).display === 'contents') { row = row.parentElement!; }
      const beside = [word.previousSibling, word.nextSibling].some((node) => node?.nodeType === 3 && node.textContent!.trim() !== '');
      return word.checkVisibility({ visibilityProperty: true }) && /flex|grid/.test(getComputedStyle(row).display) && (beside || /^\s|\s$/.test(word.textContent!))
        ? [`${where}: ${row.textContent!.trim().replace(/\s+/g, ' ').slice(0, 60)}`] : [];
    }), route));
  }
  expect(apart).toEqual([]);
});

// Paper is read later and has nothing to ask for the rest, so a time that is drawn short is printed whole, upright or on its side.
test('prints a time whole that a screen shortens', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.emulateMedia({ media: 'print' });
  for (const [width, height] of [[718, 1000], [1000, 718]]) {
    await page.setViewportSize({ width, height });
    for (const route of [made.solved, '/messages', '/notifications', '/feed', '/u/wren', '/settings/blocks']) {
      await page.goto(route);
      const times = await page.locator('.main').evaluate((main) => Array.from(main.querySelectorAll('time:not(.row-time) > [aria-hidden="true"], time.phone-label')).map((short) => {
        const full = short.matches('time') ? short.previousElementSibling! : short.parentElement!.querySelector('.wide-word, .sr-only')!;
        const drawn = (el: Element) => el.getBoundingClientRect().width > 1;
        return { words: full.textContent!.trim(), full: drawn(full), short: drawn(short) };
      }));
      expect(times.length, `${route} at ${width}px`).toBeGreaterThan(0);
      for (const time of times) { expect(time, `${route} at ${width}px`).toMatchObject({ full: true, short: false }); }
    }
  }
});

// A dot is only a color, and a member's own colors take a page's colors away.
test('draws its dots in a member\'s own colors', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.emulateMedia({ forcedColors: 'active' });
  for (const [route, dots] of [['/inbox', '.unread-dot'], ['/users-online', '.presence-guidance-dot'], ['/users-online', '.main .avatar-wrap .presence-dot'], ['/u/wren', '.profile-avatar .presence-dot']]) {
    await page.goto(route);
    const lines = await page.locator(dots).evaluateAll((all) => all.map((dot) => parseFloat(getComputedStyle(dot).borderTopWidth)));
    expect(lines.length, `${route}: ${dots}`).toBeGreaterThan(0);
    expect(Math.min(...lines), `${route}: ${dots}`).toBeGreaterThan(0);
  }
});

// The header stays as long as the body it stands in, and some pages kept the body one screen tall.
test('keeps the sections in sight to the end of every page', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 390, height: 500 });
  const lost: string[] = [];
  let scrolled = 0;
  for (const route of [...everyone(), ...members(), ...settings()]) {
    expect((await page.goto(route))!.status(), route).toBe(200);
    if (route.startsWith('/compose')) { await expect(page.locator('[data-writing-layout="page"]')).toBeVisible(); continue; }
    const at = await page.evaluate(() => {
      const root = document.documentElement;
      window.scrollTo(0, root.scrollHeight);
      return { y: window.scrollY, below: root.scrollHeight - document.body.getBoundingClientRect().height, bar: document.querySelector('body > .forum-bar')!.getBoundingClientRect().bottom };
    });
    if (at.below > 1) { lost.push(`${route}: ${Math.round(at.below)}px of the page hang out of the body`); }
    if (at.y <= NAME_ROW) { continue; }
    scrolled++;
    if (Math.abs(at.bar - SECTIONS_ROW) > 1) { lost.push(`${route}: the header ends at ${at.bar}px`); }
  }
  expect(lost).toEqual([]);
  expect(scrolled, 'most pages are longer than the screen').toBeGreaterThan(30);
});

// The page is painted before its scripts have run, even when they are in the cache.
test.describe('while its scripts load', () => {
  /** Where each part of a page stands, by its first class or id. */
  const standing = (page: Page, parts: string) => page.locator(parts).evaluateAll((all) => all
    .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .map((el) => { const box = el.getBoundingClientRect(); return [el.id || el.className.toString().split(' ')[0], ...[box.left, box.top, box.width].map(Math.round)].join(' '); }));

  const pages: Array<[string, () => string, string]> = [
    ['a topic', () => made.solved, '.thread-study-head, .post, .post-body, .thread-study-tags, .thread-dock, .reply-composer .composer-box'],
    ['a topic opened from its last reply', () => `${made.mine}#latest`, '.post, .post-body, .thread-dock'],
    ['your profile settings', () => '/settings/account', '.settings-pane h2, .profile-media-panel .monogram, .settings-pane .field'],
  ];
  for (const [name, route, parts] of pages) {
    for (const width of [390, 320]) {
      test(`${name} holds still at ${width}px`, async ({ page }) => {
        await signInAs(page, 'admin@retro.test');
        await page.setViewportSize({ width, height: 664 });
        const release = await holdScripts(page);
        await page.goto(route(), { waitUntil: 'commit' });
        await expect(page.locator(parts).last()).toBeAttached();
        await expect(page.locator('html')).not.toHaveClass(/has-js/);
        let before = await standing(page, parts);
        await expect.poll(async () => { const now = await standing(page, parts); const same = now.join() === before.join(); before = now; return same; }).toBe(true);
        release();
        await expect(page.locator('html')).toHaveClass(/has-js/);
        await page.waitForLoadState('load');
        expect(before.length, 'there is something to hold still').toBeGreaterThan(3);
        await expect.poll(() => standing(page, parts)).toEqual(before);
      });
    }
  }

  test('New topic waits a moment and comes in as its page', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    const release = await holdScripts(page);
    await page.goto('/compose?board=phone-rows', { waitUntil: 'commit' });
    const [heading, title] = [page.getByRole('heading', { level: 1, name: 'New topic' }), page.getByRole('textbox', { name: 'Title' })];
    await expect(heading).toBeVisible();
    const at = await heading.boundingBox();
    expect(await title.isVisible(), 'a form that is about to move is not drawn yet').toBe(false);
    release();
    await expect(page.locator('.compose-topic-form[data-writing-layout="page"]')).toBeVisible();
    await expect(title).toBeVisible();
    expect(await heading.boundingBox()).toEqual(at);
  });

  test('unfolds what they would have folded when they never come', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    await holdScripts(page, true);
    await page.goto(made.solved);
    const folded = [page.locator('.post-report > details > summary').first(), page.locator('[id^="post-remove-"] > summary').first(), page.locator('.thread-restructure > summary')];
    for (const part of folded) { await expect(part).toBeHidden(); }
    for (const part of folded) { await expect(part).toBeVisible({ timeout: 6_000 }); }
    // The reply box opens when it is used, and has its button.
    const reply = page.locator('#reply');
    await expect(reply.getByRole('button', { name: 'Reply', exact: true })).toBeHidden();
    await reply.locator('textarea[name="body"]').tap();
    await expect(reply.getByRole('button', { name: 'Reply', exact: true })).toBeVisible();

    await page.goto('/settings/account');
    const upload = page.getByRole('button', { name: 'Upload photo' });
    await expect(upload).toBeHidden();
    await expect(upload).toBeVisible({ timeout: 6_000 });

    await page.goto('/compose?board=phone-rows');
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible({ timeout: 3_000 });
    await expect(page.getByRole('button', { name: 'Create topic' })).toBeVisible();
  });

  test('a topic that was turned down shows what to correct at once', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto('/compose?board=phone-rows');
    await expect(page.locator('.compose-topic-form[data-writing-layout="page"]')).toBeVisible();
    await holdScripts(page);
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST'),
      page.locator('.compose-topic-form').evaluate((form: HTMLFormElement) => {
        // Perry's saved draft lost its board, so name one, and leave the title too short.
        form.querySelector<HTMLOptionElement>('option[data-board-slug="phone-rows"]')!.selected = true;
        (form.elements.namedItem('title') as HTMLInputElement).value = 'No';
        form.submit(); // Past the browser's own check of the title's length.
      }),
    ]);
    expect(answer.status()).toBe(422);
    const title = page.locator('.compose-topic-form [name="title"]');
    await expect(title).toHaveValue('No');
    expect(await title.isVisible(), 'nothing waits when there is something to correct').toBe(true);
    await expect.poll(() => title.evaluate((el) => el === document.activeElement), 'and the reader is taken to it').toBe(true);
  });
});

// Every menu is a native fold or a plain link, so it has to work before any script does.
test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  /** Opens each menu and fold in turn, those inside another too, and names what a thumb can't reach. */
  const unreached = (page: Page) => page.evaluate(() => {
    const lost = new Set<string>();
    let folds = 0;
    const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getClientRects().length > 0;
    const name = (el: Element) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 40) || el.className.toString();
    const under = (el: Element) => {
      const box = Array.from(el.getClientRects()).find((r) => r.width > 0 && r.height > 0);
      if (!box) { return 'has no box'; }
      // Read out only.
      if (box.width <= 1.5 || box.height <= 1.5) { return ''; }
      if (box.left < -0.5 || box.right > window.innerWidth + 0.5) { return `goes from ${Math.round(box.left)} to ${Math.round(box.right)}px`; }
      const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!at) { return 'is off the screen'; }
      if (el.contains(at) || at.contains(el) || Array.from((el as HTMLInputElement).labels ?? []).some((label) => label.contains(at))) { return ''; }
      return `is under ${at.tagName.toLowerCase()}.${at.className.toString().split(' ')[0]}`;
    };
    const reach = (el: Element) => { if (under(el) === '') { return ''; } el.scrollIntoView({ block: 'center', inline: 'nearest' }); return under(el); };
    const open = (summary: HTMLElement, path: string[]) => {
      const fold = summary.parentElement as HTMLDetailsElement, was = fold.open, here = [...path, name(summary)];
      const say = (what: string) => { if (what) { lost.add(`${here.join(' > ')} ${what}`); } };
      folds++;
      say(reach(summary));
      if (!was) { summary.click(); if (!fold.open) { say('does not open'); return; } }
      const wider = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (wider > 0) { say(`makes the page ${wider}px wider`); }
      for (const el of Array.from(fold.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select, textarea, summary'))) {
        const owner = el.tagName === 'SUMMARY' ? el.parentElement!.parentElement!.closest('details') : el.closest('details');
        if (el === summary || owner !== fold || !shown(el)) { continue; }
        const how = reach(el);
        if (how) { say(`> ${name(el)} ${how}`); }
        if (el.tagName === 'SUMMARY') { open(el, here); }
      }
      fold.open = was;
    };
    for (const summary of Array.from(document.querySelectorAll('summary'))) {
      if (shown(summary) && !summary.parentElement!.parentElement!.closest('details')) { open(summary, []); }
    }
    return { lost: Array.from(lost), folds };
  });

  const readers: Array<[string, string, () => string[]]> = [
    ['the pages anyone can open', 'perry@retro.test', everyone],
    ['a member\'s own pages', 'perry@retro.test', () => [...members(), ...settings()]],
    ['what a moderator adds', 'admin@retro.test', () => [made.board, made.locked, made.solved, made.wiki, '/u/wren']],
  ];
  for (const [what, reader, routes] of readers) {
    test(`opens every menu inside the screen: ${what}`, async ({ page }) => {
      await signInAs(page, reader);
      await page.setViewportSize({ width: 320, height: 664 });
      const lost: string[] = [];
      let folds = 0;
      for (const route of routes()) {
        expect((await page.goto(route))!.status(), route).toBe(200);
        const at = await unreached(page);
        folds += at.folds;
        lost.push(...at.lost.map((what) => `${route}: ${what}`));
      }
      expect(lost).toEqual([]);
      expect(folds, 'there is something to open').toBeGreaterThan(routes().length * 2);
    });
  }

  test('selects topics in the Inbox', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/inbox');
    const boxes = page.locator('.thread-row-inbox input[type="checkbox"]'), done = page.locator('.inbox-sweep').getByRole('button', { name: 'Mark read' });
    await expect(boxes.first()).toBeHidden();
    await page.locator('.inbox-select-mode').click();
    await expect(boxes.first()).toBeVisible();
    await expect(done).toBeHidden();
    await boxes.first().check();
    await expect(done).toBeVisible();
    await done.click();
    await expect(page).toHaveURL(/\/inbox/);
    await expect(page.locator('.thread-row-inbox').first()).toBeVisible();
  });
});

// Rows and heads are put in another order for the eye, and that must not cost a keyboard reader a control:
// Chromium leaves a menu's summary out of the walk when its <details> is itself an item of a reordered box.
test.describe('with a keyboard', () => {
  /** Walks the page with Tab and names what never gets the focus. */
  async function walk(page: Page) {
    const stops = await page.evaluate(() => {
      const left = new Set(Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'))
        // A group of radio buttons is one stop, at the chosen one.
        .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getClientRects().length > 0
          && el.tabIndex >= 0 && !el.matches(':disabled, [type="radio"]:not(:checked)') && !el.closest('[inert]')));
      (window as unknown as { left: typeof left }).left = left;
      document.addEventListener('focusin', (event) => left.delete(event.target as HTMLElement));
      return left.size;
    });
    // Visit each stop with an ordinary Tab press. Focusing the reply box or
    // a disclosure can expose more controls, so allow a second pass.
    for (let step = 0; step < stops * 2 + 20; step++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => (window as unknown as { left: Set<HTMLElement> }).left.size === 0)) break;
    }
    const missed = await page.evaluate(() => Array.from((window as unknown as { left: Set<HTMLElement> }).left,
      (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`));
    return { stops, missed };
  }

  const readers: Array<[string, string, () => string[]]> = [
    ['the pages anyone can open', 'perry@retro.test', everyone],
    ['a member\'s own pages', 'perry@retro.test', () => [...members(), ...settings()]],
    ['what a moderator adds', 'admin@retro.test', () => [made.board, made.locked, made.solved, made.wiki, '/u/wren']],
  ];
  for (const [what, reader, routes] of readers) {
    test(`reaches every control: ${what}`, async ({ page }) => {
      await signInAs(page, reader);
      await page.setViewportSize({ width: 390, height: 664 });
      const missed: string[] = [];
      let stops = 0;
      for (const route of routes()) {
        expect((await page.goto(route))!.status(), route).toBe(200);
        await expect(page.locator('html')).toHaveClass(/has-js/);
        const at = await walk(page);
        stops += at.stops;
        missed.push(...at.missed.map((control) => `${route}: ${control}`));
      }
      expect(missed).toEqual([]);
      expect(stops, 'there is something to reach').toBeGreaterThan(routes().length * 12);
    });
  }
});

test('draws the line above a closing note from margin to margin on a tablet', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const [route, note] of [['/leaderboard', '.lb-note.phone-only'], ['/notifications', '.notification-prose.phone-only'], ['/?pane=connections', '.connections-note'], ['/tags/phone-questions', '[data-tag-follow-help]'], ['/settings/blocks', '.settings-pane .is-list > p.muted']]) {
    await page.goto(route);
    const at = await drawn(page, { note });
    expect([at.note?.left, at.note?.right], route).toEqual([MARGIN, 768 - MARGIN]);
    const words = await page.locator(note).first().evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect().width; });
    expect(words, `${route}: its words keep a readable measure`).toBeLessThanOrEqual(560);
  }
});

test('has no field that an iPhone would zoom in on', async ({ page }) => {
  const small: string[] = [];
  let fields = 0;
  const read = async (routes: string[]) => {
    for (const route of routes) {
      await page.setViewportSize({ width: 390, height: 664 });
      expect((await page.goto(route))!.status(), route).toBe(200);
      // Held upright, on the narrowest phone, and on its side, where a wide phone gets the computer layout.
      for (const [width, height] of [[390, 664], [320, 568], [932, 430]]) {
        await page.setViewportSize({ width, height });
        const seen = await zoomedFields(page);
        fields += seen.fields;
        for (const field of seen.small) { small.push(`${route} at ${width}px: ${field}`); }
      }
    }
  };
  await read(['/login', '/register', '/forgot', '/search', '/tags']);
  await signInAs(page, 'perry@retro.test');
  await read([...everyone(), ...members(), ...settings(), '/drafts']);
  expect(fields, 'the pages have fields to look at').toBeGreaterThan(300);
  expect(small).toEqual([]);
});

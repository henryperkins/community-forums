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

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', reducedMotion: 'reduce' });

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

test('draws the line above a closing note from margin to margin on a tablet', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const [route, note] of [['/leaderboard', '.lb-note.phone-only'], ['/notifications', '.notification-prose.phone-only'], ['/?pane=connections', '.connections-note'], ['/tags/phone-questions', '[data-tag-follow-help].phone-only'], ['/settings/blocks', '.settings-pane .is-list > p.muted']]) {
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

import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { evidenceShots, signIn } from './thread-member-safety-helpers';

/**
 * Lighter topic pages and small fixes in the thread view — Stage 4 of the
 * 9 December 2026 audit.
 *
 *   U17  A topic page prints its reactions once, in a template. A post's
 *        picker and its phone menu hold a link to the post's reaction page
 *        until they open, when app.js copies the reactions in with the
 *        reader's own pressed; without JavaScript the link is the control.
 *   U18  The breadcrumb, Back to Discussions and the Living Brief's links
 *        are 44px targets that leave their rows as tall as before; without
 *        JavaScript Topic tools stay closed until asked for at every width;
 *        the byline names the opener on every page; prose wraps "pretty".
 *   O3   A topic's last page ends with the next unread topic and Back to Inbox.
 *   O5   Each post's time links to its own address; on a phone a reply that
 *        continues the post above starts closer to it, its ⋯ still 44px.
 *
 * Runs against tests/browser/thread-navigation-fixture.php (Stage 3's), which
 * rebuilds its short topic and puts its reader's state back before every test.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-lighter-pages.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-lighter-pages.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
const shot = evidenceShots('docs/evidence/thread-view-stage4-2026-12-20');

/** The nine reactions every member is offered, in the picker's order. */
const REACTIONS = ['Commend', 'Heart', 'Laugh', 'Celebrate', 'Fire', 'Agree', 'Surprise', 'Sorrow', 'Insightful'];

type Navigation = {
  /** 431 posts: 22 pages of 20. */
  long_topic: string;
  /** Rebuilt before every test: alice asks, carol and alice answer, the reader replies last. */
  short_topic: string;
  short_topic_id: number;
  /** The short topic's posts in order; the last one is the reader's own. */
  short_posts: number[];
  /** Alice asks, Carol answers twice within ten minutes (her second reply is grouped), Alice replies. */
  grouped_topic: string;
  grouped_posts: number[];
};

let fixture: Navigation;

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Thread view Stage 4 evidence requires the local browser fixture.');
  }
  fixture = JSON.parse(execFileSync('php', ['tests/browser/thread-navigation-fixture.php', 'long-excerpt'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: database },
  }).toString().trim()) as Navigation;
});

async function signInReader(page: Page): Promise<void> {
  await signIn(page, 'stage3-reader');
}

/** The names the page's palette template offers, in order; one template or the count found. */
async function paletteNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const templates = document.querySelectorAll('template[data-reaction-palette]');
    if (templates.length !== 1) return [`${templates.length} palette templates`];
    return [...(templates[0] as HTMLTemplateElement).content.querySelectorAll('button.reaction')]
      .map((button) => button.getAttribute('data-label') ?? '');
  });
}

/** What holds a post's reactions in this layout: the toolbar's picker, or the ⋯ menu's group on touch. */
function reactionContainer(post: Locator, touch: boolean): Locator {
  return post.locator(touch ? '.post-menu-reactions' : '.reaction-menu');
}

/** Opens the reactions the way the layout offers them and returns what holds them. */
async function openReactions(post: Locator, touch: boolean): Promise<Locator> {
  if (touch) {
    await post.locator('[data-post-menu] > summary').click();
  } else {
    await post.hover();
    await post.locator('[data-reaction-picker] > summary').click();
  }
  return reactionContainer(post, touch);
}

test.describe('U17 · one reaction palette per page', () => {
  test('a picker holds one link until it opens, then every reaction with its name', async ({ page, isMobile }, info) => {
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const names = await paletteNames(page);
    expect(names.slice(0, 9)).toEqual(REACTIONS);

    const id = fixture.short_posts[1];
    const post = page.locator(`#p${id}`);
    // Both sit in closed disclosures, which a role query skips unless told not to.
    for (const container of [post.locator('.reaction-menu'), post.locator('.post-menu-reactions')]) {
      await expect(container.locator('form, button.reaction')).toHaveCount(0);
      await expect(container.getByRole('link', { name: 'Choose a reaction', includeHidden: true }))
        .toHaveAttribute('href', `/posts/${id}/react`);
    }

    // The keyboard opens it filled: the copy is made before the disclosure opens.
    const disclosure = post.locator(isMobile ? '[data-post-menu]' : '[data-reaction-picker]');
    const summary = disclosure.locator(':scope > summary');
    if (!isMobile) await post.hover();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(disclosure).toHaveAttribute('open', '');
    const container = reactionContainer(post, isMobile);
    const buttons = container.locator('button.reaction');
    await expect(buttons).toHaveCount(names.length);
    expect(await buttons.evaluateAll((all) => all.map((button) => button.getAttribute('data-label')))).toEqual(names);
    expect(await buttons.evaluateAll((all) => all.map((button) => [
      (button as HTMLButtonElement).form?.id, button.getAttribute('formaction'),
    ]))).toEqual(names.map(() => ['thread-reactions', `/posts/${id}/react`]));
    await expect(container.locator('a.reaction-menu-fallback')).toHaveCount(0);
    for (const name of REACTIONS) {
      await expect(container.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await page.mouse.move(1, 1);
    await shot(page, info, 'u17-palette-filled');

    // Escape still closes it and gives focus back to what opened it (Stage 1, D4).
    await page.keyboard.press('Escape');
    await expect(disclosure).not.toHaveAttribute('open', '');
    await expect(summary).toBeFocused();
  });

  test('a filled palette shows the reader’s own reactions and one that is on its way', async ({ page, isMobile }) => {
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const id = fixture.short_posts[1];
    const post = page.locator(`#p${id}`);
    const chip = post.locator('.reactions button.reaction[data-label="Fire"]');

    await (await openReactions(post, isMobile)).getByRole('button', { name: 'Fire', exact: true }).click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');

    // After a reload the chip is the only copy; the palette takes its state from it.
    await page.reload();
    await expect(post.locator('.reaction-menu button.reaction, .post-menu-reactions button.reaction')).toHaveCount(0);
    let container = await openReactions(post, isMobile);
    await expect(container.getByRole('button', { name: 'Fire', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(container.getByRole('button', { name: 'Heart', exact: true })).toHaveAttribute('aria-pressed', 'false');

    // Hold the next toggle. A palette opened while it is on its way marks
    // Fire as pending too, so a second press sends nothing.
    await page.reload();
    const sent: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/posts/${id}/react`, async (route) => {
      sent.push(route.request().method());
      await held;
      await route.continue();
    });
    try {
      await chip.click();
      await expect.poll(() => sent.length).toBe(1);
      container = await openReactions(post, isMobile);
      const fire = container.getByRole('button', { name: 'Fire', exact: true });
      await expect(fire).toHaveAttribute('aria-disabled', 'true');
      await expect(fire).toHaveAttribute('data-reaction-pending', '');
      await fire.click({ force: true });
      expect(sent).toHaveLength(1);

      // The answer releases every copy, the one made while it was on its way too.
      release();
      await expect(chip).toHaveCount(0);
      await expect(fire).not.toHaveAttribute('aria-disabled', 'true');
      await expect(fire).not.toHaveAttribute('data-reaction-pending', '');
      await expect(fire).toHaveAttribute('aria-pressed', 'false');
    } finally {
      release();
      await page.unroute(`**/posts/${id}/react`);
    }
  });
});

test.describe('U17 · the reaction page without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('a long unbroken excerpt leaves every reaction within the phone viewport', async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'Phone widths');
    await signInReader(page);
    await page.goto(`/posts/${fixture.short_posts[2]}/react`);
    await expect(page.locator('.reaction-page-excerpt')).toContainText('a1b2c3d4'.repeat(8));
    const options = page.locator('.reaction-page-options button');
    expect(await options.count()).toBeGreaterThanOrEqual(REACTIONS.length);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 667 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const option of await options.all()) {
        const box = (await option.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        // Emulated mobile bounding boxes can be fractional. Verify layout pixels directly.
        expect(await option.evaluate((button) => button.offsetHeight)).toBeGreaterThanOrEqual(44);
      }
      await shot(page, info, `u17-long-excerpt-${width}`);
    }
    await options.first().click();
    const post = page.locator(`#p${fixture.short_posts[2]}`);
    const chip = post.locator('.reactions button.reaction');
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await chip.click();
    await expect(post.locator(`#post-feedback-${fixture.short_posts[2]}[role="status"]`)).toHaveText('Reaction removed.');
    await expect(chip).toHaveCount(0);
  });

  test('a picker links to the post’s reaction page, which reacts and comes back to the post', async ({ page, isMobile }, info) => {
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const id = fixture.short_posts[1];
    const post = page.locator(`#p${id}`);

    const link = (await openReactions(post, isMobile)).getByRole('link', { name: 'Choose a reaction' });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.mouse.move(1, 1);
    await shot(page, info, 'u17-picker-link-native');
    await link.click();

    await expect(page).toHaveURL(new RegExp(`/posts/${id}/react$`));
    // The native link changes the URL before the new page's styles and
    // custom images finish loading. Measure the rendered controls.
    await page.waitForLoadState('load');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^React to .+’s reply$/);
    const group = page.getByRole('group', { name: 'Reactions' });
    for (const name of REACTIONS) {
      const button = group.getByRole('button', { name, exact: true });
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      expect(await button.evaluate((el) => el.offsetHeight), name).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByText('Choosing a reaction you have added removes it.')).toBeVisible();
    await shot(page, info, 'u17-reaction-page');

    await group.getByRole('button', { name: 'Heart', exact: true }).click();
    expect(new URL(page.url()).hash).toBe(`#p${id}`);
    await expect(post.locator(`#post-feedback-${id}[role="status"]`)).toHaveText('Reaction added.');
    await expect(post.locator('.reactions button.reaction[data-label="Heart"]')).toHaveAttribute('aria-pressed', 'true');

    // The page shows the reaction as the reader's own, and choosing it again removes it.
    await page.goto(`/posts/${id}/react`);
    await expect(group.getByRole('button', { name: 'Heart', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await shot(page, info, 'u17-reaction-page-pressed');
    await group.getByRole('button', { name: 'Heart', exact: true }).click();
    await expect(post.locator(`#post-feedback-${id}[role="status"]`)).toHaveText('Reaction removed.');
    await expect(post.locator('.reactions button.reaction[data-label="Heart"]')).toHaveCount(0);

    // Back to the post goes where it says.
    await page.goto(`/posts/${id}/react`);
    const back = page.getByRole('link', { name: 'Back to the post' });
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await back.click();
    expect(new URL(page.url()).hash).toBe(`#p${id}`);
  });
});

test.describe('U17 · a twenty-post page', () => {
  test('prints one palette, and no post holds more than three forms', async ({ page }) => {
    await signInReader(page);
    await page.goto(fixture.long_topic);
    const counts = await page.evaluate(() => ({
      palettes: document.querySelectorAll('template[data-reaction-palette]').length,
      posts: document.querySelectorAll('.post-stream article[data-post]').length,
      formsPerPost: [...document.querySelectorAll('.post-stream article[data-post]')].map((post) => post.querySelectorAll('form').length),
    }));
    expect(counts.palettes).toBe(1);
    expect(counts.posts).toBe(20);
    expect(Math.max(...counts.formsPerPost)).toBeLessThanOrEqual(3);
  });
});

/**
 * The height an element keeps when the given rules are switched off, beside its height now.
 * The rules go in a constructed style sheet, since the page's `style-src 'self'` refuses
 * the inline <style> that page.addStyleTag writes.
 */
async function heightWithout(page: Page, element: Locator, css: string): Promise<{ now: number; without: number }> {
  const now = (await element.boundingBox())!.height;
  await page.evaluate((rules) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(rules);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, css);
  const without = (await element.boundingBox())!.height;
  await page.evaluate(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1); });
  return { now, without };
}

/**
 * Switches off anything that makes a topic's crumbs taller than their text on a
 * screen wider than 760px, where this stage makes them 44px targets (thread-view
 * audit U18). On a phone the board's crumb was a 44px row before this stage
 * (theme.css), so there only padding and margins are switched off.
 */
const CRUMB_REACH_OFF = '@media (width > 760px) { .forum-subheader .breadcrumb a { min-block-size: 0 !important; } }'
  + ' .forum-subheader .breadcrumb a { padding-block: 0 !important; margin-block: 0 !important; }';

test.describe('U18 · 44px links that keep their rows', () => {
  test('the breadcrumb and Back to Discussions are 44px links, and the subheader does not grow', async ({ page }, info) => {
    await signInReader(page);
    await page.goto(`${fixture.short_topic}?return=${encodeURIComponent('/discussions')}`);
    const links = page.locator('.forum-subheader :is(.breadcrumb a, .discussion-return)');
    let visible = 0;
    for (const link of await links.all()) {
      if (!(await link.isVisible())) continue;
      visible += 1;
      expect((await link.boundingBox())!.height, await link.innerText()).toBeGreaterThanOrEqual(44);
    }
    expect(visible).toBeGreaterThanOrEqual(2);
    // With Back to Discussions on a row of its own under the crumbs, the
    // subheader is exactly as tall as with the crumbs' padding switched off.
    const subheader = page.locator('.forum-subheader');
    const { now, without } = await heightWithout(page, subheader, CRUMB_REACH_OFF);
    expect(Math.abs(now - without)).toBeLessThanOrEqual(0.5);
    await shot(page, info, 'u18-breadcrumb');

    // A board name as long as the forum allows (80 characters) wraps as it did
    // before, and the subheader is still exactly as tall.
    if (info.project.name === 'desktop') {
      await page.setViewportSize({ width: 900, height: 800 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    const board = page.locator('.forum-subheader .breadcrumb-board');
    await board.evaluate((link) => {
      // Give both measurements the same wrapping constraint across system fonts.
      link.style.maxInlineSize = '24ch';
      link.lastChild!.textContent = 'Long board name '.repeat(5);
    });
    const lines = await board.evaluate((link) => {
      const range = document.createRange();
      range.selectNodeContents(link.lastChild!);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });
    expect(lines, 'the long name wraps').toBeGreaterThan(1);
    const long = await heightWithout(page, subheader, CRUMB_REACH_OFF);
    expect(Math.abs(long.now - long.without)).toBeLessThanOrEqual(0.5);
    for (const link of await page.locator('.forum-subheader .breadcrumb a').all()) {
      if (await link.isVisible()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await shot(page, info, 'u18-breadcrumb-long-board-name');

    // The rule stays on the topic page. A tag's page, whose crumb a heading
    // follows in the subheader, keeps the crumb and the height it had.
    await page.goto('/tags/keyboards');
    const tag = await heightWithout(page, page.locator('.forum-subheader'),
      '.forum-subheader .breadcrumb a { min-block-size: 0 !important; padding-block: 0 !important; margin-block: 0 !important; }');
    expect(Math.abs(tag.now - tag.without)).toBeLessThanOrEqual(0.5);
  });

  test('the Living Brief’s label link, Where this came from and its sources are 44px targets', async ({ page }, info) => {
    const intelligence = JSON.parse(execFileSync('php', ['tests/browser/thread-intelligence-fixture.php', 'reset-brief', info.project.name === 'mobile' ? 'mobile' : 'desktop'], {
      cwd: repoRoot,
      env: { ...process.env, DB_DATABASE: database },
    }).toString()) as { brief: { path: string } };
    await signInReader(page);
    await page.goto(intelligence.brief.path);
    const brief = page.locator('.living-brief');
    await expect(brief).toBeVisible();
    const label = brief.locator('.living-brief-label a');
    const summary = brief.locator('.living-brief-provenance > summary');
    for (const target of [label, summary]) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // The card keeps its rhythm: the two targets give back exactly the height they add.
    const { now, without } = await heightWithout(page, brief,
      '.living-brief-label a, .living-brief-provenance > summary { min-block-size: 0 !important; padding-block: 0 !important; margin-block: 0 !important; }');
    expect(Math.abs(now - without)).toBeLessThanOrEqual(0.5);

    await summary.click();
    const sources = brief.locator('.living-brief-sources a');
    expect(await sources.count()).toBeGreaterThan(0);
    for (const source of await sources.all()) {
      expect((await source.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await brief.scrollIntoViewIfNeeded();
    await shot(page, info, 'u18-brief-targets');
  });

  test('every page names who opened the topic, and post paragraphs wrap pretty', async ({ page }) => {
    await signInReader(page);
    await page.goto(`${fixture.long_topic}?page=2`);
    await expect(page.locator('.thread-byline')).toHaveText(/^Opened by \S.* · /);
    const wrap = await page.locator('.post-stream .post-body p').first().evaluate((paragraph) => {
      const style = getComputedStyle(paragraph);
      return style.getPropertyValue('text-wrap-style') || style.getPropertyValue('text-wrap');
    });
    expect(wrap).toContain('pretty');
  });
});

test.describe('U18 · Topic tools without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('stay closed at every width until the head’s link opens them, and its close link shuts them', async ({ page }, info) => {
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const tools = page.locator('[data-topic-tools]');
    await expect(tools).toBeHidden();
    const open = page.locator('a[data-topic-tools-fallback]');
    await expect(open).toBeVisible();
    await open.click();
    expect(new URL(page.url()).hash).toBe(`#topic-tools-${fixture.short_topic_id}`);
    await expect(tools).toBeVisible();
    await shot(page, info, 'u18-topic-tools-native');
    await tools.locator('a[data-topic-tools-fallback-close]').click();
    await expect(tools).toBeHidden();
    await expect(open).toBeVisible();
  });
});

test.describe('O3 · what to read next', () => {
  test('Next unread keeps its title and count at 200% text on narrow phones', async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'Phone widths');
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const next = page.locator('.thread-next');
    const title = next.locator('.thread-next-title');
    await expect(title).toHaveText(/\S/);
    await expect(next.locator('.thread-next-count')).toHaveText(/^\(\d+ new\)$/);
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 667 });
      await next.scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await next.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
      expect((await title.boundingBox())!.width).toBeGreaterThan(40);
      for (const link of await next.getByRole('link').all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await shot(page, info, `o3-next-200-${width}`);
    }
  });

  test('a topic’s last page offers the next unread topic and the Inbox as 44px links', async ({ page }, info) => {
    await signInReader(page);
    // The long topic's first page is not its last: no next step there.
    await page.goto(fixture.long_topic);
    await expect(page.getByRole('navigation', { name: 'What to read next' })).toHaveCount(0);

    await page.goto(fixture.short_topic);
    const next = page.getByRole('navigation', { name: 'What to read next' });
    await expect(next).toBeVisible();
    // The reader stopped at reply 225 of the long topic, so something is unread;
    // which topic tops the Unread view depends on what ran before this spec.
    const unread = next.getByRole('link', { name: /^Next unread: / });
    await expect(unread).toHaveText(/^Next unread: \S.* \(\d+ new\)$/);
    const href = (await unread.getAttribute('href')) ?? '';
    expect(href).toMatch(/^\/t\/\d+-[^?#]+\?unread=1$/);
    const title = ((await unread.locator('.thread-next-title').textContent()) ?? '').trim();
    const inbox = next.getByRole('link', { name: 'Back to Inbox' });
    await expect(inbox).toHaveAttribute('href', '/inbox');
    for (const link of [unread, inbox]) {
      expect((await link.boundingBox())!.height, await link.innerText()).toBeGreaterThanOrEqual(44);
    }
    // Only the title may shorten: the row never runs past its box.
    await expect(unread.locator('.thread-next-title')).toHaveCSS('text-overflow', 'ellipsis');
    expect(await next.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
    // At the bottom of the page the reply box does not cover the row.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const dock = page.locator('.thread-dock');
    if (await dock.isVisible()) {
      const rowBox = (await next.boundingBox())!;
      const dockBox = (await dock.boundingBox())!;
      expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(dockBox.y + 0.5);
    }
    await shot(page, info, 'o3-next-step');

    await unread.click();
    await expect(page.locator('h1.thread-study-title')).toHaveText(title);
  });
});

test.describe('O5 · lighter repeated chrome', () => {
  test('each post’s time links to the post’s own address', async ({ page }) => {
    await signInReader(page);
    await page.goto(fixture.grouped_topic);
    const second = fixture.grouped_posts[2];
    const link = page.locator(`#p${second} .post-head a.post-time-link`);
    await expect(link).toHaveAttribute('href', `${fixture.grouped_topic}#p${second}`);
    await expect(link.locator('time.post-time')).toHaveCount(1);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`#p${second}$`));
  });

  test('on a phone a grouped reply starts closer to the post above, its ⋯ a 44px target clear of both', async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'The tighter run is a phone layout.');
    await signInReader(page);
    await page.goto(fixture.grouped_topic);
    const [, , second, last] = fixture.grouped_posts;
    await expect(page.locator(`#p${second}`)).toHaveClass(/\bpost-grouped\b/);
    await expect(page.locator(`#p${last}`)).not.toHaveClass(/\bpost-grouped\b/);

    /** From the end of the post above's content to the first line of this post's body. */
    const gapAbove = (id: number) => page.locator(`#p${id}`).evaluate((post) => {
      const above = post.previousElementSibling as HTMLElement;
      const aboveEnd = above.getBoundingClientRect().bottom - parseFloat(getComputedStyle(above).paddingBottom);
      const body = post.querySelector('.post-body')!.getBoundingClientRect();
      const menu = post.querySelector('[data-post-menu] > summary')!.getBoundingClientRect();
      const time = post.querySelector('.post-time-link')!.getBoundingClientRect();
      return { gap: body.top - aboveEnd, aboveEnd, bodyTop: body.top, menu: { top: menu.top, bottom: menu.bottom, height: menu.height, left: menu.left }, timeRight: time.right };
    });
    const grouped = await gapAbove(second);
    const ungrouped = await gapAbove(last);
    // 12px left below the post above, a 32px time row and the 8px row gap.
    expect(grouped.gap, JSON.stringify(grouped)).toBeLessThanOrEqual(53);
    expect(grouped.gap).toBeLessThan(ungrouped.gap - 20);
    // The ⋯ keeps its 44px and rises only into the space the post above leaves.
    expect(grouped.menu.height).toBeGreaterThanOrEqual(44);
    expect(grouped.menu.top).toBeGreaterThanOrEqual(grouped.aboveEnd - 0.5);
    expect(grouped.menu.bottom).toBeLessThanOrEqual(grouped.bodyTop + 0.5);
    expect(grouped.timeRight).toBeLessThanOrEqual(grouped.menu.left);
    // The picture centres the grouped reply, under the reply it continues.
    await page.locator(`#p${second}`).evaluate((post) => post.scrollIntoView({ block: 'center' }));
    await shot(page, info, 'o5-grouped-reply');

    // After an accepted answer, a card with its own edge, the reply keeps its
    // 44px row and its ⋯ stays clear of the card.
    const afterCard = await page.locator(`#p${second}`).evaluate((post) => {
      const above = post.previousElementSibling as HTMLElement;
      above.classList.add('post-accepted');
      const menu = post.querySelector('[data-post-menu] > summary')!.getBoundingClientRect();
      return { menuTop: menu.top, cardBottom: above.getBoundingClientRect().bottom, head: post.querySelector('.post-head')!.getBoundingClientRect().height };
    });
    expect(afterCard.menuTop, JSON.stringify(afterCard)).toBeGreaterThanOrEqual(afterCard.cardBottom);
    expect(afterCard.head).toBeGreaterThanOrEqual(44);
  });
});

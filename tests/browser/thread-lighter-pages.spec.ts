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
};

let fixture: Navigation;

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Thread view Stage 4 evidence requires the local browser fixture.');
  }
  fixture = JSON.parse(execFileSync('php', ['tests/browser/thread-navigation-fixture.php'], {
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
    for (const container of [post.locator('.reaction-menu'), post.locator('.post-menu-reactions')]) {
      await expect(container.locator('form')).toHaveCount(0);
      await expect(container.getByRole('link', { name: 'Choose a reaction' })).toHaveAttribute('href', `/posts/${id}/react`);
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
    expect(await container.locator('form').evaluateAll((forms) => forms.map((form) => form.getAttribute('action'))))
      .toEqual(names.map(() => `/posts/${id}/react`));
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
    await expect(post.locator('.reaction-menu form, .post-menu-reactions form')).toHaveCount(0);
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
      await expect(fire.locator('xpath=..')).toHaveAttribute('data-reaction-pending', '');
      await fire.click({ force: true });
      expect(sent).toHaveLength(1);

      // The answer releases every copy, the one made while it was on its way too.
      release();
      await expect(chip).toHaveCount(0);
      await expect(fire).not.toHaveAttribute('aria-disabled', 'true');
      await expect(fire.locator('xpath=..')).not.toHaveAttribute('data-reaction-pending', '');
      await expect(fire).toHaveAttribute('aria-pressed', 'false');
    } finally {
      release();
      await page.unroute(`**/posts/${id}/react`);
    }
  });
});

test.describe('U17 · the reaction page without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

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
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^React to .+’s reply$/);
    const group = page.getByRole('group', { name: 'Reactions' });
    for (const name of REACTIONS) {
      const button = group.getByRole('button', { name, exact: true });
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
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

import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { evidenceShots, setWysiwygComposer, signIn } from './thread-member-safety-helpers';

/**
 * Navigation, feedback and structure in the thread view — Stage 3 of the
 * 9 December 2026 audit.
 *
 *   U5   A long topic's pager shows the pages near the reader's and both ends,
 *        in one row on a phone; the head says which page is open and jumps to
 *        the first unread reply.
 *   U6   Skip to reply, the second stop from the top of the page, opens the
 *        reply box and puts the caret in it.
 *   U7   A reaction, a reply and an edit each say what they did, inside the
 *        post they changed.
 *
 * Every control is a plain link or form first, so the cases that do not test
 * a script run with JavaScript on and off, in both projects.
 *
 * Runs against tests/browser/thread-navigation-fixture.php, which puts its
 * reader's state back before every test.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-navigation.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-navigation.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
const shot = evidenceShots('docs/evidence/thread-view-stage3-2026-12-20');

type Navigation = {
  /** stage3-reader@retro.test, password123. */
  reader: string;
  /** 431 posts: 22 pages of 20. The reader has read up to reply 225. */
  long_topic: string;
  /** Reply 226, the first unread reply, on page 12. */
  first_unread_post: number;
  /** Rebuilt before every test: alice asks, carol and alice answer, the reader replies last. */
  short_topic: string;
  short_topic_id: number;
  /** The short topic's posts in order; the last one is the reader's own. */
  short_posts: number[];
};

let fixture: Navigation;

test.beforeEach(({ baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname)) {
    throw new Error('Thread navigation evidence requires the local browser fixture.');
  }
  fixture = JSON.parse(execFileSync('php', ['tests/browser/thread-navigation-fixture.php'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: database },
  }).toString().trim()) as Navigation;
});

async function signInReader(page: Page): Promise<void> {
  await signIn(page, 'stage3-reader');
}

/**
 * Opens the reactions the way the layout offers them: the toolbar's picker
 * under a mouse, the ⋯ menu's React group on touch. Returns what holds them.
 */
async function openReactions(post: Locator, touch: boolean): Promise<Locator> {
  if (touch) {
    const menu = post.locator('[data-post-menu]');
    await menu.locator(':scope > summary').click();
    return menu.getByRole('group', { name: 'React' });
  }
  await post.hover();
  const picker = post.locator('[data-reaction-picker]');
  await picker.locator(':scope > summary').click();
  return picker.locator('.reaction-menu');
}

/** The pager as a reader sees it: "‹", "›", page numbers and "…", visible items only. */
async function visibleStrip(pager: Locator): Promise<string> {
  return pager.locator('a.page, span.page, span.page-gap').evaluateAll(nodes => nodes
    .filter(node => (node as HTMLElement).checkVisibility({ visibilityProperty: true }))
    .map(node => node.matches('[rel=prev]') ? '‹' : node.matches('[rel=next]') ? '›' : (node.textContent ?? '').replace('Page', '').trim())
    .join(' '));
}

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';

  test.describe(`U5 · the topic pager with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('shows the pages near the open one and both ends, in one row', async ({ page, isMobile }, info) => {
      await signInReader(page);
      await page.goto(`${fixture.long_topic}?page=12`);
      const pager = page.getByRole('navigation', { name: 'Topic pages' });
      await expect(pager.locator('.pagination-count')).toHaveText('Page 12 of 22');
      expect(await visibleStrip(pager)).toBe(isMobile ? '‹ 1 … 12 … 22 ›' : '‹ 1 … 11 12 13 … 22 ›');
      await expect(pager.locator('[aria-current="page"]')).toHaveText('Page 12');

      const viewport = page.viewportSize()!;
      const boxes = await pager.locator('a.page, span.page').evaluateAll(nodes => nodes
        .filter(node => (node as HTMLElement).checkVisibility({ visibilityProperty: true }))
        .map(node => node.getBoundingClientRect().toJSON() as DOMRect));
      expect(new Set(boxes.map(box => Math.round(box.top))).size, 'one row of pages').toBe(1);
      for (const box of boxes) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(viewport.width);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }

      // Near the ends the window fills in rather than hiding one page behind "…".
      await page.goto(`${fixture.long_topic}?page=4`);
      expect(await visibleStrip(pager)).toBe(isMobile ? '‹ 1 … 4 … 22 ›' : '‹ 1 2 3 4 5 … 22 ›');
      await page.goto(`${fixture.long_topic}?page=20`);
      expect(await visibleStrip(pager)).toBe(isMobile ? '‹ 1 … 20 21 22 ›' : '‹ 1 … 19 20 21 22 ›');

      if (javaScriptEnabled) {
        await page.goto(`${fixture.long_topic}?page=12`);
        await pager.scrollIntoViewIfNeeded();
        await shot(page, info, '01-pager-page-12');
      }
    });

    test('the head says which page is open and jumps to the first unread reply', async ({ page }, info) => {
      await signInReader(page);
      await page.goto(fixture.long_topic);
      const position = page.locator('.thread-head .thread-position');
      await expect(position).toContainText('Page 1 of 22');
      if (javaScriptEnabled) {
        await shot(page, info, '02-position-page-1');
      }

      await position.getByRole('link', { name: 'Jump to first unread' }).click();
      await expect(page).toHaveURL(url => url.searchParams.get('page') === '12' && url.hash === '#first-unread');
      const divider = page.locator('#first-unread');
      await expect(divider).toBeInViewport();
      await expect(page.locator(`#p${fixture.first_unread_post}`)).toBeInViewport();
      await expect(position).toContainText('Page 12 of 22');
      if (javaScriptEnabled) {
        await shot(page, info, '03-jumped-to-first-unread');
      }
    });
  });

  test.describe(`U6 · Skip to reply with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('Tab, Tab and Enter from the top of the page reach the reply box', async ({ page }, info) => {
      await signInReader(page);
      await page.goto(`${fixture.long_topic}?page=3`);
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to reply' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      if (javaScriptEnabled) {
        await shot(page, info, '04-skip-to-reply-focused');
      }

      await page.keyboard.press('Enter');
      const editor = page.locator('textarea[id^="composer-body-reply-thread-"]');
      await expect(editor).toBeFocused();
      await expect(editor).toBeInViewport();
      if (javaScriptEnabled) {
        // The enhanced link opens the dock itself rather than following the fragment.
        await expect(page.locator('form#reply')).toHaveClass(/\bis-expanded\b/);
        expect(new URL(page.url()).hash).toBe('');
        await shot(page, info, '05-skip-to-reply-opened');
      } else {
        expect(new URL(page.url()).hash).toMatch(/^#composer-body-reply-thread-\d+$/);
      }
      await page.keyboard.type('Straight to the reply box.');
      await expect(editor).toHaveValue('Straight to the reply box.');
    });
  });
}

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';

  test.describe(`U7 · what a reaction, a reply and an edit did, with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('a reaction says it was added and removed', async ({ page, isMobile }, info) => {
      await signInReader(page);
      await page.goto(fixture.short_topic);
      const target = fixture.short_posts[1];
      const post = page.locator(`#p${target}`);
      const chip = post.locator('.reactions button.reaction[data-label="Heart"]');

      await (await openReactions(post, isMobile)).getByRole('button', { name: 'Heart', exact: true }).click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      if (javaScriptEnabled) {
        // The page stays put; the live region says what the tap did.
        await expect(page.locator('[data-reaction-announcer]')).toHaveText('Reaction added.');
        expect(new URL(page.url()).hash).toBe('');
      } else {
        // The form post comes back to the post, and the post says what happened.
        expect(new URL(page.url()).hash).toBe(`#p${target}`);
        const message = post.locator(`#post-feedback-${target}[role="status"]`);
        await expect(message).toHaveText('Reaction added.');
        await expect(message).toBeInViewport();
        await shot(page, info, '06-reaction-added-native');
      }

      await chip.click();
      if (javaScriptEnabled) {
        await expect(page.locator('[data-reaction-announcer]')).toHaveText('Reaction removed.');
        await expect(chip).toHaveCount(0);
      } else {
        await expect(post.locator(`#post-feedback-${target}[role="status"]`)).toHaveText('Reaction removed.');
        await expect(chip).toHaveCount(0);
      }
    });

    test('a reply says it was posted, inside the new post', async ({ page }, info) => {
      await signInReader(page);
      await page.goto(fixture.short_topic);
      const form = page.locator('form#reply');
      const editor = form.locator('textarea[name="body"]');
      await editor.click();
      await editor.fill('Mine is a hand-me-down with a sticky space bar too.');
      await form.getByRole('button', { name: 'Reply', exact: true }).click();
      await page.waitForURL(url => /^#p\d+$/.test(url.hash));
      const id = Number(new URL(page.url()).hash.slice(2));
      expect(fixture.short_posts).not.toContain(id);

      const message = page.locator(`#p${id} #post-feedback-${id}[role="status"]`);
      await expect(message).toHaveText('Reply posted.');
      await expect(message).toBeInViewport();
      if (javaScriptEnabled) {
        // The enhanced page hands focus to the message, so a screen reader says it.
        await expect(message).toBeFocused();
        await shot(page, info, '07-reply-posted');
      }
      // Only the post it names carries the message.
      await expect(page.locator('[data-thread-feedback]')).toHaveCount(1);
    });

    test('an edit says the changes were saved, inside the post', async ({ page, isMobile }, info) => {
      await signInReader(page);
      await page.goto(fixture.short_topic);
      const own = fixture.short_posts[3];
      const post = page.locator(`#p${own}`);
      if (javaScriptEnabled) {
        if (isMobile) {
          await post.locator('[data-post-menu] > summary').click();
          await post.locator('[data-post-menu] [data-post-disclosure-open]').filter({ hasText: 'Edit' }).click();
        } else {
          await post.hover();
          await post.locator('.post-toolbar > [data-post-disclosure-open]').click();
        }
      } else {
        await post.locator(`#post-edit-${own} > summary`).click();
      }
      const editor = post.locator(`#post-edit-${own} textarea[name="body"]`);
      await editor.fill('The one that came with my desk. Its space bar sticks less after a clean.');
      await post.locator(`#post-edit-${own}`).getByRole('button', { name: 'Save changes', exact: true }).click();
      await page.waitForURL(url => url.hash === `#p${own}`);

      const message = post.locator(`#post-feedback-${own}[role="status"]`);
      await expect(message).toHaveText('Changes saved.');
      await expect(message).toBeInViewport();
      await expect(post.locator('.post-body')).toContainText('sticks less after a clean');
      if (javaScriptEnabled) {
        await expect(message).toBeFocused();
        await shot(page, info, '08-changes-saved');
      }
    });
  });
}

test.describe('U6 · Skip to reply with the rich editor', () => {
  // Production runs the WYSIWYG composer, whose textarea is hidden: a bare
  // fragment link would focus nothing there.
  test.beforeEach(() => setWysiwygComposer(true));
  test.afterEach(() => setWysiwygComposer(false));

  test('opens the dock and focuses the rich editor', async ({ page }) => {
    await signInReader(page);
    await page.goto(`${fixture.long_topic}?page=3`);
    const rich = page.locator('form#reply [contenteditable="true"]');
    await expect(rich).toBeAttached();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to reply' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rich).toBeFocused();
    await expect(page.locator('form#reply')).toHaveClass(/\bis-expanded\b/);
    await page.keyboard.type('Rich and ready.');
    await expect(rich).toContainText('Rich and ready.');
  });
});

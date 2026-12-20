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

import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { evidenceShots, setWysiwygComposer, signIn } from './thread-member-safety-helpers';

/**
 * Navigation, feedback and structure in the thread view — Stage 3 of the
 * 9 December 2026 audit.
 *
 *   U4   The reply box folds away at any width, by Minimize or by Escape, and
 *        keeps its draft; on a wide screen it never takes half the window.
 *   U5   A long topic's pager shows the pages near the reader's and both ends,
 *        in one row on a phone; the head says which page is open and jumps to
 *        the first unread reply.
 *   U6   Skip to reply, the second stop from the top of the page, opens the
 *        reply box and puts the caret in it.
 *   U7   A reaction, a reply and an edit each say what they did, inside the
 *        post they changed.
 *   U8   A topic's tags follow its opening post, so a phone's first screen
 *        reaches the post's first lines.
 *   U9   "Mark unread from here" in a post's menu sets the reader's place to
 *        just before that post and returns to the board.
 *   U10  A locked topic shows one Locked chip and says it is locked under its
 *        head and in place of the reply box. A member may react there but not
 *        edit or delete (owner decision 2, reactions only).
 *   U15  A new member's rank reads "Newcomer" (owner decision 7).
 *   U16  Catch me up counts the replies it lists ("First 6 of 205 new
 *        replies"), keeps its summary whole in two lines, and where the
 *        first new reply is on another page starts with the way there.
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
  /** Tagged Keyboards and Ergonomics; its title takes two lines on a 390px phone. */
  tagged_topic: string;
  /** Its opening post (three lines of text on that phone) and one reply. */
  tagged_posts: number[];
  /** Locked with its status Open: alice asks, the reader replies, carol replies. */
  locked_topic: string;
  /** The locked topic's posts in order; index 1 is the reader's own reply. */
  locked_posts: number[];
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
  let choices: Locator;
  if (touch) {
    const menu = post.locator('[data-post-menu]');
    await menu.locator(':scope > summary').click();
    choices = menu.getByRole('group', { name: 'React' });
  } else {
    await post.hover();
    const picker = post.locator('[data-reaction-picker]');
    await picker.locator(':scope > summary').click();
    choices = picker.locator('.reaction-menu');
  }
  // Without JavaScript the picker links to the post's reaction page, which
  // offers the same reactions (thread-view audit U17).
  const page = post.page();
  if (!(await page.evaluate(() => document.documentElement.classList.contains('has-js')).catch(() => false))) {
    await choices.getByRole('link', { name: 'Choose a reaction' }).click();
    return page.getByRole('group', { name: 'Reactions' });
  }
  return choices;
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
          await post.locator('.post-toolbar-quick > [data-post-disclosure-open]').click();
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

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';

  test.describe(`U9 · Mark unread from here, with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('a reply\'s menu marks the topic unread from that reply and returns to the board', async ({ page, isMobile }, info) => {
      await signInReader(page);
      // Opening the topic reads it to the end.
      await page.goto(fixture.short_topic);
      const target = fixture.short_posts[1];
      const post = page.locator(`#p${target}`);
      const menu = post.locator('[data-post-menu]');
      if (!isMobile) await post.hover();
      await menu.locator(':scope > summary').click();
      await expect(menu).toHaveAttribute('open', '');
      const markUnread = menu.getByRole('button', { name: 'Mark unread from here', exact: true });
      await expect(markUnread).toBeVisible();
      if (javaScriptEnabled) await shot(page, info, '12-mark-unread-menu');

      await markUnread.click();
      await page.waitForURL(url => url.pathname === '/c/general');
      expect(new URL(page.url()).hash).toBe(`#board-topic-${fixture.short_topic_id}`);
      const row = page.locator(`#board-topic-${fixture.short_topic_id}`);
      await expect(row).toHaveAttribute('href', /[?&]unread=1(&|$)/);
      // The message stands in the topic's own row, where the return lands; the
      // page does not print it a second time. The enhanced page hands it focus,
      // so a screen reader says it.
      const message = page.locator(`li:has(> .thread-row-main #board-topic-${fixture.short_topic_id}) [data-thread-feedback][role="status"]`);
      await expect(message).toHaveText('Topic marked unread from Carol Chen’s reply.');
      if (javaScriptEnabled) await expect(message).toBeFocused();
      await expect(message).toBeInViewport();
      await expect(row).toBeInViewport();
      await expect(page.locator('.flash')).toHaveCount(1);
      await shot(page, info, javaScriptEnabled ? '13-marked-unread' : '13-marked-unread-native');

      // The row opens the topic at the reply the reader chose.
      await row.click();
      await page.waitForURL(url => url.hash === '#first-unread');
      await expect(page.locator('article[data-first-unread="1"]')).toHaveAttribute('id', `p${target}`);
    });
  });
}

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';

  test.describe(`U10 · a locked topic, with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('says it is locked once under its head and again in place of the reply box', async ({ page }, info) => {
      await signInReader(page);
      await page.goto(fixture.locked_topic);
      const head = page.locator('header.thread-head');
      // One chip: the workflow's "Open" would contradict it.
      await expect(head.locator('.thread-study-chips > *')).toHaveText(['Locked']);
      await expect(head.locator('[data-thread-status]')).toHaveCount(0);

      // A member who cannot moderate the board is told what still works (owner decision 2).
      const sentence = 'This topic is locked. You can still react, but replies, edits and deletions are closed.';
      const headNotice = head.locator(':scope > .thread-lock-notice');
      await expect(headNotice).toHaveText(sentence);
      await expect(headNotice.locator('svg.icon-lock')).toBeVisible();
      await expect(headNotice).toBeInViewport();
      // Nothing offers a reply that cannot be sent.
      await expect(page.locator('form#reply')).toHaveCount(0);
      await expect(page.locator('[data-skip-to-reply]')).toHaveCount(0);
      await shot(page, info, javaScriptEnabled ? '14-locked-topic' : '14-locked-topic-native');

      const footNotice = page.locator('.joinbar.thread-lock-notice');
      await expect(footNotice).toHaveText(sentence);
      await footNotice.scrollIntoViewIfNeeded();
      // In both places the mark leads the words, on their first line, rather
      // than standing at the far edge or dropping under them.
      for (const notice of [headNotice, footNotice]) {
        const mark = await notice.locator('svg.icon-lock').boundingBox();
        const words = notice.locator(':scope > span');
        const box = await words.boundingBox();
        const lineHeight = await words.evaluate(node => parseFloat(getComputedStyle(node).lineHeight));
        expect(mark).not.toBeNull();
        expect(box).not.toBeNull();
        expect(box!.x - (mark!.x + mark!.width)).toBeGreaterThanOrEqual(0);
        expect(box!.x - (mark!.x + mark!.width)).toBeLessThanOrEqual(16);
        expect(Math.abs((mark!.y + mark!.height / 2) - (box!.y + lineHeight / 2))).toBeLessThanOrEqual(2);
      }
      if (javaScriptEnabled) await shot(page, info, '15-locked-topic-foot');
    });

    test('a member may react there but not change or remove their own reply', async ({ page, isMobile }, info) => {
      await signInReader(page);
      await page.goto(fixture.locked_topic);
      const own = page.locator(`#p${fixture.locked_posts[1]}`);
      const menu = own.locator('[data-post-menu]');
      if (!isMobile) await own.hover();
      await menu.locator(':scope > summary').click();
      await expect(menu).toHaveAttribute('open', '');
      // One note in place of Edit and Delete, and no separator before nothing.
      await expect(menu.locator('.post-menu-note')).toHaveText(['This topic is locked. Ask a moderator to change or remove a post.']);
      await expect(menu.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
      await expect(menu.locator('[data-post-delete]')).toHaveCount(0);
      await expect(menu.locator('.post-menu-separator')).toHaveCount(0);
      await expect(own.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
      if (javaScriptEnabled) await shot(page, info, '16-locked-own-reply-menu');
      await menu.locator(':scope > summary').click();

      // A reaction on someone else's reply still counts.
      const target = fixture.locked_posts[2];
      const post = page.locator(`#p${target}`);
      await (await openReactions(post, isMobile)).getByRole('button', { name: 'Heart', exact: true }).click();
      await expect(post.locator('.reactions button.reaction[data-label="Heart"]')).toHaveAttribute('aria-pressed', 'true');
      if (javaScriptEnabled) {
        await expect(page.locator('[data-reaction-announcer]')).toHaveText('Reaction added.');
      } else {
        await expect(post.locator(`#post-feedback-${target}[role="status"]`)).toHaveText('Reaction added.');
      }
    });
  });
}

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';

  test.describe(`U16 · Catch me up, with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('counts what it lists and, away from the divider, starts with the way to the first new reply', async ({ page }, info) => {
      await signInReader(page);
      // Page 1 holds no unread reply, so the strip leads the stream.
      await page.goto(fixture.long_topic);
      await expect(page.locator('#first-unread')).toHaveCount(0);
      const strip = page.locator('.catch-up');
      await expect(strip).toHaveCount(1);
      const line = strip.locator('.catch-up-line');
      await expect(line).toHaveText(/^First 6 of 205 new replies — \S/);
      // The whole summary, in two lines at most, and a full hairline border
      // in place of the old gold stripe.
      const fit = await line.evaluate((el) => ({
        cut: el.scrollHeight > el.clientHeight + 1,
        lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
      }));
      expect(fit.cut, 'the summary is not cut').toBe(false);
      expect(fit.lines).toBeLessThanOrEqual(2);
      expect(await strip.evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
      })).toEqual(['1px', '1px', '1px', '1px']);
      if (javaScriptEnabled) {
        await shot(page, info, '18-catch-up-leading');
      }

      await strip.locator('summary').click();
      const start = strip.getByRole('link', { name: 'Start at the first new reply' });
      await expect(start).toBeVisible();
      await expect(strip.locator('.catch-up-points li')).toHaveCount(6);
      if (javaScriptEnabled) {
        await shot(page, info, '19-catch-up-open');
      }
      await start.click();
      await expect(page).toHaveURL(url => url.searchParams.get('page') === '12' && url.hash === `#p${fixture.first_unread_post}`);
      await expect(page.locator(`#p${fixture.first_unread_post}`)).toBeInViewport();

      // There the strip stands at the divider, where the link has no job.
      const atDivider = page.locator('#first-unread + .catch-up');
      await expect(atDivider).toHaveCount(1);
      await expect(atDivider.locator('.catch-up-start')).toHaveCount(0);
    });
  });
}

test('U16 · the strip stands clear of the post after it, leading the stream or at the divider', async ({ page }, info) => {
  await signInReader(page);
  // Page 1 first: drawing page 12 would move the read position past page 1's strip.
  const placements = [
    ['leading the stream', fixture.long_topic, '.catch-up + .post-stream > article[data-post]'],
    ['at the divider', `${fixture.long_topic}?page=12`, '#first-unread + .catch-up + article[data-post]'],
  ] as const;
  for (const [where, url, selector] of placements) {
    await page.goto(url);
    const post = page.locator(selector).first();
    await post.scrollIntoViewIfNeeded();
    if (info.project.name === 'desktop') {
      // A computer's quick tools appear on the author's line while the post is pointed at.
      await post.hover({ position: { x: 200, y: 40 } });
      await expect(post.locator('.post-toolbar-quick')).toHaveCSS('opacity', '1');
    }
    await expect.poll(() => page.evaluate((postSelector) => {
      const article = document.querySelector(postSelector)!;
      const strip = article.closest('.post-stream')!.previousElementSibling?.matches('.catch-up')
        ? article.closest('.post-stream')!.previousElementSibling! : article.previousElementSibling!;
      const below = (part: Element) => Math.round(part.getBoundingClientRect().top - strip.getBoundingClientRect().bottom);
      const tools = [...article.querySelectorAll('.post-toolbar-quick, .post-menu > summary')].filter((part) => part.getClientRects().length > 0);
      return { post: below(article), tools: Math.min(...tools.map(below)) >= 0 };
    }, selector), { message: `space between the strip ${where} and the post after it` }).toEqual({ post: 16, tools: true });
  }
});

test('U15 · a new member\'s rank reads Newcomer, after the name or on the phone line under it', async ({ page }, info) => {
  // Owner decision 7: "New" sat beside the "New since you last read" divider.
  await signInReader(page);
  await page.goto(fixture.short_topic);
  const head = page.locator(`#p${fixture.short_posts[3]} .post-head`);
  // It is said once, with the reputation: in the author's line, and on a phone in the line under it (ADRs 0077, 0078).
  const standing = head.locator('.post-standing');
  if (info.project.name === 'desktop') {
    await expect(standing).toHaveText(/^Newcomer · \d+ reputation$/);
    const [name, rank] = [(await head.locator('.post-author').boundingBox())!, (await standing.boundingBox())!];
    expect(Math.abs(rank.y + rank.height / 2 - name.y - name.height / 2), 'beside the name').toBeLessThanOrEqual(2);
    await shot(page, info, '17-newcomer-rank');
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 667 });
    await expect(standing, `${width}px`).toHaveText(/^Newcomer · \d+ reputation$/);
    expect((await standing.boundingBox())!.height, `${width}px: one line`).toBeLessThanOrEqual(24);
    if (width === 390 && info.project.name === 'mobile') { await shot(page, info, '17-newcomer-rank'); }
  }
});

test.describe('U4 · the reply box folds away at any width', () => {
  const thirtyLines = Array.from({ length: 30 }, (_, line) => `Line ${line + 1} of a long answer.`).join('\n');

  test('a long draft leaves most of a wide window to the topic', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the wide-window budget');
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const form = page.locator('form#reply');
    const editor = form.locator('textarea[name="body"]');
    await editor.click();
    await editor.fill(thirtyLines);
    await expect(form).toHaveClass(/\bis-expanded\b/);

    // About 40% of the window: 40dvh, or 23rem where that keeps four lines of
    // the editor beside its controls. Here max(360px, 368px).
    const dock = (await page.locator('.thread-dock').boundingBox())!;
    expect(dock.height, `the dock is ${Math.round(dock.height)}px tall`).toBeLessThanOrEqual(368.5);
    // Everything in the dock fits inside it: the form ends above the dock's edge.
    const reply = (await form.boundingBox())!;
    expect(reply.y + reply.height).toBeLessThanOrEqual(dock.y + dock.height + 0.5);
    // The draft scrolls inside the box, which keeps room for about four lines;
    // sending stays in reach.
    await expect(editor).toHaveValue(thirtyLines);
    expect(await editor.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
    expect((await form.locator('.composer-input-wrap').boundingBox())!.height).toBeGreaterThanOrEqual(90);
    await expect(form.getByRole('button', { name: 'Reply', exact: true })).toBeInViewport({ ratio: 1 });
    await shot(page, info, '09-long-draft-wide-window');

    // Expand still gives the draft the whole window.
    await page.locator('.reply-expand-bar').click();
    await expect(page.locator('.reply-expand-disclosure')).toHaveAttribute('open', '');
    expect((await form.boundingBox())!.height).toBeGreaterThan(600);
  });

  test('Minimize folds a draft away and keeps it', async ({ page }, info) => {
    await signInReader(page);
    await page.goto(fixture.short_topic);
    const form = page.locator('form#reply');
    const editor = form.locator('textarea[name="body"]');
    await editor.click();
    await editor.fill('Half an answer, to finish later.');
    const minimize = form.getByRole('button', { name: 'Minimize reply' });
    await expect(minimize).toBeVisible();
    await minimize.click();
    await expect(form).not.toHaveClass(/\bis-expanded\b/);
    expect(await form.evaluate(node => node.contains(document.activeElement))).toBe(false);
    await expect(editor).toHaveValue('Half an answer, to finish later.');
    await shot(page, info, '10-minimized-with-draft');

    await form.locator('.composer-box').click({ position: { x: 40, y: 20 } });
    await expect(form).toHaveClass(/\bis-expanded\b/);
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue('Half an answer, to finish later.');
  });

  for (const rich of [false, true]) {
    test(`Escape folds the box with its draft, and a click opens it again (${rich ? 'rich editor' : 'textarea'})`, async ({ page }) => {
      setWysiwygComposer(rich);
      try {
        await signInReader(page);
        await page.goto(fixture.short_topic);
        const form = page.locator('form#reply');
        const surface = rich ? form.locator('[contenteditable="true"]') : form.locator('textarea[name="body"]');
        // Test the selected editor once the dock is wired. Before the lazy rich
        // editor mounts, clicking blank composer chrome does not focus it.
        await expect(surface).toBeVisible();
        await expect(form).toHaveAttribute('data-composer-dock', '1');
        await form.locator('.composer-box').click({ position: { x: 40, y: 20 } });
        await expect(surface).toBeFocused();
        await page.keyboard.type('Escape should only put this away. Ask @ali');
        // An open suggestion list takes the first Escape: the list closes, and
        // the box stays open with the caret where it was.
        const suggestions = form.locator('.composer-reference-menu');
        await expect(suggestions).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(suggestions).toBeHidden();
        await expect(form).toHaveClass(/\bis-expanded\b/);
        await expect(surface).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(form).not.toHaveClass(/\bis-expanded\b/);
        expect(await form.evaluate(node => node.contains(document.activeElement))).toBe(false);

        await form.locator('.composer-box').click({ position: { x: 40, y: 20 } });
        await expect(form).toHaveClass(/\bis-expanded\b/);
        await expect(surface).toBeFocused();
        await expect(form.locator('textarea[name="body"]')).toHaveValue('Escape should only put this away. Ask @ali');
      } finally {
        setWysiwygComposer(false);
      }
    });
  }
});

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

test.describe('U8 · the opening post\'s first lines on a phone', () => {
  for (const rich of [false, true]) {
    test(`a tagged topic shows two lines of its opening post above the reply box (${rich ? 'rich' : 'textarea'} editor)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'The audit measured a 390 × 664 phone.');
      setWysiwygComposer(rich);
      try {
        await page.setViewportSize({ width: 390, height: 664 });
        await signInReader(page);
        await page.goto(fixture.tagged_topic);
        await page.evaluate(() => document.fonts.ready);
        const title = page.locator('.thread-head h1');
        expect(await title.evaluate((heading) =>
          Math.round(heading.getBoundingClientRect().height / parseFloat(getComputedStyle(heading).lineHeight)))).toBe(2);
        // The tags follow the opening post instead of taking a row of the head.
        const opening = page.locator(`#p${fixture.tagged_posts[0]}`);
        await expect(page.locator('.thread-head .thread-study-tags:visible')).toHaveCount(0);
        await expect(page.locator(`#p${fixture.tagged_posts[0]} + .thread-study-tags`).getByRole('link')).toHaveText(['Keyboards', 'Ergonomics']);
        const form = page.locator('form#reply');
        // The lazy editor briefly changes the dock's height while it mounts.
        // Measure the selected editor's resting geometry after enhancement.
        const surface = rich ? form.locator('[contenteditable="true"]') : form.locator('textarea[name="body"]');
        await expect(surface).toBeVisible();
        await expect(form).toHaveAttribute('data-composer-dock', '1');
        await expect(form).not.toHaveClass(/\bis-expanded\b/);
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const dock = page.locator('.thread-dock');
        await expect(dock).toBeVisible();
        const { dockTop, lineBottoms } = await opening.locator('.post-body p').first().evaluate((paragraph) => {
          const range = document.createRange();
          range.selectNodeContents(paragraph);
          return {
            dockTop: document.querySelector('.thread-dock')!.getBoundingClientRect().top,
            lineBottoms: [...new Set([...range.getClientRects()].map((line) => Math.round(line.bottom)))],
          };
        });
        expect(lineBottoms.length).toBeGreaterThanOrEqual(3);
        expect(lineBottoms.filter((bottom) => bottom <= dockTop).length).toBeGreaterThanOrEqual(2);
        await shot(page, info, `11-phone-first-screen-${rich ? 'rich' : 'textarea'}`);
      } finally {
        setWysiwygComposer(false);
      }
    });
  }
});

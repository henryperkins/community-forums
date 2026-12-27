import { expect, test, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { evidenceShots, seed, signIn } from './thread-member-safety-helpers';

/**
 * The thread view's control hierarchy — Stage 2 of the 9 December 2026 audit.
 *
 *   U1   Star and Watch live in the topic head at every width; Watch's panel
 *        holds the frequency, the delivery channels and the Inbox controls.
 *   U3   Accept answer is one click while a topic has none; changing it asks
 *        first, and the member who changed it is offered Undo.
 *   U13  The report form names its post, and the menu says Reported after.
 *   U2   The post menu opens on the reactions where the toolbar folds into
 *        it, and ends with Report, Remove or Delete after a rule.
 *   U12  With a mouse, ⋯ rests as a muted glyph; the quick tools come on hover
 *        and focus.
 *   U14  A reaction chip's edge reaches 3:1, and your own reaction adds a
 *        2px edge and semibold text.
 *
 * Every flow is a plain form first, so the cases that do not test a script run
 * with JavaScript on and off, in both projects.
 *
 * Runs against tests/browser/thread-view-fixture.php,
 * tests/browser/thread-member-safety-fixture.php and
 * tests/browser/thread-control-hierarchy-fixture.php. All three reseed before
 * every test.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-control-hierarchy.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-control-hierarchy.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
const shot = evidenceShots('docs/evidence/thread-view-stage2-2026-12-20');

type Hierarchy = {
  /** Three pages long; Elladan neither watches nor stars it. */
  ledger: string;
  ledger_id: number;
  /** Elladan's own question, with no accepted answer. */
  question: string;
  question_id: number;
  /** Its three replies, oldest first: Arwen's, Glorfindel's, Lindir's. */
  answers: number[];
};

let topics: Hierarchy;

test.beforeEach(() => {
  seed();
  topics = JSON.parse(execFileSync('php', ['tests/browser/thread-control-hierarchy-fixture.php'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: database },
  }).toString().trim()) as Hierarchy;
});

function head(page: Page, threadId: number) {
  const row = page.locator('.thread-facts-actions');
  const watch = row.locator('[data-thread-watch]');
  const panel = watch.locator('.thread-watch-panel');
  return {
    row,
    star: row.locator('form[data-star-in-place] button[type="submit"]'),
    watch,
    watchOpen: watch.locator(':scope > summary'),
    panel,
    choice: (name: string) => panel.getByRole('group', { name: 'Watch this topic' }).getByRole('button', { name, exact: true }),
    channels: panel.locator('.thread-watch-channels'),
    feedback: page.locator(`#topic-head-feedback-${threadId}`),
    status: page.locator('[data-thread-head-status]'),
  };
}

async function openLedger(page: Page) {
  await signIn(page);
  await page.goto(`${topics.ledger}?page=1`);
  return head(page, topics.ledger_id);
}

/** The head's feedback after a form post: the redirect lands on it, and it holds focus. */
async function expectHeadFeedback(page: Page, h: ReturnType<typeof head>, message: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`#topic-head-feedback-${topics.ledger_id}$`));
  await expect(h.feedback).toHaveText(message);
  await expect(h.feedback).toBeFocused();
  await expect(h.feedback).toBeInViewport();
  // Landing on the message leaves the controls that caused it in view above it.
  await expect(h.row).toBeInViewport();
}

/** Text-only zoom: the root's size, as a larger default font gives it. Empty leaves the page's own. */
async function setRootSize(page: Page, root: string): Promise<void> {
  if (root) await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, root);
}

/**
 * Two frames, so whatever the page's script does when a menu opens has been done. Without
 * scripting no frame callback runs and nothing is pending: layout is read as it stands.
 */
async function settle(page: Page, scripting: boolean): Promise<void> {
  if (!scripting) return;
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

type Extent = { left: number; right: number; width: number };

/**
 * Where the head, its controls row, the Watch control and its open panel lie across the page (so a
 * sideways scroll cannot hide an overflow), how far the page scrolls sideways, and the root's size.
 */
async function measureHead(page: Page): Promise<{ window: number; sideways: number; scrollX: number; rem: number; head: Extent; row: Extent; control: Extent; panel: Extent | null }> {
  return page.evaluate(() => {
    const across = (el: Element) => {
      const box = el.getBoundingClientRect();
      return { left: box.left + window.scrollX, right: box.right + window.scrollX, width: box.width };
    };
    const row = document.querySelector('.thread-facts-actions')!;
    const panel = row.querySelector('[data-thread-watch][open] > .thread-watch-panel');
    return {
      window: document.documentElement.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollX: window.scrollX,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      head: across(row.closest('.thread-study-head')!),
      row: across(row),
      control: across(row.querySelector('[data-thread-watch] > summary')!),
      panel: panel ? across(panel) : null,
    };
  });
}

/** The shown words of an item whose letters fall on more than one line, so broken mid-word. */
async function brokenWords(item: Locator): Promise<string[]> {
  return item.evaluate((el) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const holder = node.parentElement;
      // Text a phone clips out of the row (it stays in the control's name) is not on show.
      if (!holder || getComputedStyle(holder).clipPath !== 'none') continue;
      for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
        const start = word.index ?? 0;
        const lines = new Set<number>();
        for (let i = start; i < start + word[0].length; i++) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const letter = range.getBoundingClientRect();
          if (letter.width > 0) lines.add(Math.round(letter.top));
        }
        if (lines.size > 1) broken.push(word[0]);
      }
    }
    return broken;
  });
}

test.describe('U1 · Star and Watch in the topic head', () => {
  test('the head holds Star, Watch and Topic tools on one row, in that order', async ({ page }, info) => {
    const h = await openLedger(page);
    const tools = h.row.getByRole('button', { name: 'Topic tools', exact: true });
    await expect(h.star).toHaveAccessibleName('Star');
    await expect(h.star).toHaveAttribute('aria-pressed', 'false');
    await expect(h.watchOpen).toHaveAccessibleName('Not watching');
    await expect(tools).toBeVisible();

    const boxes = [];
    for (const control of [h.star, h.watchOpen, tools]) {
      const box = await control.boundingBox();
      expect(box, 'each control is laid out').not.toBeNull();
      boxes.push(box!);
    }
    const [star, watch, drawer] = boxes;
    expect(star.x + star.width, 'Star stands before Watch').toBeLessThanOrEqual(watch.x);
    expect(watch.x + watch.width, 'Watch stands before Topic tools').toBeLessThanOrEqual(drawer.x);
    const centre = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(centre(star) - centre(watch)), 'Star and Watch share a row').toBeLessThan(2);
    expect(Math.abs(centre(watch) - centre(drawer)), 'Watch and Topic tools share a row').toBeLessThan(2);
    for (const box of boxes) {
      expect(box.height, 'each control is a 44px target').toBeGreaterThanOrEqual(44);
    }
    const viewport = page.viewportSize()!;
    expect(drawer.x + drawer.width, 'the row ends inside the viewport').toBeLessThanOrEqual(viewport.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
    if (info.project.name === 'mobile') {
      // A phone draws the three as their marks and keeps the words as their names (ADR 0077).
      for (const control of [h.star, h.watchOpen, tools]) await expect(control.locator(':scope > svg.icon').first()).toBeVisible();
      for (const word of [h.star.locator('span'), h.watchOpen.locator('.thread-watch-state'), tools.locator('.topic-tools-label')]) {
        expect(await word.evaluate((el) => getComputedStyle(el).clipPath)).toBe('inset(50%)');
      }
      for (const box of boxes) expect(box.width, 'a 44px square').toBeCloseTo(44, 0);
    } else {
      await expect(tools.locator('.topic-tools-label')).toBeVisible();
    }

    // Each has this one home: the drawer repeats neither.
    const drawerPanel = page.locator(`#topic-tools-${topics.ledger_id}`);
    await expect(drawerPanel).toHaveCount(1);
    await expect(drawerPanel.locator('form[action$="/star"]')).toHaveCount(0);
    await expect(drawerPanel.locator('[name="frequency"]')).toHaveCount(0);
    await shot(page, info, 'u1-head');
  });

  test('at 320px the three controls keep their names and marks and share one line', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 667 });
    const h = await openLedger(page);
    const tools = h.row.getByRole('button', { name: 'Topic tools', exact: true });
    await expect(h.star).toHaveAccessibleName('Star');
    await expect(h.watchOpen).toHaveAccessibleName('Not watching');
    // The words are clipped, not removed: they stay the names, and the marks carry the state.
    for (const word of [h.star.locator('span'), h.watchOpen.locator('.thread-watch-state'), tools.locator('.topic-tools-label')]) {
      expect(await word.evaluate((el) => getComputedStyle(el).clipPath)).toBe('inset(50%)');
    }
    await expect(h.star.locator('svg.icon-commend-star.is-outline')).toBeVisible();
    await expect(h.watchOpen.locator('svg.icon-bell-off')).toBeVisible();
    await expect(tools.locator('svg.icon-settings')).toBeVisible();

    const boxes = [];
    for (const control of [h.star, h.watchOpen, tools]) boxes.push((await control.boundingBox())!);
    const [star] = boxes;
    for (const box of boxes) {
      expect(box.width, 'a 44px square').toBeCloseTo(44, 0);
      expect(box.height, 'a 44px square').toBeGreaterThanOrEqual(44);
    }
    const centre = (box: { y: number; height: number }) => box.y + box.height / 2;
    for (const box of boxes.slice(1)) expect(Math.abs(centre(box) - centre(star)), 'the three share a line').toBeLessThan(2);
    expect(boxes[2].x + boxes[2].width, 'the row ends inside the viewport').toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // Starring fills the star; the name follows the state.
    await h.star.click();
    await expect(h.star).toHaveAccessibleName('Starred');
    await expect(h.star.locator('svg.icon-commend-star:not(.is-outline)')).toBeVisible();
    await shot(page, info, 'u1-head-320');
  });

  test('Watch opens in place and closes on Escape, on a click outside and for another menu', async ({ page }, info) => {
    const h = await openLedger(page);
    await h.watchOpen.click();
    await expect(h.watch).toHaveAttribute('open', '');
    await expect(h.panel).toBeInViewport({ ratio: 1 });
    await expect(h.choice('Every reply')).toHaveAttribute('aria-pressed', 'false');
    await expect(h.choice('Daily digest')).toHaveAttribute('aria-pressed', 'false');
    await expect(h.choice('Off')).toHaveAttribute('aria-pressed', 'true');
    await expect(h.panel.locator('.thread-watch-note')).toHaveText('In-app on · Email off');
    await expect(h.panel.getByRole('group', { name: 'Inbox visibility' })).toBeVisible();
    for (const control of [h.choice('Every reply'), h.choice('Daily digest'), h.choice('Off'), h.channels.locator(':scope > summary')]) {
      expect((await control.boundingBox())!.height, 'each panel control is a 44px target').toBeGreaterThanOrEqual(44);
    }
    await shot(page, info, 'u1-watch-panel');

    await page.keyboard.press('Escape');
    await expect(h.watch).not.toHaveAttribute('open', '');
    await expect(h.watchOpen).toBeFocused();

    await h.watchOpen.click();
    await expect(h.watch).toHaveAttribute('open', '');
    // On a phone the panel lies over the title, so the click lands on a later post's words.
    await (info.project.name === 'mobile' ? page.locator('article[data-post]').nth(3).locator('.post-body p').first() : page.locator('.thread-study-title')).click();
    await expect(h.watch).not.toHaveAttribute('open', '');

    // One menu at a time: a post's menu closes it, as the page's other menus close each
    // other. The panel lies over the first post, so a later one is used.
    await h.watchOpen.click();
    await expect(h.watch).toHaveAttribute('open', '');
    const post = page.locator('article[data-post]').nth(3);
    await post.locator('[data-post-menu] > summary').click();
    await expect(post.locator('[data-post-menu]')).toHaveAttribute('open', '');
    await expect(h.watch).not.toHaveAttribute('open', '');
  });

  test('Star flips in place and is announced, without leaving the page', async ({ page }, info) => {
    const h = await openLedger(page);
    const starPosts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/t\/\d+\/star$/.test(new URL(request.url()).pathname)) starPosts.push(request.resourceType());
    });
    let navigations = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations += 1;
    });

    await h.star.click();
    await expect(h.star).toHaveAttribute('aria-pressed', 'true');
    await expect(h.star).toHaveAccessibleName('Starred');
    await expect(h.star.locator('svg')).not.toHaveClass(/is-outline/);
    await expect(h.status).toHaveText('Topic starred.');
    await expect(h.star).toBeFocused();
    expect(starPosts, 'the star is one background request').toEqual(['fetch']);
    expect(navigations, 'the page stays where it is').toBe(0);
    await shot(page, info, 'u1-starred');

    // The server holds the same state, and the control can put it back.
    await page.reload();
    await expect(h.star).toHaveAttribute('aria-pressed', 'true');
    await expect(h.star).toHaveAccessibleName('Starred');
    await h.star.click();
    await expect(h.star).toHaveAttribute('aria-pressed', 'false');
    await expect(h.star).toHaveAccessibleName('Star');
    await expect(h.star.locator('svg')).toHaveClass(/is-outline/);
    await expect(h.status).toHaveText('Star removed.');
    await page.reload();
    await expect(h.star).toHaveAttribute('aria-pressed', 'false');
  });

  test('a message left beside the head goes when Star changes the page in place', async ({ page }) => {
    const h = await openLedger(page);
    await h.watchOpen.click();
    await h.choice('Every reply').click();
    await expectHeadFeedback(page, h, 'Watching this topic: every reply.');
    await h.star.click();
    await expect(h.status).toHaveText('Topic starred.');
    await expect(h.feedback).toHaveCount(0);
    await expect(h.watchOpen).toHaveAccessibleName('Watching every reply');
  });

  test('a Star request that fails falls back to the form post', async ({ page }) => {
    const h = await openLedger(page);
    await page.route(/\/t\/\d+\/star$/, (route) => (route.request().resourceType() === 'fetch' ? route.abort() : route.continue()));
    await h.star.click();
    await expectHeadFeedback(page, h, 'Topic starred.');
    await expect(h.star).toHaveAttribute('aria-pressed', 'true');
    await expect(h.star).toHaveAccessibleName('Starred');
  });
});

for (const javaScriptEnabled of [true, false]) {
  const scripting = javaScriptEnabled ? 'on' : 'off';
  const native = javaScriptEnabled ? '' : '-native';

  test.describe(`U1 · the head's forms with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('a Watch choice is confirmed beside the head and shown on the control', async ({ page }, info) => {
      const h = await openLedger(page);
      await h.watchOpen.click();
      await h.choice('Every reply').click();
      await expectHeadFeedback(page, h, 'Watching this topic: every reply.');
      await expect(h.watchOpen).toHaveAccessibleName('Watching every reply');
      await expect(h.watch).not.toHaveAttribute('open', '');
      await shot(page, info, `u1-watch-confirmed${native}`);

      await h.watchOpen.click();
      await expect(h.choice('Every reply')).toHaveAttribute('aria-pressed', 'true');
      await expect(h.panel.locator('.thread-watch-caveat')).toHaveCount(0);
      await h.choice('Daily digest').click();
      // Email is off for this topic, so the confirmation carries the panel's caveat.
      await expectHeadFeedback(page, h, 'Watching this topic: daily digest. The daily digest is sent by email, and Email is off for this topic.');
      await expect(h.watchOpen).toHaveAccessibleName('Watching daily digest');

      // Email is off for this topic, and the daily digest is an email.
      await h.watchOpen.click();
      await expect(h.choice('Daily digest')).toHaveAttribute('aria-pressed', 'true');
      await expect(h.panel.locator('.thread-watch-caveat')).toHaveText('The daily digest is sent by email, and Email is off for this topic.');
      await shot(page, info, `u1-watch-daily-digest${native}`);
      await h.choice('Off').click();
      await expectHeadFeedback(page, h, 'Not watching this topic.');
      await expect(h.watchOpen).toHaveAccessibleName('Not watching');
    });

    test('a refused Watch choice reopens the panel with the reason and keeps what was asked', async ({ page }, info) => {
      const h = await openLedger(page);
      const inApp = h.channels.getByRole('switch', { name: 'In-app notifications' });
      await h.watchOpen.click();
      await h.channels.locator(':scope > summary').click();
      await expect(inApp).toBeChecked();
      await expect(h.channels.getByRole('switch', { name: 'Email notifications' })).not.toBeChecked();
      await inApp.uncheck();
      await h.channels.getByRole('button', { name: 'Save channels' }).click();
      await expectHeadFeedback(page, h, 'Delivery channels saved.');
      await expect(h.watchOpen).toHaveAccessibleName('Not watching');

      // No channel is left to carry a watch, so asking for one is refused where it was asked.
      await h.watchOpen.click();
      await expect(h.panel.locator('.thread-watch-note')).toHaveText('In-app off · Email off');
      const refused = page.waitForResponse((response) => response.request().method() === 'POST' && /\/t\/\d+\/subscribe$/.test(new URL(response.url()).pathname));
      await h.choice('Every reply').click();
      expect((await refused).status()).toBe(422);
      const reason = h.panel.locator('#watch-error-channels');
      await expect(h.watch).toHaveAttribute('open', '');
      await expect(h.channels).toHaveAttribute('open', '');
      await expect(reason).toHaveText('Choose at least one delivery channel to turn on this watch.');
      await expect(reason).toBeFocused();
      await expect(reason).toBeInViewport();
      await expect(inApp).toHaveAttribute('aria-describedby', 'watch-error-channels');
      await expect(h.channels.locator('input[name="frequency"]')).toHaveValue('instant');
      await expect(h.watchOpen).toHaveAccessibleName('Not watching');
      await shot(page, info, `u1-watch-refused${native}`);

      // Turning a channel on finishes the choice that was refused.
      await inApp.check();
      await h.channels.getByRole('button', { name: 'Save channels' }).click();
      await expectHeadFeedback(page, h, 'Watching this topic: every reply.');
      await expect(h.watchOpen).toHaveAccessibleName('Watching every reply');
    });

    test('Snooze and Show in Inbox report beside the head', async ({ page }) => {
      const h = await openLedger(page);
      const inbox = h.panel.getByRole('group', { name: 'Inbox visibility' });
      const shown = inbox.getByRole('switch', { name: 'Show in Inbox' });
      await h.watchOpen.click();
      await expect(shown).toHaveAttribute('aria-checked', 'true');
      await inbox.getByRole('button', { name: 'Til tomorrow' }).click();
      await expectHeadFeedback(page, h, 'Topic snoozed until tomorrow.');

      await h.watchOpen.click();
      await expect(shown).toHaveAttribute('aria-checked', 'false');
      await shown.click();
      await expectHeadFeedback(page, h, 'Topic restored to Inbox.');
      await h.watchOpen.click();
      await expect(shown).toHaveAttribute('aria-checked', 'true');
    });

    test('at larger text the Watch control and its panel stay inside the topic head', async ({ page }, info) => {
      // Text-only zoom, as a larger default font gives: the root grows and the window does not, so
      // a wide window keeps its wide layout. The control wraps its parts before it breaks a word,
      // and the panel narrows rather than pass the row's end, so neither pushes the page sideways.
      // The row ends the head's first line, so its panel has the whole head to lie in (ADRs 0077, 0078).
      test.setTimeout(120_000);
      const mobile = info.project.name === 'mobile';
      const h = await openLedger(page);
      // "Watching · every reply" is the widest the control gets.
      await h.watchOpen.click();
      await h.choice('Every reply').click();
      await expectHeadFeedback(page, h, 'Watching this topic: every reply.');

      for (const width of mobile ? [390, 320] : [1280, 861, 800, 769]) {
        await page.setViewportSize({ width, height: mobile ? 844 : 800 });
        for (const root of ['', '32px', '64px']) {
          const percent = root ? (parseFloat(root) / 16) * 100 : 100;
          const label = `${width} px, ${percent}% text`;
          await page.goto(`${topics.ledger}?page=1`);
          await setRootSize(page, root);

          const closed = await measureHead(page);
          expect(closed.row.left, `${label}: the controls row starts inside the window`).toBeGreaterThanOrEqual(-0.5);
          expect(closed.row.right, `${label}: the controls row ends inside the window`).toBeLessThanOrEqual(closed.window + 0.5);
          expect(closed.control.left, `${label}: the control starts inside its row`).toBeGreaterThanOrEqual(closed.row.left - 0.5);
          expect(closed.control.right, `${label}: the control ends inside its row`).toBeLessThanOrEqual(closed.row.right + 0.5);
          if (percent <= 200) expect(await brokenWords(h.watchOpen), `${label}: the control's words stay whole`).toEqual([]);

          // Opened from the keyboard: from 300% text a phone's reply dock can lie over the control
          // wherever a click scrolls it to.
          await h.watchOpen.focus();
          await page.keyboard.press('Enter');
          await expect(h.watch, label).toHaveAttribute('open', '');
          await settle(page, javaScriptEnabled);
          const open = await measureHead(page);
          expect(open.panel, `${label}: the panel is laid out`).not.toBeNull();
          const panel = open.panel!;
          expect(panel.left, `${label}: the panel starts inside the head`).toBeGreaterThanOrEqual(open.head.left - 0.5);
          expect(open.sideways, `${label}: opening the panel adds no sideways scroll`).toBeLessThanOrEqual(closed.sideways + 0.5);
          expect(open.scrollX, `${label}: the page is not scrolled sideways to show the panel`).toBe(0);
          // It hangs from the head's end, under the controls, 22rem wide or as wide as the head is.
          expect(Math.abs(panel.right - open.head.right), `${label}: the panel hangs from the head's end (${panel.right}, ${open.head.right})`).toBeLessThanOrEqual(0.5);
          const room = Math.min(22 * open.rem, open.head.width);
          expect(Math.abs(panel.width - room), `${label}: the panel is 22rem wide or what is left (${panel.width}, ${room})`).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  test.describe(`U3 · the accepted answer with JavaScript ${scripting}`, () => {
    test.use({ javaScriptEnabled });

    test('Accept answer is one click, a change asks first, and Undo puts the answer back', async ({ page }, info) => {
      const touch = info.project.name === 'mobile';
      await signIn(page);
      await page.goto(topics.question);
      const [first, second, third] = topics.answers.map((id) => page.locator(`#p${id}`));
      const menu = (post: Locator) => post.locator('[data-post-menu]');
      const openMenu = async (post: Locator) => {
        await post.hover();
        await menu(post).locator(':scope > summary').click();
        await expect(menu(post)).toHaveAttribute('open', '');
      };
      const feedback = (index: number) => page.locator(`#post-accept-feedback-${topics.answers[index]}`);
      // A reply offers the same action beside the time and in the touch menu; CSS shows one.
      const accept = (post: Locator) => post.getByRole('button', { name: 'Accept answer', exact: true });

      // While the topic has no answer, each reply offers it as one labelled click.
      if (touch) {
        await openMenu(first);
      } else {
        await first.hover();
      }
      await expect(accept(first)).toHaveCount(1);
      await expect(accept(first)).toBeVisible();
      await shot(page, info, `u3-accept-offered${native}`);
      await accept(first).click();

      await expect(page).toHaveURL(new RegExp(`#post-accept-feedback-${topics.answers[0]}$`));
      await expect(feedback(0).locator('.flash-message')).toHaveText('Marked as the answer.');
      await expect(feedback(0)).toBeFocused();
      await expect(feedback(0)).toBeInViewport();
      await expect(first).toHaveClass(/\bpost-accepted\b/);
      await expect(feedback(0).getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
      await shot(page, info, `u3-accepted-undo${native}`);

      // Once it has one, no reply offers the one-click accept: moving it is asked for by name.
      await expect(page.locator('form[action$="/accept"] button[type="submit"]:not([name="replace"])')).toHaveCount(0);
      await openMenu(second);
      const change = menu(second).locator('[data-post-confirm]');
      const confirmChange = change.getByRole('button', { name: 'Change answer', exact: true });
      const keep = change.getByRole('button', { name: 'Keep current answer', exact: true });
      await expect(confirmChange).toBeHidden();
      await change.locator(':scope > summary').click();
      await expect(change.locator('.post-confirm-question')).toHaveText('Make this the accepted answer? It replaces the current one.');
      await expect(confirmChange).toBeVisible();
      await confirmChange.click({ trial: true, timeout: 5000 });
      await shot(page, info, `u3-change-confirm${native}`);
      if (javaScriptEnabled) {
        await keep.click();
        await expect(menu(second)).not.toHaveAttribute('open', '');
        await expect(menu(second).locator(':scope > summary')).toBeFocused();
        await expect(first).toHaveClass(/\bpost-accepted\b/);
        // The menu forgets the half-made change, and Escape cancels as Keep current answer does.
        await openMenu(second);
        await expect(change).not.toHaveAttribute('open', '');
        await change.locator(':scope > summary').click();
        await page.keyboard.press('Escape');
        await expect(menu(second)).not.toHaveAttribute('open', '');
        await expect(menu(second).locator(':scope > summary')).toBeFocused();
        await openMenu(second);
        await change.locator(':scope > summary').click();
      } else {
        await expect(keep).toBeHidden();
      }
      await confirmChange.click();

      await expect(page).toHaveURL(new RegExp(`#post-accept-feedback-${topics.answers[1]}$`));
      await expect(feedback(1).locator('.flash-message')).toHaveText('Accepted answer changed.');
      await expect(feedback(1)).toBeFocused();
      await expect(second).toHaveClass(/\bpost-accepted\b/);
      await expect(first).not.toHaveClass(/\bpost-accepted\b/);
      await shot(page, info, `u3-changed-undo${native}`);

      // Undo puts back the answer the change replaced, and is not offered a second time.
      await feedback(1).getByRole('button', { name: 'Undo', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#post-accept-feedback-${topics.answers[1]}$`));
      await expect(feedback(1)).toHaveText('Previous answer restored.');
      await expect(feedback(1)).toBeFocused();
      await expect(first).toHaveClass(/\bpost-accepted\b/);
      await expect(second).not.toHaveClass(/\bpost-accepted\b/);
      await expect(third).not.toHaveClass(/\bpost-accepted\b/);
      await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
    });
  });
}

test.describe('U1 · Star without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('Star is a form post that reports beside the head', async ({ page }, info) => {
    const h = await openLedger(page);
    await h.star.click();
    await expectHeadFeedback(page, h, 'Topic starred.');
    await expect(h.star).toHaveAttribute('aria-pressed', 'true');
    await expect(h.star).toHaveAccessibleName('Starred');
    await shot(page, info, 'u1-starred-native');
    await h.star.click();
    await expectHeadFeedback(page, h, 'Star removed.');
    await expect(h.star).toHaveAttribute('aria-pressed', 'false');
    await expect(h.star).toHaveAccessibleName('Star');
  });
});

test.describe('U13 · a report form that names its post', () => {
  test('the form says whose reply it is about and who receives it, and the menu then says Reported', async ({ page }, info) => {
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[0]}`);
    const menu = post.locator('[data-post-menu]');
    await post.hover();
    await menu.locator(':scope > summary').click();
    await menu.getByRole('button', { name: 'Report', exact: true }).click();

    const form = post.getByRole('form', { name: 'Report Arwen’s reply' });
    await expect(form).toBeVisible();
    await expect(post.locator('.post-report-excerpt')).toContainText('Give it to whoever copies the orders that week');
    await expect(form.getByRole('button', { name: 'Submit report', exact: true }))
      .toHaveAccessibleDescription('Your report goes to the people who moderate this board. It is never shown on the topic.');
    await shot(page, info, 'u13-report-form');

    await form.getByRole('combobox', { name: 'Report reason' }).selectOption('other');
    await form.getByRole('button', { name: 'Submit report', exact: true }).click();
    await expect(post.locator('[data-thread-feedback]')).toHaveText('Thanks — our moderators will review this.');
    await post.hover();
    await menu.locator(':scope > summary').click();
    await expect(menu.locator('.post-menu-reported')).toHaveText('Reported');
    await expect(menu.getByRole('button', { name: 'Report', exact: true })).toHaveCount(0);
    await shot(page, info, 'u13-reported');
  });
});

// ---- U2, U12, U14: one ordered post menu, quiet at rest ---------------------

/**
 * The open menu's rows as a reader meets them: the visible ones only, in order,
 * by their words ("React" for the reaction group, "—" for the rule).
 */
async function visibleMenuRows(menu: Locator): Promise<string[]> {
  return menu.locator('.post-menu-pop').evaluate((pop) => {
    const rows: string[] = [];
    for (const child of Array.from(pop.children)) {
      const row = child.classList.contains('post-menu-touch') && !child.classList.contains('post-menu-react')
        ? child.firstElementChild
        : child;
      if (!row || !row.checkVisibility({ visibilityProperty: true })) continue;
      if (row.matches('hr')) rows.push('—');
      else if (row.classList.contains('post-menu-react')) rows.push('React');
      else rows.push((row.textContent ?? '').replace(/\s+/g, ' ').trim());
    }
    return rows;
  });
}

/** WCAG contrast of an element's edge against its own fill and against what lies behind it. */
async function edgeContrast(element: Locator, face?: '::before'): Promise<{ fill: number; behind: number }> {
  return element.evaluate((el, drawnOn) => {
    const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = ([r, g, b]: number[]) => {
      const linear = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    };
    const ratio = (a: number[], b: number[]) => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (light + 0.05) / (dark + 0.05);
    };
    const opaqueFill = (start: Element | null): number[] => {
      for (let at = start; at; at = at.parentElement) {
        const c = channels(getComputedStyle(at).backgroundColor);
        if (c.length === 3 || c[3] === 1) return c.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const drawn = getComputedStyle(el, drawnOn);
    const edge = channels(drawn.borderTopColor).slice(0, 3);
    const ground = channels(drawn.backgroundColor);
    const fill = ground.length === 3 || ground[3] === 1 ? ground.slice(0, 3) : opaqueFill(el);
    return { fill: ratio(edge, fill), behind: ratio(edge, opaqueFill(el.parentElement)) };
  }, face);
}

test.describe('U2 · U12 · U14 · one ordered post menu, quiet at rest', () => {
  test('the menu opens on the reactions where the toolbar folds, ends with Report after a rule, and a reaction closes it', async ({ page }, info) => {
    const touch = info.project.name === 'mobile';
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[1]}`);
    const menu = post.locator('[data-post-menu]');
    await post.hover();
    await menu.locator(':scope > summary').click();
    await expect(menu).toHaveAttribute('open', '');

    // The topic's author sees Accept answer on a reply; with a mouse it is beside the time.
    expect(await visibleMenuRows(menu)).toEqual(touch
      ? ['React', 'Quote in your reply', 'Copy link', 'Mark unread from here', 'Accept answer', '—', 'Report']
      : ['Copy link', 'Mark unread from here', '—', 'Report']);
    if (!touch) {
      await shot(page, info, 'u2-menu');
      return;
    }
    const group = menu.getByRole('group', { name: 'React' });
    await expect(group.getByRole('button')).toHaveCount(9);
    const heart = group.getByRole('button', { name: 'Heart', exact: true });
    await expect(heart).toBeVisible();
    await expect(heart).toBeInViewport();
    await shot(page, info, 'u2-menu-react-first');

    await heart.click();
    await expect(menu).not.toHaveAttribute('open', '');
    const chip = post.locator('.reactions button.reaction[data-label="Heart"]');
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(chip.locator('.reaction-n-val')).toHaveText('1');
  });

  // Owner decision 3: the menu names each reaction, as ADR 0050 says a picker does.
  for (const [label, size, root] of [
    ['', { width: 390, height: 844 }, ''],
    ['-320', { width: 320, height: 667 }, ''],
    ['-large-text', { width: 390, height: 844 }, '32px'],
  ] as const) {
    test(`on touch each reaction in the menu shows its name under its mark${label ? ` (${label.slice(1)})` : ''}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'the folded menu is the touch layout');
      await page.setViewportSize(size);
      await signIn(page);
      await page.goto(topics.question);
      await setRootSize(page, root);
      const post = page.locator(`#p${topics.answers[1]}`);
      const menu = post.locator('[data-post-menu]');
      await menu.locator(':scope > summary').click();
      await settle(page, true);
      const group = menu.getByRole('group', { name: 'React' });
      const tiles = group.getByRole('button');
      await expect(tiles).toHaveCount(9);

      const pop = (await menu.locator('.post-menu-pop').boundingBox())!;
      const tops: number[] = [];
      for (const tile of await tiles.all()) {
        const name = tile.locator('.reaction-name');
        await expect(name).toHaveText((await tile.getAttribute('data-label'))!);
        await expect(name).toHaveCSS('clip-path', 'none');
        const box = (await tile.boundingBox())!;
        const words = (await name.boundingBox())!;
        expect.soft(words.width, 'the name is shown').toBeGreaterThan(1);
        expect.soft(words.x, 'the name starts inside its tile').toBeGreaterThanOrEqual(box.x - 0.5);
        expect.soft(words.x + words.width, 'the name ends inside its tile').toBeLessThanOrEqual(box.x + box.width + 0.5);
        expect.soft(words.y, 'the name sits under the mark').toBeGreaterThan(box.y);
        expect.soft(words.y + words.height, 'the name ends inside its tile').toBeLessThanOrEqual(box.y + box.height + 0.5);
        expect.soft(box.x, 'the tile starts inside the menu').toBeGreaterThanOrEqual(pop.x);
        expect.soft(box.x + box.width, 'the tile ends inside the menu').toBeLessThanOrEqual(pop.x + pop.width);
        expect.soft(box.width).toBeGreaterThanOrEqual(44);
        expect.soft(box.height).toBeGreaterThanOrEqual(44);
        tops.push(box.y);
      }
      // No name breaks inside a word, and the page never scrolls sideways.
      expect(await brokenWords(group)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      if (!root) {
        // Three to a row: the menu stays three rows of reactions tall.
        const rows = tops.filter((top, index) => index === 0 || Math.abs(top - tops[index - 1]) > 1).length;
        expect(tops.slice(0, 3).every((top) => Math.abs(top - tops[0]) <= 1), `first row ${tops.slice(0, 3)}`).toBe(true);
        expect(rows, `row tops ${tops}`).toBe(3);
      }
      // A pointer left over a tile would tint it like a hover.
      await page.mouse.move(1, 1);
      await shot(page, info, `u2-menu-names${label}`);
    });
  }

  test('with a mouse ⋯ rests as a plain glyph, and the quick tools come on hover and on focus', async ({ page }, info) => {
    test.skip(info.project.name === 'mobile', 'touch finds the same in the menu');
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[1]}`);
    const quick = post.locator('.post-toolbar-quick');
    const more = post.locator('[data-post-menu] > summary');

    // Nothing is boxed, at rest or in use: the tools are glyphs in the author's line (ADR 0078).
    await page.mouse.move(1, 1);
    await expect(quick).toHaveCSS('opacity', '0');
    await expect(quick).toHaveCSS('pointer-events', 'none');
    await expect(more).toBeVisible();
    expect(await more.evaluate((el) => { const style = getComputedStyle(el); return [style.borderTopWidth, style.backgroundColor, style.boxShadow]; }))
      .toEqual(['0px', 'rgba(0, 0, 0, 0)', 'none']);
    const [glyph, words] = await more.evaluate((el) => {
      const hex = getComputedStyle(document.documentElement).getPropertyValue('--text-body').trim().replace('#', '');
      const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
      return [getComputedStyle(el).color, `rgb(${r}, ${g}, ${b})`];
    });
    expect(glyph, '⋯ is drawn in the colour of the text').toBe(words);
    await shot(page, info, 'u12-rest');

    await post.hover();
    await expect(quick).toHaveCSS('opacity', '1');
    await expect(quick).toHaveCSS('pointer-events', 'auto');
    await expect(quick.locator('[data-quote-post]')).toBeVisible();
    // They stand between the author and the time, and cover neither.
    const line = await post.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.querySelector('.post-byline')!);
      const [tools, time] = ['.post-toolbar-quick', '.post-time'].map((part) => el.querySelector(part)!.getBoundingClientRect());
      return { words: range.getBoundingClientRect().right, start: tools.left, end: tools.right, time: time.left };
    });
    expect(line.start, 'after the author').toBeGreaterThanOrEqual(line.words);
    expect(line.end, 'before the time').toBeLessThanOrEqual(line.time);
    await shot(page, info, 'u12-hover');

    await page.mouse.move(1, 1);
    await expect(quick).toHaveCSS('opacity', '0');
    await more.focus();
    await expect(quick).toHaveCSS('opacity', '1');
  });

  test('a reaction chip rests on a 3:1 edge, and your own reaction adds a 2px edge without changing size', async ({ page }, info) => {
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[1]}`);
    const chip = post.locator('.reactions button.reaction[data-label="Commend"]');
    // The chip is drawn on its ::before, smaller than a finger's 44px target (ADR 0077).
    const face = '::before';
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    const resting = await edgeContrast(chip, face);
    expect(resting.fill, 'the edge against the chip').toBeGreaterThanOrEqual(3);
    expect(resting.behind, 'the edge against the post').toBeGreaterThanOrEqual(3);
    const before = (await chip.boundingBox())!;

    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(chip.locator('.reaction-n-val')).toHaveText('2');
    const style = await chip.evaluate((el, drawnOn) => {
      const s = getComputedStyle(el, drawnOn);
      return { shadow: s.boxShadow, weight: Number(getComputedStyle(el).fontWeight), width: s.borderTopWidth };
    }, face);
    expect(style.shadow, 'a second pixel of edge drawn inside the border').toContain('inset');
    expect(style.weight).toBeGreaterThanOrEqual(600);
    expect(style.width).toBe('1px');
    const after = (await chip.boundingBox())!;
    expect(after.height).toBeCloseTo(before.height, 0);
    expect(Math.abs(after.width - before.width), 'the chip keeps its size').toBeLessThanOrEqual(2);
    const reacted = await edgeContrast(chip, face);
    expect(reacted.behind, 'the reacted edge against the post').toBeGreaterThanOrEqual(3);
    // The chip's tooltip would cover the chips beside it in the picture.
    await page.mouse.move(1, 1);
    await shot(page, info, 'u14-chips');
  });
});

test.describe('U2 · the folded menu without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the reactions still lead the menu and react by form post, and no rule is left with nothing under it', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the menu folds the toolbar on touch');
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[1]}`);
    const menu = post.locator('[data-post-menu]');
    await menu.locator(':scope > summary').click();
    await expect(menu).toHaveAttribute('open', '');
    // Quote and the Report opener need JavaScript; Report is the form under the post.
    expect(await visibleMenuRows(menu)).toEqual(['React', 'Open post link', 'Mark unread from here', 'Accept answer']);
    await expect(post.locator('details#post-report-' + topics.answers[1] + ' > summary')).toBeVisible();
    await shot(page, info, 'u2-menu-react-first-native');

    // The reactions are printed once per page for script to copy into the menu
    // (thread-view audit U17); without it the group links to the post's
    // reaction page, which posts the same form and comes back to the post.
    await menu.getByRole('group', { name: 'React' }).getByRole('link', { name: 'Choose a reaction' }).click();
    await page.getByRole('group', { name: 'Reactions' }).getByRole('button', { name: 'Heart', exact: true }).click();
    const chip = page.locator(`#p${topics.answers[1]} .reactions button.reaction[data-label="Heart"]`);
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  });
});

/** WCAG contrast of an element's text against the first opaque fill behind it. */
async function textContrast(element: Locator): Promise<number> {
  return element.evaluate((el) => {
    const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = ([r, g, b]: number[]) => {
      const linear = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    };
    let fill = [255, 255, 255];
    for (let at: Element | null = el; at; at = at.parentElement) {
      const c = channels(getComputedStyle(at).backgroundColor);
      if (c.length === 3 || c[3] === 1) { fill = c.slice(0, 3); break; }
    }
    const [light, dark] = [luminance(channels(getComputedStyle(el).color)), luminance(fill)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  });
}

// U11 and the owner's reputation-label decision: an author's number says in
// words what it counts, because the star that led it also marks a starred
// topic and the Commend reaction, and a phone has no tooltip.
test.describe('U11 · an author\'s number says it is reputation', () => {
  for (const root of ['', '32px'] as const) {
    test(`the number and the word stand ${root ? "under the author's name at 200% text" : "after the author's name"}`, async ({ page }, info) => {
      test.skip(info.project.name === 'mobile', 'a phone says it in a line under the name');
      await signIn(page);
      await page.goto(topics.question);
      await setRootSize(page, root);
      const post = page.locator(`#p${topics.answers[0]}`);
      const standing = post.locator('.post-standing');
      await expect(standing).toHaveText(/(^| · )[\d,]+ reputation$/);
      const name = (await post.locator('.post-author').boundingBox())!;
      const time = (await post.locator('.post-time').boundingBox())!;
      const box = (await standing.boundingBox())!;
      if (root) {
        // Enlarged, they have a line of their own, so the name and the tools keep theirs (ADR 0078).
        expect(box.y, 'under the name').toBeGreaterThanOrEqual(name.y + name.height - 1);
        expect(Math.abs(box.x - name.x), 'from the same edge').toBeLessThanOrEqual(1.5);
      } else {
        expect(box.x, 'after the name').toBeGreaterThanOrEqual(name.x + name.width);
        expect(Math.abs(box.y + box.height / 2 - name.y - name.height / 2), 'on its line').toBeLessThanOrEqual(3);
        expect(box.x + box.width, 'before the time').toBeLessThanOrEqual(time.x);
      }
      expect(await brokenWords(standing)).toEqual([]);
      expect(await textContrast(standing)).toBeGreaterThanOrEqual(4.5);
      // Nothing in the post runs past it but the rim of the menu's own target, around its mark.
      const past = await post.evaluate((el) => {
        const menu = el.querySelector('[data-post-menu] > summary')!.getBoundingClientRect();
        return { any: el.scrollWidth - el.clientWidth, rim: menu.right - el.getBoundingClientRect().right };
      });
      expect(past.rim, "the rim stays in the page's own margin").toBeLessThanOrEqual(root ? 6 : 2);
      expect(past.any).toBeLessThanOrEqual(Math.max(0, Math.round(past.rim)));
      await standing.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.mouse.move(1, 1);
      await shot(page, info, `u11-reputation${root ? '-large-text' : ''}`);
    });
  }

  // The number and the word stand after the author's rank, in one line under the name,
  // so the picture's column stays free for the post's text (ADR 0077).
  test('a phone says the number and the word in a line under the name, once', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'a phone width');
    await signIn(page);
    await page.goto(topics.question);
    const post = page.locator(`#p${topics.answers[0]}`);
    const standing = post.locator('.post-standing');
    for (const width of [390, 320]) {
      for (const root of ['', '32px']) {
        const label = `${width} px${root ? ' at 200% text' : ''}`;
        await page.setViewportSize({ width, height: 667 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, root);
        await expect(standing).toHaveText(/(^| · )[\d,]+ reputation$/);
        await expect(standing, label).toBeVisible();
        const name = (await post.locator('.post-author').boundingBox())!;
        const line = (await standing.boundingBox())!;
        const box = (await post.boundingBox())!;
        expect(line.y, `${label}: under the name`).toBeGreaterThanOrEqual(name.y + name.height - 4.5);   // the name's target reaches 4px past its letters
        expect(Math.abs(line.x - name.x), `${label}: from where the name starts`).toBeLessThanOrEqual(1);
        expect(line.x + line.width, `${label}: inside the post`).toBeLessThanOrEqual(box.x + box.width + 0.5);
        expect(await brokenWords(standing), label).toEqual([]);
        expect(await textContrast(standing), label).toBeGreaterThanOrEqual(4.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(0);
        if (width === 390) {
          await post.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await shot(page, info, `u11-reputation${root ? '-large-text' : ''}`);
        }
      }
    }
  });
});

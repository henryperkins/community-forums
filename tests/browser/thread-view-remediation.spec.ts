import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Thread view remediation evidence (ADR 0030).
 *
 * Every capture runs against tests/browser/thread-view-fixture.php, which
 * reproduces `thread-data.js` — the design's own topic — row for row: workflow
 * status and its history, an assignment, tags, a poll, a living brief with three
 * versions, an accepted answer, a grouped reply, an anonymous post, reactions, a
 * signature, a referenced topic and a link preview. A topic with three plain
 * replies and nothing attached cannot disagree with its design, and most of what
 * follows was hiding in exactly the states such a topic never reaches.
 *
 * Each screenshot is written by an assertion that MEASURES, not one that looks.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-view-remediation.spec.ts --project=desktop
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/imladris-thread-view-remediation');

/** A topic's one column: a post's picture and the text beside it (ADR 0078). */
const MEASURE = 780;

if (process.env.RB_BASE_URL) {
  test.use({ baseURL: process.env.RB_BASE_URL });
}

let topicPath = '';

function seed(): string {
  if (process.env.RB_SKIP_FIXTURE === '1') {
    return topicPath || '/t/30-ratified-decisions';
  }
  return execFileSync('php', ['tests/browser/thread-view-fixture.php'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString().trim();
}

test.beforeAll(() => {
  topicPath = seed();
});

// Opening the topic advances the read position, so the unread strip and the
// unread boundary are gone by the second visit. Re-seeding restores them.
function reseed(): void {
  topicPath = seed();
}

/**
 * Hide the fixture topic from (or restore it to) Elladan's Inbox. A hidden topic
 * adds the reader's own note to the byline's tail — the longest byline a member
 * meets, and the state that cut the reply count off on this machine's fonts.
 */
function setInboxHidden(hidden: boolean): void {
  const php = String.raw`
require 'vendor/autoload.php';
\App\Core\Env::load(getcwd() . '/.env');
$config = \App\Core\Config::fromFile(getcwd() . '/config/config.php');
$db = new \App\Core\Database($config->get('db'));
$db->run(
    "UPDATE thread_user tu JOIN users u ON u.id = tu.user_id JOIN threads t ON t.id = tu.thread_id
     SET tu.snoozed_indefinitely = ? WHERE u.username = 'elladan' AND t.slug = 'ratified-decisions'",
    [${hidden ? 1 : 0}],
);
`;
  execFileSync('php', ['-r', php], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, name);
}

test('opening Topic tools leaves the page body as it was', async ({ page }) => {
  await signIn(page, 'elladan@retro.test');
  await page.goto(topicPath);
  const opener = page.locator('[data-topic-tools-open]');
  const bodyStyle = () => page.locator('body').evaluate(body => {
    const style = getComputedStyle(body);
    return [style.fontWeight, style.color, style.backgroundColor, style.borderTopWidth];
  });
  const initial = await bodyStyle();
  await opener.click();
  await page.locator('.topic-tools').evaluate(async drawer => {
    await Promise.all(drawer.getAnimations().map(animation => animation.finished));
  });
  expect(await bodyStyle()).toEqual(initial);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

/** Watch is the reader's own control in the topic head (thread-view audit U1). */
test('the watch choices keep their keyboard outline inside the Watch panel', async ({ page }, info) => {
  await signIn(page, 'elladan@retro.test');
  await page.goto(topicPath);
  const opener = page.locator('.thread-facts-actions [data-thread-watch] > summary');
  await opener.click();
  const watch = page.getByRole('group', { name: 'Watch this topic' });
  const choices = watch.getByRole('button');
  await expect(choices).toHaveCount(3);
  for (const forcedColors of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors });
    await opener.focus();
    for (const button of await choices.all()) {
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await expect(button).toHaveCSS('outline-width', '3px');
      await expect(button).toHaveCSS('outline-style', 'solid');
      const clippedBy = await button.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const outer = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
        for (let parent = el.parentElement; parent; parent = parent.parentElement) {
          const clip = parent.getBoundingClientRect();
          const css = getComputedStyle(parent);
          if (css.overflowX !== 'visible' && (bounds.left - outer < clip.left || bounds.right + outer > clip.right)) return parent.tagName + '.' + parent.className;
          if (css.overflowY !== 'visible' && (bounds.top - outer < clip.top || bounds.bottom + outer > clip.bottom)) return parent.tagName + '.' + parent.className;
        }
        return null;
      });
      expect(clippedBy, await button.innerText()).toBeNull();
      const size = await button.boundingBox();
      expect(size!.width).toBeGreaterThanOrEqual(44);
      expect(size!.height).toBeGreaterThanOrEqual(44);
      await expect(button).toHaveCSS('outline-offset', '3px');
    }
    await page.locator('.thread-watch-panel').screenshot({ path: info.outputPath('watch-focus-' + forcedColors + '.png') });
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-thread-watch]')).not.toHaveAttribute('open', '');
  await expect(opener).toBeFocused();
});

test('topic facts, post metadata and cards remain readable at the Forum sizes', async ({ page, isMobile }, info) => {
  await signIn(page, 'elladan@retro.test');
  await page.goto(topicPath);
  await expect(page.getByRole('group', { name: 'Referenced content' }).first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Link previews' }).first()).toBeVisible();
  await expect(page.locator('.thread-study-chips').getByRole('link', { name: 'View answer' })).toBeVisible();
  await expect(page.locator('script[src*="/passkeys-"]')).toHaveCount(0);
  const op = page.locator('.post-op');
  // The reputation is said once, after the name; on a phone in a line under it (ADRs 0077, 0078).
  await expect(op.locator('.post-standing')).toHaveText(/(^| · )3,940 reputation$/);
  await page.locator('html').evaluate(el => el.setAttribute('data-type-pairing', 'book'));
  await expect(page.locator('h1')).toHaveCSS('font-weight', '700');
  await expect(page.locator('h1')).toHaveCSS('letter-spacing', 'normal');
  await expect(page.locator('h1')).toHaveCSS('font-family', /ui-serif/);
  for (const selector of ['.post-author', '.post-standing', '.reference-card strong', '.link-preview-title']) {
    await expect(page.locator('.post-stream').locator(selector).first()).toHaveCSS('font-family', /system-ui/);
  }
  for (const width of isMobile ? [320, 390] : [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    const dateLines = await page.locator('.thread-byline time').evaluate(time => {
      const range = document.createRange();
      range.selectNodeContents(time);
      return range.getClientRects().length;
    });
    expect(dateLines, 'date at ' + width).toBe(1);
    const overlap = await op.evaluate((post, phone) => {
      const box = (selector: string) => post.querySelector(selector)!.getBoundingClientRect();
      const [line, name, avatar] = [box('.post-standing'), box('.post-author'), box('.post-avatar')];
      if (line.width === 0 || line.left < avatar.right) return true;
      // The name's target reaches 4px past its letters.
      if (phone) return line.top < name.bottom - 4.5 || line.right > box('.post-head').right + 1;
      return line.left < name.right || line.right > box('.post-time').left;
    }, isMobile);
    expect(overlap, 'reputation at ' + width).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  await page.locator('html').evaluate(el => el.removeAttribute('data-type-pairing'));
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const audit = await new AxeBuilder({ page }).include('.thread-study')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(audit.violations.map(v => v.id)).toEqual([]);
    await page.screenshot({ path: info.outputPath('thread-' + colorScheme + '.png') });
  }
});

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function setAppearance(page: Page, field: 'theme' | 'density', value: string) {
  await page.goto('/settings/appearance');
  await page.locator(`input[name="${field}"][value="${value}"]`).check({ force: true });
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await page.waitForURL(/\/settings\/appearance/);
}

async function forumColor(page: Page, token: string): Promise<string> {
  return page.evaluate(name => {
    const sample = document.createElement('span');
    sample.style.color = `var(${name})`;
    document.body.append(sample);
    const color = getComputedStyle(sample).color;
    sample.remove();
    return color;
  }, token);
}

/** WCAG relative luminance / contrast, over the two rgb() strings the DOM gives back. */
function contrast(a: string, b: string): number {
  const lum = (css: string) => {
    const [r, g, bl] = css.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((n) => Number(n) / 255);
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Document order of the surface's regions, by the class each region announces. */
async function regionOrder(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.catch-up, .post[data-post], .poll-card, .thread-memory-slot, .thread-related')]
      .map((el) => {
        if (el.classList.contains('post')) {
          return el.classList.contains('post-op') ? 'post:op' : 'post';
        }
        return [...el.classList].find((c) => ['catch-up', 'poll-card', 'thread-memory-slot', 'thread-related'].includes(c))!;
      }));
}

test.describe('desktop', () => {
  test.skip(({ isMobile }) => !!isMobile, 'desktop geometry');

  /**
   * The surface used to be 860px wide with the prose capped at 70ch inside it,
   * so the topic's own byline ran 743px while the sentence under it ran 539px,
   * and the poll, the brief and the composer all sat ~200px past the measure
   * they exist to stand beside. The measure is the picture and the text beside
   * it (ADR 0078), and everything in a topic starts and ends with them.
   */
  test('one column, and the column is the measure', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const widths = await page.evaluate(() => {
      const w = (sel: string) => {
        const el = document.querySelector(sel);
        return el ? Math.round(el.getBoundingClientRect().width) : -1;
      };
      return {
        facts: w('.thread-facts'),
        poll: w('.poll-card'),
        brief: w('.living-brief'),
        reply: w('.reply-composer .composer-box'),
      };
    });
    // Every region shares one width, and that width is the design's measure.
    for (const [name, value] of Object.entries(widths)) {
      expect(value, `${name} is the reading measure`).toBeGreaterThan(MEASURE - 4);
      expect(value, `${name} is the reading measure`).toBeLessThan(MEASURE + 4);
    }

    // A draft leaves the dock expanded while the reader tabs back to a post.
    // Native focus scrolling must reserve the dock as well as the header.
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.locator('#reply textarea[name="body"]').fill('A draft kept while reading.');
    const link = page.locator('article[data-post]').nth(3).locator('a.post-author');
    await link.evaluate((element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - (window.innerHeight - 40));
    });
    await link.focus();
    await expect.poll(() => link.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const dock = document.querySelector('.thread-dock')!.getBoundingClientRect();
      const header = document.querySelector('.forum-bar')!.getBoundingClientRect();
      return box.top >= header.bottom && box.bottom <= dock.top;
    }), { message: 'the focused post link is visible between the header and reply dock' }).toBe(true);
  });

  /**
   * Both belong to the opening post: the opening post asked the question the
   * poll puts to a vote, and the brief summarises that same question. They used
   * to render above the stream, so every reader met a ballot and an AI-written
   * summary before a single word of the topic.
   */
  test('the poll and the brief follow the opening post, and Related follows the stream', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    reseed();
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const order = await regionOrder(page);
    expect(order[0]).toBe('post:op');
    expect(order[1]).toBe('poll-card');
    expect(order[2]).toBe('thread-memory-slot');
    expect(order[3]).toBe('post');
    expect(order[order.length - 1]).toBe('thread-related');
    // Catch me up no longer leads the stream: it stands at the unread divider,
    // right before the first unread reply (thread-view audit D5).
    const strip = order.indexOf('catch-up');
    expect(strip).toBeGreaterThan(3);
    expect(order[strip + 1]).toBe('post');
    await expect(page.locator('.first-unread-divider + .catch-up + article[data-post]')).toHaveAttribute('data-first-unread', '1');
  });

  /**
   * The identity side of the facts row used to carry the tag chips, a visible
   * "In council" label and a Tended-by/Quiet-until group as well. With five
   * competing items on a deliberately nowrap row, the one shrinkable item gave
   * up all of its width and the topic's byline rendered as "Opened by Erestor ·
   * 5 repl".
   *
   * D6 (thread-view audit, 2026-12-09): with only the roster, Starred and
   * "Topic tools · Instant" left beside it, the byline still elided at every
   * desktop width on wider system fonts — and here, once the reader's own inbox
   * note joins its tail — and the reply count was what was lost. Star and Topic
   * tools left the line, so the byline keeps the whole measure and is never
   * truncated from 1024 to 1920px. They stand above the title now, beside the
   * way back (ADR 0078).
   */
  /**
   * D10 (thread-view audit, 2026-12-09): on a grouped follow-on reply — no name
   * row, so its first line of text starts at the top — the resting ⋯ pill sat
   * over the end of that line. Nothing a post can be acted on with, resting or
   * revealed by hover, may cover post text from 1024 to 1920px: its menu, and
   * the quick tools a pointer brings up beside the time.
   */
  test('no post toolbar covers post text, grouped replies included', async ({ page }) => {
    await signIn(page, 'elladan@retro.test');
    const settle = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(topicPath);
      const posts = page.locator('article[data-post]');
      const count = await posts.count();
      expect(count).toBeGreaterThan(4);
      expect(await page.locator('article.post-grouped').count(), 'the fixture keeps a grouped reply').toBeGreaterThan(0);
      for (let index = 0; index < count; index += 1) {
        const post = posts.nth(index);
        await post.scrollIntoViewIfNeeded();
        for (const state of ['resting', 'revealed'] as const) {
          if (state === 'resting') await page.mouse.move(1, 1);
          else await post.locator('.post-time-link').hover();
          await settle();
          const covered = await post.evaluate((article) => {
            const toolbar = article.querySelector('.post-toolbar');
            if (!toolbar) return [];
            const bars = Array.from(toolbar.querySelectorAll('.post-toolbar-quick, .post-menu > summary'))
              .filter((part) => part.checkVisibility({ checkOpacity: true })).map((part) => part.getBoundingClientRect());
            if (bars.length === 0) return ['nothing to act on the post with'];
            const hits: string[] = [];
            const walker = document.createTreeWalker(article.querySelector('.post-main')!, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const text = (node.textContent ?? '').trim();
              const parent = node.parentElement;
              if (!text || !parent || toolbar.contains(parent) || parent.closest('.reaction-tip, .sr-only')) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const line of Array.from(range.getClientRects())) {
                if (line.width > 0 && line.height > 0 && bars.some((bar) => line.left < bar.right && line.right > bar.left
                  && line.top < bar.bottom && line.bottom > bar.top)) hits.push(text.slice(0, 48));
              }
            }
            return hits;
          });
          const label = await post.getAttribute('id');
          expect(covered, `${width}px, ${label} (${state}): the toolbar covers no text`).toEqual([]);
        }
      }
    }
  });

  test('the byline states opener, date and reply count, unelided at every desktop width', async ({ page }) => {
    await signIn(page, 'elladan@retro.test');
    try {
      for (const hidden of [false, true]) {
        setInboxHidden(hidden);
        for (const width of [1024, 1280, 1366, 1440, 1600, 1920]) {
          const state = `${width}px${hidden ? ', hidden from the Inbox' : ''}`;
          await page.setViewportSize({ width, height: 900 });
          await page.goto(topicPath);
          const byline = page.locator('.thread-byline');
          await expect(byline).toContainText('Opened by Erestor');
          await expect(byline).toContainText('5 replies');
          if (hidden) await expect(byline).toContainText('Until you turn it back on');
          const seen = await byline.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
          expect(seen.scrollWidth, `${state}: the byline is not cut off`).toBeLessThanOrEqual(seen.clientWidth);
          // Star and Topic tools have the line above the title, beside the way back.
          const title = (await page.locator('.thread-study-title').boundingBox())!;
          const actions = (await page.locator('.thread-facts-actions').boundingBox())!;
          expect(actions.y + actions.height, `${state}: the controls have their own line`).toBeLessThanOrEqual(title.y + 1);
          if (width === 1440 && !hidden) {
            expect(
              await byline.evaluate((el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const middles = Array.from(range.getClientRects()).filter((box) => box.width > 1).map((box) => (box.top + box.bottom) / 2);
                return Math.max(...middles) - Math.min(...middles);
              }),
              'at the audit width the byline is one line',
            ).toBeLessThan(4);
          }
        }
      }
    } finally {
      setInboxHidden(false);
    }

    await page.setViewportSize({ width: 1440, height: 1200 });
    await page.goto(topicPath);
    const actionHeight = await page.locator('[data-topic-tools-open]').evaluate(el => el.getBoundingClientRect().height);
    expect(actionHeight).toBeGreaterThanOrEqual(44);
    // The subject and the tags are words in the line of facts, and are drawn once.
    await expect(page.locator('.thread-facts .thread-study-tags .tag')).toHaveCount(2);
    await expect(page.locator('.thread-study-tags:visible')).toHaveCount(1);
    // The roster keeps its name without spending a line on it.
    await expect(page.locator('.thread-participants')).toHaveAttribute('aria-label', 'Participants');

    await page.locator('.thread-study-head').screenshot({ path: shot('01-topic-head.png') });
  });

  /**
   * Every post says when it was written at the same place: the end of its
   * author's line, before its menu, so the times read as one column (ADR 0078).
   */
  test('the post stamp ends the line of the author it dates, and the reputation follows the name', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const stamps = await page.locator('article[data-post]:has(.post-avatar)').evaluateAll((posts) => posts.map((post) => {
      const box = (selector: string) => post.querySelector(selector)!.getBoundingClientRect();
      const middle = (rect: DOMRect) => (rect.top + rect.bottom) / 2;
      const [name, time, menu] = [box('.post-author'), box('.post-time'), box('.post-menu > summary')];
      return { ends: Math.round(time.right), beforeMenu: Math.round(menu.left - time.right), level: Math.abs(middle(time) - middle(name)) };
    }));
    expect(stamps.length).toBeGreaterThan(2);
    for (const stamp of stamps) {
      expect(stamp.ends, 'the times end at one edge').toBe(stamps[0].ends);
      expect(stamp.beforeMenu, 'beside the menu').toBeLessThan(24);
      expect(stamp.level, 'on the author\'s line').toBeLessThan(3);
    }

    // The line says what its number counts, once, in the word members know:
    // a star alone also means a starred topic and the Commend reaction
    // (thread-view audit U11, ADR 0074).
    await expect(page.locator('.post-op .post-standing')).toHaveText(/ · 3,940 reputation$/);
  });

  /**
   * The poll was a raised card with a gold rule down its edge holding sunken
   * options — raised-on-raised put it at the post's own elevation, and three
   * sunken rows inside it read as one field of tan.
   */
  test('the poll is a sunken panel with raised options and one eyebrow line', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const seen = await page.evaluate(() => {
      const card = document.querySelector('.poll-card')!;
      const opt = document.querySelector('.poll-option')!;
      const eyebrow = document.querySelector('.poll-eyebrow')!;
      return {
        card: getComputedStyle(card).backgroundColor,
        cardRadius: getComputedStyle(card).borderTopLeftRadius,
        expectedRadius: getComputedStyle(card).getPropertyValue('--radius-md').trim(),
        option: getComputedStyle(opt).backgroundColor,
        eyebrowText: eyebrow.textContent!.replace(/\s+/g, ' ').trim(),
        eyebrowLines: Math.round(eyebrow.getBoundingClientRect().height / parseFloat(getComputedStyle(eyebrow).lineHeight)),
        statusPills: document.querySelectorAll('.poll-card .poll-status').length,
      };
    });
    expect(seen.card).toBe(await forumColor(page, '--surface-sunken'));
    expect(seen.option).toBe(await forumColor(page, '--surface-raised'));
    expect(seen.card).not.toBe(seen.option);
    expect(seen.cardRadius).toBe(seen.expectedRadius);
    expect(seen.eyebrowText).toBe('Poll· Choose one');
    expect(seen.eyebrowLines).toBe(1);
    expect(seen.statusPills, 'the eyebrow carries the state; no second pill').toBe(0);

    await page.locator('.poll-card').screenshot({ path: shot('02-poll.png') });
  });

  /**
   * The summary always shows; its provenance is one disclosure away. Version,
   * publication stamp and the source posts used to print unconditionally — a
   * metadata line above the summary and an <h3>Sources</h3> list below it — so
   * the three-sentence artifact a reader came for arrived wrapped in six lines
   * of bookkeeping, and the stamp was the only machine time on a reading page.
   */
  test('the brief uses the Forum border and discloses its sources', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const brief = page.locator('.living-brief');
    const frame = await brief.evaluate((el) => {
      const s = getComputedStyle(el);
      return { border: s.borderTopColor, radius: s.borderTopLeftRadius, expectedRadius: s.getPropertyValue('--radius-md').trim(), padding: s.padding };
    });
    expect(frame.border).toBe(await forumColor(page, '--border-hair'));
    expect(frame.radius).toBe(frame.expectedRadius);
    expect(frame.padding).toBe('15px 17px');

    // Closed: no version, no stamp, no source list on screen. `toContainText`
    // reads textContent, which a closed <details> still has, so this asks the
    // layout engine instead.
    await expect(page.locator('.living-brief-meta')).toBeHidden();
    await expect(page.locator('.living-brief-sources')).toBeHidden();
    await brief.locator('.living-brief-provenance > summary').click();
    await expect(page.locator('.living-brief-meta')).toBeVisible();
    await expect(page.locator('.living-brief-eyebrow')).toHaveText('Drawn from');
    await expect(brief).toContainText('Version 3');
    // The stamp reads in the same register as every post byline on the page.
    await expect(brief.locator('.living-brief-meta time')).not.toContainText('UTC');

    // The source pointer takes --artifact-link and clears AA against its panel.
    const link = page.locator('.living-brief-sources a').first();
    const ink = await link.evaluate((el) => getComputedStyle(el).color);
    const ground = await brief.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);

    await brief.screenshot({ path: shot('03-living-brief-open.png') });
  });

  /**
   * "Catch me up" costs one line until it is asked to open. It replaced a full
   * panel — a heading, a count paragraph and a bulleted excerpt list — printed
   * above the topic on every visit that had anything unread at all.
   */
  test('catch me up is one line closed and opens without JavaScript', async ({ page, browser }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    reseed();
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const strip = page.locator('.catch-up');
    await expect(strip).toBeVisible();
    await expect(strip.locator('.catch-up-line')).toHaveText('1 new reply — Arwen');
    const closed = await strip.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    expect(closed, 'closed, the strip is one row').toBeLessThan(48);
    await expect(strip.locator('.catch-up-points')).toBeHidden();
    await page.locator('.catch-up-summary').screenshot({ path: shot('04-catch-up-closed.png') });

    await strip.locator('summary').click();
    await expect(strip.locator('.catch-up-points li').first()).toBeVisible();
    await strip.screenshot({ path: shot('05-catch-up-open.png') });

    // The same, with JavaScript off: <details> is the whole mechanism.
    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 1200 } });
    const bare = await noJs.newPage();
    reseed();
    await signIn(bare, 'elladan@retro.test');
    await bare.goto(topicPath);
    await bare.locator('.catch-up summary').click();
    await expect(bare.locator('.catch-up-points li').first()).toBeVisible();
    await noJs.close();
  });

  /**
   * "First unread" named the rule without answering the question a reader
   * crossing it is holding.
   */
  test('the unread boundary states how much is past it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    reseed();
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const rule = page.locator('.first-unread-divider');
    await expect(rule).toHaveText(/New since you last read · 1 reply/);
    // Asymmetric: a stub on the left, the long rule on the right.
    const [before, after] = await rule.evaluate((el) => {
      const b = getComputedStyle(el, '::before').flexBasis;
      const a = getComputedStyle(el, '::after').flexGrow;
      return [b, a];
    });
    expect(before).toBe('14px');
    expect(Number(after)).toBeGreaterThan(0);
    await rule.screenshot({ path: shot('06-unread-boundary.png') });
  });

  /**
   * The design system ships a `.link-preview` component and this surface had no
   * consumer for it: an unfurl rendered as a `.reference-card` with the host
   * name inside `.badge.badge-muted` — the product's uppercase status pill —
   * which drew a full-width shouting bar over every preview.
   */
  test('an unfurl is a host line, a title and a description', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const card = page.locator('.post-op .link-preview').first();
    await expect(card).toBeVisible();
    expect(await page.locator('.link-preview .badge').count()).toBe(0);
    const host = card.locator('.link-preview-host');
    await expect(host).toContainText('imladris.council');
    const hostCase = await host.evaluate((el) => getComputedStyle(el).textTransform);
    expect(hostCase).toBe('none');

    // References use the same quiet, theme-aware border on all four sides.
    const ref = page.locator('.post-stream .reference-card').first();
    await expect(ref.locator('.ref-type')).toHaveText('#interpretability · referenced');
    await expect(ref).toHaveCSS('border-left-width', '1px');
    await expect(ref).toHaveCSS('border-left-color', await ref.evaluate(el => getComputedStyle(el).borderTopColor));

    await page.locator('.post-op').screenshot({ path: shot('07-opening-post.png') });
  });

  /**
   * A select plus a Save charged two interactions and a page load for the one
   * setting whose value is that it is quick to change.
   */
  test('Watch commits a choice in one press, and the drawer states pin and lock as states', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await signIn(page, 'elrond@retro.test');
    await page.goto('/settings/notifications');
    const subscription = page.locator('.account-subscription-row').filter({ has: page.getByRole('link', { name: /Where should ratified decisions live/ }) });
    // What a subscription sends opens under its row.
    await subscription.locator('summary').click();
    await subscription.getByRole('switch', { name: 'Email notifications' }).uncheck();
    await subscription.getByRole('button', { name: /^Save subscription for / }).click();
    await page.waitForLoadState();
    await subscription.locator('summary').click();
    await expect(subscription.getByRole('switch', { name: 'Email notifications' })).not.toBeChecked();
    await page.goto(topicPath);
    // The watch is set from the topic head (thread-view audit U1), and its
    // confirmation lands beside the control.
    const watchOpen = page.locator('.thread-facts-actions [data-thread-watch] > summary');
    await watchOpen.click();

    const watch = page.locator('.watch-segmented');
    await expect(watch).toBeVisible();
    await expect(watch.getByRole('button', { name: 'Every reply' })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.thread-head').screenshot({ path: shot('08-topic-watch.png') });

    await watch.getByRole('button', { name: 'Daily digest' }).click();
    const said = page.locator('.thread-head > [data-thread-feedback]');
    // Email is off for this subscription, so the confirmation says the digest is an email.
    await expect(said).toHaveText('Watching this topic: daily digest. The daily digest is sent by email, and Email is off for this topic.');
    await expect(said).toBeFocused();
    await expect(watchOpen).toHaveAccessibleName('Watching daily digest');
    await watchOpen.click();
    await expect(watch.getByRole('button', { name: 'Daily digest' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('In-app on · Email off', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.click('[data-topic-tools-open]');

    await page.locator('[data-topic-tools-section="management"] > summary').click();
    const pin = page.getByRole('switch', { name: 'Pinned above the board' });
    await expect(pin).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch', { name: 'Locked to replies' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.topic-tools-foot')).toHaveText('Moderator actions are recorded in the moderation log.');
    await page.locator('.topic-tools').screenshot({ path: shot('09-topic-tools-management.png') });

    await pin.click();
    try {
      const pinned = page.locator('.thread-state-chip.is-pinned');
      await expect(pinned).toHaveText('Pinned');
      const colors: string[] = [];
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        // The word stands on the page's own ground.
        const ink = await pinned.evaluate(el => getComputedStyle(el).color);
        expect(contrast(ink, await forumColor(page, '--surface-page'))).toBeGreaterThanOrEqual(4.5);
        colors.push(ink);
      }
      expect(colors[1]).not.toBe(colors[0]);
    } finally {
      await page.locator('[data-topic-tools-open]').click();
      await page.locator('[data-topic-tools-section="management"] > summary').click();
      await pin.click();
      await expect(page.locator('.thread-state-chip.is-pinned')).toHaveCount(0);
    }
  });

  /** The twilight register flips from the same tokens, so it is measured too. */
  test('the twilight register keeps the brief and its sources legible', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    reseed();
    await signIn(page, 'elladan@retro.test');
    await setAppearance(page, 'theme', 'dark');
    await page.goto(topicPath);

    const brief = page.locator('.living-brief');
    await brief.locator('.living-brief-provenance > summary').click();
    const [ink, ground] = await page.evaluate(() => {
      const b = document.querySelector('.living-brief')!;
      const a = document.querySelector('.living-brief-sources a')!;
      return [getComputedStyle(a).color, getComputedStyle(b).backgroundColor];
    });
    try {
      expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
      await page.locator('.thread-study').screenshot({ path: shot('10-twilight.png') });
    } finally {
      // The register is a stored preference, so a failure here would leave every
      // later run of this file reading a dark page it did not ask for.
      await setAppearance(page, 'theme', 'system');
    }
  });

  test('the whole surface, as a reader meets it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 2400 });
    reseed();
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);
    await expect(page.locator('.post-op')).toBeVisible();
    await page.screenshot({ path: shot('11-thread-view-desktop.png') });
  });
});

test.describe('mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout');

  /**
   * On a phone the facts take the lines they need, the controls have the line
   * above the title, and nothing is ellipsised away to reach one.
   */
  test('the facts row wraps rather than eliding, and the strip survives', async ({ page }) => {
    reseed();
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);

    const byline = page.locator('.thread-byline');
    const seen = await byline.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(seen.scrollWidth).toBeLessThanOrEqual(seen.clientWidth);
    await expect(byline).toContainText('5 replies');
    await expect(page.locator('.catch-up')).toBeVisible();
    await expect(page.locator('.thread-study-tags:visible .tag')).toHaveCount(2);
    await page.screenshot({ path: shot('12-thread-view-mobile.png'), fullPage: false });
  });
});

test('phone readers can see the accepted answer and only public participants', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await page.goto(topicPath);
  const head = page.locator('.thread-study-head');
  await expect(head.locator('.thread-study-chips [data-thread-status="solved"]')).toBeVisible();
  await expect(head.locator('.thread-study-chips').getByRole('link', { name: 'View answer' })).toBeVisible();
  const participants = head.locator('.thread-participants-rule');
  await participants.locator('summary').click();
  const list = participants.getByRole('list', { name: 'Participants' });
  await expect(list).toBeVisible();
  await expect(list).toContainText('Erestor');
  await expect(list).not.toContainText('Lindir');
  const masked = page.locator('.post').filter({ has: page.getByText('Anonymous', { exact: true }) });
  await expect(masked.locator('.post-author').first()).toHaveText('Anonymous');
  await expect(masked.locator('a[href="/u/lindir"]')).toHaveCount(0);

  // Save and restore both independent states on this seeded topic and its board.
  const id = topicPath.match(/^\/t\/(\d+)-/)![1];
  function availability(locked: boolean, archived: boolean): [boolean, boolean] {
    const php = String.raw`
require 'vendor/autoload.php';
\App\Core\Env::load(getcwd() . '/.env');
$db = new \App\Core\Database(\App\Core\Config::fromFile(getcwd() . '/config/config.php')->get('db'));
$db->transaction(function () use ($db, $argv) {
    $topic = $db->fetch('SELECT t.board_id, t.is_locked, b.is_archived FROM threads t JOIN boards b ON b.id = t.board_id WHERE t.id = ?', [$argv[1]]);
    $db->run('UPDATE threads SET is_locked = ? WHERE id = ?', [$argv[2], $argv[1]]);
    $db->run('UPDATE boards SET is_archived = ? WHERE id = ?', [$argv[3], $topic['board_id']]);
    echo json_encode([(bool) $topic['is_locked'], (bool) $topic['is_archived']]);
});
`;
    return JSON.parse(execFileSync('php', ['-r', php, id, locked ? '1' : '0', archived ? '1' : '0'], {
      cwd: repoRoot, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
    }).toString());
  }
  const original = availability(true, false);
  try {
    await page.reload();
    // On a phone the sentence under the head says it, without a chip that says it again (ADR 0077).
    await expect(page.locator('.thread-lock-notice').first()).toHaveText(/This topic is locked/);
    await expect(page.locator('.thread-lock-notice').first()).toBeVisible();
    await expect(head.locator('.thread-study-chips .is-locked')).toBeHidden();
    await expect(page.getByRole('link', { name: 'Log in to reply' })).toHaveCount(0);
    availability(false, true);
    await page.goto('/c/the-archive');
    await expect(page.locator('[data-archived-banner]')).toBeVisible();
    await expect(page.locator('[data-board-new-topic]:visible, .fab:visible')).toHaveCount(0);
    await signIn(page, 'elladan@retro.test');
    await page.goto(topicPath);
    await expect(page.getByText('This board is archived. You can still read this topic.', { exact: true })).toBeVisible();
    await expect(page.locator('#reply')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Log in to reply' })).toHaveCount(0);
  } finally {
    availability(...original);
  }
});

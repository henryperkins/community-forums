import { expect, test, type Page } from '@playwright/test';
import {
  answers, crushedLines, drawn, drawnWords, enlarge, fixture, forgetDrafts, holdsStill, inOrder, level, layoutWidth, middle, outOfReach, pinnedInPage, printedOver, quietPresence, readingMeasure, rowsOf, sideways, signInAs, signInBeforeScripts, smallestText, splitWords, style, wordsOf,
  type Fixture, type Part, type Rect,
} from './phone-layout-helpers';
import { setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * A topic on a computer (ADR 0078): one 780px column. The way back shares its
 * line with Star, Watch and Topic tools; then the title and one line of facts;
 * then the posts, each a picture, a line about who wrote it and when, and the
 * text. The reply box rests on one line across the foot of the page.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const LIST = 232;
const COLUMN = 780;
/** Center the column inside the space left by the board rail and the actual scrollbar. */
async function readingBounds(page: Page) {
  const PAGE = await layoutWidth(page);
  const LEFT = LIST + (PAGE - LIST - COLUMN) / 2;
  return { PAGE, LEFT, RIGHT: LEFT + COLUMN, TEXT: LEFT + 40 + 14 };
}
/** The middle of the topic's first line, right under the 56px header. */
const LINE = 56 + 24;

const HEAD = {
  back: '.page-back', star: '.star-btn', watch: '.thread-watch-open', tools: '.topic-tools-open', title: 'h1',
  state: '.thread-status-chip', answer: '.thread-answer-link', subject: '[data-tag-kind="primary"]', tag: '[data-tag-kind="secondary"]', who: '.thread-byline', faces: '.thread-participants',
  lock: '.thread-lock-notice',
};
type Head = Record<keyof typeof HEAD, Part | null>;
const head = async (page: Page) => (await rowsOf(page, '.thread-head', HEAD) as Head[])[0]!;

const POST = {
  post: '', flag: '.accepted-flag', picture: '.post-avatar > *', name: '.post-author', badge: '.post-who > .badge', standing: '.post-standing', edited: '.post-edited',
  quick: '.post-toolbar-quick', time: '.post-time', menu: '.post-menu > summary', body: '.post-body', reactions: '.reactions',
};
type Post = Record<keyof typeof POST, Part | null>;
const posts = (page: Page) => rowsOf(page, '.post-stream > .post', POST) as Promise<Post[]>;

const DOCK = {
  dock: '.thread-dock', box: '.thread-dock .composer-box', face: '.thread-dock .writing-rest-avatar .monogram', mark: '.thread-dock .writing-rest-mark',
  expand: '.thread-dock .reply-expand-bar', format: '.thread-dock .composer-tool-toggle', send: '.thread-dock .composer-send',
};

let at: Fixture;
test.beforeAll(() => { at = fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(async ({ page }, info) => { test.skip(info.project.name !== 'desktop', 'a computer\'s layout'); await quietPresence(page); });

/** The account-draft context a reply uses, without the topic's slug. */
const replyContext = (path: string) => `/t/${path.match(/^\/t\/(\d+)/)![1]}/reply`;

/** A curator writes a topic's first brief. */
async function writeBrief(page: Page, topic: string, brief: string) {
  await page.goto(at.board);
  await page.getByRole('link', { name: topic }).first().click();
  await page.locator('.living-brief-empty > summary').click();
  await page.getByText('Write the first summary').click();
  await page.getByLabel('Summary', { exact: true }).fill(brief);
  await page.getByRole('button', { name: 'Publish summary' }).click();
  await expect(page.locator('.living-brief')).toContainText(brief);
  // The redirected HTML can contain the published text while its first
  // paint is still blocked on the stylesheets. Measure the rendered controls.
  await page.waitForLoadState('load');
}

test.describe('a topic\'s head', () => {
  test('has the way back and three tools on one line, then the title and one line of facts', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const { LEFT, RIGHT } = await readingBounds(page);
    const on = await head(page);

    const line = [on.back, on.star, on.watch, on.tools].map((part) => part!);
    expect(line.map(({ text }) => text)).toEqual(['Field notes', 'Starred', 'Watching · every reply', 'Tools']);
    for (const part of line) {
      level(part, LINE, `${part.text} is on the first line`, 1);
      expect([part.size, part.lines], part.text).toEqual([15, 1]);
      expect(part.height, `${part.text}: target`).toBeGreaterThanOrEqual(44);
    }
    inOrder(line, 'the first line');
    expect((await wordsOf(page.locator('.thread-head .page-back'))).left, 'after its mark').toBeCloseTo(LEFT + 16, 0);
    expect((await wordsOf(page.locator('button.topic-tools-open'))).right, 'the last word ends where the column does').toBeCloseTo(RIGHT, 0);

    expect([on.title!.size, on.title!.weight, on.title!.left, on.title!.lines]).toEqual([26, 700, LEFT, 1]);
    expect(on.title!.top - (LINE + 24), 'the title follows').toBeLessThanOrEqual(1);

    const facts = [on.state, on.answer, on.subject, on.tag, on.who, on.faces].map((part) => part!);
    for (const part of facts) {
      level(part, on.state!, `${part.text} is on the line of facts`);
      expect([part.size, part.lines], part.text).toEqual([14, part === on.faces ? expect.any(Number) : 1]);
    }
    inOrder(facts, 'the facts');
    expect(facts[0]!.left).toBeCloseTo(LEFT, 0);
    expect(on.faces!.right, 'who took part is at its end').toBeCloseTo(RIGHT, 0);
    expect(await drawnWords(page.locator('.thread-facts'))).toMatch(/^Solved View answer Ideas ?(Exports ?Keyboard|Keyboard ?Exports) ?Wren · [A-Z][a-z]{2} \d{1,2} · 17 /);
    expect((await posts(page))[0]!.body!.top, 'the first words').toBeLessThanOrEqual(230);
    await expect(page.locator('.breadcrumb, .discussion-return'), 'one way back').toHaveCount(0);

    // What is drawn short is still read out whole.
    await expect(page.getByRole('link', { name: 'Back to Field notes', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Starred', exact: true })).toBeVisible();
    await expect(page.locator(HEAD.watch)).toHaveAccessibleName('Watching every reply');
    await expect(page.getByRole('button', { name: 'Topic tools', exact: true })).toBeVisible();
    await expect(page.locator(HEAD.who)).toHaveText(/^Opened by Wren · /);
  });

  test('is read by key in the order it is drawn', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(`${at.solved}?return=/discussions`);
    await page.locator('.thread-head .page-back').focus();
    const seen: string[] = [];
    let last = { top: 0, left: 0 };
    for (let i = 0; i < 9; i++) {
      const now = await page.evaluate(() => {
        const el = document.activeElement!, range = document.createRange();
        range.selectNodeContents(el);
        const words = range.getBoundingClientRect();
        return { words: el.textContent!.replace(/\s+/g, ' ').trim(), top: (words.top + words.bottom) / 2, left: words.left };
      });
      expect(now.top > last.top + 10 || (Math.abs(now.top - last.top) <= 10 && now.left > last.left), `${now.words} comes after ${seen.at(-1)}`).toBe(true);
      seen.push(now.words);
      last = now;
      await page.keyboard.press('Tab');
    }
    expect(seen.slice(0, 6)).toEqual(['Back to Discussions', 'Starred', 'Watching · every reply', 'Topic tools Tools', 'View answer', 'Ideas']);
    expect(seen.at(-1)).toBe('Field notes');
  });

  test('opens what Watch sets under its line, and puts it away', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    const PARTS = { watch: '.thread-watch-open', panel: '.thread-watch-panel', title: 'h1' };
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(at.solved);
      const mark = page.locator(PARTS.watch), panel = page.locator(PARTS.panel), before = await drawn(page, PARTS);
      await mark.click();
      await expect(panel).toBeVisible();
      const open = await drawn(page, PARTS);
      expect(open.panel!.top - open.watch!.bottom, 'right under the line').toBeLessThanOrEqual(8);
      expect(open.panel!.right, 'inside the page').toBeLessThanOrEqual(await layoutWidth(page));
      expect(open.panel!.width).toBeLessThanOrEqual(352);
      expect(open.title, 'the page stays where it was').toEqual(before.title);
      expect(await outOfReach(panel)).toEqual([]);
      await page.locator('h1').click({ position: { x: 4, y: 12 } });
      await expect(panel).toBeHidden();
      await mark.press('Enter');
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(mark).toBeFocused();
    }
  });

  test('leads back to where the reader came from, and names the board when that is elsewhere', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    const title = 'Moving the weekly digest to Monday mornings', back = page.locator('.thread-head .page-back');
    const board = page.locator(HEAD.who).getByRole('link', { name: 'Field notes' });
    for (const [from, name, elsewhere] of [['/discussions', 'Discussions', true], ['/c/phone-rows', 'Field notes', false], ['/tags/phone-ideas', 'Ideas', true]] as const) {
      await page.goto(from);
      await page.getByRole('link', { name: title }).first().click();
      await expect(back, from).toHaveAccessibleName(`Back to ${name}`);
      await expect(back, from).toBeVisible();
      await expect(board, from).toHaveCount(elsewhere ? 1 : 0);
      if (elsewhere) {
        await expect(board, from).toBeVisible();
        expect((await board.boundingBox())!.height, `${from}: a target of its own`).toBeGreaterThanOrEqual(24);
      }
      await back.click();
      await expect(page, from).toHaveURL((url) => url.pathname === from);
      await expect(page.getByRole('link', { name: title }).first(), `${from}: at the same row`).toBeInViewport();
    }
  });

  test('says once that it is locked, and does not say that a topic is open', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.locked);
    const { LEFT } = await readingBounds(page);
    await expect(page.locator('.thread-head > .thread-lock-notice')).toBeVisible();
    await expect(page.locator('.thread-state-chip.is-locked')).toBeHidden();
    await expect(page.locator('.thread-state-chip.is-pinned')).toBeVisible();
    await expect(page.locator('.thread-status-chip')).toHaveText('Decision made');
    const on = await head(page);
    expect(on.lock!.top, 'under the facts').toBeGreaterThanOrEqual(on.who!.bottom);
    expect([on.lock!.left, on.lock!.size]).toEqual([LEFT, 14]);

    await page.goto(at.mine);
    await expect(page.locator('.thread-status-chip.is-open')).toBeHidden();
    expect(await drawnWords(page.locator('.thread-facts'))).toMatch(/^Perry[^·]* · [A-Z][a-z]{2} \d{1,2} · 1 /);
  });

  test('says what a curator just did between the header and the topic', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(at.mine);
      for (const said of ['Thread locked.', 'Thread unlocked.']) {
        await page.locator('form[action$="/lock"]').evaluate((form) => (form as HTMLFormElement).requestSubmit());
        await expect(page.locator('.main > .flash')).toHaveText(said);
      }
      await page.waitForLoadState();
      const { bar, note, topic } = await drawn(page, { bar: '.forum-bar', note: '.main > .flash', topic: '.thread-head' }) as Record<string, Rect>;
      expect([note.left, note.right], `${width}px: as wide as the topic`).toEqual([topic.left, topic.right]);
      expect([note.top - bar.bottom, topic.top - note.bottom], `${width}px: clear of both`).toEqual([12, 16]);
    }
  });
});

test.describe('a post', () => {
  test('keeps its lines at a length that reads well, and gives code and tables the whole column', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const body = page.locator('.post-stream > .post .post-body').first();
    await body.evaluate((el) => {
      const words = 'Two pairs of dry socks and one coat that keeps the rain out while you wait. '.repeat(8);
      const cells = ['Wool', 'Cotton', 'Leather'].map((name) => `<td>${name}: ${words.slice(0, 75)}</td>`).join('');
      el.innerHTML = `<p>${words}</p><ul><li>${words}</li></ul><blockquote><p>${words}</p></blockquote>`
        + `<pre><code>${'0123456789'.repeat(8)}</code></pre><table><tbody><tr>${cells}</tr></tbody></table>`;
    });
    for (const width of [1280, 1024, 861, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const measure = await readingMeasure(body), where = `at ${width}px`;
      const on = await body.evaluate((el) => {
        const wide = (selector: string) => el.querySelector(selector)!.getBoundingClientRect().width, code = el.querySelector('pre')!;
        return { column: el.getBoundingClientRect().width, text: ['p', 'ul', 'blockquote'].map(wide), code: wide('pre'), table: wide('table'), cut: code.scrollWidth - code.clientWidth };
      });
      expect(on.text, `${where}: about 80 characters to a line`).toEqual(on.text.map(() => expect.closeTo(Math.min(measure, on.column), 0)));
      expect([on.code, on.table], `${where}: code and a table`).toEqual([on.column, on.column]);
      if (width === 1280) { expect(on.cut, 'a line of 80 characters of code fits').toBeLessThanOrEqual(0); }
    }
  });

  test('is a picture, one line about who wrote it and when, and the text beside the picture', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const { LEFT, RIGHT, TEXT } = await readingBounds(page);
    const all = await posts(page);
    expect(all).toHaveLength(4);
    expect((await answers(page.locator('.post-author').first())).height, 'a name leads to the profile').toBeGreaterThanOrEqual(24);
    for (const [i, { post, picture, name, badge, standing, edited, time, menu, body }] of all.entries()) {
      const which = `post ${i + 1}`;
      expect([body!.left, body!.size], `${which}: keep the text edge and size`).toEqual([TEXT, 17]);
      if (i !== 2) { expect(body!.right, `${which}: the text has what the column leaves it`).toBe(RIGHT); }
      expect(time!.right, `${which}: the time ends beside the menu`).toBeCloseTo(RIGHT - 36, 0);
      expect((menu!.left + menu!.right) / 2, which).toBeCloseTo(RIGHT - 14, 0);
      level(menu!, time!, `${which}: and level with it`);
      expect(menu!.height, `${which}: the menu`).toBeGreaterThanOrEqual(32);
      expect(time!.text, `${which}: a short time`).toMatch(/^(now|yesterday|\d+[mhd]|[A-Z][a-z]{2} \d{1,2}(, \d{4})?)$/);
      expect(post!.right, `${which}: nothing hangs over the column`).toBe(RIGHT);
      if (i === 2) {
        expect(body!.top - post!.top, `${which}: continues without an empty header`).toBeLessThanOrEqual(4);
        level(time!, body!, `${which}: the timestamp stays with the text`, 2);
        expect(body!.right).toBeLessThanOrEqual(time!.left - 8);
        expect(body!.top - post!.top, `${which}: under a slim line`).toBeLessThanOrEqual(30);
        continue;
      }
      expect([picture!.left, picture!.width, picture!.height], `${which}: the picture`).toEqual([LEFT, 40, 40]);
      expect([name!.left, name!.size, name!.weight], `${which}: the name`).toEqual([TEXT, 16, 700]);
      const said = [name, badge, standing, edited, time].filter((part): part is Part => part !== null);
      said.forEach((part) => level(part, name!, `${which}: ${part.text} is on the name's line`));
      inOrder(said, which);
      said.slice(1).forEach((part) => expect([part.size, part.lines], `${which}: ${part.text}`).toEqual([14, 1]));
      expect(standing!.text, which).toMatch(/^[A-Z][a-z]+ · [\d,]+ reputation$/);
      expect(body!.top - name!.bottom, `${which}: the text is right under it`).toBeLessThanOrEqual(8);
    }
    expect([all[0]!.badge!.text, all[0]!.standing!.text, all[0]!.edited!.text]).toEqual(['OP', 'Legend · 12,345 reputation', '(edited)']);
    expect(all[3]!.flag!.text).toBe('Marked as the answer');
    expect([all[3]!.flag!.left, all[3]!.flag!.bottom <= all[3]!.name!.top + 2]).toEqual([TEXT, true]);

    for (const post of await page.locator('.post-stream > .post').all()) {
      expect([await style(post, 'border-left-width'), await style(post, 'background-color'), await style(post, 'box-shadow')], 'no box').toEqual(['0px', 'rgba(0, 0, 0, 0)', 'none']);
    }
    // A day's name draws the line for the post after it, and the sample's times may pass midnight.
    const rules = await page.locator('.post-stream > .post').evaluateAll((all) => all.map((el) => el.previousElementSibling?.matches('.post-day-divider') ? 'a day' : getComputedStyle(el).borderTopWidth));
    rules.forEach((rule, i) => expect([i === 2 ? '0px' : '1px', 'a day'], `post ${i + 1}: a rule between two people`).toContain(rule));
    expect(await style(page.locator('.post-op .post-body'), 'line-height')).toBe('26.35px');
    await expect(page.locator('.post-op .post-time-link')).toHaveAccessibleName(/^[A-Z][a-z]{2} \d+ at \d\d:\d\d$/);
    await expect(page.locator('.post-op .post-time'), 'point at it for the rest').toHaveAttribute('title', /^[A-Z][a-z]{2} \d+, \d{4} at \d\d:\d\d UTC$/);

    await page.goto(at.mine);
    // With the line above it, which is a day's name when the two were written on different days.
    expect((await posts(page))[1]!.post!.height, 'a one-line reply').toBeLessThanOrEqual(85);
  });

  test('stands closer to the next with the Compact setting', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const pads = () => page.locator('.post-stream > .post').evaluateAll((all) => all.map((el) => [getComputedStyle(el).paddingTop, getComputedStyle(el).paddingBottom].join(' ')));
    expect(await pads(), 'only the lead-in to a continuation closes the gap').toEqual(['14px 16px', '14px 10px', '2px 16px', '14px 16px']);
    await page.evaluate(() => { document.documentElement.dataset.density = 'compact'; });
    expect(await pads(), 'and one that goes on from the last keeps its slim line').toEqual(['8px 8px', '8px 8px', '2px 8px', '8px 8px']);
  });

  test('post actions never cover a byline at intermediate or doubled text sizes', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const path of [at.solved, at.mine]) {
      await page.goto(path);
      for (const width of [861, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        for (const size of [16, 20, 24, 32]) {
          const where = `${path} at ${width}, ${size}px`;
          // The header's ResizeObserver measures the changed text and lays
          // out the second row on the next frame. Check the reading surface
          // throughout the change, then measure the bylines in the new layout.
          const spill = await page.evaluate(async px => {
            document.documentElement.style.fontSize = px + 'px';
            const main = document.querySelector('main')!;
            const widths = [];
            for (let frame = 0; frame < 4; frame++) {
              await new Promise(requestAnimationFrame);
              widths.push(main.scrollWidth - main.clientWidth);
            }
            return Math.max(...widths);
          }, size);
          expect(spill, where + ' during resize').toBeLessThanOrEqual(0);
          const rows = await posts(page);
          for (const { quick, name, badge, standing, edited, time } of rows) {
            if (!quick) { continue; }
            for (const label of [name, badge, standing, edited]) {
              if (label && label.top < quick.bottom && label.bottom > quick.top) {
                expect(label.right, where + ' ' + label.text).toBeLessThanOrEqual(quick.left);
              }
            }
            expect(quick.right, where).toBeLessThanOrEqual(time!.left);
          }
          expect(await sideways(page), where).toBeLessThanOrEqual(0);
        }
      }
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '16px'; });
    const opener = page.locator('.post-op');
    await opener.locator('.post-body').hover();
    await expect(opener.locator('.post-toolbar-quick').getByText('React', { exact: true })).toBeVisible();
  });

  test('keeps React, Quote and Accept answer out of sight until it is pointed at, and moves nothing for them', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.mine);
    const reply = page.locator('.post-stream > .post').nth(1), quick = reply.locator('.post-toolbar-quick');
    const shown = () => quick.evaluate((el) => [getComputedStyle(el).opacity, getComputedStyle(el).pointerEvents]);
    const away = () => page.mouse.move(100, 700);
    await away();
    expect(await shown()).toEqual(['0', 'none']);
    // A press on the place they will take is a press on the post.
    const place = (await quick.boundingBox())!;
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('.post-toolbar-quick') === null, [place.x + 16, place.y + place.height / 2])).toBe(true);

    const before = (await posts(page))[1]!;
    await reply.locator('.post-body').hover();
    await expect.poll(shown).toEqual(['1', 'auto']);
    const after = (await posts(page))[1]!;
    expect([after.post, after.body, after.time], 'nothing moves').toEqual([before.post, before.body, before.time]);
    const tools = await quick.locator('summary, button').evaluateAll((all) => all.map((el) => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label') ?? el.textContent!.trim(), left, right, top, bottom, width, height };
    }));
    expect(tools.map(({ name }) => name)).toEqual(['Add a reaction', 'Quote in your reply', 'Accept answer']);
    tools.forEach((tool, i) => {
      level(tool, after.time!, `${tool.name} is level with the time`);
      expect(tool.height, tool.name).toBe(32);
      expect(tool.width, tool.name).toBeGreaterThanOrEqual(32);
      expect(tool.left, tool.name).toBeGreaterThanOrEqual(i > 0 ? tools[i - 1]!.right : after.standing!.right);
      expect(tool.right, tool.name).toBeLessThanOrEqual(after.time!.left);
    });

    // A key reaches them, and an open menu or picker keeps them.
    await away();
    await expect.poll(shown).toEqual(['0', 'none']);
    await reply.locator('.post-author').focus();
    await expect.poll(shown).toEqual(['1', 'auto']);
    await quick.getByLabel('Add a reaction').press('Enter');
    await expect(quick.locator('.reaction-menu')).toBeVisible();
    expect(await outOfReach(quick.locator('.reaction-menu'))).toEqual([]);
    await page.keyboard.press('Escape');
    await page.locator('h1').click();
    await expect.poll(shown).toEqual(['0', 'none']);
    await reply.locator('.post-menu > summary').click();
    await away();
    await expect(reply.locator('.post-menu-pop')).toBeVisible();
    expect(await outOfReach(reply.locator('.post-menu-pop'))).toEqual([]);
    expect(await shown()).toEqual(['1', 'auto']);
    await page.keyboard.press('Escape');

    // A reply that goes on under the last one has them too, beside its time.
    await page.goto(at.solved);
    const grouped = page.locator('.post-stream > .post-grouped');
    await grouped.locator('.post-body').hover();
    const on = (await posts(page))[2]!;
    expect(on.quick!.right).toBeLessThanOrEqual(on.time!.left);
    expect(on.body!.right, 'the quick actions have their own space beside a short continuation').toBeLessThanOrEqual(on.quick!.left - 7);
    level(on.quick!, on.body!, 'same line, without moving the text on hover', 2);
    // What the reader can correct has Edit there, and Quote in the menu.
    await page.goto(at.mine);
    await page.locator('.post-op .post-body').hover();
    await expect(page.locator('.post-op .post-toolbar-quick').getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(page.locator('.post-op .post-toolbar-quick').getByRole('button', { name: 'Quote in your reply' })).toHaveCount(0);
  });

  test('keeps the last row of reactions above the reply box', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const post = page.locator('.post-stream > .post').last();
    await post.locator('.post-body').hover();
    await post.locator('[data-reaction-picker] > summary').click();
    const choice = post.locator('.reaction-menu button.reaction').last();
    await expect(choice).toBeVisible();
    // Place the last choice in front of the sticky dock, even if a day divider moved the post.
    const box = (await choice.boundingBox())!;
    await page.setViewportSize({ width: 1280, height: Math.ceil(box.y + box.height + 8) });
    const point = await choice.evaluate((button) => {
      const rect = button.getBoundingClientRect(), dock = document.querySelector('.thread-dock')!.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      return { x, y, overlaps: y > dock.top && y < dock.bottom, reachable: button.contains(document.elementFromPoint(x, y)) };
    });
    expect(point.overlaps, 'the choice is over the reply box').toBe(true);
    expect(point.reachable, 'the reply box does not take the click').toBe(true);
    await page.mouse.click(point.x, point.y);
    const chip = post.locator('.reactions button.reaction[aria-pressed="true"]');
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(chip).toHaveCount(0);
  });

  test('quotes what the reader picked out of it', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const post = page.locator('.post-op');
    const picked = await post.locator('.post-body p').first().evaluate((el) => {
      const range = document.createRange(), words = el.firstChild as Text;
      range.setStart(words, 0);
      range.setEnd(words, 12);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      return words.data.slice(0, 12).trim();
    });
    await post.locator('.post-body').hover();
    await post.locator('.post-toolbar-quick').getByLabel('Quote in your reply').click();
    await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
    const reply = () => page.locator('#reply textarea[name="body"]').inputValue();
    await expect.poll(reply).toContain(picked);
    expect((await reply()).split('\n').filter((line) => line.startsWith('>')).join(' ').length, 'and no more than that').toBeLessThan(picked.length + 60);
  });

  test('next-topic navigation stays clear of the resting reply dock and scrolls into view on focus', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    // A previous quote may have autosaved an account draft for this topic.
    await forgetDrafts(page, [replyContext(at.solved)]);
    await page.goto(at.solved);
    const next = page.locator('.thread-next-unread'), back = page.locator('.thread-next-inbox');
    const dock = page.locator('.thread-dock');
    for (const width of [1280, 1440, 861]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator('#reply')).not.toHaveClass(/is-expanded/);
      expect((await dock.boundingBox())!.height, `${width}px: resting reply dock`).toBeLessThanOrEqual(67);
      const links = [next, back];
      if (width >= 1280 && !await page.locator('.post-day-divider').count()) {
        for (const link of links) {
          const box = (await link.boundingBox())!;
          expect(box.y + box.height, `${width}px: the entire target fits above Reply`).toBeLessThanOrEqual((await dock.boundingBox())!.y);
        }
      }
      // Start a new keyboard pass from just before the links, including on
      // pages where a midnight divider has added a line to the conversation.
      await page.locator('.post-stream .post-menu > summary').last().focus();
      for (const link of links) {
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        await expect.poll(async () => {
          const box = (await link.boundingBox())!;
          return box.y + box.height <= (await dock.boundingBox())!.y && box.y >= 56;
        }, `${width}px: focus stays above the dock`).toBe(true);
      }
    }
  });

  test('draws its reactions 30px high under the text', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.solved);
    const { TEXT } = await readingBounds(page);
    const chips = page.locator('.post-op .reactions button.reaction'), body = (await posts(page))[0]!.body!;
    await expect(chips).toHaveCount(2);
    const boxes = await Promise.all((await chips.all()).map(async (chip) => (await chip.boundingBox())!));
    expect(boxes.map(({ height }) => height)).toEqual([30, 30]);
    expect([boxes[0]!.x, boxes[0]!.y - body.bottom <= 12]).toEqual([TEXT, true]);
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.nth(1).locator('.reaction-n')).toHaveText('2');
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');
  });

  test('gives a curator one line for a brief that is not there yet', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    await page.goto(at.solved);
    const { LEFT, RIGHT } = await readingBounds(page);
    const line = page.locator('.living-brief-empty > summary'), copy = page.locator('.living-brief-empty-copy');
    await expect(line).toHaveText('No brief yet');
    const { slot } = await drawn(page, { slot: '.thread-memory-slot' });
    expect([slot!.left, slot!.right], 'from edge to edge').toEqual([LEFT, RIGHT]);
    expect(slot!.height).toBeLessThanOrEqual(45);
    await expect(copy).toBeHidden();
    await line.click();
    await expect(copy).toBeVisible();
    await expect(page.locator('.living-brief-curator')).toBeVisible();
    expect(await printedOver(page, '.thread-scroll')).toEqual([]);

    // A wiki post keeps what a curator can do with it on one line.
    await page.goto(at.wiki);
    const wiki = '.post-op .post-actions:has([name="revision_id"])';
    const on = await drawn(page, { wiki, edit: `${wiki} .post-edit > summary`, version: '[name="revision_id"]', revert: '.post-op .inline-form .linkbtn' });
    expect(on.wiki!.height).toBeLessThanOrEqual(48);
    expect([on.edit!.right <= on.version!.left, on.version!.right <= on.revert!.left, on.revert!.right <= RIGHT]).toEqual([true, true, true]);
  });

  test('keeps what a curator can do with a published brief on one line', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    await writeBrief(page, 'Quiet carriages worth knowing', 'The last carriage is the quiet one on the coast line, and the first one inland.');

    const CURATOR = { brief: '.living-brief', refresh: '.living-brief-curator-row > form button', amend: '.lb-amend > summary', more: '.lb-more > summary', note: '.living-brief-curator-note', form: '.lb-amend > form', panel: '.lb-more-body' };
    for (const width of [1280, 861]) {
      await page.setViewportSize({ width, height: 800 });
      const rest = await drawn(page, CURATOR), end = rest.brief!.right - (rest.refresh!.left - rest.brief!.left);
      level(rest.amend!, rest.refresh!, `${width}px: Amend`, 1);
      level(rest.more!, rest.refresh!, `${width}px: More`, 1);
      expect([rest.refresh!.right <= rest.amend!.left, rest.amend!.right <= rest.more!.left], `${width}px: in the order they are read`).toEqual([true, true]);
      const more = await wordsOf(page.locator('.lb-more-shut'));
      expect(Math.abs(more.right - end), `${width}px: More ends where the brief does`).toBeLessThanOrEqual(1);
      expect(Math.abs(middle(more) - middle(rest.refresh!)), `${width}px: and its word is on the line`).toBeLessThanOrEqual(1);
      expect(rest.brief!.bottom - (rest.note ?? rest.refresh!).bottom, `${width}px: nothing is left empty under it`).toBeLessThanOrEqual(18);

      // What opens goes under the line, as wide as the brief, and the line stays.
      for (const [name, part] of [['amend', 'form'], ['more', 'panel']] as const) {
        await page.locator(CURATOR[name]).click();
        const open = await drawn(page, CURATOR), where = `${width}px: ${name}`;
        expect([open.refresh!.top, open.amend!.left, open.more!.right], `${where}: the line`).toEqual([rest.refresh!.top, rest.amend!.left, rest.more!.right]);
        level(open.amend!, open.refresh!, where, 1);
        level(open.more!, open.refresh!, where, 1);
        expect(open[part]!.top, where).toBeGreaterThanOrEqual(open.refresh!.bottom);
        expect([open[part]!.left, open[part]!.right], where).toEqual([rest.refresh!.left, end]);
        expect(await printedOver(page, '.living-brief'), where).toEqual([]);
        await page.locator(CURATOR[name]).click();
      }
    }
  });
});

test.describe('the reply box', () => {
  test('rests on one line across the foot of the page, and opens where it stands', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    const context = replyContext(at.solved);
    await forgetDrafts(page, [context]);
    await page.goto(at.solved);
    const { PAGE, LEFT, RIGHT } = await readingBounds(page);
    const rest = await drawn(page, DOCK);
    expect([rest.dock!.left, rest.dock!.right, rest.dock!.bottom]).toEqual([LIST, PAGE, 800]);
    expect(rest.dock!.height).toBeLessThanOrEqual(67);
    expect([rest.box!.left, rest.box!.right, rest.box!.height]).toEqual([LEFT, RIGHT, 44]);
    expect([rest.face!.width, rest.face!.height]).toEqual([28, 28]);
    level(rest.face!, rest.box!, 'your picture is on the line', 1);
    level(rest.mark!, rest.box!, 'and so is its mark', 1);
    expect(rest.mark!.right).toBeGreaterThan(RIGHT - 40);
    expect([rest.expand, rest.format, rest.send], 'the rest comes with the first click').toEqual([undefined, undefined, undefined]);
    await expect(page.locator('.thread-dock .composer-input')).toHaveAttribute('placeholder', /^Reply to this topic/);

    await page.mouse.click(LEFT + 200, middle(rest.box!));
    await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
    await page.keyboard.type('See you on Monday.');
    const open = await drawn(page, DOCK);
    expect([open.box!.left, open.box!.right], 'as wide as the topic').toEqual([LEFT, RIGHT]);
    expect([open.dock!.left, open.dock!.right, Math.round(open.dock!.bottom)]).toEqual([LIST, PAGE, 800]);
    expect(open.dock!.height, 'and most of the window is left to the topic').toBeLessThanOrEqual(368);
    expect([open.expand, open.format, open.send].every((part) => part !== undefined), 'with its tools').toBe(true);
    const words = page.locator('.thread-dock :is(.ProseMirror, textarea.composer-input):visible');
    expect(await style(words, 'font-size'), 'its words are as large as they will be in the topic').toBe(await style(page.locator('.post-op .post-body'), 'font-size'));
    expect(await printedOver(page, '.thread-dock')).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.locator('.thread-dock').getByRole('button', { name: 'Discard draft' }).click();
    await forgetDrafts(page, [context]);
  });

  test('the first keystroke in a plain reply leaves no extra scrollbar while the footer wraps', async ({ page }) => {
    setWysiwygComposer(false);
    await signInAs(page, 'perry@retro.test');
    const context = replyContext(at.solved);
    await forgetDrafts(page, [context]);
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto(at.solved);
    await page.locator('.thread-dock .composer-box').click();
    const pane = page.locator('.thread-dock .composer-input-wrap');
    const words = pane.locator('textarea.composer-input');
    await expect(words).toBeFocused();
    // Discard appears with the first character. Measure then, before the
    // mention mirror has had another animation frame to resize itself.
    await pane.evaluate((box) => {
      window.addEventListener('input', () => {
        box.dataset.firstOverflow = String(box.scrollHeight - box.clientHeight);
      }, { once: true });
    });
    await page.keyboard.insertText('A');
    await expect(pane).toHaveAttribute('data-first-overflow', '0');
    await page.locator('.thread-dock').getByRole('button', { name: 'Discard draft' }).click();
    await forgetDrafts(page, [context]);
  });

  for (const rich of [true, false]) {
    test(`scrolls for a long reply and not for a short one, ${rich ? 'in the rich editor' : 'as plain text'}`, async ({ page }) => {
      setWysiwygComposer(rich);
      try {
        await signInAs(page, 'perry@retro.test');
        const context = replyContext(at.solved);
        await forgetDrafts(page, [context]);
        const pane = page.locator('.thread-dock .composer-input-wrap');
        const words = page.locator(rich ? '.thread-dock .ProseMirror' : '.thread-dock textarea.composer-input');
        /** How far the pane and the editor in it scroll. */
        const scrolls = async () => [await pane.evaluate((box) => box.scrollHeight - box.clientHeight), await words.evaluate((box) => box.scrollHeight - box.clientHeight)];
        for (const width of [1280, 861]) {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(at.solved);
          await expect(words).toBeVisible();
          await page.locator('.thread-dock .composer-box').click();
          await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
          await expect(words).toBeFocused();
          await page.keyboard.type('One line');
          expect(await scrolls(), `${width}px: one line`).toEqual([0, 0]);
          const room = (await pane.boundingBox())!;
          await page.getByRole('heading', { level: 1 }).click();
          await page.mouse.click(room.x + room.width / 2, room.y + room.height - 6);
          await expect(words, `${width}px: the whole box takes a click`).toBeFocused();
          for (let line = 2; line <= 14; line++) { await page.keyboard.press('Shift+Enter'); await page.keyboard.type(`Line ${line}`); }
          expect((await scrolls()).filter((far) => far > 0).length, `${width}px: fourteen lines have one scroll bar`).toBe(1);
          expect(await words.evaluate((box) => box.scrollHeight - box.clientHeight - box.scrollTop), `${width}px: with less than a line left under the one being written`).toBeLessThan(26);
          expect((await drawn(page, DOCK)).dock!.height, `${width}px: and leave the topic its room`).toBeLessThanOrEqual(368);
          await page.locator('.thread-dock').getByRole('button', { name: 'Discard draft' }).click();
          await forgetDrafts(page, [context]);
        }
      } finally { setWysiwygComposer(false); }
    });
  }

  test('keeps its controls when it has the whole window', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.goto(at.mine);
    await page.locator('.thread-dock .composer-box').click();
    await page.locator('.thread-dock .reply-expand-bar').click();
    await expect(page.locator('.reply-expand-heading')).toBeVisible();
    const stage = page.locator('.reply-composer-stage');
    for (const control of ['.reply-expand-bar', '.composer-send', '.composer-input-wrap']) { await expect(stage.locator(control).first(), control).toBeInViewport(); }
    expect(await printedOver(page, '.reply-composer-stage')).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await stage.locator('.reply-expand-bar').click();
    await expect(page.locator('.reply-expand-heading')).toBeHidden();
  });

  test('gives way to a correction, which has the post\'s place and its own controls', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    for (const width of [861, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(at.mine);
      const post = page.locator('.post-op');
      await post.locator('.post-body').hover();
      await post.locator('.post-toolbar-quick').getByRole('button', { name: 'Edit' }).click();
      const form = post.locator('.writing-form');
      await expect(form).toBeVisible();
      await expect(page.locator('.thread-dock')).toBeHidden();
      for (const name of ['Cancel', 'Save changes']) { await expect(form.getByRole('button', { name }), `${width}px: ${name}`).toBeVisible(); }
      const on = await drawn(page, { form: '.post-op .writing-form', post: '.post-op' });
      expect(on.form!.left, `${width}px`).toBeGreaterThanOrEqual(on.post!.left);
      expect(on.form!.right, `${width}px`).toBeLessThanOrEqual(on.post!.right + .5);
      expect(await printedOver(page, '.post-op'), `${width}px`).toEqual([]);
      expect(await smallestText(page, '.post-op'), `${width}px`).toBeGreaterThanOrEqual(14);
      expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
      await form.getByRole('button', { name: 'Cancel' }).click();
      await expect(form).toBeHidden();
      await expect(page.locator('.thread-dock')).toBeVisible();
    }
  });
});

test.describe('for everyone', () => {
  test('gives a visitor the same page, without room for tools they do not have', async ({ page }) => {
    await page.goto(at.solved);
    const { RIGHT, TEXT } = await readingBounds(page);
    const on = await head(page), [first] = await posts(page);
    expect([on.star, on.watch, on.tools]).toEqual([null, null, null]);
    level(on.back!, LINE, 'the way back', 1);
    level(on.faces!, on.state!, 'the facts are one line');
    await expect(page.locator('.thread-status-history > summary')).toBeVisible();
    expect(first!.time!.right, 'the time ends where the text does').toBeCloseTo(RIGHT, 0);
    expect([first!.body!.left, first!.body!.right]).toEqual([TEXT, RIGHT]);
    await expect(page.locator('.thread-guest-reply .btn').first()).toBeInViewport();
    expect(await smallestText(page, '.thread-scroll')).toBeGreaterThanOrEqual(14);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  // The page is painted before its scripts have run, even when they are in the cache.
  for (const [who, address] of [['a moderator', 'admin@retro.test'], ['a member', 'perry@retro.test']] as const) {
    test(`holds still for ${who} while its scripts load`, async ({ page, baseURL }) => {
      await signInBeforeScripts(page, address, baseURL);
      await holdsStill(page, at.solved, '.thread-head, .post, .post-body, .thread-dock, .thread-dock .composer-box');
    });
  }

  test('enlarges navigation and leaves space inside a reply monogram at doubled text', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width: 861, height: 900 });
    await page.goto(at.solved);
    await enlarge(page);
    const rest = page.locator('.thread-dock .writing-rest-avatar .monogram');
    await expect(rest).toBeVisible();
    const room = await rest.evaluate((face) => {
      const letters = new Range();
      letters.selectNodeContents(face);
      return face.getBoundingClientRect().width - letters.getBoundingClientRect().width;
    });
    expect(room, 'the initials stay inside the circle').toBeGreaterThanOrEqual(6);
    const menu = page.locator('[data-nav-toggle] svg');
    expect((await menu.boundingBox())!.width).toBeGreaterThanOrEqual(28);
  });

  test('keeps its order at every width and text size', async ({ page }) => {
    await signInAs(page, 'admin@retro.test');
    for (const [width, large] of [[861, false], [1024, false], [1920, false], [861, true], [1280, true]] as const) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, route] of Object.entries({ solved: `${at.solved}?return=/discussions`, locked: at.locked, wiki: at.wiki })) {
        await page.goto(route);
        if (large) { await enlarge(page); }
        const where = `${width}px${large ? ', doubled text' : ''}, ${name}`, on = await head(page), all = await posts(page);
        const pageWidth = await layoutWidth(page), room = large ? null : Math.min(COLUMN, pageWidth - LIST - 2 * (width < 1024 ? 24 : 32));
        if (room !== null) {
          expect(on.title!.width, `${where}: the column`).toBeCloseTo(room, 0);
          expect(on.title!.left - LIST, `${where}: in the middle`).toBeCloseTo((pageWidth - LIST - room) / 2, 0);
          level(on.tools!, on.back!, `${where}: one line of tools`, 1);
        }
        expect(all[0]!.body!.left, `${where}: text beside the picture`).toBeGreaterThan(all[0]!.picture!.right);
        expect(all[0]!.body!.top, `${where}: and under the name`).toBeGreaterThanOrEqual(all[0]!.name!.bottom - 1);
        if (large && name === 'wiki') {
          const reply = page.locator('.post:has(.post-toolbar-accept):has(.post-standing)').first();
          await reply.hover();
          const accept = reply.getByRole('button', { name: 'Accept answer', exact: true });
          await expect(accept).toBeVisible();
          const standing = (await reply.locator('.post-standing').boundingBox())!;
          const action = (await accept.boundingBox())!;
          const author = (await reply.locator('.post-author').boundingBox())!;
          expect(standing.height, `${where}: rank and reputation fit on one line`).toBeLessThanOrEqual(48);
          expect(standing.y, `${where}: on a line clear of the action`).toBeGreaterThanOrEqual(action.y + action.height);
          expect(standing.y - author.y - author.height, `${where}: no blank row below the name`).toBeLessThanOrEqual(8);
        }
        expect(await sideways(page), `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
        expect(await smallestText(page, '.thread-scroll'), where).toBeGreaterThanOrEqual(large ? 24 : 14);
        expect(await splitWords(page, '.thread-scroll, .thread-dock'), where).toEqual([]);
        expect(await crushedLines(page, '.thread-scroll'), where).toEqual([]);
        expect(await printedOver(page, '.thread-scroll'), where).toEqual([]);
      }
    }
  });

  test('stands up without its color, and pins nothing on a short screen', async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(at.solved);
    for (const [part, says] of [['.thread-head .star-btn', 'starred'], ['.post-op .reaction-on', 'your reaction']] as const) {
      const mark = page.locator(part).first();
      const edge = await mark.evaluate((el) => ['outline-style', 'border-top-style'].some((name) => getComputedStyle(el).getPropertyValue(name) !== 'none') || getComputedStyle(el, '::before').borderTopStyle !== 'none');
      expect(edge, says).toBe(true);
    }
    expect(await page.locator('.thread-head .primary-tag-dot').evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth)), 'a subject\'s square has an edge').toBeGreaterThan(0);
    await page.emulateMedia({ forcedColors: 'none' });

    expect(await pinnedInPage(page)).toEqual(['thread-dock']);
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.goto(at.solved);
    expect(await pinnedInPage(page)).toEqual([]);
  });

  test.describe('without scripts', () => {
    test.use({ javaScriptEnabled: false });

    test('has every tool in sight', async ({ page }) => {
      await signInAs(page, 'perry@retro.test');
      for (const width of [861, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(at.mine);
        const on = await head(page), reply = (await posts(page))[1]!;
        level(on.tools!, on.back!, `${width}px`, 1);
        expect(await page.locator('.post-stream > .post').nth(1).locator('.post-toolbar-quick').evaluate((el) => getComputedStyle(el).opacity), `${width}px`).toBe('1');
        expect(reply.quick!.right, `${width}px: beside the time`).toBeLessThanOrEqual(reply.time!.left);
        expect(on.faces!.right, `${width}px: who took part ends the facts`).toBeCloseTo((await wordsOf(page.locator('a.topic-tools-open'))).right, 0);
        expect(await printedOver(page, '.thread-scroll'), `${width}px`).toEqual([]);
        expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
      }
      await page.getByRole('link', { name: 'Topic tools' }).click();
      await expect(page.locator('.topic-tools')).toBeVisible();
    });
  });

  test.describe('by touch', () => {
    test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

    test('has whole targets, and folds a post\'s tools into its menu', async ({ page }) => {
      await signInAs(page, 'perry@retro.test');
      await page.goto(at.mine);
      for (const control of ['.page-back', '.star-btn', '.thread-watch-open', 'button.topic-tools-open']) {
        const box = await answers(page.locator(`.thread-head ${control}`));
        expect(box.height, control).toBeGreaterThanOrEqual(44);
        expect(box.width, control).toBeGreaterThanOrEqual(44);
      }
      const reply = page.locator('.post-stream > .post').nth(1), menu = reply.locator('.post-menu > summary');
      expect(await answers(menu)).toEqual({ width: 44, height: 44 });
      await reply.locator('.post-body').tap();
      await expect(reply.locator('.post-toolbar-quick')).toBeHidden();
      const on = (await posts(page))[1]!;
      expect(on.menu!.left, 'clear of the time').toBeGreaterThanOrEqual(on.time!.right - 1);
      expect(on.menu!.bottom, 'and of the text').toBeLessThanOrEqual(on.body!.top);
      const mark = (await menu.locator('.icon').boundingBox())!;
      expect(Math.abs(mark.y + mark.height / 2 - middle(on.time!)), 'its mark is on the time\'s line').toBeLessThanOrEqual(1);
      await menu.tap();
      const pop = reply.locator('.post-menu-pop');
      await expect(pop).toBeVisible();
      for (const name of ['Quote in your reply', 'Accept answer']) { await expect(pop.getByRole('button', { name }), name).toBeVisible(); }
      await expect(pop.getByRole('group', { name: 'React' })).toBeVisible();
      expect(await outOfReach(pop)).toEqual([]);

      await page.goto(at.solved);
      const chip = page.locator('.post-op .reactions button.reaction').first();
      expect((await answers(chip)).height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });

    test('has whole targets for what stands between and after the posts', async ({ page }) => {
      await signInAs(page, 'admin@retro.test');
      await page.goto(at.wiki);
      expect.soft((await answers(page.locator('.link-preview-action .linkbtn'))).height, 'Remove preview').toBeGreaterThanOrEqual(44);

      // A short time beside the menu, and a few related topics after the last post.
      await writeBrief(page, 'Notes from the coast path', 'The path is open from the harbour to the light.');
      const topic = page.url(), chips = page.locator('.thread-related-chip');
      for (const time of await page.locator('.post-stream .post-time-link').all()) {
        await time.locator('time').evaluate((el) => { el.textContent = '3d'; });
        await time.scrollIntoViewIfNeeded();
        expect.soft((await answers(time)).width, 'when a post was written').toBeGreaterThanOrEqual(24);
      }
      for (const [i, related] of [at.solved, at.mine, at.wiki].entries()) {
        await page.locator('.lb-more > summary').tap();
        await page.getByLabel('Related topic ID').fill(related.match(/\d+/)![0]);
        await page.getByRole('button', { name: 'Add related topic' }).tap();
        await expect(chips).toHaveCount(i + 1);
      }
      for (const chip of await chips.all()) {
        await chip.scrollIntoViewIfNeeded();
        expect.soft((await answers(chip)).height, 'a related topic').toBeGreaterThanOrEqual(44);
        expect.soft((await chip.boundingBox())!.height, 'drawn as before').toBeLessThanOrEqual(34);
      }

      // Someone who was here before finds one line about what they missed.
      await page.locator('.thread-dock :is(.ProseMirror, textarea.composer-input):visible').tap();
      await page.keyboard.type('The path is open again.');
      await page.locator('.thread-dock .composer-send').tap();
      await expect(page.locator('.post-stream > .post').last()).toContainText('The path is open again.');
      await page.context().clearCookies();
      await signInAs(page, 'perry@retro.test');
      await page.goto(topic);
      expect.soft((await answers(page.locator('.catch-up-summary'))).height, 'what you missed').toBeGreaterThanOrEqual(44);
    });
  });
});

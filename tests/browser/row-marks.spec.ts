import { test, expect, Page, Locator } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Marks in place of repeated words on topic rows (ADR 0072), release 1.
 *
 * Every topic row says replies, time, author, pinned, locked, status and the
 * Inbox reason with a mark where it used words. On a phone each row is the title
 * with the time at its end, then one line that ends with who opened it and the
 * count (ADR 0077). This spec measures those lines, the cases most likely to
 * break them (a long name and a five-digit count on a 320 px phone), the targets
 * in them (24 px row links, 44 px Inbox controls), a board's activity column
 * under large text, the marks' own sizes under the Larger icon setting, the
 * Inbox row menu without JavaScript, and the marks' contrast in both registers.
 * Runs against the design's own dataset (tests/browser/forum-inbox-fixture.php).
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test row-marks.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-in-place-of-text-release-1');

type Box = { x: number; y: number; width: number; height: number };

/** The three topic lists, and where each row keeps its author, count and time. */
const SURFACES = [
  { name: 'discussions', url: '/discussions', list: 'ul.discussion-list', row: '.discussion-row',
    author: '.discussion-author', count: '.discussion-replies .row-count', time: '.discussion-activity .row-time' },
  { name: 'board', url: '/c/audit-trails', list: '.board-topics-list', row: '.thread-row-board',
    author: '.thread-meta-author', count: '.thread-row-activity .row-count', time: '.thread-row-activity .row-time' },
  { name: 'inbox', url: '/inbox', list: '[data-inbox-thread-list]', row: '[data-inbox-row]',
    author: '.thread-meta-author', count: '.thread-meta .row-count', time: '.thread-meta .row-time' },
] as const;

// One member's appearance is changed and restored, so the tests run in order.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  if (process.env.RB_SKIP_FIXTURE === '1') return;
  execFileSync('php', ['tests/browser/forum-inbox-fixture.php'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
    stdio: 'inherit',
  });
});

test.afterAll(async ({ browser }) => {
  // Leave the fixture member on standard icons for every other spec.
  const page = await browser.newPage();
  await signIn(page);
  await setAppearance(page, 'icon_size', 'standard');
  await page.close();
});

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${name}.png`);
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('input[name="email"]', 'erestor@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('form.auth-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function setAppearance(page: Page, field: 'theme' | 'density' | 'icon_size', value: string) {
  await page.goto('/settings/appearance');
  await page.locator(`input[name="${field}"][value="${value}"]`).check({ force: true });
  await page.getByRole('button', { name: 'Save appearance' }).click();
  await page.waitForURL((u) => u.pathname === '/settings/appearance');
}

/** The register every measurement assumes: comfortable density, the OS theme, standard icons. */
async function ready(page: Page) {
  await signIn(page);
  await setAppearance(page, 'density', 'comfortable');
  await setAppearance(page, 'theme', 'system');
  await setAppearance(page, 'icon_size', 'standard');
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'the element is laid out').not.toBeNull();
  return b!;
}

const middle = (b: Box) => b.y + b.height / 2;

async function noSidewaysScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** WCAG contrast of an element's ink against the first opaque background behind it. */
async function inkContrast(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    };
    let background = [255, 255, 255, 255];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const value = rgba(getComputedStyle(node).backgroundColor);
      if (value[3] === 255) { background = value; break; }
    }
    const ink = rgba(getComputedStyle(el).color);
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [a, b] = [lum(ink), lum(background)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

test('each phone row ends its title with the time, and its last line with the author and the count', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The two lines are the phone layout.');
  await ready(page);
  for (const surface of SURFACES) {
    await page.goto(surface.url);
    const row = page.locator(surface.row).first();
    const author = await box(row.locator(surface.author));
    const count = await box(row.locator(surface.count));
    const time = await box(row.locator(surface.time));
    const firstLine = await row.locator('.discussion-title, .thread-title').first().evaluate((el) => {
      const r = el.getClientRects()[0];
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    expect(Math.abs(middle(time) - middle(firstLine)), `${surface.name}: the time shares the title's first line`).toBeLessThanOrEqual(6);
    expect(time.x, `${surface.name}: the time is right of the title`).toBeGreaterThanOrEqual(firstLine.x + firstLine.width - 0.5);
    expect(Math.abs(middle(count) - middle(author)), `${surface.name}: the count shares the author's line`).toBeLessThanOrEqual(6);
    expect(count.x, `${surface.name}: the count is right of the author`).toBeGreaterThanOrEqual(author.x + author.width - 0.5);
    expect(count.y, `${surface.name}: the count is under the time`).toBeGreaterThanOrEqual(time.y + time.height - 2);
    expect(Math.abs(count.x + count.width - time.x - time.width), `${surface.name}: both end where the row's text does`).toBeLessThanOrEqual(1);
    // The words left sight but not the page: the count and the time read in full.
    await expect(row.locator(surface.count)).toHaveText(/^\s*\d+ repl(y|ies)\s*$/);
    await expect(row.locator(surface.time).locator('.sr-only')).toHaveText(/ago|just now|yesterday/);
    await noSidewaysScroll(page, surface.name);
  }
});

test('a board note and its author each keep to one line, whatever the status before them', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The wrapping line is the phone layout.');
  await ready(page);
  await page.goto('/c/audit-trails');
  // A row with a status pill, an assignment and a snooze, and a row with an assignment alone.
  const rows = page.locator('.thread-row-board').filter({ has: page.locator('.thread-meta-aside') });
  expect(await rows.count(), 'the dataset has board rows with asides').toBeGreaterThanOrEqual(2);
  expect(await rows.filter({ has: page.locator('.thread-row-status .chip') }).count(), 'one of them has a status pill').toBeGreaterThanOrEqual(1);
  for (let i = 0; i < await rows.count(); i += 1) {
    const row = rows.nth(i);
    const author = await box(row.locator('.thread-meta-author'));
    const count = await box(row.locator('.thread-row-activity .row-count'));
    // What doesn't fit goes to the next line whole: a status or a note must not
    // narrow what follows it into a column of single words.
    for (const [j, aside] of (await row.locator('.thread-meta-aside').all()).entries()) {
      const note = await box(aside);
      expect(note.height, `row ${i}: note ${j} is one line`).toBeLessThanOrEqual(26);
      expect(note.y, `row ${i}: note ${j} stands before the author`).toBeLessThanOrEqual(author.y + 1);
    }
    expect(author.height, `row ${i}: the author is one line`).toBeLessThanOrEqual(26);
    expect(author.x + author.width, `row ${i}: the author stops before the count`).toBeLessThanOrEqual(count.x + 0.5);
  }
});

test('an Inbox note never squeezes the author off the count\'s line', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The wrapping line is the phone layout.');
  await ready(page);
  // The Snoozed view gives every row a snooze date and the Assigned view an
  // assignment; the passes add the commend count, the longest note (a snooze
  // with no end date) and a five-digit count, across the common phone widths.
  const passes = [
    { label: 'as listed', order: 'active', note: null, count: null },
    { label: 'by commends', order: 'commended', note: null, count: null },
    { label: 'snoozed with no end date', order: 'active', note: 'Until you turn it back on', count: null },
    { label: 'a five-digit count', order: 'active', note: null, count: '12345' },
  ];
  for (const scope of ['snoozed', 'assigned']) {
    for (const pass of passes) {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.goto(`/inbox?scope=${scope}&order=${pass.order}`);
      const rows = page.locator('[data-inbox-row]').filter({ has: page.locator('.thread-meta-aside') });
      const n = await rows.count();
      expect(n, `the ${scope} view lists rows with a note`).toBeGreaterThan(0);
      await page.evaluate(({ note, count }) => {
        document.querySelectorAll('[data-inbox-row]').forEach((row) => {
          const meta = row.querySelector('.thread-meta')!;
          if (note) meta.querySelectorAll('.thread-meta-aside').forEach((a) => { a.textContent = note; });
          // The server marks a row whose count is over 999, which keeps more room for it.
          if (count) { meta.querySelector('.row-count-n')!.textContent = count; row.classList.add('has-wide-count'); }
        });
      }, pass);
      for (const width of [360, 375, 390, 412, 414, 428, 430]) {
        await page.setViewportSize({ width, height: 900 });
        for (let i = 0; i < n; i++) {
          const row = rows.nth(i);
          const where = `${scope}, ${pass.label}, ${width}px, row ${i}`;
          const a = await box(row.locator('.thread-meta-author'));
          const replies = await box(row.locator('.thread-meta .row-count'));
          expect(Math.abs(middle(replies) - middle(a)), `${where}: the count shares the author's line`).toBeLessThanOrEqual(6);
          expect(replies.x, `${where}: the count is right of the author`).toBeGreaterThanOrEqual(a.x + a.width - 0.5);
          // A note takes none of the author's room: the name is as wide as it
          // is with the row's notes (commends, assignment, snooze) taken away.
          const without = await row.evaluate((el) => {
            const notes = Array.from(el.querySelectorAll<HTMLElement>('.thread-meta-commends, .thread-meta-aside'));
            notes.forEach((note) => { note.style.display = 'none'; });
            const width = el.querySelector('.thread-meta-author')!.getBoundingClientRect().width;
            notes.forEach((note) => { note.style.display = ''; });
            return width;
          });
          expect(a.width, `${where}: a note narrows the author (${Math.round(a.width)}px, ${Math.round(without)}px without its notes)`)
            .toBeGreaterThanOrEqual(without - 0.5);
        }
        await noSidewaysScroll(page, `${scope}, ${pass.label}, ${width}px`);
      }
    }
  }
});

test('a Discussions board name wears its # so it is not read as the author; a phone says who, in where', async ({ page }, info) => {
  await ready(page);
  await page.goto('/discussions');
  // The board and the author share one muted line; without a visible "by" only
  // the board's sign tells them apart. A phone has a word between them instead.
  const rows = page.locator('.discussion-row').filter({ has: page.locator('.discussion-board') });
  expect(await rows.count(), 'the dataset lists rows with their board').toBeGreaterThan(0);
  // The words in sight, without the ones kept for a screen reader.
  const inSight = (locator: Locator) => locator.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.sr-only').forEach((node) => node.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
  for (let i = 0; i < Math.min(await rows.count(), 6); i++) {
    const row = rows.nth(i);
    const board = row.locator('.discussion-board');
    if (info.project.name === 'mobile') {
      const author = row.locator('.discussion-author');
      await expect(board.locator('.hash'), `row ${i}: the board is its name`).toBeHidden();
      expect(await author.evaluate((el) => getComputedStyle(el, '::after').content), `row ${i}: "in" is drawn and not read out`).toMatch(/^" in\s" \/ ""$/);
      const [who, where] = [await box(author), await box(board)];
      expect(where.y > who.y + 2 || where.x >= who.x + who.width - 0.5, `row ${i}: the board follows the author`).toBe(true);
      continue;
    }
    await expect(board.locator('.hash'), `row ${i}: the board's sign is drawn`).toBeVisible();
    expect(Math.abs(middle(await box(board.locator('.hash'))) - middle(await box(board))), `row ${i}: the sign sits on the name's line`).toBeLessThanOrEqual(2);
    expect(await inSight(board), `row ${i}: the board reads as a board`).toMatch(/^#\S/);
    expect(await inSight(row.locator('.discussion-author')), `row ${i}: the author reads as a name`).not.toMatch(/^#/);
  }
});

test('the count sits on the baseline of the author beside it, on a read row and an unread one', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The two share a line on a phone.');
  await ready(page);
  /** The bottom of a text run's glyph box: at one font size, equal bottoms are one baseline. */
  const textBottom = async (locator: Locator) => {
    const fontSize = await locator.evaluate((el) => getComputedStyle(el).fontSize);
    const bottom = await locator.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().bottom;
    });
    return { fontSize, bottom };
  };
  const cases = [
    { label: 'a read topic', url: '/tags/conduct', surface: SURFACES[0], row: '.discussion-row:not(.is-unread)' },
    { label: 'an unread topic', url: '/discussions', surface: SURFACES[0], row: '.discussion-row.is-unread' },
    { label: 'board', url: SURFACES[1].url, surface: SURFACES[1], row: SURFACES[1].row },
    { label: 'inbox', url: SURFACES[2].url, surface: SURFACES[2], row: SURFACES[2].row },
  ];
  for (const c of cases) {
    await page.goto(c.url);
    const row = page.locator(c.row).first();
    // The title already opens an unread topic at its first new reply.
    await expect(row.locator('.discussion-unread-jump'), `${c.label}: no second link to it`).toBeHidden();
    const number = await textBottom(row.locator(`${c.surface.count} .row-count-n`));
    const author = await textBottom(row.locator(c.surface.author));
    expect(number.fontSize, `${c.label}: the count and the author are one size`).toBe(author.fontSize);
    expect(Math.abs(number.bottom - author.bottom), `${c.label}: the count's number and the author share a baseline`).toBeLessThanOrEqual(1);
  }
});

test('Pinned and Locked follow the last word of the title, never a line of their own', async ({ page }, info) => {
  await ready(page);
  // Each list where the fixture shows a pinned topic; the Inbox lists the
  // pinned and locked conduct topic beside the reading pane on a wide screen.
  for (const surface of [{ ...SURFACES[0], url: '/tags/conduct' }, { ...SURFACES[1], url: '/c/announcements' }, SURFACES[2]]) {
    await page.goto(surface.url);
    const rows = page.locator(surface.row).filter({ has: page.locator('.thread-mark.is-pinned') });
    expect(await rows.count(), `${surface.name}: a pinned row is listed`).toBeGreaterThan(0);
    for (let i = 0; i < await rows.count(); i++) {
      const row = rows.nth(i);
      const lastLine = await row.locator('.discussion-title, .thread-title').first().evaluate((el) => {
        const lines = Array.from(el.getClientRects());
        const r = lines[lines.length - 1];
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      const marks = await box(row.locator('.thread-marks'));
      expect(Math.abs(middle(marks) - middle(lastLine)), `${surface.name} row ${i}: the marks sit on the title's last line`).toBeLessThanOrEqual(4);
      expect(marks.x, `${surface.name} row ${i}: the marks follow the last word`).toBeGreaterThanOrEqual(lastLine.x + lastLine.width - 0.5);
    }
  }
});

test('on Discussions the marks keep to the last word whatever the title length and width', async ({ page }, info) => {
  await ready(page);
  await page.goto('/tags/conduct');
  // The pinned and locked row, copied once per title length: three to fifteen
  // words, so every width meets a title whose last line is about to break.
  const words = 'Retention windows for anonymised IPs and the audit record of council votes kept by stewards'.split(' ');
  const copies = await page.evaluate((list) => {
    const row = Array.from(document.querySelectorAll('.discussion-row')).find((r) => r.querySelector('.thread-mark.is-pinned'))!;
    for (let n = 3; n <= list.length; n++) {
      const copy = row.cloneNode(true) as HTMLElement;
      copy.classList.add('marks-sweep');
      copy.querySelector('.discussion-title')!.textContent = list.slice(0, n).join(' ');
      row.parentElement!.appendChild(copy);
    }
    return document.querySelectorAll('.marks-sweep').length;
  }, words);
  expect(copies).toBe(words.length - 2);
  const [from, to, step] = info.project.name === 'mobile' ? [320, 767, 3] : [768, 1440, 8];
  const alone: string[] = [];
  for (let width = from; width <= to; width += step) {
    await page.setViewportSize({ width, height: 900 });
    const misses = await page.evaluate(() => Array.from(document.querySelectorAll('.marks-sweep')).flatMap((row) => {
      const lines = Array.from(row.querySelector('.discussion-title')!.getClientRects());
      const last = lines[lines.length - 1];
      const marks = row.querySelector('.thread-marks')!.getBoundingClientRect();
      const sameLine = Math.abs((marks.top + marks.height / 2) - (last.top + last.height / 2)) <= 4;
      return sameLine && marks.left >= last.right - 0.5 ? [] : [row.querySelector('.discussion-title')!.textContent!.split(' ').length];
    }));
    for (const n of misses) alone.push(`${n} words at ${width}px`);
  }
  expect(alone, 'titles whose pin and lock fell onto a line of their own').toEqual([]);
});

test('a long name and a five-digit count fit a 320 px phone, a 768 px tablet and the wide columns', async ({ page }, info) => {
  await ready(page);
  const longName = 'Glorfindel of the Golden Flower, Lord of the House of Gondolin';
  expect(longName.length).toBeGreaterThanOrEqual(60);
  const stress = (surface: (typeof SURFACES)[number]) => page.locator(surface.row).first().evaluate((row, s) => {
    const author = row.querySelector(s.author)!;
    author.lastChild!.textContent = s.longName;
    row.querySelector(`${s.count} .row-count-n`)!.textContent = '12345';
    row.classList.add('has-wide-count');
  }, { author: surface.author, count: surface.count, longName });

  if (info.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 800 });
    for (const surface of SURFACES) {
      await page.goto(surface.url);
      await stress(surface);
      const row = page.locator(surface.row).first();
      const list = await box(page.locator(surface.list));
      const rowBox = await box(row);
      const count = await box(row.locator(surface.count));
      const time = await box(row.locator(surface.time));
      expect(count.x + count.width, `${surface.name}: the count stays on screen`).toBeLessThanOrEqual(320);
      expect(time.x + time.width, `${surface.name}: the time stays on screen`).toBeLessThanOrEqual(320);
      expect(rowBox.x + rowBox.width, `${surface.name}: the row is no wider than its list`).toBeLessThanOrEqual(list.x + list.width + 0.5);
      // The name wraps whole in the row and keeps clear of the count.
      const author = row.locator(surface.author);
      const name = await box(author);
      expect(await author.evaluate((el) => getComputedStyle(el).textOverflow), `${surface.name}: the long name is whole`).toBe('clip');
      expect(name.x + name.width, `${surface.name}: the long name stays on screen`).toBeLessThanOrEqual(320);
      expect(name.x + name.width <= count.x + 0.5 || count.y >= name.y + name.height - 2, `${surface.name}: the long name and the count don't touch`).toBe(true);
      await noSidewaysScroll(page, surface.name);
      // The stressed row alone; the pointer is parked so the row is not drawn hovered.
      await page.mouse.move(0, 0);
      await row.screenshot({ path: shot(`320-${surface.name}-long-name`) });
    }
    return;
  }

  // A tablet: Discussions and the board take their wide columns, and the Inbox its wide row.
  await page.setViewportSize({ width: 768, height: 900 });
  for (const surface of SURFACES) {
    await page.goto(surface.url);
    await stress(surface);
    const row = page.locator(surface.row).first();
    const rowBox = await box(row);
    for (const part of [surface.count, surface.time]) {
      const b = await box(row.locator(part));
      expect(b.x + b.width, `768 ${surface.name}: ${part} stays inside its row`).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5);
    }
    await noSidewaysScroll(page, `768 ${surface.name}`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  // Discussions: the Replies column holds the bare number on one line.
  await page.goto('/discussions');
  await stress(SURFACES[0]);
  const cell = page.locator('.discussion-row').first().locator('.discussion-replies');
  // The column heading names the number, so the mark is a phone's (ADR 0072).
  await expect(cell.locator('.row-count > .icon')).toBeHidden();
  const number = await box(cell.locator('.row-count-n'));
  const cellBox = await box(cell);
  const lineHeight = await cell.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5);
  expect(number.height, 'the count does not wrap').toBeLessThanOrEqual(lineHeight + 1);
  expect(number.x + number.width).toBeLessThanOrEqual(cellBox.x + cellBox.width + 0.5);
  expect(number.x).toBeGreaterThanOrEqual(cellBox.x - 0.5);
  // Board: the count and the time share the activity column's one line.
  await page.goto('/c/audit-trails');
  await stress(SURFACES[1]);
  const activity = page.locator('.thread-row-board').first().locator('.thread-row-activity');
  expect(await activity.evaluate((el) => el.scrollWidth - el.clientWidth), 'the activity column holds its line').toBeLessThanOrEqual(0);
  expect(Math.abs(middle(await box(activity.locator('.row-count'))) - middle(await box(activity.locator('.row-time'))))).toBeLessThanOrEqual(2);
  await noSidewaysScroll(page, 'board');
});

test('under large text a board row keeps its count and time in their column, clear of the status pill', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The activity column is the wide board layout.');
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  // The member's own Large setting, then a browser's text at 200% (a 32 px root, as text-only zoom gives).
  for (const size of [{ label: 'Large', attr: 'large', root: '' }, { label: '200% text', attr: 'medium', root: '32px' }]) {
    await page.goto('/c/audit-trails');
    const row = page.locator('.thread-row-board').filter({ has: page.locator('.thread-row-status .chip') }).first();
    await row.evaluate((el, s) => {
      document.documentElement.dataset.fontSize = s.attr;
      document.documentElement.style.fontSize = s.root;
      el.querySelector('.thread-row-activity .row-count-n')!.textContent = '9999';
      el.querySelector('.thread-row-activity .row-time [aria-hidden="true"]')!.textContent = '11mo';
    }, size);
    const cell = await box(row.locator('.thread-row-activity'));
    const count = await box(row.locator('.thread-row-activity .row-count'));
    const time = await box(row.locator('.thread-row-activity .row-time'));
    const pill = await box(row.locator('.thread-row-status .chip'));
    for (const [name, part] of [['count', count], ['time', time]] as const) {
      expect(part.x, `${size.label}: the ${name} starts inside the activity column`).toBeGreaterThanOrEqual(cell.x - 0.5);
      expect(part.x + part.width, `${size.label}: the ${name} ends inside the activity column`).toBeLessThanOrEqual(cell.x + cell.width + 0.5);
      expect(part.x, `${size.label}: the ${name} clears the status pill`).toBeGreaterThanOrEqual(pill.x + pill.width);
    }
    // At 200% text the top bar gives its routes a row of their own once it has measured the larger text.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
      message: `board, ${size.label} scrolls sideways`,
    }).toBeLessThanOrEqual(0);
    await page.mouse.move(0, 0);
    await row.screenshot({ path: shot(`1440-board-${size.attr === 'large' ? 'large' : '200-percent'}-text`) });
  }
});

test('targets in a phone row keep their floors and do not overlap', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'The phone floor.');
  await ready(page);
  const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const atLeast = async (locator: Locator, label: string, floor: number) => {
    const b = await box(locator);
    expect(b.width, `${label} width`).toBeGreaterThanOrEqual(floor);
    expect(b.height, `${label} height`).toBeGreaterThanOrEqual(floor);
    return b;
  };
  // A row's board and tag links keep the 24 px floor (WCAG 2.2 AA) on a phone
  // instead of a 44 px box, so the row stays short (ADR 0077).
  const rowLink = async (locator: Locator, label: string) => {
    const b = await atLeast(locator, label, 24);
    expect(b.height, `${label} is as tall as its own text, not a 44 px box`).toBeLessThan(44);
    return b;
  };

  await page.goto('/discussions');
  const unreadRow = page.locator('.discussion-row.is-unread').first();
  const title = await box(unreadRow.locator('.discussion-title'));
  expect(overlaps(await rowLink(unreadRow.locator('.discussion-board'), 'board link'), title)).toBe(false);
  // The dataset's tagged topic, on its board: a tag's own page doesn't repeat its tag.
  await page.goto('/c/announcements');
  const taggedRow = page.locator('.thread-row-board').filter({ has: page.locator('.board-topic-tags a') }).first();
  const tag = await rowLink(taggedRow.locator('.board-topic-tags a').first(), 'tag');
  expect(overlaps(tag, await box(taggedRow.locator('.thread-title')))).toBe(false);

  await page.goto('/inbox');
  const row = page.locator('[data-inbox-row]').first();
  const menu = await atLeast(row.locator('.thread-row-menu > summary'), 'row menu', 44);
  // The menu holds the star, and its mark stands beside the row's words, clear of them.
  await expect(row.locator('.star-toggle').first()).toBeHidden();
  const mark = await box(row.locator('.thread-row-menu > summary .icon'));
  const count = await box(row.locator('.thread-meta .row-count'));
  expect(mark.x, 'the menu\'s mark is right of the count').toBeGreaterThanOrEqual(count.x + count.width);
  await page.locator('[data-inbox-select-mode]').check();
  const select = await atLeast(row.locator('.thread-row-select'), 'checkbox', 44);
  expect(overlaps(select, menu)).toBe(false);
});

test('row marks keep their own size; the bell follows the icon setting', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Measured once; the phone draws the same marks.');
  await ready(page);
  const measure = async () => {
    await page.goto('/inbox');
    const width = (locator: Locator) => locator.evaluate((svg) => svg.getBoundingClientRect().width);
    const pill = page.locator('[data-inbox-row] .thread-row-chips .chip .icon').first();
    return {
      count: await width(page.locator('[data-inbox-row] .row-count .icon').first()),
      mark: await width(page.locator('[data-inbox-row] .thread-mark .icon').first()),
      pill: await width(pill),
      pillFont: await pill.evaluate((svg) => parseFloat(getComputedStyle(svg.closest('.chip')!).fontSize)),
      bell: await width(page.locator('.forum-bar [data-bell] .icon')),
    };
  };
  const standard = await measure();
  await setAppearance(page, 'icon_size', 'large');
  await expect(page.locator('html')).toHaveAttribute('data-icon-size', 'large');
  const large = await measure();
  for (const sizes of [standard, large]) {
    expect(sizes.count).toBe(16);
    expect(sizes.mark).toBe(16);
    expect(sizes.pill).toBe(sizes.pillFont);
  }
  expect(large.bell).toBeGreaterThan(standard.bell);
  await setAppearance(page, 'icon_size', 'standard');
});

test('an Inbox row menu opened without JavaScript takes its own line inside the phone', async ({ browser }, info) => {
  test.skip(info.project.name !== 'mobile', 'The phone row.');
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL, javaScriptEnabled: false,
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await signIn(page);
    await page.goto('/inbox');
    const row = page.locator('[data-inbox-row]').first();
    await row.locator('.thread-row-menu > summary').click();
    const panel = await box(row.locator('.thread-row-menu[open] .thread-row-menu-panel'));
    const count = await box(row.locator('.thread-meta .row-count'));
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(390);
    expect(panel.y, 'the panel opens below the details').toBeGreaterThanOrEqual(count.y + count.height - 0.5);
    await noSidewaysScroll(page, 'inbox without JavaScript');
    await row.screenshot({ path: shot('390-inbox-menu-no-js') });
  } finally {
    await context.close();
  }
});

test('the pinned mark and the count mark reach 3:1 in both registers', async ({ page }, info) => {
  // Colour does not change with the viewport; the phone is where every list draws both marks.
  test.skip(info.project.name !== 'mobile', 'Measured once, where every list draws its marks.');
  await ready(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // Each list where the fixture shows a pinned topic: the conduct tag and the
    // Announcements board hold the pinned conduct topic, and the Inbox follows it.
    for (const surface of [{ ...SURFACES[0], url: '/tags/conduct' }, { ...SURFACES[1], url: '/c/announcements' }, SURFACES[2]]) {
      await page.goto(surface.url);
      const pinned = page.locator(`${surface.row} .thread-mark.is-pinned`).first();
      await expect(pinned).toHaveAccessibleName('Pinned');
      await expect(pinned).toBeVisible();
      expect(await inkContrast(pinned), `${scheme} ${surface.name}: pinned mark`).toBeGreaterThanOrEqual(3);
      const countMark = page.locator(`${surface.row} ${surface.count} > .icon`).first();
      await expect(countMark).toBeVisible();
      expect(await inkContrast(countMark), `${scheme} ${surface.name}: count mark`).toBeGreaterThanOrEqual(3);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

test('evidence: each list in both registers', async ({ page }, info) => {
  await ready(page);
  const width = info.project.name === 'mobile' ? 390 : 1440;
  if (info.project.name !== 'mobile') await page.setViewportSize({ width, height: 900 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const surface of SURFACES) {
      // The seed's untagged topics fill the first page of Discussions; the design's
      // dataset starts on the second, so the picture opens at its first marked row.
      if (surface.name === 'discussions') {
        await page.goto('/discussions?page=2');
        const marked = page.locator(surface.row).filter({ has: page.locator('.thread-mark') }).first();
        await marked.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      } else {
        await page.goto(surface.url);
      }
      await expect(page.locator(surface.row).first()).toBeVisible();
      // The pointer is left where the last click put it; park it so no row is drawn hovered.
      await page.mouse.move(0, 0);
      await page.screenshot({ path: shot(`${width}-${surface.name}-${scheme}`) });
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

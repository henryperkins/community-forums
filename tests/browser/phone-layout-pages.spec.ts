import { expect, test, type Page } from '@playwright/test';
import {
  NAME_ROW, PHONES, SECTIONS_ROW, crushedLines, drawn, fixture, middle, overlaps, pinnedInPage, shot, sideways, signInAs, smallestText, tapAt,
  type Box, type Rect,
} from './phone-layout-helpers';

/**
 * The other lists in the phone layout (ADR 0077): Notifications, Search,
 * Following, Top contributors, Tags and Members online.
 *
 * Each starts with one line, its name or its choices with what it can do at the
 * end, and goes straight on to its rows. A row is words between hairlines: what
 * it leads to in 16px, when it happened at the end of its first line.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', reducedMotion: 'reduce' });

const WHOLE_HEADER = NAME_ROW + SECTIONS_ROW;
const NAME_LINE = 48;
const MARGIN = 16;

type Part = Rect & { size: number; weight: number; lines: number; color: string; text: string };

/** The named parts of every row, in order. A part that is hidden, clipped or absent is null, and '' names the row itself. */
const rowsOf = <Name extends string>(page: Page, row: string, parts: Record<Name, string>) => page.locator(row).evaluateAll((items, all) => {
  const seen = (el: Element) => { const box = el.getBoundingClientRect(); return box.width > 1 && box.height > 1; };
  const read = (el: Element) => {
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect(), style = getComputedStyle(el);
    const words: string[] = [], lines = new Set<number>();
    for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const node = walk.currentNode, range = document.createRange();
      if (!seen(node.parentElement!)) { continue; }
      range.selectNodeContents(node);
      words.push(node.textContent!);
      Array.from(range.getClientRects()).filter((box) => box.width > 1).forEach((box) => lines.add(Math.round(box.bottom)));
    }
    return {
      left, right, top, bottom, width, height, color: style.color, size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
      lines: lines.size, text: words.join('').replace(/\s+/g, ' ').trim(),
    };
  };
  return items.map((item) => Object.fromEntries(Object.entries(all).map(([name, selector]) => {
    const el = selector === '' ? item : Array.from(item.querySelectorAll(selector as string)).find(seen);
    return [name, el ? read(el) : null];
  })));
}, parts) as Promise<Array<Record<Name, Part | null>>>;

/** Text at twice its size, as a phone's own text setting makes it. */
const enlarge = (page: Page) => page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });

test.describe('notifications', () => {
  test.beforeAll(() => { fixture('setup'); });
  test.afterAll(() => { fixture('cleanup'); });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
  });

  const PARTS = { row: '', icon: '.notification-icon .icon', message: '.notification-message', time: 'time', topic: '.notification-context', dot: '.notification-unread-dot' };
  const LINE = { name: '.forum-page-title', all: '.notification-toolbar .phone-pair > a:nth-child(1)', unread: '.notification-toolbar .phone-pair > a:nth-child(2)', more: '.notification-action-menu > summary' };

  test('start under one line with their name, All, Unread and the page\'s menu', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto('/notifications');
      const where = `${width}px`;
      const line = await drawn(page, LINE);
      expect(Object.keys(line), where).toEqual(['name', 'all', 'unread', 'more']);
      const { name, all, unread, more } = line as Required<typeof line> as Record<keyof typeof LINE, Rect>;
      expect(name.left, `${where}: the name starts at the page's margin`).toBe(MARGIN);
      expect(await page.locator(LINE.name).evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]), where).toEqual(['22px', '700']);
      // The narrowest phone may give the tools a line of their own, all of them.
      const under = width === 320 && middle(more) - middle(name) > 1 ? 44 : 0;
      for (const [what, box] of Object.entries({ all, unread, more })) {
        expect(box.height, `${where}: ${what} height`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${where}: ${what} width`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(middle(box) - middle(name) - under), `${where}: ${what} is on the name's line`).toBeLessThanOrEqual(2);
      }
      expect(more.right, `${where}: the menu's mark ends where the rows do`).toBe(width - MARGIN + 12);
      expect(overlaps(Object.entries(line).map(([what, box]) => ({ name: what, ...box! }) as Box)), where).toEqual([]);

      const rows = await rowsOf(page, '.notification-row', PARTS);
      expect(rows, where).toHaveLength(7);
      expect(rows[0].row!.top, `${where}: the first one follows the line`).toBeLessThanOrEqual(WHOLE_HEADER + NAME_LINE + under + 2);
      for (const { row, icon, message, time, topic, dot } of rows) {
        const what = `${where}: ${message!.text} ${topic?.text ?? ''}`;
        expect([row!.left, row!.right], `${what} runs from margin to margin`).toEqual([MARGIN, width - MARGIN]);
        expect(row!.height, `${what} is a target`).toBeGreaterThanOrEqual(44);
        expect(Math.abs(icon!.left - MARGIN), `${what}: its kind starts it`).toBeLessThanOrEqual(1);
        expect(message!.left, what).toBe(MARGIN + 32);
        expect(message!.right, `${what}: the words stop before the time`).toBeLessThanOrEqual(time!.left - 8);
        expect(time!.right, `${what}: the time ends the first line`).toBe(width - MARGIN);
        expect(time!.top, what).toBeLessThan(message!.top + 8);
        expect([message!.size, time!.size], `${what} type`).toEqual([15, 14]);
        if (topic) {
          expect([topic.left, topic.size], `${what}: the topic under it`).toEqual([message!.left, 16]);
          expect(topic.top, what).toBeGreaterThanOrEqual(message!.bottom - 1);
          expect(topic.right, what).toBeLessThanOrEqual(width - MARGIN);
          expect(topic.weight, `${what}: bold while it is unread`).toBe(dot ? 700 : 500);
        }
        if (dot) {
          expect([dot.width, dot.height], what).toEqual([8, 8]);
          expect(dot.right, `${what}: the dot sits in the margin`).toBeLessThanOrEqual(MARGIN);
          expect(dot.left, what).toBeGreaterThanOrEqual(0);
          expect(Math.abs(middle(dot) - middle(icon!)), `${what}: beside its first line`).toBeLessThanOrEqual(1);
        }
      }
      expect(rows.map(({ dot }) => dot !== null), `${where}: which are unread`).toEqual([true, false, true, false, false, false, false]);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      expect(await pinnedInPage(page), `${where}: nothing else stays on screen`).toEqual([]);
      expect(await sideways(page), where).toBe(0);
      if (width === 390) {
        expect(rows.filter(({ row }) => row!.bottom <= 664).length, 'whole ones on a small phone\'s first screen').toBeGreaterThanOrEqual(6);
        await shot(page, 'notifications');
      }
    }
  });

  test('say what happened in plain words, and when in as few letters as they can', async ({ page }) => {
    await page.goto('/notifications');
    const rows = await rowsOf(page, '.notification-row', PARTS);
    expect(rows.map(({ message }) => message!.text)).toEqual([
      'Wren replied to', 'Bartholomew Featherstonehaugh-Cholmondeley reacted to your post', 'Wren mentioned you in', 'Tam Abara followed you',
      'Your answer was accepted in', 'You earned a badge', 'Bartholomew Featherstonehaugh-Cholmondeley started a topic',
    ]);
    expect(rows[0].topic!.text, 'a line of its own needs no quotation marks').toBe('Boots or shoes for wet ground');
    const shapes = [/^4[34]m$/, /^5h$/, /^10h$/, /^15h$/, /^1d$/, /^6d$/, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/];
    for (const [i, shape] of shapes.entries()) { expect(rows[i].time!.text).toMatch(shape); }
    await expect(page.locator('.notification-open').first()).toHaveAccessibleName(/^Unread\. ?Wren replied to.*Boots or shoes for wet ground.*Open notification\..*4[34] minutes ago$/);
  });

  test('keep every control of the page', async ({ page }) => {
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Notifications, 2 unread');
    const pair = page.locator('.notification-toolbar .phone-pair');
    await expect(pair.locator('a[aria-current="page"]')).toHaveText('All');
    await expect(pair.locator('a').nth(1)).toHaveText(/^Unread\s*2$/);

    await tapAt(page, LINE.more);
    const menu = page.locator('.notification-action-menu .inbox-menu-panel');
    await expect(menu.getByRole('button')).toHaveText(['Mark all read', 'Clear all']);
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    // The help that stood above the list ends it, and so does the way to older ones.
    const last = page.locator('.notification-row').last();
    const oldest = (await last.locator('form').getAttribute('action'))!.match(/\d+/)![0];
    const note = page.locator('.notification-panel > p:visible');
    await expect(note).toHaveText(/^\s*Topics you follow are in your inbox\.\s+Notification settings\s*$/);
    expect((await note.boundingBox())!.y).toBeGreaterThanOrEqual((await last.boundingBox())!.y + (await last.boundingBox())!.height);
    await page.goto(`/notifications?before=${oldest}`);
    await expect(page.getByText('No older notifications.', { exact: true })).toBeVisible();
    const latest = page.locator('.notification-panel').getByRole('link', { name: 'Latest', exact: true });
    expect((await latest.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await latest.click();

    await tapAt(page, LINE.unread);
    await expect(page).toHaveURL(/filter=unread/);
    await expect(pair.locator('a[aria-current="page"]')).toHaveText(/^Unread/);
    await expect(page.locator('.notification-row')).toHaveCount(2);
    await tapAt(page, LINE.more);
    await menu.getByRole('button', { name: 'Mark all read' }).click();
    await expect(page.getByText('All caught up. No unread notifications.', { exact: true })).toBeVisible();
    await expect(pair.locator('a').nth(1), 'no number when there is nothing to read').toHaveText('Unread', { useInnerText: true });
    fixture('setup');
  });

  test('let enlarged text wrap instead of cutting it', async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/notifications', '/?pane=notices']) {
        await page.goto(route);
        await enlarge(page);
        const where = `${route} at ${width}px with 32px text`;
        expect(await crushedLines(page, '.main'), where).toEqual([]);
        expect(await sideways(page), where).toBe(0);
        const line = await drawn(page, { name: 'h1', all: 'nav a:nth-child(1)' });
        for (const { row, message, time, topic, icon } of await rowsOf(page, '.notification-row', PARTS)) {
          const parts = Object.entries({ message, time, topic, icon }).flatMap(([name, box]) => box ? [{ name, ...box } as Box] : []);
          expect(overlaps(parts), `${where}: ${message!.text}`).toEqual([]);
          for (const box of parts) { expect(box.right, `${where}: ${box.name}`).toBeLessThanOrEqual(row!.right + 1); }
        }
        expect(line.name!.right, where).toBeLessThanOrEqual(width);
      }
    }
  });
});

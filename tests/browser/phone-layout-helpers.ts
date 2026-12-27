import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** What the phone layout specs share (ADR 0077). Everything is measured where it is drawn, in viewport pixels. */

const ROOT = path.resolve(__dirname, '../..');
export const OUT = path.resolve(ROOT, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/slimmer-phone-layout');

/** The row that scrolls away, and the row that stays under it with its rule. */
export const NAME_ROW = 48;
export const SECTIONS_ROW = 45;
export const PHONES = [430, 390, 360, 320];

export async function shot(page: Page, name: string, fullPage = false) {
  const dir = path.join(OUT, test.info().project.name);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage, animations: 'disabled' });
}

// One sign-in per account per run: login is rate-limited per account.
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();
export async function signInAs(page: Page, email: string) {
  const cached = sessions.get(email);
  if (cached) { await page.context().addCookies(cached); return; }
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.count()) {
    // The welcome tour holds the header open, and starts again on the next page until the forum knows it was skipped.
    await Promise.all([page.waitForResponse((response) => new URL(response.url()).pathname === '/onboarding/complete'), skip.first().click()]);
    await expect(skip.first()).toBeHidden();
  }
  sessions.set(email, await page.context().cookies());
}

/** Keep the scripts fetched at sign-in out of the context that will hold them
 * back. WebKit can reuse the cached bundle without reaching the route handler. */
export async function signInBeforeScripts(page: Page, email: string, baseURL?: string) {
  if (!sessions.has(email)) {
    const login = await page.context().browser()!.newPage({ baseURL });
    try { await signInAs(login, email); } finally { await login.close(); }
  }
  await signInAs(page, email);
}

/**
 * Removes the account and device copies of drafts in these composer contexts.
 * A layout check then starts with an empty composer even when an earlier check
 * left its discard pending for Undo.
 */
export async function forgetDrafts(page: Page, contexts: string[]): Promise<void> {
  await page.goto('/drafts');
  const token = await page.locator('[name="_token"]').first().inputValue();
  for (const context of contexts) {
    const key = encodeURIComponent(context).replace(/%/g, '~');
    const discarded = await page.request.post(`/api/drafts/${key}/discard`, { form: { _token: token } });
    expect(discarded.ok(), `discard ${context}`).toBe(true);
  }
  await page.evaluate(() => {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) {
        if (key.startsWith('rb-draft')) { storage.removeItem(key); }
      }
    }
  });
}

/**
 * A member's page asks who is online as soon as it is open, and the forum answers
 * one address 120 times in five minutes. A file that opens many pages doesn't ask:
 * Members online shares that limit, and would refuse the file that comes after.
 */
export const quietPresence = (page: Page) => page.route('**/presence?format=json', (route) => route.abort());

export async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
}

/** Tap where the control is drawn. Locator taps scroll it into view first, which hides a header that is not where it should be. */
export async function tapAt(page: Page, selector: string) {
  const at = await page.locator(selector).evaluate((el) => {
    const { left, top, width, height, bottom } = el.getBoundingClientRect();
    const x = left + width / 2, y = (Math.max(top, 0) + bottom) / 2;
    return { x, y, exposed: height > 0 && el.contains(document.elementFromPoint(x, y)) };
  });
  expect(at.exposed, `${selector} is under a finger at ${at.x}, ${at.y}`).toBe(true);
  await page.touchscreen.tap(at.x, at.y);
}

/** The laid-out page excludes the classic scrollbar gutter. Overlay scrollbars take no room. */
export const layoutWidth = (page: Page) => page.evaluate(() => document.documentElement.getBoundingClientRect().width);

export const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** A conversation scrolls by itself, so what is too wide for it doesn't widen the page. Empty when all of it fits. */
export const conversationSideways = (page: Page) => page.locator('.dm-scroll').evaluateAll((all) => all.map((el) => el.scrollWidth - el.clientWidth).filter((over) => over > 0));

export type Box = { name: string; left: number; right: number; top: number; bottom: number; width: number; height: number };

/** The first row's controls in drawn order, the sections, and the header itself, in viewport pixels. */
export async function header(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.forum-bar')!;
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const box = (name: string, el: Element): Box => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { name, left, right, top, bottom, width, height };
    };
    const names: Array<[string, string]> = [
      ['opener', ':scope > .nav-toggle'], ['name', '.forum-bar-brand'], ['search', '.forum-bar-search'],
      ['new', '[data-create-trigger]'], ['bell', '[data-bell]'], ['account', '.forum-bar-user'],
      ['sign up', '.forum-bar-signup'], ['log in', '.forum-bar-signin'],
    ];
    const outer = bar.getBoundingClientRect();
    return {
      top: outer.top, bottom: outer.bottom, height: outer.height,
      first: names.flatMap(([name, selector]) => Array.from(bar.querySelectorAll(selector)).filter(shown).map((el) => box(name, el)))
        .sort((a, b) => a.left - b.left),
      sections: Array.from(bar.querySelectorAll('.forum-bar-surface')).filter(shown).map((el) => ({
        ...box(el.getAttribute('data-primary-route')!, el), font: parseFloat(getComputedStyle(el).fontSize),
      })),
      token: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
    };
  });
}

/** Another name for the forum, wherever the header and the side menu print it. The seeded one is a single short word. */
export const renameForum = (page: Page, name: string) => page.evaluate((text) => {
  document.querySelectorAll('.forum-bar-wordmark, .nav-drawer-name').forEach((el) => { el.textContent = text; });
  document.querySelector('.forum-bar-lockup')!.setAttribute('title', text);
  document.querySelector('.forum-bar-brand')!.setAttribute('aria-label', text);
}, name);

/** How the header draws the forum's name. A cut line runs past its box, and a cut-off line lies under it. */
export const nameInHeader = (page: Page) => page.locator('.forum-bar-wordmark').evaluate((el) => {
  const words = document.createRange(), box = el.getBoundingClientRect(), line = parseFloat(getComputedStyle(el).lineHeight);
  words.selectNodeContents(el);
  return {
    lines: Math.round(box.height / line), top: box.top, bottom: box.bottom,
    whole: box.width > 0 && words.getBoundingClientRect().width <= box.width + .05 && el.scrollHeight < el.clientHeight + line / 2,
  };
});

/** The board whose topics hold every fact a row can print, and its reader's conversations. */
export type Fixture = { board: string; topics: number; locked: string; solved: string; mine: string; wiki: string; saved: string; talk: string; group: string; long: string };
export function fixture(command: 'setup' | 'cleanup' | 'announce' | 'quiet', words: string[] = []): Fixture {
  const said = execFileSync('php', [path.join(__dirname, 'phone-layout-fixture.php'), command, ...words], { encoding: 'utf8' });
  return JSON.parse(command === 'setup' ? said : '{}') as Fixture;
}

export type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };

/** Where each of these is drawn, in viewport pixels; one that is hidden or absent is left out. */
export async function drawn<Name extends string>(page: Page, parts: Record<Name, string>) {
  return page.evaluate((all) => Object.fromEntries(Object.entries(all).flatMap(([name, selector]) => {
    const el = document.querySelector(selector as string);
    if (!el || getComputedStyle(el).visibility === 'hidden') { return []; }
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 ? [[name, { left, right, top, bottom, width, height }]] : [];
  })), parts) as Promise<Partial<Record<Name, Rect>>>;
}

/** The smallest text a reader can see in this part of the page. */
export const smallestText = (page: Page, selector: string) => page.locator(selector).evaluate((root) => Math.min(...Array.from(root.querySelectorAll('*')).filter((el) => {
  const box = el.getBoundingClientRect();
  // The initials in a member's picture are part of the picture.
  return box.width > 1 && box.height > 1 && !el.matches('.monogram') && Array.from(el.childNodes).some((node) => node.nodeType === 3 && node.textContent!.trim() !== '');
}).map((el) => parseFloat(getComputedStyle(el).fontSize))));

/** Text whose lines are closer together than the text is high, as a line height in pixels leaves them when text is enlarged. */
export const crushedLines = (page: Page, selector: string) => page.locator(selector).evaluate((root) => Array.from(root.querySelectorAll('*')).filter((el) => {
  const box = el.getBoundingClientRect(), style = getComputedStyle(el);
  return box.width > 1 && box.height > 1 && parseFloat(style.lineHeight) < parseFloat(style.fontSize)
    && Array.from(el.childNodes).some((node) => node.nodeType === 3 && node.textContent!.trim() !== '');
}).map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.textContent!.trim().slice(0, 40)}`));

/** Words broken in the middle, as a narrow column leaves them when text is enlarged. A line may end after a hyphen, an address may break anywhere, and a word of more than 13 letters, or a name joined to one, may be wider than the page. */
export const splitWords = (page: Page, selector: string) => page.locator(selector).evaluateAll((roots) => {
  const split = new Set<string>();
  const address = /[\p{L}\p{N}][.:/@_][\p{L}\p{N}]/u, long = /[\p{L}\p{N}'’]{14}/u, words = /(?<![\p{L}\p{N}'’])[\p{L}\p{N}'’]{2,13}(?![\p{L}\p{N}'’])/gu;
  for (const root of roots) {
    for (const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const node = walk.currentNode as Text, el = node.parentElement!, box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || !el.checkVisibility({ visibilityProperty: true }) || el.closest('pre, code, textarea, select, script, style')) { continue; }
      const at = (from: number) => { const range = document.createRange(); range.setStart(node, from); range.setEnd(node, from + 1); return range.getClientRects()[0]; };
      for (const run of node.data.matchAll(/\S+/g)) {
        if (address.test(run[0]) || long.test(run[0])) { continue; }
        for (const word of run[0].matchAll(words)) {
          const start = run.index + word.index, first = at(start), last = at(start + word[0].length - 1);
          if (first && last && last.top > first.top + first.height / 2) { split.add(`${word[0]} in ${el.tagName.toLowerCase()}.${el.className}`); }
        }
      }
    }
  }
  return [...split];
});

/** Text drawn over other text, as parts that can neither shrink nor wrap leave it when text is enlarged. What stays on the screen while the page moves under it, and an open menu, stand over the page on purpose. */
export const printedOver = (page: Page, selector: string) => page.locator(selector).evaluateAll((roots) => {
  type Line = { left: number; right: number; top: number; bottom: number; node: Node; held: Element | null; text: string };
  const lines: Line[] = [];
  for (const root of roots) {
    for (const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const node = walk.currentNode as Text, el = node.parentElement!;
      if (node.data.trim() === '' || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('select, script, style')) { continue; }
      // What is cut off by something around it isn't drawn; what is only read out is cut to a pixel.
      const cuts: DOMRect[] = [];
      let held: Element | null = null;
      for (let around: Element | null = el; around && around !== root; around = around.parentElement) {
        const { overflowX, overflowY, clipPath, display, position, backgroundColor } = getComputedStyle(around);
        if (position === 'sticky' || position === 'fixed' || (position === 'absolute' && !/^rgba\(.*, 0\)$/.test(backgroundColor))) { held ??= around; }
        if (display !== 'contents' && (overflowX !== 'visible' || overflowY !== 'visible' || clipPath !== 'none')) { cuts.push(around.getBoundingClientRect()); }
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of Array.from(range.getClientRects())) {
        const line = { left: Math.max(box.left, ...cuts.map((cut) => cut.left)), right: Math.min(box.right, ...cuts.map((cut) => cut.right)), top: Math.max(box.top, ...cuts.map((cut) => cut.top)), bottom: Math.min(box.bottom, ...cuts.map((cut) => cut.bottom)) };
        if (line.right - line.left > 2 && line.bottom - line.top > 4) { lines.push({ ...line, node, held, text: node.data.trim().replace(/\s+/g, ' ').slice(0, 40) }); }
      }
    }
  }
  const over = new Set<string>();
  lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => {
    // Lines of text may touch: a letter's box is taller than the letter.
    if (a.node !== b.node && a.held === b.held && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) { over.add(`"${a.text}" and "${b.text}"`); }
  }));
  return [...over];
});

/** Opens a list's Tags menu, which holds the subjects, the filter and what the list leads to. */
export async function openSubjects(page: Page) {
  const menu = page.locator('details.discussion-control').last();
  if (!await menu.evaluate((el) => (el as HTMLDetailsElement).open)) { await menu.locator(':scope > summary').click(); }
}

/** The words in `scope` that stand straight on the picture a theme package may lay behind the page. */
export const overPicture = (page: Page, scope: string): Promise<string[]> => page.evaluate((within) => {
  document.documentElement.style.setProperty('--surface-texture', 'url("data:image/gif;base64,R0lGODlhAQABAAAAACw=")');
  const bare = new Set<string>();
  for (const box of document.querySelectorAll(within)) {
    const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const text = words.currentNode.textContent!.trim();
      const holder = words.currentNode.parentElement!;
      if (!text || !holder.checkVisibility()) { continue; }
      for (let at: Element | null = holder; at; at = at.parentElement) {
        const ground = getComputedStyle(at);
        if (ground.backgroundImage.includes('url(')) { bare.add(text.slice(0, 40)); break; }
        if (ground.backgroundColor.startsWith('rgb(')) { break; }
      }
    }
  }
  return [...bare];
}, scope);

/** What stays on screen while the page scrolls, besides the header. */
export const pinnedInPage = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('.main *'))
  .filter((el) => /^(sticky|fixed)$/.test(getComputedStyle(el).position) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
  .map((el) => el.className));

export const middle = (box: Rect) => (box.top + box.bottom) / 2;

/** The pairs that are drawn over each other. */
export const overlaps = (boxes: Box[]) => boxes.flatMap((a, i) => boxes.slice(i + 1)
  .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
  .map((b) => `${a.name} and ${b.name}`));

export type Part = Rect & { size: number; weight: number; lines: number; color: string; text: string; end: number };

/** A part stands on this line, or on the line of another part. */
export const level = (part: Rect, line: Rect | number, what: string, by = 2) => expect(Math.abs(middle(part) - (typeof line === 'number' ? line : middle(line))), what).toBeLessThanOrEqual(by);

/** Each part ends before the next one starts. */
export const inOrder = (parts: Part[], where: string) => parts.forEach((part, i) => {
  if (i > 0) { expect(parts[i - 1]!.right, `${where}: ${part.text} comes after ${parts[i - 1]!.text}`).toBeLessThanOrEqual(part.left + .5); }
});

/** What a style of this part comes to. */
export const style = (part: Locator, of: string) => part.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), of);

/** The named parts of every row, in order. A part that is hidden, clipped or absent is null, and '' names the row itself. */
export const rowsOf = async <Name extends string>(page: Page, row: string, parts: Record<Name, string>) => {
  // A color on its way to another is neither.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((one) => one instanceof CSSTransition).map((one) => one.finished)));
  return await page.locator(row).evaluateAll((items, all) => {
    const seen = (el: Element) => { const box = el.getBoundingClientRect(); return box.width > 1 && box.height > 1; };
    const read = (el: Element) => {
      const style = getComputedStyle(el), words: string[] = [], drawn: DOMRect[] = [];
      for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode();) {
        const node = walk.currentNode, range = document.createRange();
        if (!seen(node.parentElement!) && getComputedStyle(node.parentElement!).display !== 'contents') { continue; }
        range.selectNodeContents(node);
        words.push(node.textContent!);
        drawn.push(...Array.from(range.getClientRects()).filter((box) => box.width > 1));
      }
      // A link in a line of text is measured by the words it draws: its target may reach past them.
      const own = el.getBoundingClientRect(), inline = style.display === 'inline' && drawn.length > 0;
      const edge = (side: 'left' | 'right' | 'top' | 'bottom', furthest: (...all: number[]) => number) => inline ? furthest(...drawn.map((box) => box[side])) : own[side];
      const left = edge('left', Math.min), right = edge('right', Math.max), top = edge('top', Math.min), bottom = edge('bottom', Math.max);
      return {
        left, right, top, bottom, width: right - left, height: bottom - top, end: Math.max(left, ...drawn.map((box) => box.right)), color: style.color, size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
        lines: new Set(drawn.map((box) => Math.round(box.bottom))).size, text: words.join('').replace(/\s+/g, ' ').trim(),
      };
    };
    return items.map((item) => Object.fromEntries(Object.entries(all).map(([name, selector]) => {
      const el = selector === '' ? item : Array.from(item.querySelectorAll(selector as string)).find(seen);
      return [name, el ? read(el) : null];
    })));
  }, parts) as Array<Record<Name, Part | null>>;
};

/** The words a part draws, without the ones that are only read out. */
export const drawnWords = (part: Locator) => part.evaluate((el) => {
  // What is only read out is cut to a pixel, by itself or by something around it.
  const cut = (box: DOMRect) => box.width <= 1 || box.height <= 1;
  const words: string[] = [];
  for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const text = walk.currentNode, range = document.createRange();
    range.selectNodeContents(text);
    let hidden = text.textContent!.trim() !== '' && cut(range.getBoundingClientRect());
    for (let around = text.parentElement!; !hidden && around !== el; around = around.parentElement!) {
      hidden = getComputedStyle(around).display !== 'contents' && cut(around.getBoundingClientRect());
    }
    if (!hidden) { words.push(text.textContent!); }
  }
  return words.join('').replace(/\s+/g, ' ').trim();
});

/**
 * The fields an iPhone would zoom in on. Safari enlarges the page when a field
 * whose text is under 16px takes focus, and leaves it enlarged afterwards, so
 * every field that takes typing or choosing stays at 16px or more, also when a
 * member chose Small text and also while the field is still folded away.
 */
export const zoomedFields = (page: Page) => page.evaluate(() => {
  const root = document.documentElement, was = root.getAttribute('data-font-size'), found = new Set<string>();
  const quiet = /^(hidden|checkbox|radio|submit|button|reset|image|file|range)$/;
  const fields = Array.from(document.querySelectorAll<HTMLElement>('input, select, textarea, [contenteditable="true"]')).filter((el) => !(el instanceof HTMLInputElement && quiet.test(el.type)));
  for (const text of ['small', 'medium', 'large']) {
    root.setAttribute('data-font-size', text);
    for (const el of fields) {
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) { found.add(`${el.getAttribute('aria-label') ?? el.getAttribute('name') ?? el.className} is ${size}px with ${text} text`); }
    }
  }
  if (was === null) { root.removeAttribute('data-font-size'); } else { root.setAttribute('data-font-size', was); }
  return { fields: fields.length, small: Array.from(found) };
});

/** How much of a control a finger can use: what stands around its middle with nothing over it, across and down. */
export const answers = (control: Locator) => control.first().evaluate((el) => {
  const box = el.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  const run = (across: number, down: number) => {
    let far = 0;
    while (far < 400 && el.contains(document.elementFromPoint(x + across * (far + 1), y + down * (far + 1)))) { far++; }
    return far;
  };
  return { width: run(-1, 0) + run(1, 0) + 1, height: run(0, -1) + run(0, 1) + 1 };
});

/** What an open menu shows but a finger can't press: a control whose middle is off the screen or under something else. */
export const outOfReach = (panel: Locator) => panel.evaluate((el) => {
  const scroller = (at: Element): Element => (at === el || /auto|scroll/.test(getComputedStyle(at).overflowY) ? at : scroller(at.parentElement!));
  return Array.from(el.querySelectorAll('a[href], button, input, select, textarea')).filter((control) => {
    const box = control.getBoundingClientRect(), y = box.top + box.height / 2, room = scroller(control.parentElement!).getBoundingClientRect();
    // What a long menu still has to scroll to, or a closed row in it holds, isn't shown yet.
    return control.checkVisibility() && box.width > 1 && box.height > 1 && y > room.top && y < room.bottom && !control.contains(document.elementFromPoint(box.left + box.width / 2, y));
  }).map((control) => control.textContent!.trim().replace(/\s+/g, ' ') || control.getAttribute('name')!);
});

/** The words around a note that it is drawn over, with the ring it has while it holds the focus. */
export const printedUnder = (note: Locator) => note.evaluate((el) => {
  const { left, right, top, bottom } = el.getBoundingClientRect(), style = getComputedStyle(el), under: string[] = [];
  const ring = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
  for (const walk = document.createTreeWalker(document.querySelector('.main')!, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const text = walk.currentNode, around = text.parentElement!, box = around.getBoundingClientRect(), range = document.createRange();
    // What is only read out is cut to a pixel.
    if (el.contains(text) || text.textContent!.trim() === '' || box.width <= 1 || box.height <= 1 || !around.checkVisibility({ visibilityProperty: true })) { continue; }
    range.selectNodeContents(text);
    if (Array.from(range.getClientRects()).some((line) => line.right > left - ring && line.left < right + ring && line.bottom > top - ring && line.top < bottom + ring)) { under.push(text.textContent!.trim().slice(0, 40)); }
  }
  return under;
});

/** The buttons at the foot of a writing form, as they are drawn, line by line. */
export const writerButtons = (page: Page, form: string) => page.locator(`${form} .composer-actions-bar`).evaluate((bar) => Array.from(bar.querySelectorAll('button')).flatMap((el) => {
  const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
  return width > 1 && height > 1 && getComputedStyle(el).visibility !== 'hidden'
    ? [{ name: (el.getAttribute('aria-label') ?? el.textContent!).trim(), left, right, top, bottom, width, height }] : [];
}).sort((a, b) => a.top - b.top || a.left - b.left));

/** On a phone what changes a row folds under it; a computer shows it already. */
export async function unfold(part: Locator): Promise<void> {
  const fold = part.first().locator('xpath=ancestor::details[contains(@class, "row-fold")][1]');
  const summary = fold.locator(':scope > summary');
  if (await fold.getAttribute('open') === null && await summary.isVisible()) { await summary.click(); }
}

/** Where the words of a control start, whatever the room around them. */
export const wordsStart = (page: Page, control: string) => page.locator(control).first().evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().left;
});

/** Where the words a control draws are, without its marks and what is only read out. */
export const wordsOf = (control: Locator): Promise<Rect> => control.first().evaluate((el) => {
  const at = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const around = walk.currentNode.parentElement!, box = around.getBoundingClientRect(), range = document.createRange();
    if (walk.currentNode.textContent!.trim() === '' || (getComputedStyle(around).display !== 'contents' && (box.width <= 1 || box.height <= 1))) { continue; }
    range.selectNodeContents(walk.currentNode);
    for (const line of Array.from(range.getClientRects())) {
      at.left = Math.min(at.left, line.left); at.right = Math.max(at.right, line.right); at.top = Math.min(at.top, line.top); at.bottom = Math.max(at.bottom, line.bottom);
    }
  }
  return { ...at, width: at.right - at.left, height: at.bottom - at.top };
});

/** How wide the forum's reading measure (65ch) is in a part's own type. Not for an editor: it would see the probe. */
export const readingMeasure = (part: Locator): Promise<number> => part.first().evaluate((el) => {
  const probe = el.appendChild(document.createElement('div'));
  probe.style.inlineSize = '65ch';
  const wide = probe.getBoundingClientRect().width;
  probe.remove();
  return wide;
});

/** The messages that are wholly between the line above them and the box below. */
export const wholeMessages = (page: Page) => page.evaluate(() => {
  const top = document.querySelector('.dm-thread-head')!.getBoundingClientRect().bottom;
  const bottom = Math.min(document.querySelector('.dm-composer')!.getBoundingClientRect().top, window.innerHeight);
  return Array.from(document.querySelectorAll('.dm-line .dm-body')).map((el) => el.getBoundingClientRect()).filter((box) => box.top >= top - .5 && box.bottom <= bottom + .5).length;
});

/** Keep the forum's own scripts back until the function this returns is called; `never` drops them instead. */
export async function holdScripts(page: Page, never = false) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/(app|composer|tour|wysiwyg-composer)[-.\w]*\.js/, async (route) => {
    if (never) { await route.abort('blockedbyclient'); return; }
    await gate;
    await route.continue().catch(() => {}); // The page may be gone when a failed check lets it go.
  });
  return release;
}

/** Where each part of a page stands, by its first class or id. */
export const standing = (page: Page, parts: string) => page.locator(parts).evaluateAll((all) => all
  .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
  .map((el) => { const box = el.getBoundingClientRect(); return [el.id || el.className.toString().split(' ')[0], ...[box.left, box.top, box.width].map(Math.round)].join(' '); }));

/** Hold a page's scripts back until it stands still, then let them come: nothing they do may move `parts`. */
export async function holdsStill(page: Page, route: string, parts: string) {
  const release = await holdScripts(page);
  await page.goto(route, { waitUntil: 'commit' });
  await expect(page.locator(parts).last()).toBeAttached();
  await expect(page.locator('html')).not.toHaveClass(/has-js/);
  let before = await standing(page, parts);
  await expect.poll(async () => { const now = await standing(page, parts); const same = now.join() === before.join(); before = now; return same; }).toBe(true);
  release();
  await expect(page.locator('html')).toHaveClass(/has-js/);
  await page.waitForLoadState('load');
  expect(before.length, 'there is something to hold still').toBeGreaterThan(3);
  await expect.poll(() => standing(page, parts)).toEqual(before);
}

/** Text at twice its size, as a phone's own text setting makes it. */
export const enlarge = (page: Page) => page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });

/** A post permalink redirects to the reader's page of the topic, with the linked post present. */
export async function expectPostDestination(page: Page, href: string) {
  expect(href).toMatch(/^\/posts\/\d+$/);
  const postId = href.slice('/posts/'.length);
  await expect(page).toHaveURL(new RegExp(`/t/\\d+-[^#]+#p${postId}$`));
  await expect(page.locator(`article#p${postId}`)).toBeVisible();
}

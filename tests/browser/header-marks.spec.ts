import { test, expect, Browser, Page, Locator, TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Marks in the topic and board headers (ADR 0072): release 3 and its follow-up.
 *
 * Release 3: a topic's header leads each state pill with its mark, counts its
 * replies and participants as a mark and a number, and carries the reader's
 * watch as a bell; Topic tools leads its Status with its mark, and Snooze and
 * the Inbox switch lead with theirs. A board's header leads its access and
 * archive facts with their marks, and both header disclosures end with the
 * set's chevron, turned down when open. This spec measures the marks' sizes
 * and ink, a four-digit byline on a 320 px phone, the watch's control under
 * 200% and 400% text, the disclosures with and without JavaScript, and Larger
 * icons.
 *
 * The follow-up: in Topic tools, Status gives its value a line of its own
 * before a word breaks, and a wrapped Snooze label and the Until note start in
 * the label column; an archived board keeps Follow board beside its facts on a
 * phone. The spec measures Topic tools at text sizes from 75% to 400%, and the
 * archived board at 390 and 414 px.
 *
 * Since Stage 2 of the thread-view audit (ADR 0074) the reader's watch is the
 * head's own Watch control at every width, and its panel holds Snooze and the
 * Inbox switch: the bell release 3 drew in the Topic tools button's tail and in
 * the drawer's Your watch row is that control's, and the cases that measured
 * the tail, the row, Snooze and the switch measure them where they now live.
 *
 * Runs against the design's dataset (tests/browser/forum-inbox-fixture.php) and
 * tests/browser/header-marks-fixture.php. Cleanup takes the fixture's category
 * away and gives erestor back the theme, density and icon size setup found.
 *
 * The cases run in order, and a failed case leaves the rest of its project
 * unrun.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test header-marks.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-in-place-of-text-release-3');

type Box = { x: number; y: number; width: number; height: number };
type Board = { slug: string; name: string };
type Contract = {
  member: string; private: Board; hidden: Board; archived: Board;
  tally: { slug: string; topic: number; path: string };
  topics: { decision: number; conduct: number; retention: number };
  appearance: { theme: string | null; density: string | null; icon_size: string | null };
};
type Lead = { text: string; tag: string | null; icon: string | null; labelMark: boolean; width: number; hidden: string | null };

const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
// Both fixtures write, so the database is checked before either runs, by the
// rule header-marks-fixture.php applies to itself.
const isolated = /^retroboards_e2e(?:_[a-z0-9_]+)?$/.test(database);
const fixtureEnv = () => ({ ...process.env, DB_DATABASE: database });
const headerFixture = (command: 'setup' | 'cleanup', ...args: string[]) => execFileSync(
  'php', ['tests/browser/header-marks-fixture.php', command, ...args], { cwd: repoRoot, env: fixtureEnv() },
).toString();

let contract: Contract;

// One member's appearance is changed and restored, so the tests run in order.
test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  if (!isolated) throw new Error(`header-marks.spec.ts needs an isolated retroboards_e2e database, not "${database}"; no fixture ran.`);
  execFileSync('php', ['tests/browser/forum-inbox-fixture.php'], { cwd: repoRoot, env: fixtureEnv(), stdio: 'inherit' });
  contract = JSON.parse(headerFixture('setup')) as Contract;
});

test.afterAll(() => {
  // Nothing was set up on a database the spec refused.
  if (!isolated) return;
  // Leave the dataset as it was, and erestor's theme, density and icon size as setup found them. Without a
  // contract setup failed, perhaps after it wrote: take its rows away and leave his preferences alone.
  headerFixture('cleanup', ...(contract ? [JSON.stringify(contract.appearance)] : []));
});

function shot(name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${name}.png`);
}

const isPhone = (info: TestInfo) => info.project.name === 'mobile';

async function signIn(page: Page, email = 'erestor@retro.test') {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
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

/** The case's width: the phone project's 390 px, or a 1440 px desktop. */
async function width(page: Page, info: TestInfo): Promise<number> {
  if (isPhone(info)) return 390;
  await page.setViewportSize({ width: 1440, height: 900 });
  return 1440;
}

/** A context of the project's own kind, with or without JavaScript. */
async function contextFor(browser: Browser, info: TestInfo, javaScriptEnabled: boolean) {
  const phone = isPhone(info);
  return browser.newContext({
    baseURL: info.project.use.baseURL, javaScriptEnabled,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone,
  });
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'the element is laid out').not.toBeNull();
  return b!;
}

async function noSidewaysScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** An element's first child: is it a mark, which artwork, how wide, and is it hidden from screen readers. */
async function leadOf(item: Locator): Promise<Lead> {
  return item.evaluate((el) => {
    const first = el.firstElementChild;
    return {
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      tag: first ? first.localName : null,
      icon: first ? Array.from(first.classList).find((name) => name.startsWith('icon-')) ?? null : null,
      labelMark: !!first && first.classList.contains('label-mark'),
      width: first ? first.getBoundingClientRect().width : 0,
      hidden: first ? first.getAttribute('aria-hidden') : null,
    };
  });
}

/** Where an item's label starts: the left edge of its first shown character. */
async function labelStart(item: Locator): Promise<number> {
  return item.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node && (!(node.textContent ?? '').trim() || node.parentElement?.closest('[hidden], .inbox-menu-note'))) {
      node = walker.nextNode();
    }
    if (!node) return Number.NaN;
    const offset = (node.textContent ?? '').search(/\S/);
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + 1);
    return range.getBoundingClientRect().left;
  });
}

/**
 * Where each of an item's text lines starts: the left edge of the line's first text box, top line first.
 * The mark is not text, and text inside [hidden] is not read.
 */
async function lineStarts(item: Locator): Promise<number[]> {
  return item.evaluate((el) => {
    const starts = new Map<number, number>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node.textContent ?? '').trim() || node.parentElement?.closest('svg, .label-mark, [hidden]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const line of Array.from(range.getClientRects())) {
        if (line.width <= 0) continue;
        const top = Math.round(line.top);
        starts.set(top, Math.min(starts.get(top) ?? Infinity, line.left));
      }
    }
    return [...starts].sort(([a], [b]) => a - b).map(([, left]) => left);
  });
}

/**
 * A mark and the text that follows it: the mark sits on the text's first line, just before it.
 * wordLines counts the text's line boxes, so a word broken across lines reads 2.
 */
async function besideItsWord(holder: Locator) {
  return holder.evaluate((el) => {
    const mark = el.querySelector(':scope > svg')!;
    let node: ChildNode | null = mark.nextSibling;
    while (node && !(node.textContent ?? '').trim()) node = node.nextSibling;
    const range = document.createRange();
    range.selectNodeContents(node!);
    const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0);
    const line = lines[0];
    const m = mark.getBoundingClientRect();
    return {
      icon: Array.from(mark.classList).find((name) => name.startsWith('icon-')) ?? null,
      markWidth: m.width, markRight: m.right, markMiddle: m.top + m.height / 2,
      wordLeft: line.left, wordTop: line.top, wordBottom: line.bottom,
      wordLines: new Set(lines.map((r) => Math.round(r.top))).size,
    };
  });
}

/** The topic header's pills: each one's mark, the mark's size against the pill's font, and both inks. */
async function pillsOf(page: Page) {
  return page.locator('.thread-study-chips > span').evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).map((el) => {
    const first = el.firstElementChild;
    return {
      text: (el.textContent ?? '').trim(),
      tag: first ? first.localName : null,
      icon: first ? Array.from(first.classList).find((name) => name.startsWith('icon-')) ?? null : null,
      width: first ? first.getBoundingClientRect().width : 0,
      font: parseFloat(getComputedStyle(el).fontSize),
      ink: getComputedStyle(el).color,
      markInk: first ? getComputedStyle(first).color : null,
      hidden: first ? first.getAttribute('aria-hidden') : null,
    };
  }));
}

async function openTopicTools(page: Page): Promise<Locator> {
  await page.locator('[data-topic-tools-open]').click();
  const drawer = page.locator('[data-topic-tools]');
  await expect(drawer).toBeVisible();
  // The drawer slides in: measure it where it comes to rest.
  await drawer.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  return drawer;
}

/** The head's Watch control: the summary that states the reader's watch. */
const watchControl = (page: Page) => page.locator('.thread-facts-actions [data-thread-watch] > summary');

/**
 * The head's Watch panel, opened from the keyboard: at large text a phone's reply dock can lie
 * over the control wherever a click scrolls it to.
 */
async function openWatch(page: Page): Promise<Locator> {
  const watch = page.locator('.thread-facts-actions [data-thread-watch]');
  if (!(await watch.evaluate((el) => (el as HTMLDetailsElement).open))) {
    await watch.locator(':scope > summary').focus();
    await page.keyboard.press('Enter');
  }
  const panel = watch.locator('.thread-watch-panel');
  await expect(panel).toBeVisible();
  return panel;
}

const ROTATED = 'matrix(0, 1, -1, 0, 0, 0)';

/** A header disclosure's summary: no list marker, ends with the chevron, at least 44 px, and the chevron's turn. */
async function disclosureOf(summary: Locator) {
  return summary.evaluate((el) => {
    const last = el.lastElementChild;
    const style = getComputedStyle(el);
    return {
      display: style.display,
      listStyle: style.listStyleType,
      height: el.getBoundingClientRect().height,
      chevron: !!last && last.localName === 'svg' && last.classList.contains('disclosure-chevron') && last.classList.contains('icon-chevron-right'),
      hidden: last ? last.getAttribute('aria-hidden') : null,
      transform: last ? getComputedStyle(last).transform : '',
      open: (el.parentElement as HTMLDetailsElement).open,
    };
  });
}

async function expectDisclosureTurns(summary: Locator, label: string) {
  const closed = await disclosureOf(summary);
  expect(closed.open, `${label} starts closed`).toBe(false);
  expect(closed.display, `${label} draws no list marker`).not.toBe('list-item');
  expect(closed.listStyle, `${label} draws no list marker`).toBe('none');
  expect(closed.chevron, `${label} ends with the chevron`).toBe(true);
  expect(closed.hidden, `${label}: the chevron is decorative`).toBe('true');
  expect(closed.height, `${label} keeps a 44 px target`).toBeGreaterThanOrEqual(43.5);
  expect(closed.transform, `${label}: the chevron points along the line when closed`).toBe('none');
  await summary.click();
  const open = await disclosureOf(summary);
  expect(open.open, `${label} opens`).toBe(true);
  expect(open.transform, `${label}: the chevron turns down when open`).toBe(ROTATED);
  expect(open.height, `${label} keeps a 44 px target when open`).toBeGreaterThanOrEqual(43.5);
}

const PILLS: [keyof Contract['topics'], string[]][] = [
  ['decision', ['icon-pin', 'icon-decision']],
  // Locked, the conduct topic drops the Open pill, a status that asks for
  // replies (thread-view audit U10, ADR 0075).
  ['conduct', ['icon-pin', 'icon-lock']],
  ['retention', ['icon-solved']],
];

test('every header pill leads with its mark, 1em of the pill and in its ink', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  for (const [role, icons] of PILLS) {
    await page.goto(`/t/${contract.topics[role]}`);
    await expect(page.locator('.thread-study-chips'), `the ${role} topic at ${px} px`).toBeVisible();
    const pills = await pillsOf(page);
    // A phone says once that a topic is locked, in the sentence under its head (ADR 0077).
    const locked = isPhone(info) && icons.includes('icon-lock');
    expect(pills.map((p) => p.icon), `the ${role} topic at ${px} px`).toEqual(locked ? icons.filter((icon) => icon !== 'icon-lock') : icons);
    if (locked) await expect(page.locator('.thread-lock-notice').first().locator('.icon-lock')).toBeVisible();
    for (const p of pills) {
      expect(p.tag, `"${p.text}" leads with its mark`).toBe('svg');
      expect(p.hidden, `"${p.text}": the mark is decorative`).toBe('true');
      expect(Math.abs(p.width - p.font), `"${p.text}": the mark is 1em (${p.width} against ${p.font})`).toBeLessThanOrEqual(0.5);
      expect(p.markInk, `"${p.text}": the mark is in the pill's ink`).toBe(p.ink);
    }
    await noSidewaysScroll(page, `the ${role} topic at ${px} px`);
  }
  // An open topic, neither pinned nor locked: the Open pill and its circle on a wide screen, no chips row on a phone.
  await page.goto(contract.tally.path);
  if (isPhone(info)) {
    await expect(page.locator('.thread-study-chips')).toBeHidden();
  } else {
    const pills = await pillsOf(page);
    expect(pills.map((p) => [p.icon, p.text])).toEqual([['icon-open', 'Open']]);
    expect(Math.abs(pills[0].width - pills[0].font)).toBeLessThanOrEqual(0.5);
  }
});

test('the byline counts replies with the comment mark and keeps the noun for screen readers', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  await page.goto(`/t/${contract.topics.decision}`);
  const count = page.locator('.thread-byline > .row-count');
  await expect(count).toHaveCount(1);
  const lead = await leadOf(count);
  // A phone draws the mark at the size of the byline's 14px figures, as its topic rows do.
  expect([lead.tag, lead.icon, lead.width, lead.hidden], `${px} px`).toEqual(['svg', 'icon-replies', isPhone(info) ? 14 : 16, 'true']);
  await expect(count.locator('.row-count-n')).toHaveText('42');
  // The noun is clipped from sight but read with the number.
  const noun = await box(count.locator('.row-count-noun'));
  expect(noun.width, 'the noun is clipped from sight').toBeLessThanOrEqual(1);
  expect(await page.locator('.thread-byline').ariaSnapshot()).toContain('42 replies');
  await expect(page.locator('.thread-byline')).not.toContainText('42 replies 42');
});

test('a byline keeps 1234 beside its mark and wraps whole words at enlarged text on a 320 px phone', async ({ page }, info) => {
  test.skip(!isPhone(info), 'A 320 px phone.');
  await ready(page);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(contract.tally.path);
  const byline = page.locator('.thread-byline');
  await expect(byline).toContainText('Until');
  // A compact date may let the normal-size byline fit on one line. Enlarge the
  // text to exercise wrapping without depending on the host's font metrics.
  for (const root of [16, 32]) {
    await page.evaluate(px => { document.documentElement.style.fontSize = `${px}px`; }, root);
    const m = await byline.evaluate((el) => {
      const count = el.querySelector(':scope > .row-count')!;
      const mark = count.querySelector(':scope > svg')!.getBoundingClientRect();
      const n = count.querySelector(':scope > .row-count-n')!;
      const range = document.createRange();
      range.selectNodeContents(n);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      const style = getComputedStyle(el);
      return {
        text: n.textContent, height: el.getBoundingClientRect().height,
        lineHeight: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5,
        numberLines: lines.length, number: lines[0].toJSON() as DOMRect, mark: mark.toJSON() as DOMRect,
      };
    });
    expect(m.text).toBe('1234');
    if (root === 32) expect(m.height, 'enlarged text wraps').toBeGreaterThan(m.lineHeight * 1.5);
    expect(m.numberLines, 'the count stays whole').toBe(1);
    expect(m.mark.right, 'the mark stands before the count').toBeLessThanOrEqual(m.number.left + 0.5);
    expect(m.number.left - m.mark.right, 'the mark stands beside the count').toBeLessThanOrEqual(8);
    const middle = m.mark.top + m.mark.height / 2;
    expect(middle, 'the mark sits on the count\'s line').toBeGreaterThanOrEqual(m.number.top);
    expect(middle, 'the mark sits on the count\'s line').toBeLessThanOrEqual(m.number.bottom);
    const summary = await box(page.locator('.thread-participants-rule > summary'));
    expect(summary.height, 'the participants summary keeps a 44 px target').toBeGreaterThanOrEqual(43.5);
    expect(await byline.evaluate(el => el.scrollWidth - el.clientWidth), 'the byline stays inside its measure').toBeLessThanOrEqual(1);
    await noSidewaysScroll(page, `the tally at 320 px with ${root}px root text`);
    await page.locator('.thread-study-head').screenshot({ path: shot(root === 32 ? '320-tally-header-large-text' : '320-tally-header') });
  }
});

test('the head\'s Watch and Topic tools\' Status lead with their marks, and the Watch panel starts Snooze and the switch together', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  await page.goto(contract.tally.path);
  // The reader's watch is the head's own control: its bell, then what is set, in words.
  const control = watchControl(page);
  const watch = await leadOf(control);
  // A phone draws the bell alone, at the header marks' 20 px; its words are read out (ADR 0077).
  expect([watch.tag, watch.icon, watch.width, watch.hidden], `${px} px: Watch`).toEqual(['svg', 'icon-bell', isPhone(info) ? 20 : 16, 'true']);
  await expect(control, `${px} px: Watch`).toHaveAccessibleName('Watching every reply');
  const panel = await openWatch(page);
  const snooze = panel.locator('.snooze-choice');
  const toggle = panel.locator('.inbox-visibility-toggle');
  const snoozeLead = await leadOf(snooze);
  const toggleLead = await leadOf(toggle);
  expect([snoozeLead.labelMark, snoozeLead.icon, snoozeLead.width], 'Til tomorrow').toEqual([true, 'icon-snooze', 16]);
  expect([toggleLead.labelMark, toggleLead.icon, toggleLead.width], 'Show in Inbox').toEqual([true, 'icon-eye', 16]);
  // Snooze is a bordered button and the switch is not: its label sits one border width in.
  const [a, b] = [await labelStart(snooze), await labelStart(toggle)];
  expect(Math.abs(a - b), `${px} px: Snooze's and the switch's labels start together (${a}, ${b})`).toBeLessThanOrEqual(1.5);
  await noSidewaysScroll(page, `the Watch panel at ${px} px`);
  await page.keyboard.press('Escape');

  const drawer = await openTopicTools(page);
  const status = await leadOf(drawer.locator('[data-topic-tools-section="standing"] .topic-tools-value').first());
  expect([status.labelMark, status.icon, status.width, status.text], `${px} px: Status`).toEqual([true, 'icon-open', 16, 'Open']);
  await expect(drawer.locator('[data-topic-tools-section="watch"]'), 'Topic tools does not repeat the watch').toHaveCount(0);
  await noSidewaysScroll(page, `Topic tools at ${px} px`);
});

/**
 * The words in an item whose letters fall on more than one line box, so broken mid-word.
 * Text inside [hidden] or .row-count-noun (clipped from sight) is not read.
 */
async function wordsAcrossLines(item: Locator): Promise<string[]> {
  return item.evaluate((el) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('[hidden], .row-count-noun')) continue;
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

/**
 * A Topic tools row that states a value. Its label is its first span; its value is its
 * .topic-tools-value, whose boxes are the mark and the words' line boxes.
 *   overlap: the widest intersection, in px, between a line of the label and a box of the value;
 *   outside: whether any of those boxes leaves the row's content box;
 *   chevronOffset: the chevron's centre less the centre of the label's first line (null without one);
 *   oneLine: whether the label's and the value's first lines share a top, within 2 px;
 *   endGap: the row's content-box end less the value's end, the right edge of its furthest box.
 */
async function valueRow(row: Locator): Promise<{ overlap: number; outside: boolean; chevronOffset: number | null; oneLine: boolean; endGap: number }> {
  return row.evaluate((el) => {
    const lines = (holder: Element) => {
      const boxes: DOMRect[] = [];
      const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest('svg')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        boxes.push(...Array.from(range.getClientRects()).filter((r) => r.width > 0));
      }
      return boxes;
    };
    const label = lines(el.querySelector(':scope > span')!);
    const value = el.querySelector(':scope > .topic-tools-value')!;
    const words = lines(value);
    const mark = value.querySelector(':scope > svg');
    const valueBoxes = mark ? [mark.getBoundingClientRect(), ...words] : words;
    let overlap = 0;
    for (const a of label) {
      for (const b of valueBoxes) {
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (across > 0 && down > 0) overlap = Math.max(overlap, across);
      }
    }
    const style = getComputedStyle(el);
    const outer = el.getBoundingClientRect();
    const content = {
      left: outer.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      right: outer.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
      top: outer.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
      bottom: outer.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom),
    };
    const outside = [...label, ...valueBoxes].some((r) => r.left < content.left - 0.5 || r.right > content.right + 0.5
      || r.top < content.top - 0.5 || r.bottom > content.bottom + 0.5);
    const chevron = el.querySelector(':scope > .topic-tools-chevron');
    const middle = (r: DOMRect) => (r.top + r.bottom) / 2;
    return {
      overlap,
      outside,
      chevronOffset: chevron ? middle(chevron.getBoundingClientRect()) - middle(label[0]) : null,
      oneLine: Math.abs(label[0].top - words[0].top) <= 2,
      endGap: content.right - Math.max(...valueBoxes.map((r) => r.right)),
    };
  });
}

/** A topic Topic tools is measured on: the word its Status row states, and the row's kind. */
type ValueCase = { name: string; url: string; status: string; statusRow: 'summary' | 'div' };

/**
 * Status, the row of Topic tools that states a value, at one text size (release 3 follow-up, F1).
 * Up to 200% text no word breaks; at every size label and value never overlap, no text leaves the
 * row, a value on a line of its own ends at the row's end, a disclosure's chevron stays on its
 * label's first line and the drawer does not scroll sideways; up to 100% text label and value
 * share a line, as before. (Your watch, the other such row, left the drawer for the head's Watch
 * control; its own case measures that.)
 */
async function expectStatusRow(drawer: Locator, c: ValueCase, percent: number, label: string) {
  const row = drawer.locator('div[data-topic-tools-section="standing"], [data-topic-tools-section="standing"] > summary');
  const where = `${label}: Status`;
  await expect(row, where).toHaveCount(1);
  expect(await row.evaluate((el) => el.localName), `${where}: the row's kind`).toBe(c.statusRow);
  const rowLabel = row.locator(':scope > span').first();
  const value = row.locator(':scope > .topic-tools-value');
  await expect(rowLabel, where).toHaveText('Status');
  await expect(value, where).toHaveText(c.status);
  if (percent <= 200) {
    expect(await wordsAcrossLines(rowLabel), `${where}: the label's words stay whole`).toEqual([]);
    expect(await wordsAcrossLines(value), `${where}: the value's words stay whole`).toEqual([]);
  }
  const m = await valueRow(row);
  expect(m.overlap, `${where}: label and value never overlap`).toBe(0);
  expect(m.outside, `${where}: no text leaves the row`).toBe(false);
  if (!m.oneLine) expect(Math.abs(m.endGap), `${where}: a value on a line of its own ends at the row's end (${m.endGap} px short)`).toBeLessThanOrEqual(1);
  if (c.statusRow === 'summary') {
    expect(m.chevronOffset, `${where} ends with its chevron`).not.toBeNull();
    expect(Math.abs(m.chevronOffset!), `${where}: the chevron stays on the label's first line (${m.chevronOffset})`).toBeLessThanOrEqual(1.5);
  }
  if (percent <= 100) expect(m.oneLine, `${where}: label and value share a line`).toBe(true);
  const sideways = await drawer.locator('.topic-tools-body').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sideways, `${label}: Topic tools scrolls sideways`).toBeLessThanOrEqual(0);
}

/** This test's pictures of Topic tools, by width and text size: erestor's tally at standard icons. */
const VALUE_PICTURES: Record<string, string> = {
  '1440 200': '1440-topic-tools-200-percent-text',
  '390 200': '390-topic-tools-200-percent-text',
  '320 200': '320-topic-tools-200-percent-text',
};

test('Topic tools moves Status\'s value under its label before it breaks a word, and never runs sideways', async ({ page, browser }, info) => {
  // erestor's two topics at both icon sizes and elrond's, at every width and seven text sizes, then the
  // inline drawer without JavaScript: far more than the default 30 s.
  test.setTimeout(180_000);
  const widths = isPhone(info) ? [390, 320] : [1440];
  const tally: ValueCase = { name: 'the tally', url: contract.tally.path, status: 'Open', statusRow: 'summary' };
  const decision: ValueCase = { name: 'the decision topic', url: `/t/${contract.topics.decision}`, status: 'Decision made', statusRow: 'div' };
  const percentOf = (root: string) => (root ? (parseFloat(root) / 16) * 100 : 100);
  const setRoot = (p: Page, root: string) => p.evaluate((r) => { document.documentElement.style.fontSize = r; }, root);

  /**
   * A case at every width and text size: open the topic and Topic tools, then set the root as the
   * Watch control's test does. Topic tools opens first because on a phone, from 300% text, the sticky
   * composer dock or the facts row covers its button wherever a click scrolls it to (as on main); the
   * row measures the same in either order wherever both run.
   */
  const measure = async (p: Page, c: ValueCase, who: string, pictures = false) => {
    for (const w of widths) {
      await p.setViewportSize({ width: w, height: isPhone(info) ? 844 : 900 });
      for (const root of ['12px', '14px', '', '28px', '32px', '48px', '64px']) {
        const percent = percentOf(root);
        await p.goto(c.url);
        const drawer = await openTopicTools(p);
        if (root) await setRoot(p, root);
        await expectStatusRow(drawer, c, percent, `${who}, ${c.name} at ${w} px, ${percent}% text`);
        const picture = VALUE_PICTURES[`${w} ${percent}`];
        if (pictures && picture) {
          await p.mouse.move(0, 0);
          await drawer.screenshot({ path: shot(picture) });
        }
      }
    }
  };

  // erestor: the tally's Status is a disclosure (it has a history), the decision topic's the static row.
  await ready(page);
  for (const icons of ['standard', 'large'] as const) {
    await setAppearance(page, 'icon_size', icons);
    await expect(page.locator('html')).toHaveAttribute('data-icon-size', icons);
    for (const c of [tally, decision]) await measure(page, c, `erestor, ${icons} icons`, icons === 'standard' && c === tally);
  }
  await setAppearance(page, 'icon_size', 'standard');
  await expect(page.locator('html'), 'erestor is back at standard icons').toHaveAttribute('data-icon-size', 'standard');

  // A moderator may change the decision topic's status, so its Status is a disclosure beside a long status.
  const staffContext = await contextFor(browser, info, true);
  const staff = await staffContext.newPage();
  await signIn(staff, 'elrond@retro.test');
  await staff.goto(decision.url);
  await expect(staff.locator('html'), 'elrond is measured at his standard icons').toHaveAttribute('data-icon-size', 'standard');
  await measure(staff, { ...decision, statusRow: 'summary' }, 'elrond');
  await staffContext.close();

  // Without JavaScript Topic tools stay closed at every width until the head's
  // link opens them (thread-view audit U18); on a wide screen they open in the page.
  if (isPhone(info)) return;
  const context = await contextFor(browser, info, false);
  const plain = await context.newPage();
  await signIn(plain);
  for (const root of ['', '32px']) {
    await plain.goto(tally.url);
    if (root) await setRoot(plain, root);
    const drawer = plain.locator('[data-topic-tools]');
    await expect(drawer, 'without JavaScript Topic tools start closed').toBeHidden();
    await plain.locator('[data-topic-tools-fallback]').click();
    await expect(drawer, 'without JavaScript Topic tools is drawn').toBeVisible();
    await expect(drawer, 'without JavaScript Topic tools stays inline').toHaveCSS('position', 'static');
    await expectStatusRow(drawer, tally, percentOf(root), `erestor without JavaScript, the tally at 1440 px, ${percentOf(root)}% text`);
  }
  await context.close();
});

test('the Watch panel starts a wrapped Snooze label and the Until note in the label column', async ({ page }, info) => {
  // Release 3 follow-up (F2, N1): Snooze's lines centred once its label wrapped, and the
  // Until note started at the row's edge rather than under the switch's label. Both rows now
  // live in the head's Watch panel, which is as wide as a phone's row and, in a wider window,
  // 22rem or what the controls row leaves it.
  await ready(page);
  const phone = isPhone(info);
  // The last size of each list is one where the label must wrap whatever the font. Since the
  // label became the Inbox's "Til tomorrow" (thread-view audit U15) only a phone-wide panel at
  // 400% text wraps it; a 769 px window at 400% leaves the panel ten of its 22rem, which now
  // holds the label on one line.
  const sizes: [number, string][] = phone ? [[390, ''], [390, '28px'], [390, '32px'], [390, '64px']] : [[1440, ''], [1440, '28px'], [1440, '32px'], [769, '64px'], [390, '64px']];
  for (const [index, [w, root]] of sizes.entries()) {
    const percent = root ? (parseFloat(root) / 16) * 100 : 100;
    const label = `${w} px, ${percent}% text`;
    await page.setViewportSize({ width: w, height: phone ? 844 : 900 });
    await page.goto(contract.tally.path);
    if (root) await page.evaluate((r) => { document.documentElement.style.fontSize = r; }, root);
    const panel = await openWatch(page);
    const snooze = panel.locator('.snooze-choice');
    const snoozeLabel = snooze.locator(':scope > span');
    const toggle = panel.locator('.inbox-visibility-toggle');
    // The tally is hidden from erestor's Inbox until a date, so the row ends with its Until note.
    const until = panel.locator('.snooze-row > .inbox-menu-note');
    await expect(snoozeLabel, label).toHaveText('Til tomorrow');
    await expect(until, label).toHaveText(/^Until \w+ \d+, \d{4}$/);
    const lines = await lineStarts(snoozeLabel);
    if (index === sizes.length - 1) expect(lines.length, `${label}: Snooze's label wraps`).toBeGreaterThanOrEqual(2);
    for (const [i, start] of lines.entries()) {
      expect(Math.abs(start - lines[0]), `${label}: Snooze's line ${i + 1} starts where its first does (${start}, ${lines[0]})`).toBeLessThanOrEqual(0.5);
    }
    // Snooze is a bordered button and the switch is not: its label sits one border width in.
    const [a, b] = [await labelStart(snooze), await labelStart(toggle)];
    expect(Math.abs(a - b), `${label}: Snooze's and the switch's labels start together (${a}, ${b})`).toBeLessThanOrEqual(1.5);
    const [untilStart] = await lineStarts(until);
    const [noteStart] = await lineStarts(panel.locator('.inbox-visibility > .inbox-menu-note'));
    expect(Math.abs(untilStart - noteStart), `${label}: the Until note starts with the switch's note (${untilStart}, ${noteStart})`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(untilStart - b), `${label}: the Until note starts in the switch's label column (${untilStart}, ${b})`).toBeLessThanOrEqual(0.5);
  }
});

test('a board header leads its access and archive facts with their marks', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  const cases = [
    ['general', 'icon-public', 'Public'],
    [contract.private.slug, 'icon-lock', 'Private'],
    [contract.hidden.slug, 'icon-hidden', 'Hidden'],
    [contract.archived.slug, 'icon-public', 'Public'],
  ] as const;
  for (const [slug, icon, word] of cases) {
    const response = await page.goto(`/c/${slug}`);
    expect(response?.status(), slug).toBe(200);
    const access = page.locator('.board-identity-facts [data-board-fact="visibility"] dd');
    if (isPhone(info) && slug === 'general') {
      // A phone prints what is out of the ordinary; that a board is public it says under Board details (ADR 0077).
      await expect(access).toBeHidden();
      await page.locator('.board-details > summary').click();
      await expect(page.locator('.board-details-access')).toContainText('Public board');
      await noSidewaysScroll(page, `${slug} at ${px} px`);
      continue;
    }
    const lead = await leadOf(access);
    expect([lead.labelMark, lead.icon, lead.width, lead.hidden, lead.text], `${slug} at ${px} px`).toEqual([true, icon, 16, 'true', word]);
    const archive = page.locator('.board-identity-facts [data-board-fact="archive"] dd');
    if (slug === contract.archived.slug) {
      const archived = await leadOf(archive);
      expect([archived.labelMark, archived.icon, archived.text], 'Old records').toEqual([true, 'icon-archived', 'Archived']);
    } else {
      await expect(archive).toHaveCount(0);
    }
    await noSidewaysScroll(page, `${slug} at ${px} px`);
  }
});

test('an archived board keeps its facts on one line and Follow board beside its name on a phone', async ({ page }, info) => {
  // Release 3 follow-up (D1): the two facts pushed Follow board to a row beside Board details, and opening
  // Board details moved its summary down. Follow board now stands beside the board's name, the facts take
  // the line under it, and Board details opens over the page (ADR 0077).
  test.skip(!isPhone(info), 'A wide board keeps its facts, Follow board and Board details in one column.');
  await ready(page);
  const middle = (b: Box) => b.y + b.height / 2;
  for (const icons of ['standard', 'large'] as const) {
    await setAppearance(page, 'icon_size', icons);
    await expect(page.locator('html')).toHaveAttribute('data-icon-size', icons);
    for (const w of [390, 320]) {
      const label = `${w} px, ${icons} icons`;
      await page.setViewportSize({ width: w, height: 844 });
      await page.goto(`/c/${contract.archived.slug}`);
      const name = await box(page.locator('.board-identity h1'));
      const follow = await box(page.locator('[data-follow-board]'));
      expect(Math.abs(middle(follow) - middle(name)), `${label}: Follow board stands beside the name`).toBeLessThanOrEqual(1);
      expect(follow.x, `${label}: and after it`).toBeGreaterThanOrEqual(name.x + name.width - 0.5);
      const facts = page.locator('.board-identity-facts > div');
      await expect(facts, `${label}: the archived board states two facts`).toHaveCount(2);
      const [access, archive] = [await box(facts.nth(0)), await box(facts.nth(1))];
      expect(Math.abs(access.y - archive.y), `${label}: the facts share a line`).toBeLessThanOrEqual(0.5);
      expect(access.y, `${label}: under the name`).toBeGreaterThanOrEqual(name.y + name.height - 0.5);
      const parts = () => page.locator('.board-identity h1, [data-follow-board], .board-identity-facts, .board-topics').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + window.scrollY)));
      const closed = await parts();
      await page.locator('.board-details > summary').click();
      await expect(page.locator('.board-details'), `${label}: Board details opens`).toHaveJSProperty('open', true);
      expect(await parts(), `${label}: opening Board details moves nothing`).toEqual(closed);
      await noSidewaysScroll(page, `${label}, Board details open`);
    }
  }
  await setAppearance(page, 'icon_size', 'standard');
});

test('the participants and Board details summaries end with the chevron and turn it when open', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  if (isPhone(info)) {
    // A wide screen opens the roster by script and hides its summary; the phone keeps it.
    await page.goto(contract.tally.path);
    await expectDisclosureTurns(page.locator('.thread-participants-rule > summary'), `participants at ${px} px`);
    await expect(page.locator('.thread-participants')).toBeVisible();
    // A phone's Board details are behind a mark of their own, without a chevron (ADR 0077).
    await page.goto('/c/general');
    const summary = page.locator('.board-details > summary');
    const mark = await leadOf(summary);
    expect([mark.tag, mark.icon, mark.width, mark.hidden], `Board details at ${px} px`).toEqual(['svg', 'icon-info', 20, 'true']);
    await expect(summary).toHaveAccessibleName('Board details');
    await expect(summary.locator('.disclosure-chevron')).toBeHidden();
    await summary.click();
    await expect(page.locator('.board-details [data-board-fact="posts"]')).toBeVisible();
    await noSidewaysScroll(page, `Board details open at ${px} px`);
    return;
  }
  await page.goto('/c/general');
  await expectDisclosureTurns(page.locator('.board-details > summary'), `Board details at ${px} px`);
  await expect(page.locator('.board-details [data-board-fact="posts"]')).toBeVisible();
  await noSidewaysScroll(page, `Board details open at ${px} px`);
});

test('without JavaScript the wide participants summary shows, opens to the roster and turns its chevron', async ({ browser }, info) => {
  test.skip(isPhone(info), 'The wide topic page is the one whose script opens the roster.');
  const context = await contextFor(browser, info, false);
  const page = await context.newPage();
  await signIn(page);
  await page.goto(contract.tally.path);
  const summary = page.locator('.thread-participants-rule > summary');
  await expect(summary).toBeVisible();
  await expect(page.locator('.thread-participants')).toBeHidden();
  await expectDisclosureTurns(summary, 'participants without JavaScript');
  await expect(page.locator('.thread-participants')).toBeVisible();
  await page.locator('.thread-study-head').screenshot({ path: shot('1440-participants-open-no-js') });
  await page.goto('/c/general');
  await expectDisclosureTurns(page.locator('.board-details > summary'), 'Board details without JavaScript');
  await context.close();
});

/** A Status history summary: how it is drawn, whether the set's chevron ends it, and the chevron's turn. */
async function statusHistoryOf(summary: Locator) {
  return summary.evaluate((el) => {
    const last = el.lastElementChild;
    const style = getComputedStyle(el);
    return {
      display: style.display,
      listStyle: style.listStyleType,
      height: el.getBoundingClientRect().height,
      chevron: !!last && last.localName === 'svg' && last.classList.contains('topic-tools-chevron') && last.classList.contains('icon-chevron-right'),
      transform: last ? getComputedStyle(last).transform : '',
      open: (el.parentElement as HTMLDetailsElement).open,
    };
  });
}

const RELEASE_4 = process.env.RB_EVIDENCE_DIR
  ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR)
  : path.resolve(repoRoot, 'docs/evidence/icons-in-place-of-text-release-4');

test('a guest\'s status history draws the chevron alone and turns it when open', async ({ browser }, info) => {
  // Release 4 (ADR 0072): wide screens drew the browser's triangle before the
  // words while the set's chevron followed them.
  const px = isPhone(info) ? 390 : 1440;
  const context = await contextFor(browser, info, true);
  const page = await context.newPage();
  await page.goto(contract.tally.path);
  const summary = page.locator('.thread-head > .thread-disclosure-wrap > .thread-status-history > summary');
  const closed = await statusHistoryOf(summary);
  expect(closed.open, `${px} px: Status history starts closed`).toBe(false);
  expect(closed.display, `${px} px: Status history draws no triangle`).not.toBe('list-item');
  expect(closed.listStyle, `${px} px: Status history draws no triangle`).toBe('none');
  expect(closed.chevron, `${px} px: Status history ends with the set's chevron`).toBe(true);
  expect(closed.transform, `${px} px: the chevron points along the line when closed`).toBe('none');
  if (isPhone(info)) expect(closed.height, '390 px: Status history keeps a 44 px target').toBeGreaterThanOrEqual(43.5);
  fs.mkdirSync(RELEASE_4, { recursive: true });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator('.thread-study-head').screenshot({ path: path.join(RELEASE_4, `${px}-guest-status-history-closed-${scheme}.png`) });
  }
  const stops = await page.locator('a[href]:visible, button:visible, input:visible, select:visible, textarea:visible, summary:visible, [tabindex]:visible').count();
  for (let step = 0; step <= stops + 6; step++) {
    await page.keyboard.press('Tab');
    if (await summary.evaluate(el => el === document.activeElement)) break;
  }
  await expect(summary).toBeFocused();
  await page.keyboard.press('Enter');
  const open = await statusHistoryOf(summary);
  expect(open.open, `${px} px: Status history opens`).toBe(true);
  expect(open.transform, `${px} px: the chevron turns down when open`).toBe(ROTATED);
  await expect(page.locator('.thread-head .thread-status-history-list')).toBeVisible();
  if (isPhone(info)) {
    const participantLine = await page.locator('.thread-head .thread-byline').boundingBox();
    const target = await summary.boundingBox();
    expect(target!.y, 'the opened target clears the byline').toBeGreaterThanOrEqual(participantLine!.y + participantLine!.height - 1);
    expect(await summary.evaluate(el => parseFloat(getComputedStyle(el).outlineOffset))).toBeLessThanOrEqual(-3);
    expect(await summary.evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart))).toBeGreaterThanOrEqual(6);
  }
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator('.thread-study-head').screenshot({ path: path.join(RELEASE_4, `${px}-guest-status-history-open-${scheme}.png`) });
  }
  await noSidewaysScroll(page, `a guest's Status history open at ${px} px`);
  await context.close();
});

test('Topic tools\' Status history keeps its chevron at the row\'s end', async ({ page }, info) => {
  test.skip(isPhone(info), 'Measured once; the drawer draws the same row.');
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(contract.tally.path);
  const drawer = await openTopicTools(page);
  await drawer.locator('[data-topic-tools-section="standing"] > summary').click();
  const summary = drawer.locator('.topic-tools-section-body .thread-status-history > summary');
  await expect(summary).toBeVisible();
  const end = await summary.evaluate((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const chevron = el.lastElementChild!.getBoundingClientRect();
    return { chevronRight: chevron.right, contentRight: rect.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) };
  });
  expect(Math.abs(end.contentRight - end.chevronRight), `Topic tools' chevron ends its row (${end.chevronRight}, ${end.contentRight})`).toBeLessThanOrEqual(1.5);
});

test('under Larger icons the marks beside words grow to 20 px; pill and count marks keep their sizes', async ({ page }, info) => {
  test.skip(isPhone(info), 'Measured once; the phone draws the same marks.');
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await setAppearance(page, 'icon_size', 'large');
  await expect(page.locator('html')).toHaveAttribute('data-icon-size', 'large');

  await page.goto('/c/general');
  const access = page.locator('.board-identity-facts [data-board-fact="visibility"] dd');
  expect((await leadOf(access)).width, 'the access mark').toBe(20);
  const fact = await access.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.lastChild!);
    return { textRight: range.getBoundingClientRect().right, right: el.getBoundingClientRect().right };
  });
  expect(Math.abs(fact.right - fact.textRight), 'the access fact keeps the end').toBeLessThanOrEqual(1);
  expect((await box(page.locator('.board-details > summary .disclosure-chevron'))).width, 'the chevron follows the icon size').toBe(20);

  await page.goto(contract.tally.path);
  const pills = await pillsOf(page);
  expect(Math.abs(pills[0].width - pills[0].font), 'the Open pill\'s mark stays 1em').toBeLessThanOrEqual(0.5);
  expect((await leadOf(page.locator('.thread-byline > .row-count'))).width, 'the byline\'s count mark stays 16 px').toBe(16);
  // The head's Watch control draws its bell at the icon size; its panel's rows lead with theirs.
  expect((await leadOf(watchControl(page))).width, 'the Watch control\'s bell').toBe(20);
  const panel = await openWatch(page);
  for (const [name, locator] of [
    ['Snooze', panel.locator('.snooze-choice')],
    ['the switch', panel.locator('.inbox-visibility-toggle')],
  ] as const) {
    const lead = await leadOf(locator);
    expect([lead.labelMark, lead.width], name).toEqual([true, 20]);
  }
  const [a, b] = [await labelStart(panel.locator('.snooze-choice')), await labelStart(panel.locator('.inbox-visibility-toggle'))];
  expect(Math.abs(a - b), `under Larger icons Snooze's and the switch's labels start together (${a}, ${b})`).toBeLessThanOrEqual(1.5);
  await page.keyboard.press('Escape');
  const drawer = await openTopicTools(page);
  const status = await leadOf(drawer.locator('[data-topic-tools-section="standing"] .topic-tools-value').first());
  expect([status.labelMark, status.width], 'Status').toEqual([true, 20]);
  await page.screenshot({ path: shot('1440-topic-tools-large-icons') });
  await setAppearance(page, 'icon_size', 'standard');
});

test('evidence: the topic and board headers and Topic tools in both registers', async ({ page }, info) => {
  await ready(page);
  const px = await width(page, info);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // The images keep the names release 3's evidence cites: the topics' ids on a fresh database.
    for (const [name, url] of [
      ['topic-30', `/t/${contract.topics.decision}`],
      ['topic-37', `/t/${contract.topics.conduct}`],
      ['topic-40', `/t/${contract.topics.retention}`],
      ['tally', contract.tally.path],
    ] as const) {
      await page.goto(url);
      await page.mouse.move(0, 0);
      await page.locator('.thread-study-head').screenshot({ path: shot(`${px}-${name}-header-${scheme}`) });
    }
    await page.goto(contract.tally.path);
    await openTopicTools(page);
    await page.screenshot({ path: shot(`${px}-topic-tools-${scheme}`) });
    for (const [name, slug] of [['general', 'general'], ['private', contract.private.slug], ['archived', contract.archived.slug]] as const) {
      await page.goto(`/c/${slug}`);
      await page.mouse.move(0, 0);
      // On a phone the page lays out the parts of the head itself, so the head has no box of its own.
      await page.locator(isPhone(info) ? '.board-view' : 'header.board-identity').screenshot({ path: shot(`${px}-board-${name}-header-${scheme}`) });
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
});

test('the Watch control carries its bell on its word\'s line inside the facts row, and alone on a phone', async ({ page }, info) => {
  await ready(page);
  const control = watchControl(page);
  if (isPhone(info)) {
    // A phone draws the bell alone in its target; the watch and its frequency stay in the control's name.
    for (const [url, name, icon] of [[contract.tally.path, 'Watching every reply', 'icon-bell'], [`/t/${contract.topics.decision}`, 'Not watching', 'icon-bell-off']] as const) {
      await page.goto(url);
      await expect(control).toHaveAccessibleName(name);
      const [target, mark] = [await box(control), await box(control.locator(':scope > svg').first())];
      expect((await leadOf(control)).icon, name).toBe(icon);
      expect([target.width, target.height], `${name}: a 44 px target`).toEqual([44, 44]);
      expect(Math.abs(target.x + target.width / 2 - mark.x - mark.width / 2), `${name}: the bell is in its middle`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(target.y + target.height / 2 - mark.y - mark.height / 2), `${name}: the bell is in its middle`).toBeLessThanOrEqual(0.5);
    }
    return;
  }
  // Wide, narrow and under 200% and 400% text (32 and 64 px roots, as text-only zoom gives).
  // At 400% in the narrowest wide layouts the control is wider than its row and wraps its parts.
  // Up to 860 px the page is a phone's (ADR 0077).
  for (const [w, root] of [[1440, ''], [900, ''], [1440, '32px'], [900, '32px'], [861, '64px'], [900, '64px']] as const) {
    const percent = root ? (parseFloat(root) / 16) * 100 : 100;
    const label = `${w} px${root ? `, ${percent}% text` : ''}`;
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(contract.tally.path);
    if (root) await page.evaluate((r) => { document.documentElement.style.fontSize = r; }, root);
    await expect(control, label).toBeVisible();
    await expect(control.locator('.thread-watch-state'), label).toHaveText('Watching');
    await expect(control.locator('.thread-watch-detail'), label).toHaveText('every reply');
    const m = await besideItsWord(control);
    expect(m.icon, label).toBe('icon-bell');
    expect(m.wordLines, `${label}: the watch word stays whole`).toBe(1);
    expect(m.markRight, `${label}: the bell stands before its word`).toBeLessThanOrEqual(m.wordLeft + 0.5);
    expect(m.markMiddle, `${label}: the bell sits on its word's line`).toBeGreaterThanOrEqual(m.wordTop);
    expect(m.markMiddle, `${label}: the bell sits on its word's line`).toBeLessThanOrEqual(m.wordBottom);
    expect(await wordsAcrossLines(control), `${label}: no word of the control breaks`).toEqual([]);
    // Star, Watch and Topic tools each stay inside the facts row, on however many lines.
    const facts = await box(page.locator('.thread-facts'));
    for (const [name, item] of [['Star', page.locator('.thread-facts-actions .star-btn')], ['Watch', control], ['Topic tools', page.locator('.topic-tools-open:visible')]] as const) {
      await expect(item, `${label}: ${name}`).toHaveCount(1);
      const b = await box(item);
      expect(b.x, `${label}: ${name} starts inside the facts row`).toBeGreaterThanOrEqual(facts.x - 0.5);
      expect(b.x + b.width, `${label}: ${name} ends inside the facts row`).toBeLessThanOrEqual(facts.x + facts.width + 0.5);
    }
    if (root) await control.screenshot({ path: shot(`${w}-watch-control-${percent}-percent-text`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/t/${contract.topics.decision}`);
  await expect(control.locator('.thread-watch-state')).toHaveText('Not watching');
  await expect(control.locator('.thread-watch-detail')).toHaveCount(0);
  expect((await besideItsWord(control)).icon, 'a topic the reader does not watch').toBe('icon-bell-off');
});

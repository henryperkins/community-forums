import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import { chooseInsert, openPostingIdentity } from './composer-discussion-helpers';
import {
  crushedLines, drawn, drawnWords, enlarge, fixture, holdScripts, inOrder, level, middle, outOfReach, printedOver, quietPresence, readingMeasure, rowsOf, sideways, signInAs, smallestText, splitWords, style, wordsOf,
  type Fixture, type Part,
} from './phone-layout-helpers';
import { setFeature, setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * The pages a member writes on, on a computer (ADR 0078): New topic, a reply
 * opened with Expand and a correction opened with Expand.
 *
 * All three are one 780px column under the header: a 56px line with the way
 * back, the page's name and what it does; where the words go and who writes
 * them; the tools; and the words, which take what is left and scroll by
 * themselves. New topic has a line more for the title and one for the tags.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

/** The header is 56px high, and so is the page's first line. */
const HEADER = 56;
const LINE = HEADER + 28;
/** A line of the form, with the rule under it. */
const FIELD = 48;
/** What a line says starts after its label. */
const LABEL = 56;
const COLUMN = 780;
/** From here a full-screen reply has room for what it answers beside its column. */
const BESIDE = 1152;
const BLUE = 'rgb(29, 78, 216)';
const NONE = 'rgba(0, 0, 0, 0)';

let at: Fixture;

type Writer = {
  holder: string; form: string; name: string; back: string; line: string; where: string; who: string; last: string;
  says: { name: string; back: RegExp; actions: string[]; where: RegExp };
  open: (page: Page) => Promise<void>;
};

const TOPIC: Writer = {
  holder: '.compose-surface', form: '#compose-topic-form', name: '.writing-page-heading h1', back: '.compose-back-link', line: '.writing-context-line',
  where: '.compose-board-select-wrap', who: '.writing-identity > summary', last: '.composer-tags',
  says: { name: 'New topic', back: /^Back to forums$/, actions: ['Preview', 'Create topic'], where: /^$/ },
  open: async (page) => {
    await page.goto('/compose?board=phone-rows');
    await ready(page, TOPIC);
  },
};
const REPLY: Writer = {
  holder: '.reply-composer-stage', form: '#reply', name: '.reply-expand-heading', back: '.reply-expand-bar', line: '.writing-context-line',
  where: '.writing-reference > summary', who: '.writing-identity', last: '.writing-context-line',
  says: { name: 'Write a reply', back: /^Back to topic$/, actions: ['Preview', 'Reply'], where: /^In ?Field notes ?Boots or shoes for wet ground$/ },
  open: async (page) => {
    await page.goto(at.mine);
    await expect(editor(page, REPLY)).toBeVisible();
    await page.locator('#reply .composer-box').click();
    await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
    await page.locator(REPLY.back).click();
    await ready(page, REPLY);
  },
};
const EDIT: Writer = {
  holder: '.post-edit[open]', form: '.post-edit[open] .writing-form', name: '.post-edit-title', back: '.writing-edit-view > summary', line: '.writing-edit-line',
  where: '.writing-edit-topic', who: '.writing-edit-author', last: '.writing-edit-line',
  says: { name: 'Edit your post', back: /^Back to topic$/, actions: ['Preview', 'Cancel', 'Save changes'], where: /^In ?Field notes ?Boots or shoes for wet ground$/ },
  open: async (page) => {
    await page.goto(at.mine);
    await expect(page.locator('.post-op .post-edit .ProseMirror')).toBeAttached();
    await page.locator('.post-op .post-body').hover();
    await page.locator('.post-op .post-toolbar-quick').getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator(`${EDIT.holder} ${EDIT.back}`).click();
    await ready(page, EDIT);
  },
};
const PAGES: Array<[string, Writer]> = [['New topic', TOPIC], ['a full-screen reply', REPLY], ['a full-screen correction', EDIT]];

const editor = (page: Page, writer: Writer): Locator => page.locator(`${writer.form} .ProseMirror`);
async function ready(page: Page, writer: Writer) {
  await expect(page.locator(writer.form)).toHaveAttribute('data-writing-layout', 'page');
  await expect(editor(page, writer)).toBeVisible();
}

const parts = async (page: Page, writer: Writer) => (await rowsOf(page, writer.holder, {
  back: writer.back, mark: `${writer.back} .icon`, name: writer.name, actions: '.writing-header-submit', preview: '.composer-preview-toggle', cancel: '.composer-cancel', send: '.composer-send',
  line: writer.line, into: `${writer.line} .writing-in`, where: writer.where, who: writer.who, last: writer.last,
  tools: '.composer-format-slot', bold: '[data-composer-action="bold"] .icon', format: '.composer-tool-toggle', source: '.wysiwyg-source-toggle',
  words: '.composer-input-wrap', editor: '.ProseMirror', foot: '[data-writing-status]', cue: '.composer-send-cue',
}))[0]! as Record<'back' | 'mark' | 'name' | 'actions' | 'preview' | 'cancel' | 'send' | 'line' | 'into' | 'where' | 'who' | 'last' | 'tools' | 'bold' | 'format' | 'source' | 'words' | 'editor' | 'foot' | 'cue', Part>;

/** The column: 780px in the middle of what the page has, or that less its margins. A reply leaves room at its end for what it answers. */
const column = async (page: Page, writer: Writer, width: number) => {
  const { main, holder } = await drawn(page, { main: '.main', holder: writer.holder });
  const room = writer === TOPIC ? main! : holder!, gutter = width < 1024 ? 24 : 32, wide = Math.min(COLUMN, room.width - 2 * gutter);
  const all = writer === REPLY && width >= BESIDE ? wide + 32 + 300 : wide, left = room.left + Math.max(gutter, (room.width - all) / 2);
  return { left, right: left + wide, wide };
};
/** How far the page, or what is laid over it, scrolls. */
const scrolls = (page: Page, writer: Writer) => page.locator(writer.holder).evaluate((el) => (getComputedStyle(el).position === 'fixed' ? el.scrollHeight - el.clientHeight : document.documentElement.scrollHeight - window.innerHeight));

/** No draft of an earlier check is left in the account or on the device. */
async function forget(page: Page) {
  await page.goto('/drafts');
  const token = await page.locator('[name=_token]').first().inputValue();
  for (const key of ['~2Fthreads', `~2Ft~2F${at.mine.match(/\d+/)![0]}~2Freply`]) {
    expect((await page.request.post(`/api/drafts/${key}/discard`, { form: { _token: token } })).ok()).toBe(true);
  }
  await page.evaluate(() => { Object.keys(localStorage).filter((key) => key.startsWith('rb-')).forEach((key) => localStorage.removeItem(key)); });
}

/** Another browser saves while the writer is open, without populating its device storage. */
async function saveAccountTopic(page: Page, slug = 'phone-rows') {
  const board = slug === 'deleted' ? '999999999'
    : await page.locator(`[data-compose-board-select] option[data-board-slug="${slug}"]`).getAttribute('value');
  expect(board).toMatch(/^[1-9]\d*$/);
  const title = 'Which socks?';
  const saved = await page.request.post('/api/drafts/~2Fthreads', { form: {
    _token: await page.locator('[name=_token]').first().inputValue(),
    draft_id: '0', revision: '0', title, body: 'Wool, always.',
    metadata: JSON.stringify({ state: { version: 1, fields: { board_id: board, title, tag_ids: [] } } }),
  } });
  expect(saved.ok()).toBe(true);
}

/** New topic from the header of the page that is open. */
async function pressNew(page: Page) {
  await page.locator('.forum-bar [data-create-trigger]').click();
  await page.locator('.forum-bar .create-menu-panel').getByRole('link', { name: 'New topic', exact: true }).click();
}

/** Lines of text, with the key that starts a new one. */
async function write(page: Page, writer: Writer, lines: number) {
  await editor(page, writer).click();
  await page.keyboard.press('Control+End');
  for (let i = 1; i <= lines; i++) {
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.insertText(`Line ${i} of what I packed.`);
  }
}

// A collapsed range can have no rectangle in WebKit and Firefox. Measure
// the last printed character before the actual selection instead.
const lastLineVisible = (page: Page, writer: Writer) => editor(page, writer).evaluate((el) => {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !el.contains(selection.focusNode)) { return false; }
  const typed = selection.getRangeAt(0).cloneRange();
  typed.setStart(el, 0);
  const last = Array.from(typed.getClientRects()).filter((box) => box.width && box.height).pop();
  const room = el.getBoundingClientRect();
  return typed.toString().endsWith('Line 40 of what I packed.') && !!last && last.top >= room.top && last.bottom <= room.bottom;
});

test.beforeAll(({}, info) => { if (info.project.name === 'desktop') { at = fixture('setup', ['writing']); setWysiwygComposer(true); } });
test.afterAll(({}, info) => { if (info.project.name === 'desktop') { fixture('cleanup'); setWysiwygComposer(false); } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a computer\'s layout');
  await quietPresence(page);
  await signInAs(page, 'perry@retro.test');
  await forget(page);
});

test.describe('a page to write on', () => {
  for (const [title, writer] of PAGES) {
    test(`${title}: its name and what it does, where and who, the tools and the words, down one column`, async ({ page }) => {
      for (const width of [1920, 1280, 1024, 861]) {
        await page.setViewportSize({ width, height: 800 });
        await writer.open(page);
        const where = `${width}px`, on = await parts(page, writer), side = await column(page, writer, width);

        // One line says what the page is and does.
        for (const name of ['back', 'name', 'preview', 'send'] as const) { level(on[name], LINE, `${where}: ${name} on the first line`, 1); }
        expect([on.name.text, on.name.size, on.name.weight], where).toEqual([writer.says.name, 22, 700]);
        expect(on.name.left, `${where}: the name starts after the mark`).toBeCloseTo(side.left + 20, 0);
        expect(Math.abs(middle(on.mark) - middle(on.name)), where).toBeLessThanOrEqual(1);
        expect(on.back.height, `${where}: a whole target to go back`).toBeGreaterThanOrEqual(44);
        expect(on.back.right, `${where}: which ends where the name starts`).toBeLessThanOrEqual(on.name.left + .5);
        expect(await drawnWords(page.locator(`${writer.holder} ${writer.back}`)), `${where}: only the mark is drawn`).toBe('');
        await expect(page.locator(`${writer.holder} ${writer.back}`)).toHaveAccessibleName(writer.says.back);
        const actions = [on.preview, on.cancel, on.send].filter(Boolean);
        expect(actions.map(({ text }) => text), where).toEqual(writer.says.actions);
        inOrder(actions, where);
        expect(on.send.right, `${where}: what sends it ends the line`).toBeCloseTo(side.right, 0);
        for (const part of actions) { expect(part.height, `${where}: ${part.text}: target`).toBeGreaterThanOrEqual(44); }
        expect(await page.locator(`${writer.form} .composer-send`).evaluate((el) => parseFloat(getComputedStyle(el, '::before').height)), `${where}: drawn 36px high`).toBe(36);

        // Then where the words go and who is writing.
        expect([on.line.left, on.line.right], `${where}: a line as wide as the column`).toEqual([side.left, side.right]);
        expect([on.line.top, on.line.height], `${where}: right under the name`).toEqual([HEADER + 56, FIELD]);
        level(on.into, on.line, `${where}: In`);
        expect(on.into.left, where).toBeCloseTo(side.left, 0);
        const says = writer === TOPIC ? on.where : await wordsOf(page.locator(`${writer.holder} ${writer === REPLY ? '.writing-reference-board' : '.writing-edit-board'}`));
        expect(says.left, `${where}: what it says starts after the label`).toBeCloseTo(side.left + LABEL, 0);
        expect(on.where.text.replace(/\s+/g, ' '), where).toMatch(writer.says.where);
        level(on.who, on.line, `${where}: who`);
        expect(on.who.right, `${where}: who writes ends the line`).toBeCloseTo(side.right, 0);
        expect(on.who.text, `${where}: by picture and name alone`).toMatch(/^PE ?Perry$/);

        // The tools stand over the words, with the way to their source at the end.
        expect([on.tools.top, on.tools.height], `${where}: the tools`).toEqual([on.last.bottom, 44]);
        for (const name of ['bold', 'format', 'source'] as const) { level(on[name], on.tools, `${where}: ${name}`, 1); }
        inOrder([on.bold, on.format, on.source], where);
        expect(on.bold.left, `${where}: the first mark starts the line`).toBeCloseTo(side.left, 0);
        expect((await wordsOf(page.locator(`${writer.form} .wysiwyg-source-toggle`))).right, `${where}: Source ends the line`).toBeCloseTo(side.right, 0);

        // The words have no box, start where the column does and take what is left.
        expect([on.words.left, on.words.right, on.words.top], `${where}: the words`).toEqual([side.left, side.right, on.tools.bottom]);
        const plain = await page.locator(`${writer.form} .composer-box`).evaluate((el) => { const box = getComputedStyle(el); return [box.borderTopWidth, box.borderInlineStartWidth, box.backgroundColor]; });
        expect(plain, `${where}: no box`).toEqual(['0px', '0px', NONE]);
        expect(on.editor.size, `${where}: as large as a post's words`).toBe(17);
        expect(await editor(page, writer).evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el.firstElementChild!); return el.firstElementChild!.getBoundingClientRect().left; }), where).toBeCloseTo(side.left, 0);
        expect(on.foot.bottom, `${where}: the foot ends the page`).toBeCloseTo(800, 0);
        expect(on.foot.top, where).toBeCloseTo(on.words.bottom, 0);
        expect(on.words.height, `${where}: most of the page`).toBeGreaterThan(380);
        expect(await scrolls(page, writer), `${where}: nothing to scroll`).toBeLessThanOrEqual(0);

        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        expect(await smallestText(page, writer.holder), where).toBeGreaterThanOrEqual(14);
        expect(await splitWords(page, writer.holder), where).toEqual([]);
        expect(await printedOver(page, writer.holder), where).toEqual([]);
      }
    });

    test(`${title}: a long text scrolls by itself, and nothing around it moves`, async ({ page }) => {
      await writer.open(page);
      const before = await parts(page, writer);
      await write(page, writer, 40);
      const after = await parts(page, writer);
      for (const name of ['name', 'send', 'line', 'tools', 'words', 'foot'] as const) { expect([after[name].top, after[name].bottom], name).toEqual([before[name].top, before[name].bottom]); }
      expect(await editor(page, writer).evaluate((el) => el.scrollHeight - el.clientHeight), 'the words scroll').toBeGreaterThan(300);
      expect(await scrolls(page, writer)).toBeLessThanOrEqual(0);
      await expect.poll(() => lastLineVisible(page, writer), 'the last line is in sight').toBe(true);
    });

    test(`${title}: Preview stands under the words, which stay in use`, async ({ page }) => {
      await writer.open(page);
      const before = await parts(page, writer), toggle = page.locator(`${writer.form} .composer-preview-toggle`), pane = `${writer.form} [data-composer-after-box]`;
      await editor(page, writer).click();
      await page.keyboard.press('Control+End');
      await page.keyboard.insertText(' Wool, always.');
      await toggle.click();
      await expect(toggle, 'the words are still there, so it only puts the preview away').toHaveText('Hide preview');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator(`${writer.form} .composer-preview`)).toContainText('Wool, always.');
      let on = await parts(page, writer), shown = (await drawn(page, { shown: pane })).shown!;
      const lines = await page.locator(writer.form).evaluate((form) => ['.ProseMirror > p', '.composer-preview > p'].map((said) => form.querySelector(said)!.getBoundingClientRect().width));
      const measure = await readingMeasure(page.locator(`${writer.form} .composer-preview`));
      expect(lines, 'both break their lines where the post will').toEqual([expect.closeTo(measure, 0), expect.closeTo(measure, 0)]);
      expect([shown.left, shown.right], 'as wide as the column').toEqual([on.words.left, on.words.right]);
      expect(shown.top).toBeCloseTo(on.words.bottom, 0);
      expect(shown.bottom).toBeCloseTo(on.foot.top, 0);
      expect(Math.abs(shown.height - on.words.height), 'each has half').toBeLessThanOrEqual(2);
      expect(await page.locator(pane).evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"Preview"');
      expect([on.send.top, on.foot.top], 'and nothing else moves').toEqual([before.send.top, before.foot.top]);
      expect(await scrolls(page, writer)).toBeLessThanOrEqual(0);

      await editor(page, writer).click();
      await page.keyboard.press('Control+End');
      await page.keyboard.insertText(' Cotton, never.');
      await expect(page.locator(`${writer.form} .composer-preview`), 'it follows what is written').toContainText('Cotton, never.');
      await toggle.click();
      await expect(toggle).toHaveText('Preview');
      on = await parts(page, writer);
      expect([on.words.top, on.words.bottom]).toEqual([before.words.top, before.words.bottom]);
      await expect(editor(page, writer)).toBeFocused();
    });

    test(`${title}: the tools' menus open over the words, all of them in reach`, async ({ page }) => {
      for (const height of [800, 520]) {
        await page.setViewportSize({ width: 1280, height });
        await writer.open(page);
        for (const name of ['Format', 'Insert']) {
          const button = page.locator(writer.form).getByRole('button', { name, exact: true });
          await button.click();
          const menu = page.locator(writer.form).getByRole('group', { name, exact: true });
          await expect(menu).toBeVisible();
          const box = (await menu.boundingBox())!, mark = (await button.boundingBox())!;
          expect(box.y, `${name} at ${height}px: under its button`).toBeGreaterThanOrEqual(mark.y + mark.height - 6);
          expect(box.y + box.height, `${name} at ${height}px`).toBeLessThanOrEqual(height);
          expect(await outOfReach(menu), `${name} at ${height}px`).toEqual([]);
          await page.keyboard.press('Escape');
          await expect(menu).toBeHidden();
        }
      }
    });

    test(`${title}: keeps its words whole, and what it does in reach, at twice the text size`, async ({ page }) => {
      for (const [width, height] of [[1280, 800], [861, 800]] as const) {
        await page.setViewportSize({ width, height });
        await writer.open(page);
        await enlarge(page);
        const where = `${width}px`;
        await expect.poll(() => sideways(page), { message: where }).toBeLessThanOrEqual(0);
        expect(await crushedLines(page, writer.holder), where).toEqual([]);
        expect(await printedOver(page, writer.holder), where).toEqual([]);
        expect(await splitWords(page, writer.holder), where).toEqual([]);
        const on = await parts(page, writer);
        for (const part of [on.back, on.name, on.preview, on.cancel, on.send].filter(Boolean)) { expect(part.right, `${where}: ${part.text}`).toBeLessThanOrEqual(width); }
        expect(on.words.height, `${where}: the words keep a readable height`).toBeGreaterThanOrEqual(128);
      }
    });

    test(`${title}: scrolls as one page in a low window`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 300 });
      await writer.open(page);
      const on = await parts(page, writer);
      expect(on.words.height).toBeGreaterThanOrEqual(128);
      expect(await scrolls(page, writer)).toBeGreaterThan(0);
      await page.locator(`${writer.form} [data-writing-status]`).scrollIntoViewIfNeeded();
      const foot = (await parts(page, writer)).foot;
      expect(foot.bottom, 'its last line can be reached').toBeLessThanOrEqual(301);
    });
  }

  test('say below the words what was saved, how to send them and how long they are', async ({ page }) => {
    await TOPIC.open(page);
    const read = async () => (await rowsOf(page, `${TOPIC.form} [data-writing-status]`, { foot: '', saved: '[data-composer-draft-slot]', discard: '.composer-discard-slot button', cue: '.composer-send-cue', count: '.composer-meta-count' }))[0]! as Record<'foot' | 'saved' | 'discard' | 'cue' | 'count', Part | null>;
    let on = await read();
    const side = await column(page, TOPIC, 1280);
    expect(on.cue!.text).toMatch(/^Enter sends/);
    expect(on.cue!.right, 'how to send them, at the end').toBeCloseTo(side.right, 0);
    const height = on.foot!.height;
    await write(page, TOPIC, 2);
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText('Saved to your account');
    on = await read();
    expect(on.saved!.left, 'what was saved, at the start').toBeCloseTo(side.left, 0);
    level(on.saved!, on.foot!, 'on one line');
    level(on.discard!, on.foot!, 'on one line');
    inOrder([on.saved!, on.discard!, on.cue!], 'the foot');
    expect(on.foot!.height, 'which was there before').toBeCloseTo(height, 0);
    await page.getByRole('button', { name: 'Discard draft' }).click();
    await expect(editor(page, TOPIC)).toHaveText('');
  });

  test('stand up without their color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await TOPIC.open(page);
    expect(await page.locator(`${TOPIC.form} .composer-send`).evaluate((el) => getComputedStyle(el, '::before').borderTopStyle), 'the button has an edge').toBe('solid');
    const pick = page.locator('.composer-tag-quickpick').first();
    expect(await pick.locator('.primary-tag-dot').evaluate((el) => getComputedStyle(el).borderTopStyle), 'a tag keeps its mark').toBe('solid');
    await editor(page, TOPIC).click();
    expect(await style(page.locator(`${TOPIC.form} .composer-input-wrap`), 'outline-style'), 'the words say that they are in use').toBe('solid');
  });

  test('leave the header in use, and close as they opened', async ({ page }) => {
    for (const writer of [REPLY, EDIT]) {
      await writer.open(page);
      // Pressed with the mouse: the locator's own click scrolls the page behind first, and a page that scrolls closes its menus.
      const { trigger } = await drawn(page, { trigger: '.forum-bar [data-create-menu] > summary' }), menu = page.locator('.forum-bar .create-menu-panel');
      await page.mouse.click(trigger!.left + trigger!.width / 2, middle(trigger!));
      await expect(menu).toBeVisible();
      expect(await outOfReach(menu), `${writer.says.name}: the header's menus open over it`).toEqual([]);
      await page.keyboard.press('Escape');
      await page.locator(`${writer.holder} ${writer.back}`).click();
      await expect(page.locator(writer.form)).toHaveAttribute('data-writing-layout', 'inline');
      await expect(page.locator(`${writer.form} .composer-actions-bar .composer-send`), 'what sends it is back in its place').toBeVisible();
      await expect(page.locator(`${writer.form} .composer-actions-bar .composer-preview-toggle`)).toBeVisible();
      if (writer === EDIT) {
        const { cancel, send } = await drawn(page, { cancel: `${EDIT.form} .composer-actions-bar .composer-cancel`, send: `${EDIT.form} .composer-actions-bar .composer-send` });
        expect(cancel!.right).toBeLessThanOrEqual(send!.left);
      }
    }
  });
});

test.describe('New topic', () => {
  test('the expanded toolbar keeps shortcuts in view at the start and end of the row', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await TOPIC.open(page);
    await enlarge(page);
    const form = page.locator(TOPIC.form);
    const tools = form.locator('.composer-toolbar-action:visible');
    const checkTip = async (key: string) => {
      const button = form.locator('[data-composer-action="' + key + '"]');
      await button.focus();
      await expect.poll(() => button.evaluate(el => getComputedStyle(el, '::after').opacity)).toBe('1');
      const edges = await button.evaluate(el => {
        const tip = getComputedStyle(el, '::after');
        const { left } = el.getBoundingClientRect();
        const width = parseFloat(tip.width) + (tip.boxSizing === 'border-box' ? 0 : parseFloat(tip.paddingLeft) + parseFloat(tip.paddingRight));
        const shift = tip.translate.split(' ')[0];
        const x = left + parseFloat(tip.left) + (parseFloat(shift) || 0) * (shift.endsWith('%') ? width / 100 : 1);
        return [x, innerWidth - x - width];
      });
      expect(Math.min(...edges), key + ' and its keyboard shortcut').toBeGreaterThanOrEqual(0);
    };
    await page.keyboard.press('Tab');
    await checkTip('bold');
    const toggle = form.getByRole('button', { name: 'Format', exact: true });
    const pin = form.getByRole('button', { name: 'Show formatting row' });
    await toggle.press('Enter');
    await pin.press('Enter');
    await expect(tools).toHaveCount(0);
    await toggle.press('Enter');
    await pin.press('Enter');
    await expect(tools).toHaveCount(12);
    await checkTip('link');
    const boxes = await tools.evaluateAll(els => els.map(el => { const { top, width } = el.getBoundingClientRect(); return { top, width }; }));
    expect(new Set(boxes.map(box => Math.round(box.top))).size).toBe(1);
    expect(Math.min(...boxes.map(box => box.width))).toBeGreaterThanOrEqual(44);
  });

  test('fits a populated title and all formatting choices at 861px and twice the text size', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await TOPIC.open(page);
    await enlarge(page);
    const title = page.locator('.compose-title-input');
    const form = page.locator(TOPIC.form), toggle = form.getByRole('button', { name: 'Format', exact: true });
    await title.fill('Which route should we take on Sunday?');
    await expect(title).toHaveCSS('font-weight', '700');
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('Meet at the bridge, just after nine.');
    await expect(form.locator('[data-writing-status]')).toContainText('Saved to your account');
    expect(await title.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    expect(await title.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(34);
    const name = (await page.locator(TOPIC.name).boundingBox())!, send = (await form.getByRole('button', { name: 'Create topic', exact: true }).boundingBox())!;
    expect(send.y).toBeLessThan(name.y + name.height);
    expect(send.x).toBeGreaterThan(name.x + name.width);
    expect((await editor(page, TOPIC).boundingBox())!.height).toBeGreaterThanOrEqual(220);
    await toggle.press('Enter');
    const menu = form.getByRole('group', { name: 'Format', exact: true });
    const tools = menu.getByRole('button');
    await expect(tools).toHaveCount(12);
    await expect.poll(() => menu.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    expect((await tools.last().boundingBox())!.y + (await tools.last().boundingBox())!.height).toBeLessThanOrEqual(800);

    // At a lower height there is more space over the toolbar. Signal the
    // remaining rows, then keep each focused tool visible as Tab scrolls it.
    await page.setViewportSize({ width: 861, height: 600 });
    await toggle.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 370));
    const cue = menu.locator('.composer-tool-scroll-cue');
    await expect.poll(() => menu.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    await expect(cue.locator('svg')).toBeVisible();
    await expect(cue).toHaveAttribute('aria-hidden', 'true');
    const panel = (await menu.boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual((await toggle.boundingBox())!.y + 1);
    expect(panel.y).toBeGreaterThanOrEqual(await page.locator('.forum-bar').evaluate(e => e.getBoundingClientRect().bottom));
    for (const tool of await tools.all()) {
      await page.keyboard.press('Tab');
      await expect(tool).toBeFocused();
      await expect(tool).toBeInViewport({ ratio: .99 });
      const box = (await tool.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(panel.y);
      expect(box.y + box.height).toBeLessThanOrEqual(panel.y + panel.height);
    }
    await expect(cue.locator('svg')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test('the open formatting menus fit the writing column with enlarged text', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await TOPIC.open(page);
    await enlarge(page);
    for (const name of ['Format', 'Insert']) {
      const toggle = page.locator(TOPIC.form).getByRole('button', { name, exact: true });
      await toggle.focus();
      await page.keyboard.press('Enter');
      const menu = page.locator(TOPIC.form).getByRole('group', { name, exact: true });
      await expect(menu).toBeVisible();
      for (const width of [861, 1024, 1280, 862]) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
        await expect.poll(() => menu.evaluate(el => {
          const box = el.getBoundingClientRect(), main = el.closest('.composer-box')!.getBoundingClientRect();
          return Math.max(main.left - box.left, box.right - main.right, el.scrollWidth - el.clientWidth);
        }), { message: name + ' at ' + width }).toBeLessThanOrEqual(1);
        expect(await outOfReach(menu)).toEqual([]);
      }
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();
    }
  });

  test('the page action leads while New stays available and the editor has a continuous focus boundary', async ({ page }) => {
    await TOPIC.open(page);
    const start = page.locator('.forum-bar [data-create-trigger]');
    await expect(start).toHaveCSS('color', BLUE);
    await expect(start).toHaveCSS('background-color', NONE);
    await expect(start).toHaveCSS('border-top-color', BLUE);
    const send = page.locator(`${TOPIC.form} .composer-send`);
    await expect(send).toBeDisabled();
    const fill = () => send.evaluate(el => getComputedStyle(el, '::before').backgroundColor);
    expect(await fill()).not.toBe(BLUE);
    await page.locator('[data-compose-title]').fill('Sunday on the hill');
    const borders = () => page.locator(TOPIC.form).evaluate(el =>
      ['.composer-format-slot', '.composer-input-wrap'].map(selector => {
        const rule = getComputedStyle(el.querySelector(selector)!, '::after');
        return [rule.borderInlineStartWidth, rule.borderInlineStartColor];
      }));
    expect((await borders()).map(b => b[0])).toEqual(['1px', '1px']);
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('The gates are open.');
    expect(await borders()).toEqual([['2px', 'rgb(11, 87, 208)'], ['2px', 'rgb(11, 87, 208)']]);
    await expect(send).toBeEnabled();
    expect(await fill()).toBe(BLUE);
  });

  const FIELDS = {
    title: '.compose-title-field', titleLabel: '#compose-title-label', titleInput: '.compose-title-input', titleCount: '.compose-title-count',
    tags: '.composer-tags', tagsLabel: '.composer-tags > legend', firstPick: '.composer-tag-quickpick', find: '.composer-tag-search .input', upTo: '.composer-tag-limit',
    helper: '.compose-board-helper', select: '.compose-board-select', line: '.writing-context-line',
  };
  const fields = async (page: Page) => (await rowsOf(page, TOPIC.holder, FIELDS))[0]! as Record<keyof typeof FIELDS, Part>;

  test('asks for the board, the title and the tags on one line each', async ({ page }) => {
    for (const width of [1920, 1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await TOPIC.open(page);
      const where = `${width}px`, on = await fields(page), side = await column(page, TOPIC, width);
      expect([on.title.top, on.title.height], `${where}: the title under the board`).toEqual([on.line.bottom, FIELD]);
      expect(on.tags.top, `${where}: the tags under the title`).toBe(on.title.bottom);
      // In a narrower window the tags take as many lines as they need, and the label stays with the first.
      const tags = { ...on.tags, height: FIELD, bottom: on.tags.top + FIELD };
      if (width >= 1280) { expect(on.tags.height, where).toBe(FIELD); }
      for (const [label, line, words] of [[on.titleLabel, on.title, 'Title'], [on.tagsLabel, tags, 'Tags']] as const) {
        level(label, line, `${where}: ${words}`);
        expect([label.text, label.left], where).toEqual([words, side.left]);
      }
      expect(on.titleInput.left, `${where}: what is typed starts after the label`).toBeCloseTo(side.left + LABEL, 0);
      expect(on.titleInput.right, where).toBeCloseTo(side.right, 0);
      expect(on.titleInput.size, `${where}: the title is typed large`).toBe(20);
      expect(on.titleInput.weight, `${where}: the title leads the writing`).toBe(700);
      expect(on.firstPick.left, `${where}: and so do the tags`).toBeCloseTo(side.left + LABEL, 0);
      level(on.firstPick, tags, `${where}: the first tag`);
      const { bottom } = on.tags;
      for (const part of [on.find, on.upTo]) { level(part, { ...on.tags, top: bottom - FIELD, height: FIELD }, `${where}: ${part.text || 'the search'} on the last line`); }
      expect(on.upTo.text, where).toBe('up to 5');
      expect(await page.locator('.composer-tag-count').evaluate((el) => getComputedStyle(el, '::first-letter').textTransform), `${where}: as a line of its own`).toBe('uppercase');
      expect(on.upTo.right, `${where}: which ends it`).toBeCloseTo(side.right, 0);
      level(on.helper, on.line, `${where}: who can post, beside the board`);
      expect(on.helper.left, where).toBeGreaterThan(on.select.right);
      expect([on.select.size, await style(page.locator('.compose-board-select'), 'border-top-width'), await style(page.locator('.compose-board-select'), 'background-color')], `${where}: the board has no box`).toEqual([16, '0px', NONE]);
    }
    await expect(page.getByRole('combobox', { name: 'In board', exact: true })).toHaveValue(/\d+/);
    await expect(page.locator('.composer-tags')).toHaveAccessibleName('Tags (optional)');
  });

  test('takes another board from the line itself, and says who can post there', async ({ page }) => {
    await TOPIC.open(page);
    const board = page.locator('.compose-board-select'), helper = page.locator('.compose-board-helper');
    await expect(helper).toHaveText(/can post/);
    await board.selectOption({ label: 'General' });
    await expect(page).toHaveURL(/board=general/);
    await page.waitForLoadState();
    await expect(page.locator('.compose-board-picker.is-active')).toContainText('General');
    const on = await fields(page), mark = (await drawn(page, { mark: '.compose-board-select-wrap > .icon' })).mark!;
    const word = await board.evaluate((el: HTMLSelectElement) => { const probe = document.createElement('span'), look = getComputedStyle(el); probe.style.setProperty('font', look.font); probe.style.setProperty('position', 'absolute'); probe.textContent = el.selectedOptions[0]!.textContent!.trim(); document.body.append(probe); const { width } = probe.getBoundingClientRect(); probe.remove(); return width; });
    expect(mark.left - on.select.left - word, 'its mark follows the name').toBeGreaterThan(0);
    expect(mark.left - on.select.left - word).toBeLessThan(16);
  });

  test('a private board marks visibility and the posting restriction separately', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await TOPIC.open(page);
    const board = '[data-compose-board-disabled="phone-attic"]';
    const blocked = page.locator(board);
    await expect(blocked.getByRole('img', { name: 'Private' })).toBeVisible();
    await expect(blocked.locator('.board-rail-note')).toHaveText('No new topics');
    await expect(blocked.locator('.sr-only')).toHaveText((await blocked.getAttribute('title'))!);
    const at = await drawn(page, { name: board + ' .board-rail-name', note: board + ' .board-rail-note', lock: board + ' .board-rail-lock' });
    expect(at.note!.top).toBeGreaterThanOrEqual(at.name!.bottom);
    level(at.lock!, at.note!, 'the trailing lock belongs to the posting restriction');
  });

  test('has tags to press, and finds the others over the page', async ({ page }) => {
    await TOPIC.open(page);
    const before = await fields(page), tags = await parts(page, TOPIC);
    const pick = page.locator('.composer-tag-quickpick').first(), name = (await pick.textContent())!.trim();
    await pick.click();
    await expect(pick).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.composer-tag-limit')).toHaveText('1 of 5 tags selected.');
    expect(await drawnWords(page.locator('.composer-tag-limit'))).toBe('1 of 5');
    await expect(page.locator('.composer-tag-chips').getByRole('button', { name: `Remove ${name}` }), 'it isn\'t said twice').toBeHidden();

    // The list, and the line that nothing fits, are laid over the page.
    const find = page.getByRole('combobox', { name: 'Search tags' });
    await find.click();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    let on = await parts(page, TOPIC);
    expect([on.tools.top, on.words.top], 'nothing under it moves').toEqual([tags.tools.top, tags.words.top]);
    const box = (await list.boundingBox())!, field = (await fields(page)).find;
    expect(box.y).toBeGreaterThanOrEqual(field.bottom - 6);
    expect(box.x + box.width, 'inside the column').toBeLessThanOrEqual(on.words.right + 1);
    const option = list.getByRole('option').filter({ hasNot: page.locator('.primary-tag-dot') }).first(), chosen = (await option.textContent())!.trim();
    await option.click();
    const chip = page.locator('.composer-tag-chips').getByRole('button', { name: `Remove ${chosen}`, exact: true });
    await expect(chip, 'a tag that has no button of its own gets one').toBeVisible();
    await expect(page.locator('.composer-tag-limit')).toHaveText('2 of 5 tags selected.');
    await find.fill('zz-nothing');
    const miss = page.locator('.composer-tag-empty');
    await expect(miss).toBeVisible();
    on = await parts(page, TOPIC);
    expect(on.words.top, 'nor does it for that').toBeCloseTo((await fields(page)).tags.bottom + on.tools.height, 0);
    await page.keyboard.press('Escape');
    await chip.click();
    await expect(chip).toHaveCount(0);
    await pick.click();
    await expect(page.locator('.composer-tag-limit')).toHaveText('Optional · choose up to 5 tags.');
    await page.locator('.compose-title-input').click();
    expect((await fields(page)).tags.height).toBe(before.tags.height);
  });

  test('says who is writing at the end of the board\'s line, and changes it there', async ({ page }) => {
    await page.goto('/compose?board=general');
    await ready(page, TOPIC);
    const form = page.locator(TOPIC.form);
    await openPostingIdentity(form);
    const panel = form.locator('.writing-identity-panel');
    await expect(panel).toBeVisible();
    const on = await parts(page, TOPIC), box = (await panel.boundingBox())!;
    expect(box.y, 'under the line').toBeGreaterThanOrEqual(on.line.bottom - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(on.line.right + 1);
    expect(await outOfReach(panel)).toEqual([]);
    await panel.getByRole('checkbox', { name: 'Anonymous' }).check();
    await expect(panel).toBeHidden();
    await expect(form.locator('.writing-identity > summary')).toHaveText(/Posting anonymously/);
    level((await parts(page, TOPIC)).who, on.line, 'the line keeps its height');
  });

  test('is reached by key in the order it is drawn', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('.compose-title-input').fill('Wet ground');
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('Wool, always.');
    await expect(page.locator(`${TOPIC.form} .composer-discard-slot button`)).toBeVisible();
    await expect(page.locator(`${TOPIC.form} .composer-send`)).toBeEnabled();
    await page.locator(TOPIC.back).focus();
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      seen.push(await page.evaluate(() => {
        const el = document.activeElement!;
        return el.matches('.ProseMirror') ? 'the words' : el.matches('select') ? 'the board' : el.matches('.compose-title-input') ? 'the title' : el.closest('.composer-toolbar') ? 'a style' : el.closest('.composer-tag-quickpicks') ? 'a tag'
          : (el.getAttribute('aria-label') ?? el.textContent!).trim().replace(/\s+/g, ' ');
      }));
      if (seen.at(-1) === 'Discard draft') { break; }
      if (seen.at(-1) === 'the words') { await page.keyboard.press('Escape'); }
      await page.keyboard.press('Tab');
    }
    const order = seen.filter((name, i) => name !== seen[i - 1]);
    expect(order).toEqual(['Back to forums', 'Preview', 'Create topic', 'the board', expect.stringMatching(/Posting as Perry/), 'the title', 'a tag', 'Search tags', 'a style', 'Format', 'Insert', 'Source', 'the words', 'Discard draft']);
  });

  test('Escape leaves the topic editor at its draft status in rich text and source mode', async ({ page }) => {
    await TOPIC.open(page);
    const form = page.locator(TOPIC.form), status = form.locator('[data-writing-status] [data-composer-draft-message]');
    const words = 'Remember the steep path.';
    await editor(page, TOPIC).click();
    await page.keyboard.insertText(words);
    await expect(status).toContainText('Saved to your account');
    for (const source of [false, true]) {
      if (source) { await form.locator('.wysiwyg-source-toggle').click(); }
      const input = source ? form.locator('textarea.composer-input') : editor(page, TOPIC);
      await input.focus();
      await page.keyboard.press('Escape');
      await expect(status).toBeFocused();
      await expect(status).toBeInViewport({ ratio: 1 });
      await expect(status).toHaveAttribute('tabindex', '-1');
      expect(await status.evaluate(el => {
        const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
        const edge = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        return rect.top >= edge && rect.bottom + edge <= window.innerHeight;
      })).toBe(true);
      await page.keyboard.press('Tab');
      await expect(form.getByRole('button', { name: 'Discard draft' })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(input).toBeFocused();
      if (source) { expect(await input.inputValue()).toContain(words); }
      else { await expect(input).toContainText(words); }
    }
    await page.setViewportSize({ width: 860, height: 800 });
    const input = form.locator('textarea.composer-input');
    await input.focus();
    await page.keyboard.press('Escape');
    await expect(input).not.toBeFocused();
    await expect(form.locator('[data-writing-status]')).not.toBeFocused();
    await expect(status).not.toBeFocused();
    expect(await input.inputValue()).toContain(words);
  });

  test('says under a line what is wrong with it', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('.compose-title-input').fill('No');
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('Which ones?');
    await page.locator(TOPIC.form).evaluate((form) => HTMLFormElement.prototype.submit.call(form));
    const error = page.locator('#err-title');
    await expect(error).toBeVisible();
    await ready(page, TOPIC);
    const on = await fields(page), wrong = (await drawn(page, { error: '#err-title' })).error!, side = await column(page, TOPIC, 1280);
    expect(wrong.top, 'under its line').toBeGreaterThanOrEqual(on.title.bottom);
    expect(wrong.left).toBeCloseTo(side.left, 0);
    expect(on.tags.top, 'above the next').toBeGreaterThanOrEqual(wrong.bottom);
    await expect(page.locator('.compose-title-input')).toBeFocused();
    expect(await scrolls(page, TOPIC)).toBeLessThanOrEqual(0);
  });

  test('asks first about a topic begun on another board', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('.compose-title-input').fill('Which socks?');
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('Wool, always.');
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText('Saved to your account');
    await page.goto('/compose?board=feedback&origin=board');
    await ready(page, TOPIC);
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText('Which socks?');
    const { slot, heading, line, holder } = await drawn(page, { slot: '[data-compose-cross-board-slot]', heading: '.writing-page-heading', line: TOPIC.line, holder: '.main' });
    expect(slot!.top, 'right under the name').toBeCloseTo(heading!.bottom, 0);
    expect(line!.top, 'over the form it is about').toBeGreaterThanOrEqual(slot!.bottom - 1);
    expect(slot!.width).toBe(COLUMN);
    expect(slot!.left + slot!.width / 2, 'a settled board has the whole window').toBeCloseTo(holder!.left + holder!.width / 2, 0);
    await expect(page.locator(`${TOPIC.form} .composer-send`), 'nothing can be sent before the answer').toBeHidden();
    await expect(page.locator('.board-rail')).toBeHidden();
    await ask.getByRole('link', { name: 'Resume account draft' }).click();
    await expect(page.locator('.compose-title-input')).toHaveValue('Which socks?');
  });

  async function beginTopic(page: Page, saved: string, board = 'phone-rows', title = 'Which socks?', body = 'Wool, always.') {
    await page.goto(`/compose?board=${board}`);
    await ready(page, TOPIC);
    await page.locator('.compose-title-input').fill(title);
    await editor(page, TOPIC).click();
    await page.keyboard.insertText(body);
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText(saved);
    return page.locator(`${TOPIC.form} [name=board_id]`).inputValue();
  }

  async function discardAccountTopic(page: Page) {
    const token = await page.locator('[name=_token]').first().inputValue();
    expect((await page.request.post('/api/drafts/~2Fthreads/discard', { form: { _token: token } })).ok()).toBe(true);
  }

  /** Check both stores independently of the save label, which may be left over from a previous edit. */
  async function expectTopicCopies(page: Page, board: string, title: string, body: string, account = true) {
    const fields = { board_id: board, title };
    await expect.poll(() => page.evaluate(() => ({
      body: localStorage.getItem('rb-draft:perry:/threads'),
      state: JSON.parse(localStorage.getItem('rb-draft-state:perry:/threads') || 'null'),
    }))).toMatchObject({ body, state: { body, fields } });
    const remote = expect.poll(async () => {
      const response = await page.request.get('/api/drafts/~2Fthreads');
      expect(response.ok()).toBe(true);
      return (await response.json()).draft;
    });
    if (account) { await remote.toMatchObject({ title, body, metadata: { state: { fields } } }); }
    else { await remote.toBeNull(); }
  }
  const forgetDevice = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('rb-')).forEach((key) => localStorage.removeItem(key)));

  test('immediate Source switch saves the formatting on the device and account before reload', async ({ page }) => {
    await page.clock.install();
    const board = await beginTopic(page, 'Saved to your account');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
    const form = page.locator(TOPIC.form);
    const rich = editor(page, TOPIC);
    const source = form.locator('textarea.composer-input');
    await rich.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    // Drain any prior save. Switch before Milkdown's delayed callback, then
    // leave the field untouched for the full account autosave interval.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10000));
    await form.getByRole('button', { name: 'Bold (Ctrl+B)', exact: true }).click();
    await expect(rich.locator('strong')).toHaveText('Wool, always.');
    await form.locator('.wysiwyg-source-toggle').click();
    await expect(source).toBeVisible();
    await expect(source).toHaveValue('**Wool, always.**');
    await page.clock.runFor(1500);
    await expectTopicCopies(page, board, 'Which socks?', '**Wool, always.**');
    await page.clock.resume();
    await page.reload();
    await ready(page, TOPIC);
    await expect(rich.locator('strong')).toHaveText('Wool, always.');
  });

  test('recovery identifies matching text and settings without merging two independent saves', async ({ page }) => {
    const board = await beginTopic(page, 'Saved to your account');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rb-draft-state:perry:/threads')!).device_saved_at);
    expect(saved).toBeGreaterThan(0);
    const { draft } = await (await page.request.get('/api/drafts/~2Fthreads')).json();
    expect(JSON.stringify(draft.metadata)).not.toContain('device_saved_at');
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText('Both copies have the same text and topic settings.');
    const shared = ask.locator('.compose-draft-shared');
    await expect(shared).toContainText('Which socks? in #Field notes');
    await expect(shared).toContainText('Wool, always.');
    for (const phrase of ['Which socks?', '#Field notes', 'Wool, always.']) {
      expect((await ask.innerText()).split(phrase), phrase).toHaveLength(2);
    }
    for (const source of ['Device', 'Account']) {
      const copy = ask.locator('.compose-draft-choice').filter({ hasText: source + ' draft' });
      await expect(copy.locator('time')).toBeVisible();
      await expect(copy.getByRole('link')).toHaveAccessibleDescription(new RegExp('Which socks.*Field notes.*Wool, always.*' + source + ' draft.*Saved'));
    }
    await expect(ask.locator('time')).toHaveCount(2);
    await expect(ask.locator('time').first()).toHaveAttribute('datetime', new Date(saved).toISOString());
    await expect(ask.locator('time').last()).toHaveAttribute('datetime', new Date(draft.updated_at.replace(' ', 'T') + 'Z').toISOString());
    await expect(ask.getByRole('link', { name: 'Resume device draft' })).toHaveAttribute('href', /resume=local/);
    await expect(ask.getByRole('link', { name: 'Resume account draft' })).toHaveAttribute('href', '/compose?draft=' + draft.id);
    await expect(ask.getByRole('button', { name: 'Discard both drafts and start here' })).toBeEnabled();
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
    await page.setViewportSize({ width: 861, height: 800 });
    await enlarge(page);
    for (const row of await ask.locator('.compose-draft-choice').all()) {
      const resume = row.getByRole('link');
      await expect(resume).toBeInViewport({ ratio: 1 });
      const origin = await row.locator('strong').boundingBox();
      expect(origin!.x + origin!.width, 'the save details fit beside Resume').toBeLessThanOrEqual((await resume.boundingBox())!.x);
    }
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await ask.getByRole('button', { name: 'Discard both drafts and start here' }).press('Enter');
    const undo = ask.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeFocused();
    await undo.press('Enter');
    await expect(ask).toContainText('Previous draft restored.');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
  });

  // Hold the real empty response after Discard, or the write made by Undo.
  // Wait for that exact request, even if a subsequent check finishes first.
  async function holdTopicRequest(page: Page, method: 'GET' | 'POST') {
    let release!: () => void, ready!: (request: Request) => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const pending = new Promise<Request>(resolve => { ready = resolve; });
    await page.route('**/api/drafts/~2Fthreads', async route => {
      expect(route.request().method()).toBe(method);
      const response = method === 'GET' ? await route.fetch() : null;
      if (response) { expect((await response.json()).draft).toBeNull(); }
      ready(route.request());
      await held;
      if (response) { await route.fulfill({ response }); }
      else { await route.continue(); }
    }, { times: 1 });
    return { pending, release, async finish() {
      release();
      const response = await (await pending).response();
      expect(await response!.finished()).toBeNull();
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    } };
  }

  for (const early of [false, true]) {
    test(`cross-board Undo survives the empty account response arriving ${early ? 'after' : 'before'} activation`, async ({ page }) => {
      const board = await beginTopic(page, 'Saved to your account');
      await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
      await page.goto('/compose?board=feedback&origin=board');
      const ask = page.getByRole('region', { name: 'Topic draft recovery' });
      const discard = ask.getByRole('button', { name: 'Discard both drafts and start here' });
      await expect(discard).toBeEnabled();
      const check = await holdTopicRequest(page, 'GET');
      try {
        await discard.press('Enter');
        const undo = ask.getByRole('button', { name: 'Undo', exact: true });
        await expect(undo).toBeFocused();
        await check.pending;
        if (early) {
          await page.keyboard.press('Enter');
          await expect(ask).toContainText('Previous draft restored.');
        }
        await check.finish();
        if (!early) {
          await expect(undo).toBeFocused();
          await page.keyboard.press('Enter');
        }
        await expect(ask).toContainText('Previous draft restored.');
        await expect(ask.getByRole('link', { name: 'Resume device draft' })).toBeFocused();
        await expect(ask.getByRole('link', { name: 'Resume account draft' })).toBeVisible();
        await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
        await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
      } finally { check.release(); }
    });
  }

  test('cross-board Undo pauses editing until the account-only copy is restored', async ({ page }) => {
    await beginTopic(page, 'Saved to your account');
    await page.goto('/c/feedback');
    await forgetDevice(page);
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    const empty = page.waitForResponse(r => r.url().endsWith('/api/drafts/~2Fthreads') && r.request().method() === 'GET');
    await ask.getByRole('button', { name: 'Discard previous draft and start here' }).press('Enter');
    await (await empty).finished();
    await expect(ask.getByRole('button', { name: 'Undo', exact: true })).toBeFocused();
    const saving = await holdTopicRequest(page, 'POST');
    try {
      await page.keyboard.press('Enter');
      await saving.pending;
      await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
      await expect(ask.getByRole('status')).toHaveText('Restoring draft…');
    } finally { saving.release(); }
    await expect(ask).toContainText('Previous draft restored.');
    const resume = ask.getByRole('link', { name: 'Resume account draft' });
    await expect(resume).toBeFocused();
    await expect(ask.getByRole('link', { name: 'Resume device draft' })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(page.locator('.compose-title-input')).toHaveValue('Which socks?');
    await expect(editor(page, TOPIC)).toHaveText('Wool, always.');
  });

  test('cross-board Undo keeps a concurrent account save even when an older empty check returns late', async ({ page }) => {
    const board = await beginTopic(page, 'Saved to your account');
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    const discard = ask.getByRole('button', { name: 'Discard both drafts and start here' });
    await expect(discard).toBeEnabled();
    const check = await holdTopicRequest(page, 'GET');
    const title = 'Saved in another tab';
    try {
      await discard.click();
      await check.pending;
      const saved = await page.request.post('/api/drafts/~2Fthreads', { form: {
        _token: await page.locator('[name=_token]').first().inputValue(),
        draft_id: '0', revision: '0', title, body: 'Keep this version.',
        metadata: JSON.stringify({ state: { version: 1, fields: { board_id: board, title, tag_ids: [] } } }),
      } });
      expect(saved.ok()).toBe(true);
      await ask.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect(ask).toContainText('The account draft could not be restored.');
      await expect(ask).toContainText(title);
      await check.finish();
    } finally { check.release(); }
    await expect(ask.getByRole('link', { name: 'Resume account draft' })).toBeVisible();
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
    expect((await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft).toMatchObject({ title, body: 'Keep this version.' });
    expect(await page.evaluate(() => localStorage.getItem('rb-draft:perry:/threads'))).toBeNull();
  });

  test('cross-board Undo preserves a device draft written in a second tab while restoring the account', async ({ page, context }) => {
    await beginTopic(page, 'Saved to your account');
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    const discard = ask.getByRole('button', { name: 'Discard both drafts and start here' });
    await expect(discard).toBeEnabled();
    const empty = page.waitForResponse(r => r.url().endsWith('/api/drafts/~2Fthreads') && r.request().method() === 'GET');
    await discard.click();
    await (await empty).finished();
    const saving = await holdTopicRequest(page, 'POST');
    const other = await context.newPage();
    const title = 'A newer device draft', body = 'Leave my local copy alone.';
    try {
      await ask.getByRole('button', { name: 'Undo', exact: true }).click();
      await saving.pending;
      await other.route('**/api/drafts/~2Fthreads', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
      await beginTopic(other, 'Saved on this device', 'general', title, body);
      await expect(ask).toContainText(title);
    } finally { await other.close(); saving.release(); }
    await expect(ask).toContainText('The device slot changed. Its current draft was kept.');
    await expect(ask).toContainText(title);
    await expect(ask).toContainText('Which socks?');
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
    expect((await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft).toMatchObject({ title: 'Which socks?', body: 'Wool, always.' });
    expect(await page.evaluate(() => localStorage.getItem('rb-draft:perry:/threads'))).toBe(body);
  });

  test('recovery shows the differing passage as text and never invents a save time for an older device copy', async ({ page }) => {
    const prefix = 'We leave from the station. '.repeat(9);
    const board = await beginTopic(page, 'Saved to your account', 'phone-rows', 'Saturday', prefix + 'Catch the early train.');
    await expectTopicCopies(page, board, 'Saturday', prefix + 'Catch the early train.');
    await page.goto('/c/feedback');
    const device = prefix + 'Take the <img src=x> bus.';
    await page.evaluate(body => {
      const key = 'rb-draft-state:perry:/threads', state = JSON.parse(localStorage.getItem(key)!);
      delete state.device_saved_at;
      localStorage.setItem('rb-draft:perry:/threads', body);
      localStorage.setItem(key, JSON.stringify({ ...state, body }));
    }, device);
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText('Take the <img src=x> bus.');
    await expect(ask).toContainText('Catch the early train.');
    await expect(ask.locator('img')).toHaveCount(0);
    await expect(ask).not.toContainText(prefix);
    await expect(ask.locator('time')).toHaveCount(1);
    await expect(ask).not.toContainText('Both copies have the same');
    await expect(ask.locator('.compose-draft-shared')).toHaveCount(0);
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
    expect(await page.evaluate(() => localStorage.getItem('rb-draft:perry:/threads'))).toBe(device);
    const { draft } = await (await page.request.get('/api/drafts/~2Fthreads')).json();
    expect(draft.body).toBe(prefix + 'Catch the early train.');
  });

  test('recovery distinguishes matching words with different tags or identities', async ({ page }) => {
    const board = await beginTopic(page, 'Saved to your account');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
    await page.goto('/c/feedback');
    await page.evaluate(() => {
      const key = 'rb-draft-state:perry:/threads', state = JSON.parse(localStorage.getItem(key)!);
      state.fields.tag_ids = ['345'];
      state.fields.is_anonymous = true;
      localStorage.setItem(key, JSON.stringify(state));
    });
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask.getByRole('link', { name: /Resume/ })).toHaveCount(2);
    await expect(ask).not.toContainText('Both copies have the same');
    await expect(ask).toContainText('1 tag');
    await expect(ask).toContainText('Anonymous');
    await expect(ask).not.toContainText('345');
  });

  async function resumeDivergentTopic(page: Page, choice: 'account' | 'device', offline = false) {
    const board = await beginTopic(page, 'Saved to your account');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.');
    const readAccount = async () => (await (await page.request.get('/api/drafts/~2Fthreads')).json()).draft;
    const saved = await readAccount();
    await page.goto('/c/feedback');
    const local = 'Take the spare pair.';
    const readDevice = () => page.evaluate(() => JSON.parse(localStorage.getItem('rb-draft-state:perry:/threads')!));
    expect((await readDevice()).account_base).toBe(`${saved.id}:${saved.revision}`);
    await page.evaluate(body => {
      const key = 'rb-draft-state:perry:/threads';
      localStorage.setItem('rb-draft:perry:/threads', body);
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), body }));
    }, local);
    await page.goto('/compose?board=feedback&origin=board');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText(local);
    await expect(ask).toContainText(saved.body);
    const writes: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().includes('/api/drafts/')) { writes.push(request.url()); }
    });
    if (offline) {
      await page.route('**/api/drafts/~2Fthreads', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }), { times: 1 });
    }
    const original = await readDevice();
    await ask.getByRole('link', { name: `Resume ${choice} draft` }).click();
    return { saved, local, original, writes, readDevice, readAccount };
  }

  for (const [choice, offline] of [['account', false], ['device', false], ['account', true]] as const) {
    test(`resuming the ${choice} draft keeps divergent copies based on the same account revision until a decision${offline ? ', even after a failed lookup' : ''}`, async ({ page }) => {
      const { saved, local, original, writes, readDevice, readAccount } = await resumeDivergentTopic(page, choice, offline);
      if (offline) {
        await expect(page.getByRole('button', { name: 'Retry account check' })).toBeVisible();
        await page.reload();
      }
      const conflict = page.getByRole('region', { name: 'Draft conflict' });
      for (const reload of [false, true]) {
        if (reload) { await page.reload(); }
        await ready(page, TOPIC);
        await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText(local);
        await expect(conflict.getByRole('region', { name: 'On the server' })).toContainText(saved.body);
        const comparison = await conflict.evaluate(panel => {
          const actions = panel.querySelector('.composer-draft-sync-actions')!.getBoundingClientRect();
          return [...panel.querySelectorAll('.composer-draft-body')].map(body => body.getBoundingClientRect().bottom <= actions.top);
        });
        expect(comparison, 'both differing short passages are visible above the decisions').toEqual([true, true]);
        expect(await readAccount()).toMatchObject({ id: saved.id, revision: saved.revision, body: saved.body });
        expect(await readDevice()).toEqual(original);
        await expect(conflict.getByRole('button', { name: choice === 'account' ? 'Use account copy' : 'Keep device copy' })).toHaveCSS('background-color', BLUE);
        expect(writes).toEqual([]);
      }
      const decision = conflict.getByRole('button', { name: choice === 'account' ? 'Use account copy' : 'Keep device copy' });
      await decision.focus();
      await page.keyboard.press('Enter');
      await expect(editor(page, TOPIC)).toBeFocused();
      await expect(editor(page, TOPIC)).toHaveText(choice === 'account' ? saved.body : local);
      expect((await readDevice()).body).toBe(choice === 'account' ? saved.body : local);
      expect(await readAccount()).toMatchObject({ id: saved.id, revision: saved.revision, body: saved.body });
    });
  }

  test('editing before retrying a failed Resume lookup still leaves the account copy for review on reload', async ({ page }) => {
    const { saved, local, writes, readDevice, readAccount } = await resumeDivergentTopic(page, 'account', true);
    await expect(page.getByRole('button', { name: 'Retry account check' })).toBeVisible();
    const title = 'A longer walk';
    await page.locator('.compose-title-input').fill(title);
    await expect.poll(readDevice).toMatchObject({ body: local, fields: { title } });
    await page.reload();
    await ready(page, TOPIC);
    const conflict = page.getByRole('region', { name: 'Draft conflict' });
    await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText(title);
    await expect(conflict.getByRole('region', { name: 'On the server' })).toContainText(saved.body);
    expect(await readAccount()).toMatchObject({ id: saved.id, revision: saved.revision, body: saved.body });
    expect(await readDevice()).toMatchObject({ body: local, fields: { title } });
    expect(writes).toEqual([]);
  });

  test('discarding the displayed device copy after Resume leaves the other account draft alone', async ({ page }) => {
    const { saved, local, writes, readDevice, readAccount } = await resumeDivergentTopic(page, 'account');
    await expect(page.getByRole('region', { name: 'Draft conflict' })).toBeVisible();
    await expect(editor(page, TOPIC)).toHaveText(local);
    const discard = page.getByRole('button', { name: 'Discard draft', exact: true });
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await discard.click();
    await undo.click();
    await expect(editor(page, TOPIC)).toHaveText(local);
    await discard.click();
    await expect(undo).toBeVisible();
    await page.goto('/c/feedback');
    expect(await readDevice()).toBeNull();
    expect(writes).toEqual([]);
    expect(await readAccount()).toMatchObject({ id: saved.id, revision: saved.revision, body: saved.body });
    await page.goto('/compose');
    await expect(editor(page, TOPIC)).toHaveText(saved.body);
  });

  for (const [where, saved] of [['in the account and on this device', 'both'], ['in the account alone', 'account'], ['on this device alone', 'device']] as const) {
    test(`New in a board asks first about a topic begun on another, saved ${where}`, async ({ page }) => {
      if (saved === 'device') { setFeature('server_drafts', false); }
      try {
        await beginTopic(page, saved === 'device' ? 'Saved on this device' : 'Saved to your account');
        await page.goto('/c/feedback');
        if (saved === 'account') { await forgetDevice(page); }
        await pressNew(page);
        const ask = page.getByRole('region', { name: 'Topic draft recovery' }), title = page.locator('.compose-title-input');
        await expect(ask).toContainText('Which socks?');
        await expect(ask).toContainText('#Field notes');
        await expect(page.locator(`${TOPIC.form} .composer-send`), 'nothing can be sent before the answer').toBeHidden();
        await expect(title, 'and nothing of it is in the form').toHaveValue('');
        await ask.getByRole('button', { name: saved === 'both' ? 'Discard both drafts and start here' : 'Discard previous draft and start here' }).click();
        await expect(ask).toContainText('Previous draft discarded.');
        await expect(page.locator('.writing-fixed-board'), 'the topic is for the board that was open').toHaveText('Feedback');
        await expect(title).toHaveValue('');
        await expect(editor(page, TOPIC)).toHaveText('');
        await expect(page.locator(`${TOPIC.form} .composer-send`)).toBeVisible();
      } finally { if (saved === 'device') { setFeature('server_drafts', null); } }
    });
  }

  test('a topic just discarded on one board is not asked about on the next, where any board can be chosen', async ({ page }) => {
    await beginTopic(page, 'Saved to your account');
    await page.getByRole('button', { name: 'Discard draft', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Undo', exact: true }), 'it leaves the account when its page is left').toBeVisible();
    await page.goto('/compose?board=feedback');
    const board = page.locator('[data-compose-board-select]');
    await expect(board.locator('option:checked')).toHaveText('Feedback');
    await ready(page, TOPIC);
    await expect(page).toHaveURL(/\/compose\?board=feedback$/);
    await expect(page.locator('[data-compose-cross-board-draft]:visible, [data-compose-draft-gate]:disabled')).toHaveCount(0);
    await expect(page.locator('.compose-title-input')).toHaveValue('');
    await board.selectOption({ label: 'General' });
    await page.locator('.compose-title-input').fill('A bench by the lake');
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText('Saved to your account');
    await page.reload();
    await ready(page, TOPIC);
    await expect(page.locator('.compose-title-input'), 'the new topic is the only draft').toHaveValue('A bench by the lake');
    await expect(board.locator('option:checked')).toHaveText('General');
  });

  test('New brings an unfinished topic back in its own board and where no board is open, with the board picked for it', async ({ page }) => {
    await beginTopic(page, 'Saved to your account');
    const title = page.locator('.compose-title-input'), board = page.locator('[data-compose-board-select]');
    await page.goto(at.board);
    await pressNew(page);
    await expect(title).toHaveValue('Which socks?');
    await expect(board.locator('option:checked')).toHaveText('Field notes');
    await board.selectOption({ label: 'Feedback' });
    await expect(page).toHaveURL(/board=feedback/);
    await page.reload();
    await ready(page, TOPIC);
    await expect(title, 'the topic is the one being written, so there is nothing to ask').toHaveValue('Which socks?');
    await expect(board.locator('option:checked')).toHaveText('Feedback');
    await page.goto('/discussions');
    await pressNew(page);
    await expect(title).toHaveValue('Which socks?');
    await expect(board.locator('option:checked')).toHaveText('Feedback');
    await expect(page.getByRole('region', { name: 'Topic draft recovery' })).toHaveCount(0);
  });

  test('words typed before the account has answered stay, with the topic for another board beside them', async ({ page }) => {
    await page.goto('/c/feedback');
    let answer = () => {};
    const typed = new Promise<void>((resolve) => { answer = resolve; });
    await page.route('**/api/drafts/~2Fthreads', async (route) => {
      if (route.request().method() === 'GET') { await typed; }
      await route.continue();
    });
    await pressNew(page);
    await ready(page, TOPIC);
    await saveAccountTopic(page);
    await page.locator('.compose-title-input').fill('A bench by the lake');
    answer();
    const both = page.locator('.composer-draft-sync.is-conflict');
    await expect(both.getByRole('region', { name: 'In this browser' })).toContainText('A bench by the lake');
    await expect(both.getByRole('region', { name: 'On the server' })).toContainText('Which socks?');
    await expect(page.locator('.compose-title-input')).toHaveValue('A bench by the lake');
    await expect(editor(page, TOPIC), 'nothing is mixed into it').toHaveText('');
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
    await page.unrouteAll({ behavior: 'wait' });
    await both.getByRole('button', { name: 'Use account copy' }).click();
    await expect(page.locator('.compose-title-input')).toHaveValue('Which socks?');
    await expect(page, 'the address follows the board').toHaveURL(/board=phone-rows/);
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText('Saved to your account');
    await page.reload();
    await ready(page, TOPIC);
    await expect(page.locator('.compose-title-input'), 'so a reload has nothing to ask').toHaveValue('Which socks?');
  });

  async function holdComposerScript(page: Page, script = /\/composer[-.\w]*\.js/) {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(script, async route => { await held; await route.continue(); });
    return release;
  }

  test('the title accepts typing on the first frame of the arranged form', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/compose?board=general', { waitUntil: 'commit' });
    // A locator click waits through a hidden frame, masking WebKit's delayed reveal.
    const point = await page.waitForFunction(() => {
      const title = document.querySelector<HTMLElement>('#compose-topic-form[data-writing-layout] .compose-title-input');
      if (!title) return null;
      const box = title.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      return { x, y, reachable: document.elementFromPoint(x, y) === title };
    });
    const { x, y, reachable } = (await point.jsonValue())!;
    expect(reachable).toBe(true);
    await page.mouse.click(x, y);
    await page.keyboard.type('Early title');
    await ready(page, TOPIC);
    await expect(page.locator('.compose-title-input')).toHaveValue('Early title');
  });

  test('the native title becomes usable even if the reveal animation stalls during editor loading', async ({ page }) => {
    const release = await holdComposerScript(page);
    const title = page.locator('.compose-title-input');
    try {
      await page.goto('/compose?board=general', { waitUntil: 'commit' });
      const form = page.locator('#compose-topic-form[data-awaits-composer]');
      // WebKit can leave this clock at zero while the deferred script is pending.
      await form.evaluate(el => {
        const reveal = el.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'unseen-until-late');
        if (!reveal) { throw new Error('Expected the pending composer reveal'); }
        reveal.pause();
        reveal.currentTime = 0;
      });
      await expect(title).toBeHidden();
      await expect(title).toBeVisible();
      await title.fill('Entered before the editor arrived');
    } finally { release(); }
    await ready(page, TOPIC);
    await expect(title).toHaveValue('Entered before the editor arrived');
  });

  async function holdAccountDraft(page: Page) {
    let answer!: () => void;
    const waiting = new Promise<void>(resolve => { answer = resolve; });
    await page.route('**/api/drafts/~2Fthreads', async route => {
      if (route.request().method() === 'GET') { await waiting; }
      await route.continue();
    });
    return answer;
  }

  test('a device draft saved in another tab while the account check runs survives a sidebar click', async ({ page, context }) => {
    const answer = await holdAccountDraft(page);
    const other = await context.newPage();
    const sidebar = page.locator('[data-compose-board-picker="general"]');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    let general: string;
    try {
      const lookup = page.waitForRequest(r => r.url().endsWith('/api/drafts/~2Fthreads') && r.method() === 'GET');
      await page.goto('/compose?board=feedback');
      await ready(page, TOPIC);
      await lookup;
      await other.route('**/api/drafts/~2Fthreads', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
      general = await beginTopic(other, 'Saved on this device', 'general');
      await expectTopicCopies(page, general, 'Which socks?', 'Wool, always.', false);
      await other.close();
      await sidebar.click({ force: true });
      await expectTopicCopies(page, general, 'Which socks?', 'Wool, always.', false);
      await expect(ask).toContainText('#General');
      await expect(sidebar).toBeDisabled();
    } finally {
      answer();
      if (!other.isClosed()) { await other.close(); }
    }
    await expect(ask.getByRole('button', { name: 'Discard previous draft and start here' })).toBeEnabled();
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
    await expectTopicCopies(page, general, 'Which socks?', 'Wool, always.', false);
  });

  test('a second tab that acknowledges the same device write leaves the writer free to edit', async ({ page, context }) => {
    const answer = await holdAccountDraft(page);
    const other = await context.newPage();
    const title = page.locator('.compose-title-input');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    const device = () => page.evaluate(() => JSON.parse(localStorage.getItem('rb-draft-state:perry:/threads') || 'null'));
    try {
      await page.goto('/compose?board=feedback');
      await ready(page, TOPIC);
      await title.fill('One draft in two tabs');
      await page.locator('[data-compose-board-picker="general"]').click();
      const before = await device();
      expect(before.device_write).toBeTruthy();
      expect(before.account_base).toBeUndefined();
      await other.goto('/compose?board=general');
      await ready(other, TOPIC);
      await expect(other.locator('#compose-topic-form [data-writing-status]')).toContainText('Saved to your account');
      await expect.poll(device).toMatchObject({ device_write: before.device_write, account_base: expect.any(String) });
      await expect(ask).toBeHidden();
      await title.fill('Keep editing this topic');
      await expect.poll(device).toMatchObject({ fields: { title: 'Keep editing this topic' } });
    } finally { answer(); await other.close(); }
    const conflict = page.locator('.composer-draft-sync.is-conflict');
    await expect(conflict).toContainText('One draft in two tabs');
    await expect(conflict).toContainText('Keep editing this topic');
    await expect(ask).toBeHidden();
  });

  test('choosing the saved board before the account check finishes keeps both topics', async ({ page }) => {
    const answer = await holdAccountDraft(page);
    try {
      await page.goto('/compose?board=feedback');
      await ready(page, TOPIC);
      await saveAccountTopic(page, 'general');
      await page.locator('.compose-title-input').fill('Feedback plans');
      await editor(page, TOPIC).click();
      await page.keyboard.insertText('New words in the editor.');
      await page.locator('[data-compose-board-picker="general"]').click();
    } finally { answer(); }
    const conflict = page.locator('.composer-draft-sync.is-conflict');
    await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText('New words in the editor.');
    await expect(conflict.getByRole('region', { name: 'On the server' })).toContainText('Wool, always.');
    const remote = await page.request.get('/api/drafts/~2Fthreads');
    expect((await remote.json()).draft).toMatchObject({ title: 'Which socks?', body: 'Wool, always.' });
  });

  async function typeBeforeScript(page: Page, text: string, saveInAccount = false) {
    const release = await holdComposerScript(page);
    try {
      await page.goto('/compose?board=general', { waitUntil: 'commit' });
      const title = page.locator('.compose-title-input');
      await expect(title).toBeVisible();
      await title.fill(text);
      await expect(title).toBeFocused();
      if (saveInAccount) { await saveAccountTopic(page, 'general'); }
    } finally { release(); }
    await ready(page, TOPIC);
  }

  for (const switchBoard of [false, true]) {
    test('a draft saved in another tab during rich editor import stays separate from the title being typed'
      + (switchBoard ? ' even after choosing its board' : ''), async ({ page }) => {
      const script = /\/wysiwyg-composer[-.\w]*\.js/;
      const release = await holdComposerScript(page, script);
      const other = await page.context().newPage();
      const title = page.locator('.compose-title-input');
      let feedback: string;
      try {
        const started = page.waitForRequest(script);
        await page.goto('/compose?board=general', { waitUntil: 'commit' });
        await started;
        await title.click();
        await title.fill('General plans');
        feedback = await beginTopic(other, 'Saved to your account', 'feedback', 'Feedback plans', 'Notes for Feedback.');
        if (switchBoard) { await page.locator('[data-compose-board-picker="feedback"]').click(); }
      } finally { release(); await other.close(); }
      await ready(page, TOPIC);
      const ask = page.getByRole('region', { name: 'Topic draft recovery' });
      await expect(ask).toContainText('#Feedback');
      await expect(ask.getByRole('link', { name: 'Resume device draft' })).toBeVisible();
      await expect(ask.getByRole('link', { name: 'Resume account draft' })).toBeVisible();
      await expect(title).toHaveValue('General plans');
      await expect(editor(page, TOPIC)).toHaveText('');
      await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText(switchBoard ? 'Feedback' : 'General');
      await expectTopicCopies(page, feedback, 'Feedback plans', 'Notes for Feedback.');
    });
  }

  test('the sidebar cannot switch boards under the draft recovery prompt', async ({ page }) => {
    const general = await beginTopic(page, 'Saved to your account', 'general', 'General plans', 'Keep this paragraph.');
    const script = /\/wysiwyg-composer[-.\w]*\.js/;
    const releaseEditor = await holdComposerScript(page, script);
    const releaseAccount = await holdAccountDraft(page);
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    const sidebar = page.locator('[data-compose-board-picker="general"]');
    const title = page.locator('.compose-title-input');
    try {
      const started = page.waitForRequest(script);
      await page.goto('/compose?board=general', { waitUntil: 'commit' });
      await started;
      await page.locator('[data-compose-board-picker="feedback"]').click();
      await title.fill('Feedback plans');
      releaseEditor();
      await expect(ask).toContainText('General plans');
      await expect(ask.getByRole('button', { name: 'Discard previous draft and start here' })).toBeDisabled();
      // Send a real pointer click even when the control is disabled.
      await sidebar.click({ force: true });
      await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
    } finally {
      releaseEditor();
      releaseAccount();
    }
    const resume = ask.getByRole('link', { name: 'Resume account draft' });
    await expect(resume).toBeVisible();
    await expect(resume).toHaveCSS('background-color', BLUE);
    await expect(ask.getByRole('button', { name: 'Discard both drafts and start here' })).toHaveCSS('background-color', NONE);
    const destination = page.locator('[data-compose-board-picker="feedback"] .board-rail-note');
    await expect(destination).toHaveText('Posting paused');
    await expect(page.locator('.compose-board-select-wrap .icon-lock')).toBeVisible();
    const locks = await drawn(page, {
      status: '.writing-page-heading .compose-paused .icon-lock path',
      selector: '.compose-board-select-wrap .icon-lock path',
    });
    expect(locks.selector!.height, 'the lock artwork fills the same space as the one beside Writing paused')
      .toBeCloseTo(locks.status!.height, 0);
    await expect(sidebar).toBeDisabled();
    await expect(page.locator('.writing-page-heading')).toContainText('Writing paused');
    await expect(page.locator('.compose-topic-form .composer-send-cue')).toBeHidden();
    await sidebar.hover();
    await expect(sidebar).toHaveCSS('cursor', 'not-allowed');
    await expect(sidebar.locator('.board-rail-lock')).toBeVisible();
    await page.emulateMedia({ forcedColors: 'active' });
    if (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) {
      await expect(resume).toHaveCSS('border-top-width', '2px');
      await expect(ask.getByRole('link', { name: 'Go back' })).toHaveCSS('border-top-width', '1px');
    }
    await page.emulateMedia({ forcedColors: 'none' });
    await expect(title).toHaveValue('Feedback plans');
    await expectTopicCopies(page, general, 'General plans', 'Keep this paragraph.');
    await ask.getByRole('button', { name: 'Discard both drafts and start here' }).click();
    await expect(page.locator('#compose-topic-form [data-writing-status]')).toContainText('Saved to your account');
    await expect(destination).toHaveText('posting here');
    await expect(page.locator('.compose-board-select-wrap .icon-lock')).toBeHidden();
    await expect(sidebar.locator('.board-rail-lock')).toBeHidden();
    await expect(page.getByText('Writing paused')).toBeHidden();
    await sidebar.click();
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('A new paragraph.');
    await expectTopicCopies(page, general, 'Feedback plans', 'A new paragraph.');
  });

  async function expectResumedTopic(page: Page, board: string) {
    await ready(page, TOPIC);
    await expect(page.locator(`${TOPIC.form} [name=board_id]`)).toHaveValue(board);
    await expect(page.locator('.compose-title-input')).toHaveValue('Which socks?');
    await expect(editor(page, TOPIC)).toHaveText('Wool, always.');
  }

  for (const account of [true, false]) {
    test(`New asks about ${account ? 'both copies' : 'a device-only copy'} of a topic from an unlisted board the member can still write in`, async ({ page }) => {
      const board = await beginTopic(page, 'Saved to your account', 'phone-unlisted&origin=board');
      if (!account) { await discardAccountTopic(page); }
      await page.goto('/c/general');
      await pressNew(page);
      const ask = page.getByRole('region', { name: 'Topic draft recovery' });
      if (account) {
        await expect(ask.locator('.compose-draft-shared')).toContainText('Which socks? in #Camp plans');
        for (const source of ['device', 'account']) {
          await expect(ask.getByRole('link', { name: 'Resume ' + source + ' draft' })).toHaveAccessibleDescription(/Which socks.*Camp plans.*Wool, always/);
        }
      } else { await expect(ask).toContainText('Device draft for #Camp plans'); }
      await expect(ask.getByRole('link', { name: 'Resume device draft' })).toBeVisible();
      await expect(page.locator('.compose-title-input')).toHaveValue('');
      await expect(editor(page, TOPIC)).toHaveText('');
      await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.', account);
      await ask.getByRole('link', { name: account ? 'Resume account draft' : 'Resume device draft' }).click();
      await expectResumedTopic(page, board);
    });
  }

  test('a title entered during a late account draft lookup stays separate even if the old board is gone', async ({ page }) => {
    const drafts = '**/api/drafts/~2Fthreads';
    const lookup = '**/compose?draft_destination=999999999';
    let answer = () => {};
    const held = new Promise<void>(resolve => { answer = resolve; });
    await page.route(drafts, async route => {
      await saveAccountTopic(page, 'deleted');
      await route.continue();
    }, { times: 1 });
    await page.route(lookup, async route => { await held; await route.continue(); });
    try {
      const checking = page.waitForRequest(lookup);
      await page.goto('/compose?board=general', { waitUntil: 'domcontentloaded' });
      await ready(page, TOPIC);
      await checking;
      await page.locator('.compose-title-input').fill('General plans');
    } finally { answer(); }
    const conflict = page.getByRole('region', { name: 'Draft conflict' });
    await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText('General plans');
    await expect(conflict.getByRole('region', { name: 'On the server' })).toContainText('Wool, always.');
    await expect(editor(page, TOPIC)).toHaveText('');
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('General');
    await expect(conflict.getByRole('link', { name: 'Resume account draft' })).toHaveCount(0);
    await conflict.getByRole('button', { name: 'Use account copy' }).click();
    await expect(page.locator('[data-compose-board-select]')).toHaveValue('');
    await expect(page.locator('.compose-title-input')).toHaveValue('Which socks?');
    await expect(editor(page, TOPIC)).toHaveText('Wool, always.');
  });

  test('a late account draft from an unlisted board can be resumed from the conflict beside the new title', async ({ page, browser, baseURL }) => {
    let answer = () => {};
    const held = new Promise<void>(resolve => { answer = resolve; });
    const endpoint = '**/api/drafts/~2Fthreads';
    await page.route(endpoint, async route => {
      if (route.request().method() === 'GET') { await held; }
      await route.continue();
    }, { times: 1 });
    // Only the session travels to the other browser. Its device draft must not
    // enter the checks in the General writer through shared localStorage.
    const other = await browser.newPage({ baseURL, storageState: { cookies: await page.context().cookies(), origins: [] } });
    let board: string;
    try {
      const checking = page.waitForRequest(endpoint);
      await page.goto('/compose?board=general', { waitUntil: 'domcontentloaded' });
      await ready(page, TOPIC);
      await checking;
      board = await beginTopic(other, 'Saved to your account', 'phone-unlisted&origin=board');
      await page.locator('.compose-title-input').fill('General plans');
    } finally { answer(); await other.close(); }
    const conflict = page.getByRole('region', { name: 'Draft conflict' });
    const server = conflict.getByRole('region', { name: 'On the server' });
    await expect(conflict.getByRole('region', { name: 'In this browser' })).toContainText('General plans');
    await expect(server.locator('[data-draft-field="board_id"]')).toContainText('Camp plans');
    await expect(server).toContainText('Which socks?');
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('General');
    await expect(page.locator('.compose-title-input')).toHaveValue('General plans');
    await expect(editor(page, TOPIC)).toHaveText('');
    const resume = conflict.getByRole('link', { name: 'Resume account draft' });
    await expect(resume).toHaveCSS('background-color', BLUE);
    await expect(conflict.getByRole('button', { name: 'Overwrite account copy' })).toHaveCSS('background-color', NONE);
    await resume.click();
    await expectResumedTopic(page, board);
  });

  test('a title entered before the script loads stays separate from an unlisted board device draft', async ({ page }) => {
    const board = await beginTopic(page, 'Saved to your account', 'phone-unlisted&origin=board');
    await discardAccountTopic(page);
    await typeBeforeScript(page, 'General plans');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText('Device draft for #Camp plans');
    await expect(ask.getByRole('link', { name: 'Resume device draft' })).toBeVisible();
    await expect(page.locator('.compose-title-input')).toHaveValue('General plans');
    await expect(editor(page, TOPIC)).toHaveText('');
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('General');
    await expectTopicCopies(page, board, 'Which socks?', 'Wool, always.', false);
  });

  test('changing boards after using the account copy saves and submits the new destination and words', async ({ page }) => {
    await beginTopic(page, 'Saved to your account', 'feedback', 'Feedback plans', 'Notes for Feedback.');
    await discardAccountTopic(page);
    await typeBeforeScript(page, 'General plans', true);
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask).toContainText('#Feedback');
    await ask.getByRole('button', { name: 'Discard previous draft and start here' }).click();
    const conflict = page.locator('.composer-draft-sync.is-conflict');
    await conflict.getByRole('button', { name: 'Use account copy' }).click();
    const title = page.locator('.compose-title-input'), board = page.locator('[data-compose-board-select]');
    await expect(title).toHaveValue('Which socks?');
    await expect(editor(page, TOPIC)).toHaveText('Wool, always.');
    await expect(board.locator('option:checked')).toHaveText('General');
    const [destination] = await board.selectOption({ label: 'Field notes' });
    await title.fill('Socks for rainy walks');
    await expectTopicCopies(page, destination!, 'Socks for rainy walks', 'Wool, always.');
    await page.locator(`${TOPIC.form} .composer-send`).click();
    await expect(page).toHaveURL(/\/t\/\d+/);
    await expect(page.locator('.thread-head .page-back')).toHaveAttribute('href', at.board);
    await expect(page.locator('.thread-head h1')).toHaveText('Socks for rainy walks');
    await expect(page.locator('.post-op .post-body')).toContainText('Wool, always.');
  });

  for (const copy of ['account', 'device', 'device without sync'] as const) {
    test(`a title typed before the composer script loads survives recovery of another board's ${copy} draft`, async ({ page }) => {
      if (copy === 'device without sync') { setFeature('server_drafts', false); }
      try { await earlyRecovery(page); }
      finally { if (copy === 'device without sync') { setFeature('server_drafts', null); } }
    });

    async function earlyRecovery(page: Page) {
      // For the device case drop only the account copy before requesting the
      // next page. The device copy is still there when the script runs.
      if (copy === 'device') {
        await beginTopic(page, 'Saved to your account');
        await discardAccountTopic(page);
      }
      if (copy === 'device without sync') { await beginTopic(page, 'Saved on this device'); }
      const release = await holdComposerScript(page);
      const dialogs: string[] = [];
      page.on('dialog', async dialog => { dialogs.push(dialog.type()); await dialog.dismiss(); });
      const title = page.locator('.compose-title-input');
      try {
        await page.goto('/compose?board=feedback', { waitUntil: 'commit' });
        await title.click();
        await title.fill('A bench by the lake');
        if (copy === 'account') { await saveAccountTopic(page); }
      } finally { release(); }
      await ready(page, TOPIC);
      if (copy === 'account') {
        const both = page.locator('.composer-draft-sync.is-conflict');
        await expect(both.getByRole('region', { name: 'In this browser' })).toContainText('A bench by the lake');
        await expect(both.getByRole('region', { name: 'On the server' })).toContainText('Which socks?');
      } else {
        const ask = page.getByRole('region', { name: 'Topic draft recovery' });
        await expect(ask).toContainText('Which socks?');
        await ask.getByRole('button', { name: 'Discard previous draft and start here' }).click();
        await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText(copy === 'device' ? 'Saved to your account' : 'Saved on this device');
        await page.reload();
        await ready(page, TOPIC);
      }
      await expect(title).toHaveValue('A bench by the lake');
      await expect(editor(page, TOPIC)).toHaveText('');
      await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
      await title.focus();
      await expect(title).toBeFocused();
      expect(dialogs).toEqual([]);
    }
  }

  test('a board chosen before the composer script loads survives an account conflict', async ({ page }) => {
    const release = await holdComposerScript(page);
    try {
      await page.goto('/compose?board=feedback', { waitUntil: 'commit' });
      await page.locator('[data-compose-board-select]').selectOption({ label: 'General' });
      await saveAccountTopic(page);
    } finally { release(); }
    await ready(page, TOPIC);
    const both = page.locator('.composer-draft-sync.is-conflict');
    await expect(both.getByRole('region', { name: 'In this browser' })).toContainText('General');
    await expect(both.getByRole('region', { name: 'On the server' })).toContainText('Field notes');
    await expect(page.locator('[data-compose-board-select] option:checked')).toHaveText('General');
  });

  test('sets the two versions of a draft beside each other on a ground of their own', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('.compose-title-input').fill('Boots that dry overnight');
    await editor(page, TOPIC).click();
    await page.keyboard.insertText('Kept in the account.');
    await expect(page.locator(`${TOPIC.form} [data-writing-status]`)).toContainText('Saved to your account');
    await page.goto('/drafts');
    await page.evaluate(() => {
      Object.keys(localStorage).filter((key) => key.startsWith('rb-')).forEach((key) => localStorage.removeItem(key));
      localStorage.setItem('rb-draft:perry:/threads', 'Kept on this device.');
    });
    await TOPIC.open(page);
    const conflict = '.composer-draft-sync.is-conflict', { left, right } = await column(page, TOPIC, 1280);
    await expect(page.locator(conflict)).toBeVisible();
    const { ground, says } = await drawn(page, { ground: conflict, says: `${conflict} p` });
    const [mine, theirs] = await rowsOf(page, `${conflict} [role=region]`, { box: '' });
    expect([ground!.left, ground!.right].map(Math.round), 'it is as wide as the column').toEqual([left, right].map(Math.round));
    expect(says!.left - ground!.left, 'its words keep clear of its edge').toBe(12);
    expect([mine!.box!.left - ground!.left, ground!.right - theirs!.box!.right]).toEqual([12, 12]);
    level(mine!.box!, theirs!.box!, 'the two versions', 1);
    const settle = page.locator(`${conflict} .composer-draft-sync-actions button`);
    expect(await settle.count()).toBeGreaterThan(1);
    for (const button of await settle.all()) { await expect(button, 'what settles it is in sight while they are compared').toBeInViewport({ ratio: 1 }); }
  });

  test('is not drawn before its scripts have arranged it, so nothing jumps', async ({ page }) => {
    await page.addInitScript(() => {
      const moved: string[] = [];
      (window as unknown as { moved: string[] }).moved = moved;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; sources: Array<{ node: Element | null }> }>) {
          if (!entry.hadRecentInput) { moved.push(`${entry.value.toFixed(4)} ${entry.sources.map(({ node }) => (node as HTMLElement | null)?.className ?? '').join(', ')}`); }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const release = await holdScripts(page);
    await page.goto('/compose?board=phone-rows', { waitUntil: 'commit' });
    await expect(page.locator('.writing-page-heading h1')).toBeVisible();
    await expect(page.locator(TOPIC.form)).toBeHidden();
    release();
    await ready(page, TOPIC);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
  });

  test.describe('by touch', () => {
    test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

    test('has whole targets, and fields that a tablet doesn\'t zoom in on', async ({ page }) => {
      await TOPIC.open(page);
      const small = await page.locator(TOPIC.holder).locator('a[href], button, select, input:not([type=hidden]), summary').evaluateAll((all) => all.filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1).flatMap((el) => {
        const { width, height } = el.getBoundingClientRect();
        return width >= 44 && height >= 44 ? [] : [`${(el.getAttribute('aria-label') ?? el.textContent!).trim().replace(/\s+/g, ' ').slice(0, 40) || el.className} ${Math.round(width)}x${Math.round(height)}`];
      }));
      expect(small).toEqual([]);
      const sizes = await page.locator(TOPIC.holder).locator('select, input:not([type=hidden], [type=checkbox]), .ProseMirror').evaluateAll((all) => all.filter((el) => el.checkVisibility()).map((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
      for (const name of ['Format', 'Insert']) {
        await page.locator(TOPIC.form).getByRole('button', { name, exact: true }).tap();
        const menu = page.locator(TOPIC.form).getByRole('group', { name, exact: true });
        await expect(menu).toBeVisible();
        const heights = await menu.getByRole('button').evaluateAll(choices => choices.map(choice => choice.getBoundingClientRect().height));
        expect(heights.length).toBeGreaterThan(1);
        expect(Math.min(...heights), name).toBeGreaterThanOrEqual(44);
        await page.keyboard.press('Escape');
      }
    });
  });
});

test.describe('a full-screen reply', () => {
  test('returning to an empty reply keeps its tools after the mouse release settles', async ({ page }) => {
    const now = Date.now();
    await page.clock.install({ time: now });
    await REPLY.open(page);
    await page.clock.pauseAt(now + 30000);
    await page.locator(REPLY.back).click();
    await expect(page.locator(REPLY.form)).toHaveAttribute('data-writing-layout', 'inline');
    // WebKit can deliver the disclosure toggle before the pointerup fallback.
    await page.clock.runFor(50);
    await expect(editor(page, REPLY)).toBeFocused();
    await expect(page.locator('#reply .composer-actions-bar .composer-send')).toBeVisible();
    await page.locator('.thread-conversation .post-body').first().click();
    await page.clock.runFor(50);
    await expect(page.locator('#reply .composer-actions-bar .composer-send')).toBeHidden();
  });

  test('Back to topic keeps the line being edited in view in the smaller reply box', async ({ page }) => {
    await REPLY.open(page);
    await write(page, REPLY, 40);
    await expect.poll(() => lastLineVisible(page, REPLY)).toBe(true);
    await page.locator(REPLY.back).click();
    await expect(page.locator(REPLY.form)).toHaveAttribute('data-writing-layout', 'inline');
    await expect(editor(page, REPLY)).toBeFocused();
    // Wait for the dock's own height limit to take effect. The first frame
    // can still have the full page's scroll offset and a taller editor.
    await expect.poll(() => page.locator('.thread-dock').evaluate((dock) => dock.clientHeight))
      .toBeLessThanOrEqual(23 * 16);
    await expect.poll(() => lastLineVisible(page, REPLY)).toBe(true);
    await expect(page.locator('#reply .composer-actions-bar .composer-send')).toBeInViewport();
  });

  test('keeps what it answers beside it where there is room, and behind the topic\'s name where there isn\'t', async ({ page }) => {
    for (const width of [1920, 1280, BESIDE]) {
      await page.setViewportSize({ width, height: 800 });
      await REPLY.open(page);
      const where = `${width}px`, on = await parts(page, REPLY), { answers } = await drawn(page, { answers: '.writing-reference-body' });
      expect(answers!.left, `${where}: beside the column`).toBeCloseTo(on.words.right + 32, 0);
      expect(answers!.top, where).toBeCloseTo(on.line.top, 0);
      expect(answers!.right, where).toBeLessThanOrEqual(width - 32);
      expect(answers!.width, where).toBeGreaterThanOrEqual(260);
      await expect(page.locator('.writing-reference-body')).toContainText('View full discussion');
      await page.locator('.writing-reference > summary').click();
      await expect(page.locator('.writing-reference-body')).toBeHidden();
      expect((await parts(page, REPLY)).words.left, `${where}: the column stays`).toBe(on.words.left);
    }
    await page.setViewportSize({ width: 1024, height: 800 });
    await REPLY.open(page);
    const body = page.locator('.writing-reference-body'), before = await parts(page, REPLY);
    await expect(body).toBeHidden();
    await page.locator('.writing-reference > summary').click();
    await expect(body).toBeVisible();
    const over = (await body.boundingBox())!, on = await parts(page, REPLY);
    expect(over.y).toBeGreaterThanOrEqual(on.line.bottom - 1);
    expect([on.tools.top, on.words.top], 'laid over the tools and the words').toEqual([before.tools.top, before.words.top]);
    await page.keyboard.press('Escape');
    await expect(body).toBeHidden();
    await expect(page.locator('.writing-reference > summary')).toBeFocused();
    await page.keyboard.press('Enter');
    await body.getByRole('button', { name: 'View full discussion' }).click();
    await expect(page.locator('#reply')).toHaveAttribute('data-writing-layout', 'inline');
  });

  test('an enlarged reply keeps its original topic available without a narrow permanent column', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await REPLY.open(page);
    const excerpt = page.locator('.writing-reference-body'), toggle = page.locator('.writing-reference > summary');
    await expect(excerpt).toBeInViewport();
    await enlarge(page);
    await expect(excerpt).toBeHidden();
    const before = await parts(page, REPLY);
    expect(before.words.width).toBeGreaterThanOrEqual(740);
    await toggle.press('Enter');
    await expect(excerpt).toBeVisible();
    expect((await excerpt.boundingBox())!.width).toBeGreaterThanOrEqual(600);
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(excerpt).toBeHidden();
    await page.evaluate(() => { document.documentElement.style.removeProperty('font-size'); });
    await expect(excerpt).toBeInViewport();
    expect((await parts(page, REPLY)).words.width).toBeCloseTo(before.words.width, 0);
  });

  test('keeps the words, the place in them and the topic\'s place while it opens and closes', async ({ page }) => {
    await page.goto(at.mine);
    await expect(editor(page, REPLY)).toBeVisible();
    await page.locator('#reply .composer-box').click();
    await page.keyboard.insertText('Wool, always.');
    await page.keyboard.press('ArrowLeft');
    const place = await page.evaluate(() => window.scrollY);
    await page.locator(REPLY.back).click();
    await ready(page, REPLY);
    await expect(editor(page, REPLY)).toBeFocused();
    await page.keyboard.insertText(' and thick');
    await expect(editor(page, REPLY)).toHaveText('Wool, always and thick.');
    await page.locator(REPLY.back).click();
    await expect(page.locator('#reply')).toHaveAttribute('data-writing-layout', 'inline');
    await expect(editor(page, REPLY)).toHaveText('Wool, always and thick.');
    expect(await page.evaluate(() => window.scrollY)).toBe(place);
  });
});

test.describe('a full-screen correction', () => {
  test('says that it is only in this tab, and asks before it goes', async ({ page }) => {
    await EDIT.open(page);
    await editor(page, EDIT).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(' Wool, always.');
    const note = page.locator(`${EDIT.form} .post-edit-lifetime`);
    await expect(note).toContainText('Unsaved changes');
    const on = await parts(page, EDIT), said = (await drawn(page, { said: `${EDIT.form} .post-edit-lifetime` })).said!;
    level(said, on.foot, 'at the foot');
    expect([said.left, on.foot.height], 'on one line, at its start').toEqual([on.words.left, 44]);
    expect(await scrolls(page, EDIT)).toBeLessThanOrEqual(0);
    await page.locator(`${EDIT.form} .composer-cancel`).click();
    const ask = page.locator('.post-edit-dirty-confirm');
    await expect(ask).toBeVisible();
    const asked = (await ask.boundingBox())!;
    expect(asked.y + asked.height).toBeLessThanOrEqual(801);
    expect(await outOfReach(ask)).toEqual([]);
    await ask.getByRole('button', { name: /^Keep/ }).click();
    await expect(editor(page, EDIT)).toContainText('Wool, always.');
  });

});

test('emoji to choose from open under the tools on each of them', async ({ page }) => {
  for (const [title, writer] of PAGES) {
    for (const height of [800, 520]) {
      await page.setViewportSize({ width: 1280, height });
      await writer.open(page);
      const where = `${title} at ${height}px`;
      await expect(page.locator(writer.form).getByRole('button', { name: 'Insert', exact: true })).toBeVisible();
      await chooseInsert(page.locator(writer.form), 'emoji');
      const dialog = page.getByRole('dialog', { name: /emoji/i });
      await expect(dialog).toBeVisible();
      const box = (await dialog.boundingBox())!, on = await parts(page, writer);
      expect(box.y, `${where}: under the tools`).toBeGreaterThanOrEqual(on.tools.bottom);
      expect(box.y + box.height, where).toBeLessThanOrEqual(height);
      expect(await outOfReach(dialog), where).toEqual([]);
    }
  }
});

/** New topic before, or without, the script that arranges it: the same fields in the same order, each in its box, down to Create topic on the first screen. */
async function plainForm(page: Page) {
  for (const [width, url] of [[1280, '/compose?board=phone-rows'], [1024, '/compose?board=phone-rows'], [861, '/compose?board=phone-rows'], [1280, '/compose?board=phone-rows&origin=board']] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(url);
    const where = `${url} at ${width}px`, side = await column(page, TOPIC, width);
    const on = await drawn(page, {
      back: TOPIC.back, name: TOPIC.name, title: '.compose-title-input', board: ':is(.compose-board-select, .writing-fixed-board)', post: '.compose-board-helper', tags: '.composer-tags', words: `${TOPIC.form} textarea.composer-input`, send: `${TOPIC.form} .composer-send`,
    });
    level(on.name!, LINE, `${where}: the same first line`, 1);
    level(on.back!, LINE, where, 1);
    (['title', 'board', 'tags', 'words', 'send'] as const).reduce((above, name) => { expect(on[name]!.top, `${where}: ${name} under ${above}`).toBeGreaterThanOrEqual(on[above]!.bottom - 1); return name; });
    for (const name of ['title', 'words'] as const) {
      expect(on[name]!.left, `${where}: ${name} in the column`).toBeGreaterThanOrEqual(side.left);
      expect(on[name]!.right, `${where}: ${name} in the column`).toBeLessThanOrEqual(side.right);
    }
    if (width < 1024 && on.post!.top >= on.board!.bottom - 1) { expect(on.tags!.top, `${where}: who can post stands under the board, where there is no room`).toBeGreaterThanOrEqual(on.post!.bottom); }
    else { level(on.post!, middle(on.board!), `${where}: who can post stands beside the board`, 1); }
    expect(on.tags!.right, `${where}: the tags in the column`).toBeLessThanOrEqual(side.right);
    const choices = (await rowsOf(page, '.composer-tags-primary .composer-tag-choice', { box: '' })).map(({ box }) => box!);
    level(choices[0]!, choices[1]!, `${where}: tags stand side by side`, 1);
    expect(Math.min(...choices.map(({ height }) => height)), `${where}: whole targets`).toBeGreaterThanOrEqual(44);
    expect(await page.locator('.compose-title-input').evaluate((el) => getComputedStyle(el).borderTopWidth), `${where}: fields keep their boxes`).not.toBe('0px');
    expect(on.send!.height, where).toBeGreaterThanOrEqual(44);
    // A narrow window gives the tags one more line; what is typed there is still in view.
    expect(width < 1024 ? on.words!.top + 160 : on.send!.bottom, `${where}: Create topic is on the first screen`).toBeLessThanOrEqual(800);
    expect(await sideways(page), where).toBeLessThanOrEqual(0);
    expect(await smallestText(page, TOPIC.holder), where).toBeGreaterThanOrEqual(14);
    expect(await splitWords(page, TOPIC.holder), where).toEqual([]);
    const cut = await page.locator('.app-shell, .main').evaluateAll((boxes) => boxes.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.className));
    expect(cut, `${where}: the page scrolls as one, to its last line`).toEqual([]);
  }
}

async function plainDraftRecovery(page: Page) {
  await page.goto('/compose?board=phone-rows');
  await saveAccountTopic(page);
  await page.goto('/c/general');
  await pressNew(page);
  const notice = page.getByRole('region', { name: 'Existing topic draft on another board' });
  await expect(notice).toContainText('Which socks?');
  await expect(page.getByText('Writing paused')).toBeVisible();
  await expect(notice.getByRole('link', { name: 'Resume draft in #Field notes' })).toHaveAttribute('href', /^\/compose\?draft=\d+$/);
  await expect(notice.getByRole('link', { name: 'Go back' })).toHaveAttribute('href', '/c/general');
  await expect(page.locator('.compose-title-input')).toBeDisabled();
  await expect(page.locator(`${TOPIC.form} .composer-send`)).toBeDisabled();
  await notice.getByRole('button', { name: /Discard/ }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.writing-fixed-board')).toHaveText('General');
  await expect(page.locator('.compose-title-input')).toBeEditable();
}

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('New topic is a plain form in the same column', async ({ page }) => { await plainForm(page); });
  test('native Create topic stays usable for validation and fills when the required words are present', async ({ page }) => {
    await page.goto('/compose?board=phone-rows');
    const title = page.locator('.compose-title-input'), body = page.locator(`${TOPIC.form} textarea.composer-input`);
    const send = page.locator(`${TOPIC.form} .composer-send`);
    await expect(send).toBeEnabled();
    await expect(send).toHaveCSS('color', BLUE);
    await body.fill('We could meet at the station.');
    await expect(send).not.toHaveCSS('background-color', BLUE);
    await send.click();
    await expect(title).toBeFocused();
    await title.fill('Where shall we meet?');
    await expect(title).toHaveCSS('font-weight', '700');
    expect(parseFloat(await style(title, 'font-size'))).toBeGreaterThan(parseFloat(await style(body, 'font-size')));
    await page.mouse.move(0, 0);
    await expect(send).toHaveCSS('background-color', BLUE);
  });
  test('the Update board button leaves room to read the board at twice the text size', async ({ page }) => {
    await page.setViewportSize({ width: 861, height: 800 });
    await page.goto('/compose?board=phone-rows');
    await enlarge(page);
    await expect(page.locator('.forum-bar')).toHaveCSS('height', '101px');
    const title = page.locator('.compose-title-input');
    await title.fill('Where should we meet for the next walk?');
    expect(await title.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(parseFloat(await style(title, 'font-size'))).toBeGreaterThanOrEqual(34);
    const selector = page.locator('select.compose-board-select');
    const room = await selector.evaluate((select: HTMLSelectElement) => {
      const style = getComputedStyle(select);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      return select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        - pen.measureText(select.selectedOptions[0].text.trim()).width;
    });
    expect(room, 'the full board name fits before the chevron').toBeGreaterThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'Update board' })).toBeInViewport();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
  test('New on a populated board asks about another board’s account draft', async ({ page }) => { await plainDraftRecovery(page); });
});

test('New on a populated board asks about another board’s account draft with the editor off', async ({ page }) => {
  setFeature('rich_composer', false);
  try { await plainDraftRecovery(page); } finally { setFeature('rich_composer', null); }
});

test('New topic is a plain form at once when the forum\'s editor is switched off', async ({ page }) => {
  setFeature('rich_composer', false);
  try {
    await plainForm(page);
    await page.goto('/compose?board=phone-rows', { waitUntil: 'commit' });
    // No script will arrange it, so it doesn't wait for one.
    expect(await page.locator(`${TOPIC.form} .composer-send`).evaluate((el) => el.checkVisibility({ visibilityProperty: true }))).toBe(true);
    expect(await page.locator(TOPIC.form).evaluate((el) => el.getAnimations().length)).toBe(0);
  } finally { setFeature('rich_composer', null); }
});

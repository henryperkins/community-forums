import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseInsert, emulateSoftwareKeyboard, openPostingIdentity, switchEditorMode } from './composer-discussion-helpers';
import {
  NAME_ROW, PHONES, crushedLines, drawn, drawnWords, enlarge, fixture, middle, overlaps, shot, sideways, signInAs, smallestText, splitWords, writerButtons, zoomedFields,
  type Fixture, type Rect,
} from './phone-layout-helpers';
import { setWysiwygComposer } from './thread-member-safety-helpers';

/**
 * The pages a member writes on, in the phone layout (ADR 0077): New topic, a
 * reply opened with Expand, and a correction opened with Expand.
 *
 * All three are one page: its name with the way back and the action that ends
 * it, one line that says where the words go and who is writing, the words, and
 * the tools at the foot of the screen. The words take what is left, scroll by
 * themselves, and have no box.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', contextOptions: { reducedMotion: 'reduce' } });

const LINE = 44;
/** A line of the form keeps its rule under it, and the first one a rule over it too. */
const FIELD = 48;

let at: Fixture;

type Writer = {
  form: string; name: string; back: string; action: string; line: string; where: string; who: string;
  says: { name: string; back: RegExp; action: string; where: string };
  tools: string[];
  open: (page: Page) => Promise<void>;
};

const TOPIC: Writer = {
  form: '#compose-topic-form', name: '.writing-page-heading h1', back: '.compose-back-link', action: '#compose-topic-form .composer-send',
  line: '#compose-topic-form .writing-context-line', where: '.compose-details-summary', who: '#compose-topic-form .writing-identity',
  says: { name: 'New topic', back: /^Back to #?Field notes$/, action: 'Create topic', where: 'Field notes · Add tags' },
  tools: ['Bold', 'Italic', 'Format', 'Insert', 'Preview'],
  open: async (page) => {
    await page.goto(`/compose?board=phone-rows&origin=board&return=${encodeURIComponent(at.board)}`);
    await expect(page.locator(TOPIC.form)).toHaveAttribute('data-writing-layout', 'page');
    await expect(editor(page, TOPIC)).toBeVisible();
  },
};

const REPLY: Writer = {
  form: '#reply', name: '.reply-expand-heading', back: '[data-reply-expand-disclosure] > summary', action: '#reply .composer-send',
  line: '#reply .writing-context-line', where: '#reply .writing-reference > summary', who: '#reply .writing-identity',
  says: { name: 'Write a reply', back: /^Back to topic$/, action: 'Reply', where: 'Boots or shoes for wet ground' },
  tools: ['Bold', 'Italic', 'Format', 'Insert', 'Preview'],
  open: async (page) => {
    await page.goto(at.mine);
    // Focusing the native field during the import intentionally keeps it in source mode.
    await expect(editor(page, REPLY)).toBeVisible();
    await page.locator('#reply .composer-box').tap();
    await expect(page.locator('#reply')).toHaveClass(/is-expanded/);
    await page.locator(REPLY.back).tap();
    await expect(page.locator(REPLY.form)).toHaveAttribute('data-writing-layout', 'page');
  },
};

const EDIT: Writer = {
  form: '.post-edit[open] .writing-form', name: '.post-edit[open] .post-edit-title', back: '.post-edit[open] .writing-edit-view > summary',
  action: '.post-edit[open] .composer-send', line: '.post-edit[open] .writing-edit-line', where: '.post-edit[open] .writing-edit-topic', who: '.post-edit[open] .writing-edit-author',
  says: { name: 'Edit your post', back: /^Back to topic$/, action: 'Save changes', where: 'Boots or shoes for wet ground' },
  tools: ['Format', 'Insert', 'Preview', 'Cancel'],
  open: async (page) => {
    await page.goto(at.mine);
    // The editor initializes inside the closed disclosure.
    await expect(page.locator('.post-op .post-edit .ProseMirror')).toBeAttached();
    await page.locator('.post-op .post-menu > summary').tap();
    await page.locator('.post-op .post-menu').getByRole('button', { name: 'Edit', exact: true }).tap();
    await page.locator(EDIT.back).tap();
    await expect(page.locator(EDIT.form)).toHaveAttribute('data-writing-layout', 'page');
  },
};

const PAGES: Array<[string, Writer]> = [['New topic', TOPIC], ['a full-screen reply', REPLY], ['a full-screen edit', EDIT]];

const FOOT = (writer: Writer) => `${writer.form} .composer-actions-bar`;
const WORDS = (writer: Writer) => `${writer.form} .composer-input-wrap`;
const STATUS = (writer: Writer) => `${writer.form} [data-writing-status]`;
const editor = (page: Page, writer: Writer): Locator => page.locator(`${writer.form} .ProseMirror`);

const parts = async (page: Page, writer: Writer) => await drawn(page, {
  back: writer.back, name: writer.name, action: writer.action, line: writer.line, where: writer.where, who: writer.who, words: WORDS(writer), foot: FOOT(writer),
}) as Record<'back' | 'name' | 'action' | 'line' | 'where' | 'who' | 'words' | 'foot', Rect>;

/** No draft of an earlier check is left in the account or on the device. */
async function forget(page: Page) {
  await page.goto('/drafts');
  const token = await page.locator('[name=_token]').first().inputValue();
  for (const key of ['~2Fthreads', `~2Ft~2F${at.mine.match(/\d+/)![0]}~2Freply`]) {
    expect((await page.request.post(`/api/drafts/${key}/discard`, { form: { _token: token } })).ok()).toBe(true);
  }
  await page.evaluate(() => { Object.keys(localStorage).filter((key) => key.startsWith('rb-')).forEach((key) => localStorage.removeItem(key)); });
}

/** How far the page itself scrolls; the words scroll inside it. */
const pageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
/** How far what holds the writing page scrolls. */
const holderScroll = (page: Page, writer: Writer) => page.locator(writer.form).evaluate((form) => {
  const holder = form.closest('.compose-surface, .reply-composer-stage, .post-edit')!;
  return holder.scrollHeight - holder.clientHeight;
});

test.beforeAll(() => { at = fixture('setup'); setWysiwygComposer(true); });
test.afterAll(() => { fixture('cleanup'); setWysiwygComposer(false); });

test.describe('a page to write on', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await forget(page);
  });

  for (const [title, writer] of PAGES) {
    test(`${title}: its name, where and who, the words, and the tools at the foot`, async ({ page }) => {
      for (const width of PHONES) {
        await page.setViewportSize({ width, height: 844 });
        await writer.open(page);
        const where = `${width}px`;
        const on = await parts(page, writer);

        // The name is on one line with a way back and the action that ends it.
        for (const name of ['back', 'name', 'action'] as const) { expect(Math.abs(middle(on[name]) - NAME_ROW / 2), `${where}: ${name} on the first line`).toBeLessThanOrEqual(1); }
        expect(Math.min(on.back.width, on.back.height), `${where}: a whole target to go back`).toBeGreaterThanOrEqual(44);
        expect(await drawnWords(page.locator(writer.back)), `${where}: only the arrow is drawn`).toBe('');
        await expect(page.locator(writer.back)).toHaveAccessibleName(writer.says.back);
        expect(on.name.left, `${where}: the name starts after it`).toBeGreaterThanOrEqual(on.back.right - 1);
        expect(on.name.left, `${where}: and where New message's does`).toBeLessThanOrEqual(49);
        const type = await page.locator(writer.name).evaluate((el) => ({ size: getComputedStyle(el).fontSize, weight: getComputedStyle(el).fontWeight, words: el.textContent!.trim() }));
        expect(type, where).toEqual({ size: '19px', weight: '700', words: writer.says.name });
        await expect(page.locator(writer.action)).toHaveAccessibleName(writer.says.action);
        expect(on.action.height, `${where}: a whole target`).toBeGreaterThanOrEqual(44);
        expect(await page.locator(writer.action).evaluate((el) => el.clientHeight - parseFloat(getComputedStyle(el, '::before').top) - parseFloat(getComputedStyle(el, '::before').bottom)), `${where}: drawn smaller than it is`).toBe(36);
        expect(on.action.right, `${where}: the action is at the end`).toBe(width - 8);
        expect(on.name.right, `${where}: the name is not under it`).toBeLessThanOrEqual(on.action.left);

        // One line says where the words go and who is writing.
        expect(on.line.top, `${where}: right under the name`).toBe(NAME_ROW);
        expect(on.line.height, `${where}: one line`).toBeGreaterThanOrEqual(LINE);
        expect(on.line.height, `${where}: one line`).toBeLessThanOrEqual(LINE + 2);
        for (const name of ['where', 'who'] as const) {
          expect(Math.abs(middle(on[name]) - middle(on.line)), `${where}: ${name} on it`).toBeLessThanOrEqual(1);
        }
        expect(on.where.left, `${where}: from the gutter`).toBe(16);
        expect(on.who.right, `${where}: to the gutter`).toBe(width - 16);
        expect(on.who.left, `${where}: not over each other`).toBeGreaterThanOrEqual(on.where.right);
        expect(await drawnWords(page.locator(writer.where)), where).toBe(writer.says.where);
        expect(await drawnWords(page.locator(writer.who)), where).toContain('Perry');

        // The words have no box, and take everything down to the tools.
        const words = await page.locator(WORDS(writer)).evaluate((el) => {
          const box = getComputedStyle(el.closest('.composer-box')!), wrap = getComputedStyle(el), text = getComputedStyle(el.querySelector('.ProseMirror')!);
          return { box: [box.borderTopWidth, box.borderLeftWidth, box.borderTopLeftRadius], wrap: [wrap.borderTopWidth, wrap.borderLeftWidth, wrap.outlineStyle], text: [text.fontSize, text.paddingLeft, text.paddingRight] };
        });
        expect(words, where).toEqual({ box: ['0px', '0px', '0px'], wrap: ['0px', '0px', 'none'], text: ['17px', '16px', '16px'] });
        expect([on.words.left, on.words.right], where).toEqual([0, width]);
        expect(on.words.top, `${where}: right under the lines above`).toBeCloseTo(on.line.bottom + (writer === TOPIC ? FIELD : 0), 0);
        expect(on.words.bottom, `${where}: down to what is under them`).toBeGreaterThanOrEqual(on.foot.top - 60);
        expect(on.words.height, `${where}: most of the screen`).toBeGreaterThanOrEqual(600);

        // The tools are one line at the foot of the screen.
        const tools = await writerButtons(page, writer.form);
        expect(tools.map((tool) => tool.name.replace(/ \(.+\)$/, '')), where).toEqual(width > 360 || writer === EDIT ? writer.tools : writer.tools.slice(2));
        for (const tool of tools) {
          expect(Math.abs(middle(tool) - middle(tools[0])), `${where}: ${tool.name} on that line`).toBeLessThanOrEqual(1);
          expect(tool.height, `${where}: ${tool.name}`).toBeGreaterThanOrEqual(44);
          expect(tool.right, `${where}: ${tool.name} on the screen`).toBeLessThanOrEqual(width);
        }
        expect(overlaps(tools), where).toEqual([]);
        expect(on.foot.bottom, `${where}: at the foot of the screen`).toBe(844);

        if (writer === TOPIC) { expect(await pageScroll(page), `${where}: nothing to scroll`).toBeLessThanOrEqual(0); }
        expect(await holderScroll(page, writer), `${where}: nothing to scroll`).toBeLessThanOrEqual(0);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        for (const part of [writer.form, writer.name]) { expect(await page.locator(part).locator('xpath=..').evaluate((el) => el.scrollWidth - el.clientWidth), `${where}: ${part}`).toBeLessThanOrEqual(0); }
        expect(await smallestText(page, writer.form), where).toBeGreaterThanOrEqual(14);
        const typed = await zoomedFields(page);
        expect(typed.fields, where).toBeGreaterThan(0);
        expect(typed.small, `${where}: an iPhone does not zoom in`).toEqual([]);
        await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-${width}`);
      }
    });

    test(`${title}: a long text scrolls by itself, and the tools stay where they are`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await writer.open(page);
      const before = await parts(page, writer);
      await editor(page, writer).tap();
      await page.keyboard.press('Control+End');
      for (let i = 1; i <= 24; i++) { await page.keyboard.type(`Line ${i} of what I packed.`); await page.keyboard.press('Enter'); }
      await page.keyboard.type('The last line.');
      if (writer !== EDIT) { await expect(page.locator(STATUS(writer))).toContainText('Saved to your account'); }
      const after = await parts(page, writer);
      expect(after.foot, 'the tools do not move').toEqual(before.foot);
      expect(after.words.top, 'nor do the words').toBe(before.words.top);
      expect(await holderScroll(page, writer)).toBeLessThanOrEqual(0);
      expect(await page.locator(writer.form).evaluate((form) => {
        const text = form.querySelector('.ProseMirror')!, box = text.getBoundingClientRect(), last = text.querySelector(':scope > p:last-of-type')!.getBoundingClientRect();
        return { scrolls: text.scrollHeight > text.clientHeight, seen: last.top >= box.top - 1 && last.bottom <= box.bottom + 1 };
      }), 'the line being written is in view').toEqual({ scrolls: true, seen: true });
      if (writer !== EDIT) {
        // What became of the draft is said between the words and the tools.
        const line = (await drawn(page, { status: STATUS(writer), discard: `${STATUS(writer)} [data-composer-discard-slot] .composer-discard` })) as Record<'status' | 'discard', Rect>;
        expect(line.status.bottom, 'above the tools').toBeCloseTo(after.foot.top, 0);
        expect(line.status.top, 'under the words').toBeCloseTo(after.words.bottom, 0);
        expect(line.discard.height, 'a whole target').toBeGreaterThanOrEqual(44);
        expect(line.discard.right, 'at the gutter').toBeLessThanOrEqual(374);
      }
      await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-long`);
    });

    test(`${title}: Preview takes the text's place, and Write gives it back`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await writer.open(page);
      await editor(page, writer).tap();
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' Wool, always.');
      if (writer !== EDIT) { await expect(page.locator(STATUS(writer))).toContainText('Saved to your account'); }
      const before = await parts(page, writer);
      const toggle = page.locator(`${writer.form} .composer-preview-toggle`);
      await toggle.tap();
      await expect(toggle).toHaveAccessibleName('Write');
      const pane = page.locator(`${writer.form} .composer-preview`);
      await expect(pane).toContainText('Wool, always.');
      await expect(editor(page, writer)).toBeHidden();
      const shown = await drawn(page, { pane: `${writer.form} [data-composer-after-box]`, foot: FOOT(writer), line: writer.line }) as Record<'pane' | 'foot' | 'line', Rect>;
      expect(shown.pane.top, 'where the words were').toBeCloseTo(before.words.top, 0);
      expect(shown.pane.height, 'and as much room').toBeCloseTo(before.words.height, -1);
      expect(shown.foot, 'the tools do not move').toEqual(before.foot);
      expect(await pane.evaluate((el) => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).fontSize]), 'no box, and the type of the words').toEqual(['0px', '17px']);
      await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-preview`);

      await toggle.tap();
      await expect(editor(page, writer)).toBeFocused();
      await page.keyboard.type(' Two pairs.');
      await expect(editor(page, writer)).toContainText('Wool, always. Two pairs.');
      await toggle.tap();
      await expect(pane).toContainText('Two pairs.');
      // It is a look at one text, not a way to work: the next page starts with the words.
      await writer.open(page);
      await expect(editor(page, writer)).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(await page.evaluate(() => localStorage.getItem('rb-composer:preview'))).toBeNull();
    });

    test(`${title}: the formatting row, once asked for, has a line of its own`, async ({ page }) => {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 664 });
        await forget(page);
        await writer.open(page);
        const where = `${width}px`, form = page.locator(writer.form), before = await parts(page, writer);
        const offer = form.getByRole('menuitemcheckbox', { name: 'Show formatting row' }).or(form.getByText('Show formatting row', { exact: true }));
        // Where the row is part of the tools already, the first press puts it away.
        for (let i = 0; i < 2 && await form.getAttribute('data-composer-format-row') !== 'open'; i++) {
          await form.getByRole('button', { name: 'Format', exact: true }).tap();
          await offer.first().tap();
        }
        await expect(form).toHaveAttribute('data-composer-format-row', 'open');
        await expect(form.locator('.composer-toolbar')).toBeVisible();
        const row = (await drawn(page, { row: `${writer.form} .composer-toolbar` })).row!;
        const tools = await writerButtons(page, writer.form), inRow = tools.filter((tool) => tool.top >= row.top - 1 && tool.bottom <= row.bottom + 1), rest = tools.filter((tool) => !inRow.includes(tool));
        expect(inRow.length, `${where}: more than Bold and Italic`).toBeGreaterThan(4);
        expect(rest.map((tool) => tool.name.replace(/ \(.+\)$/, '')), `${where}: the other tools keep theirs`).toEqual(expect.arrayContaining(['Format', 'Insert', 'Preview']));
        for (const tool of rest) { expect(Math.abs(middle(tool) - middle(rest[0])), `${where}: ${tool.name}`).toBeLessThanOrEqual(1); }
        for (const tool of tools) { expect(tool.height, `${where}: ${tool.name}`).toBeGreaterThanOrEqual(44); }
        expect(overlaps(tools), where).toEqual([]);
        const on = await parts(page, writer);
        expect(on.foot.bottom, `${where}: at the foot of the screen`).toBe(664);
        expect(on.foot.height - before.foot.height, `${where}: one line more`).toBeCloseTo(row.height, -1);
        expect(on.words.height, `${where}: most of the screen is for the words`).toBeGreaterThanOrEqual(320);
        expect(await holderScroll(page, writer), where).toBeLessThanOrEqual(0);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-row-${width}`);
      }
    });

    test(`${title}: enlarged text keeps every part whole and apart`, async ({ page }) => {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await writer.open(page);
        await enlarge(page);
        const where = `${width}px`;
        await expect.poll(() => page.locator(writer.name).evaluate((el) => getComputedStyle(el).fontSize)).toBe('38px');
        const on = await parts(page, writer);
        expect(overlaps((['back', 'name', 'action', 'where', 'who', 'words', 'foot'] as const).map((name) => ({ name, ...on[name] }))), where).toEqual([]);
        for (const name of ['back', 'name', 'action', 'where', 'who'] as const) {
          expect(on[name].left, `${where}: ${name}`).toBeGreaterThanOrEqual(0);
          expect(on[name].right, `${where}: ${name}`).toBeLessThanOrEqual(width);
        }
        expect(on.words.height, `${where}: room to write`).toBeGreaterThanOrEqual(120);
        expect(on.foot.bottom, `${where}: the tools at the foot`).toBeGreaterThanOrEqual(843);
        const holder = writer === TOPIC ? '.compose-surface' : writer === REPLY ? '.reply-composer-stage' : '.post-edit[open]';
        expect(await splitWords(page, holder), where).toEqual([]);
        expect(await crushedLines(page, holder), where).toEqual([]);
        expect(await sideways(page), where).toBeLessThanOrEqual(0);
        expect(await page.locator(holder).evaluate((el) => el.scrollWidth - el.clientWidth), where).toBeLessThanOrEqual(0);
        await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-enlarged-${width}`);
      }
    });
  }
});

test.describe('above a keyboard', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await emulateSoftwareKeyboard(page, 300);
    await signInAs(page, 'perry@retro.test');
    await forget(page);
  });

  for (const interaction of ['tapping the editor', 'typing', 'inserting text', 'pasting rich text', 'dropping rich text', 'leaving the editor']) {
    test(`a late account reply preserves focus after ${interaction}`, async ({ page }) => {
      await page.setViewportSize({ width: 430, height: 664 });
      const endpoint = '/api/drafts/~2Ft~2F' + at.mine.match(/\d+/)![0] + '~2Freply';
      const saved = await page.request.post(endpoint, { form: {
        _token: await page.locator('[name=_token]').first().inputValue(), draft_id: '0', revision: '0',
        body: 'See you on Monday.', metadata: JSON.stringify({ state: { version: 1, fields: {} } }),
      } });
      expect(saved.ok()).toBe(true);

      let release!: () => void, received!: () => void;
      const hold = new Promise<void>(resolve => { release = resolve; });
      const fetched = new Promise<void>(resolve => { received = resolve; });
      await page.route('**' + endpoint, async route => {
        if (route.request().method() !== 'GET') { return route.continue(); }
        const response = await route.fetch();
        received();
        await hold;
        await route.fulfill({ response });
      });
      await page.goto(at.mine);
      const box = editor(page, REPLY), elsewhere = page.locator('#reply [data-composer-minimize]');
      const rich = interaction === 'pasting rich text' || interaction === 'dropping rich text';
      const insert = interaction === 'inserting text';
      let immediate: string | undefined;
      try {
        await fetched;
        await box.tap();
        await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
        if (interaction === 'typing') {
          await page.keyboard.type('First words');
          await page.keyboard.press('ArrowLeft');
        } else if (insert) {
          // One history item, independent of the timing of individual keys.
          await page.keyboard.insertText('First words');
        } else if (rich) {
          // ProseMirror consumes these events without a native input. Check
          // the submitted value even if the draft request takes >200ms.
          immediate = await box.evaluate(async (el, drop) => {
            const data = new DataTransfer();
            data.setData('text/html', '<p>First <strong>words</strong></p>');
            data.setData('text/plain', 'First words');
            const rect = el.getBoundingClientRect();
            const init = { bubbles: true, cancelable: true };
            el.dispatchEvent(drop
              ? new DragEvent('drop', { ...init, dataTransfer: data, clientX: rect.left + 28, clientY: rect.top + 15 })
              : new ClipboardEvent('paste', { ...init, clipboardData: data }));
            await Promise.resolve();
            return el.closest('form')!.querySelector<HTMLTextAreaElement>('textarea.composer-input')!.value;
          }, interaction === 'dropping rich text');
        } else if (interaction === 'leaving the editor') { await elsewhere.focus(); }
      } finally { release(); }

      await expect(page.locator('#reply [data-composer-draft-message]')).toHaveText('Saved to your account');
      await expect(box).toHaveText(interaction === 'typing' || insert || rich ? 'First words' : 'See you on Monday.');
      if (rich) {
        expect(immediate).toBe('First **words**');
        await expect(box.locator('strong')).toHaveText('words');
        expect((await (await page.request.get(endpoint)).json()).draft.body).toBe('First **words**');
      }
      if (interaction === 'leaving the editor') {
        await expect(elsewhere).toBeFocused();
        await expect(page.locator('html')).not.toHaveAttribute('data-keyboard-open');
        return;
      }
      await expect(box).toBeFocused();
      await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
      expect((await elsewhere.boundingBox())!.y).toBeLessThanOrEqual(4);
      if (interaction === 'typing') {
        await page.keyboard.type('!');
        await expect(box).toHaveText('First word!s');
      } else if (insert || rich) {
        await page.keyboard.press('Control+z');
        await expect(box).toHaveText('');
        await page.keyboard.press('Control+Shift+z');
        await expect(box).toHaveText('First words');
        if (rich) {
          await expect(box.locator('strong')).toHaveText('words');
          await page.keyboard.press('Control+a');
          const cut = await box.evaluate(async el => {
            const data = new DataTransfer();
            el.dispatchEvent(new ClipboardEvent('cut', { clipboardData: data, bubbles: true, cancelable: true }));
            await Promise.resolve();
            return [data.getData('text/plain'), el.closest('form')!.querySelector<HTMLTextAreaElement>('textarea.composer-input')!.value];
          });
          expect(cut).toEqual(['First words', '']);
        }
      }
    });
  }

  for (const [title, writer] of PAGES) {
    test(`${title}: the tools sit on the keyboard and the name stays at the top`, async ({ page }) => {
      for (const width of PHONES) {
        await page.setViewportSize({ width, height: 664 });
        await forget(page);
        await writer.open(page);
        const where = `${width}px`;
        await editor(page, writer).tap();
        await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
        // An in-flight draft check uses a status line of its own. Measure
        // the empty writer first, then the saved draft with that line back.
        if (writer !== EDIT) { await expect(page.locator(STATUS(writer))).toBeHidden(); }
        const on = await parts(page, writer);
        expect(on.foot.bottom, `${where}: on the keyboard`).toBeCloseTo(364, 0);
        for (const name of ['back', 'name', 'action'] as const) { expect(Math.abs(middle(on[name]) - NAME_ROW / 2), `${where}: ${name} at the top`).toBeLessThanOrEqual(1); }
        expect(on.words.height, `${where}: what is left is for the words`).toBeGreaterThanOrEqual(writer === TOPIC ? 170 : 180);
        const first = middle(on.words);
        await page.keyboard.type(' Wool.');
        if (writer !== EDIT) { await expect(page.locator(STATUS(writer))).toContainText('Saved to your account'); }
        const saved = await parts(page, writer);
        expect(saved.foot, `${where}: the tools do not move`).toEqual(on.foot);
        expect(saved.words.height, `${where}: nor do the words lose their room`).toBeGreaterThanOrEqual(140);
        expect(first).toBeGreaterThan(on.line.bottom);
        expect(await holderScroll(page, writer), where).toBeLessThanOrEqual(0);
        await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-keyboard-${width}`);
      }
    });
  }

  for (const [title, writer] of PAGES) {
    test(`${title}: names to choose from stand at the foot, and the line being typed stays in view`, async ({ page }) => {
      for (const [width, large] of [[390, false], [320, false], [320, true]] as const) {
        await page.setViewportSize({ width, height: 664 });
        await forget(page);
        await writer.open(page);
        if (large) { await enlarge(page); }
        const where = `${width}px${large ? ', enlarged' : ''}`;
        await editor(page, writer).tap();
        await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
        await page.keyboard.press('Control+End');
        for (let i = 1; i <= 9; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`Line ${i} of what I packed.`); }
        if (writer !== EDIT) { await expect(page.locator(STATUS(writer))).toContainText('Saved to your account'); }
        const before = await parts(page, writer);
        await page.keyboard.press('Enter');
        await page.keyboard.type('Ask @e');
        const menu = `${writer.form} .composer-reference-menu`, names = page.locator(menu).getByRole('option');
        await expect(names.nth(1)).toBeAttached();
        const on = await drawn(page, { list: menu, chosen: `${menu} [aria-selected="true"]`, words: WORDS(writer), name: writer.name }) as Record<'list' | 'chosen' | 'words' | 'name', Rect>;
        const caret = await page.evaluate(() => { const { top, bottom } = getSelection()!.getRangeAt(0).getClientRects()[0]; return { top, bottom }; });
        expect([on.list.left, on.list.right], `${where}: 8px from the edges`).toEqual([8, width - 8]);
        expect(on.list.bottom, `${where}: and from the keyboard`).toBeCloseTo(356, 0);
        expect([on.chosen.top >= on.list.top, on.chosen.bottom <= on.list.bottom], `${where}: the chosen one is whole`).toEqual([true, true]);
        expect(on.words.bottom, `${where}: the words end above it`).toBeLessThanOrEqual(on.list.top);
        expect(caret.top, `${where}: the line being typed is in view`).toBeGreaterThanOrEqual(Math.max(0, on.words.top - 1));
        expect(caret.bottom, `${where}: the line being typed is in view`).toBeLessThanOrEqual(on.words.bottom + 1);
        if (!large) { expect(Math.abs(middle(on.name) - NAME_ROW / 2), `${where}: the name stays at the top`).toBeLessThanOrEqual(1); }
        await shot(page, `writing-${title.replace(/ /g, '-').toLowerCase()}-names-${width}${large ? '-enlarged' : ''}`);
        await names.first().tap();
        await expect(page.locator(menu)).toBeHidden();
        await expect(editor(page, writer)).toContainText(/Ask @\w{2,}/);
        await expect.poll(async () => Math.abs((await parts(page, writer)).words.height - before.words.height), { message: `${where}: the words have their room back` }).toBeLessThanOrEqual(1);
      }
    });
  }

  // Typing brings the line back into view by itself. In Safari a tap and an arrow key don't, and the room of the last list was still set.
  for (const mode of ['Rich text', 'Source'] as const) {
    test(`${mode}: the line being typed stays in view however the list opens again`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await TOPIC.open(page);
      const form = page.locator(TOPIC.form), menu = form.locator('.composer-slash-menu');
      if (mode === 'Source') { await switchEditorMode(form); }
      const field = mode === 'Source' ? form.locator('textarea[name="body"]') : editor(page, TOPIC);
      await field.tap();
      await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
      for (let i = 1; i <= 9; i++) { await page.keyboard.type(`Line ${i} of what I packed.`); await page.keyboard.press('Enter'); }
      /** The list belongs to the last line, so less than a line of the field may be left under what is shown. */
      const inView = async (how: string) => {
        await expect(menu.getByRole('option').nth(1), how).toBeVisible();
        const { height, under } = await field.evaluate((el) => ({ height: el.clientHeight, under: el.scrollHeight - el.clientHeight - el.scrollTop }));
        expect(height, `${how}: the words end above the list`).toBeLessThan(100);
        expect(under, `${how}: the line is in view`).toBeLessThan(20);
      };
      const tapLine = async (fromFoot: number) => { const box = (await field.boundingBox())!; await page.touchscreen.tap(box.x + 250, box.y + box.height - fromFoot); };
      await page.keyboard.type('/');
      await inView('typed');

      await tapLine(55);
      await expect(menu).toBeHidden();
      await tapLine(22);
      await inView('tapped');

      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await page.keyboard.press('ArrowDown');
      await inView('with an arrow key');
    });
  }

  test('Safari moves what it shows, and the page follows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await TOPIC.open(page);
    await editor(page, TOPIC).tap();
    await expect(page.locator('html')).toHaveAttribute('data-keyboard-open');
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, get: () => 120 });
      window.visualViewport!.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => (await parts(page, TOPIC)).foot.bottom).toBeCloseTo(484, 0);
    const on = await parts(page, TOPIC);
    expect([Math.round(middle(on.name)), Math.round(middle(on.action))]).toEqual([144, 144]);
  });
});

const topicBoards = [
  ['selectable', '/compose?board=phone-rows'],
  ['fixed', '/compose?board=phone-rows&origin=board'],
] as const;

/** Catch both possible implicit submit actions without publishing a test member's draft. */
async function watchTopicActions(page: Page) {
  const posts: string[] = [];
  await page.route(/\/(threads|compose\/switch-board)$/, (route) => {
    posts.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 204 });
  });
  return posts;
}

test.describe('New topic', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await forget(page);
  });

  const title = '[data-compose-title]';

  test('asks for the title on one line, and says there what is wrong with it', async ({ page }) => {
    for (const width of PHONES) {
      await page.setViewportSize({ width, height: 664 });
      await TOPIC.open(page);
      const where = `${width}px`;
      const read = () => drawn(page, { label: '#compose-title-label', field: '.compose-title-field', input: title, count: '[data-compose-title-count]', words: WORDS(TOPIC) }) as Promise<Record<'label' | 'field' | 'input' | 'count' | 'words', Rect>>;
      let on = await read();
      expect(on.field.height, where).toBe(FIELD);
      expect(Math.abs(middle(on.label) - middle(on.input)), `${where}: one line`).toBeLessThanOrEqual(1);
      expect(on.label.left, where).toBe(16);
      expect(on.input.left, `${where}: what is typed follows the label`).toBeGreaterThan(on.label.right);
      expect(on.input.right, where).toBeLessThanOrEqual(width - 16);
      expect(on.input.height, `${where}: a whole target`).toBeGreaterThanOrEqual(44);
      const plain = await page.locator(title).evaluate((el) => { const style = getComputedStyle(el); return [style.borderTopWidth, style.backgroundColor, style.boxShadow, style.fontSize, style.fontWeight]; });
      expect(plain, `${where}: no box`).toEqual(['0px', 'rgba(0, 0, 0, 0)', 'none', '17px', '600']);

      await page.locator(title).tap();
      const line = await page.locator('.compose-title-field').evaluate((el) => { const probe = document.createElement('i'); probe.style.setProperty('color', 'var(--focus-ring)'); el.append(probe); const ring = getComputedStyle(probe).color; probe.remove(); return [getComputedStyle(el).borderBottomColor === ring, getComputedStyle(el).boxShadow.includes(ring)]; });
      expect(line, `${where}: its line says that it is in use`).toEqual([true, true]);

      await page.locator(title).fill('Wet ground, '.repeat(13));
      on = await read();
      expect(Math.abs(middle(on.count) - middle(on.input)), `${where}: the count is on that line`).toBeLessThanOrEqual(2);
      expect(on.count.left, `${where}: after what is typed`).toBeGreaterThanOrEqual(on.input.right - 1);
      expect(on.count.right, where).toBeLessThanOrEqual(width - 16);
      expect(on.field.height, where).toBe(FIELD);
    }

    await forget(page);
    await TOPIC.open(page);
    await page.locator(title).fill('Wet ground, '.repeat(14).trim());
    await editor(page, TOPIC).tap();
    await page.keyboard.type('Which ones?');
    // Create topic waits until the title fits. Should it be sent anyway, the server's answer stands under the title.
    await expect(page.locator(TOPIC.action)).toBeDisabled();
    await page.locator(TOPIC.form).evaluate((form) => HTMLFormElement.prototype.submit.call(form));
    const error = page.locator('#err-title');
    await expect(error).toBeVisible();
    await expect(page.locator(TOPIC.form)).toHaveAttribute('data-writing-layout', 'page');
    const wrong = await drawn(page, { field: '.compose-title-field', error: '#err-title', words: WORDS(TOPIC), foot: FOOT(TOPIC) }) as Record<'field' | 'error' | 'words' | 'foot', Rect>;
    expect(wrong.error.top, 'under its line').toBeGreaterThanOrEqual(wrong.field.bottom);
    expect(wrong.error.left).toBe(16);
    expect(wrong.words.top, 'above the words').toBeGreaterThanOrEqual(wrong.error.bottom);
    expect(wrong.foot.bottom).toBe(664);
    await expect(page.locator(title)).toBeFocused();
    await shot(page, 'writing-new-topic-title-too-long');
  });

  for (const [board, url] of topicBoards) {
    test(`Return in the title goes on to the words on a ${board} board`, async ({ page }) => {
      const posts = await watchTopicActions(page);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(url);
        await expect(editor(page, TOPIC)).toBeVisible();
        await page.locator(title).fill('Wet ground');
        await page.locator(title).press('Enter');
        await expect(editor(page, TOPIC), `${width}px`).toBeFocused();
        await page.keyboard.type('Which boots?');
        await expect(editor(page, TOPIC), `${width}px`).toHaveText('Which boots?');
        if (width === 390) {
          await page.locator(`${TOPIC.form} .composer-preview-toggle`).tap();
          await expect(editor(page, TOPIC)).toBeHidden();
        }
        await page.locator(title).press('Enter');
        await expect(editor(page, TOPIC), `${width}px: the title still leads to a filled body`).toBeFocused();
        await expect(page.locator(title), `${width}px`).toHaveValue('Wet ground');
        await expect(page.locator('[data-compose]')).toHaveAttribute('data-compose-selected-board', 'phone-rows');
        await expect(editor(page, TOPIC)).toHaveText('Which boots?');
        expect(posts).toEqual([]);
        await forget(page);
      }
    });

    test(`Return keeps a filled draft on a ${board} board while the rich editor loads`, async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      const module = '**/milkdown-adapter-*.js';
      await page.route(module, async (route) => { await held; await route.continue(); });
      const loading = page.waitForRequest(module);
      const body = page.locator('#compose-topic-form textarea[name="body"]');
      const posts = await watchTopicActions(page);
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await loading;
        await body.fill('Which boots?');
        await page.locator(title).fill('Wet ground');
        await page.locator(title).press('Enter');
        await expect(body).toBeFocused();
      } finally {
        release();
      }
      await expect(editor(page, TOPIC)).toBeAttached();
      await expect(body).toBeFocused();
      await expect(body).toHaveValue('Which boots?');
      await expect(page.locator('[data-compose]')).toHaveAttribute('data-compose-selected-board', 'phone-rows');
      expect(posts).toEqual([]);
    });
  }

  // Safari ends the composition before it reports the Return that accepted the word, so only the key code tells the two apart.
  test('Return that accepts a suggested word stays in the title', async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await TOPIC.open(page);
      await page.locator(title).fill('濡れた地面');
      await page.locator(title).focus();
      const taken = await page.locator(title).evaluate((input) => !input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, bubbles: true, cancelable: true })));
      expect(taken, `${width}px: the key is left to the input method`).toBe(false);
      await expect(page.locator(title), `${width}px`).toBeFocused();
      await page.locator(title).press('Enter');
      await expect(editor(page, TOPIC), `${width}px: the next Return goes on to the words`).toBeFocused();
    }
  });

  test('keeps the panel open until a board is chosen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/drafts');
    const token = await page.locator('[name=_token]').first().inputValue();
    const saved = await page.request.post('/api/drafts/~2Fthreads', { form: {
      _token: token, revision: '0', draft_id: '0', title: 'Wet ground', body: 'Which boots?',
      metadata: JSON.stringify({ submission: '', state: { version: 1, fields: {} } }),
    } });
    expect(saved.ok()).toBe(true);
    await page.goto(`/compose?draft=${(await saved.json()).draft.id}`);
    await expect(editor(page, TOPIC)).toHaveText('Which boots?');
    const details = page.locator('[data-compose-details]'), board = page.locator('[data-compose-board-select]');
    await expect(details).toHaveJSProperty('open', true);
    await page.locator(title).fill('Wet ground');
    await page.locator(TOPIC.name).tap();
    await expect(details, 'a tap outside leaves the reason in sight').toHaveJSProperty('open', true);
    const reason = page.getByText('The original board was not saved. Choose a board before posting.');
    await expect(reason, 'said once').toHaveCount(1);
    await expect(reason).toBeVisible();
    await shot(page, 'writing-new-topic-board-missing');

    // The member can still put it away. Sending from the keyboard then brings the question back.
    await page.locator(TOPIC.where).tap();
    await expect(details).toHaveJSProperty('open', false);
    await editor(page, TOPIC).focus();
    await page.keyboard.press('Control+Enter');
    await expect(details).toHaveJSProperty('open', true);
    await expect(board).toBeFocused();

    await board.selectOption({ label: 'Field notes' });
    await expect(reason, 'gone once it is answered').toHaveCount(0);
    await page.locator(TOPIC.name).tap();
    await expect(details, 'with a board it closes like a menu again').toHaveJSProperty('open', false);
    await expect(page.locator(TOPIC.action)).toBeEnabled();
  });

  test('says how many tags it has beside the board, and the panel closes like a menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/compose?board=phone-rows');
    await expect(page.locator(TOPIC.form)).toHaveAttribute('data-writing-layout', 'page');
    const summary = page.locator(TOPIC.where), panel = page.locator('.compose-details-body'), details = page.locator('[data-compose-details]');
    const said = () => drawnWords(summary);
    expect(await said()).toBe('Field notes · Add tags');
    await summary.tap();
    await expect(panel).toBeVisible();
    const on = await drawn(page, { panel: '.compose-details-body', line: TOPIC.line, pick: '.composer-tag-quickpick', hint: '#compose-board-helper' }) as Record<'panel' | 'line' | 'pick' | 'hint', Rect>;
    expect([on.panel.left, on.panel.right], 'a menu, 8px from the edges').toEqual([8, 382]);
    expect(on.panel.top - on.line.bottom, 'right under its line').toBeLessThanOrEqual(8);
    expect(on.panel.top - on.line.bottom, 'right under its line').toBeGreaterThanOrEqual(0);
    expect(on.pick.height, 'a whole target').toBeGreaterThanOrEqual(44);
    expect(await smallestText(page, '.compose-details-body')).toBeGreaterThanOrEqual(14);
    const picks = page.locator('.composer-tag-quickpicks');
    await picks.getByRole('button', { name: 'Questions', exact: true }).tap();
    expect(await said()).toBe('Field notes · 1 tag');
    await picks.getByRole('button', { name: 'Ideas', exact: true }).tap();
    expect(await said()).toBe('Field notes · 2 tags');
    // A chip is gone before the tap that removed it is over; that is still a tap in the panel.
    await page.getByRole('button', { name: 'Remove Ideas', exact: true }).tap();
    expect(await said()).toBe('Field notes · 1 tag');
    await expect(details).toHaveJSProperty('open', true);
    await shot(page, 'writing-new-topic-details');

    // With its list of tags open the panel is as tall as the screen allows, and what is outside it is the page's name.
    await page.locator(TOPIC.name).tap();
    await expect(details).toHaveJSProperty('open', false);
    await summary.tap();
    await expect(details).toHaveJSProperty('open', true);
    await page.getByRole('button', { name: 'Remove Questions', exact: true }).focus();
    await page.keyboard.press('Escape');
    await expect(details).toHaveJSProperty('open', false);
    await expect(summary).toBeFocused();

    // A board that takes no tags has nothing to add.
    await page.locator('[data-compose-board-select]').evaluate((select) => {
      Array.from((select as HTMLSelectElement).options).find((option) => option.dataset.boardSlug === 'feedback')!.dataset.boardTagsEnabled = '0';
    });
    await summary.tap();
    await page.locator('[data-compose-board-select]').selectOption({ label: 'Feedback' });
    expect(await said()).toBe('Feedback');
    await page.locator('[data-compose-board-select]').selectOption({ label: 'Field notes' });
    expect(await said()).toBe('Field notes · 1 tag');
  });

  test('says who is writing, and lets them write without their name', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/compose?board=general');
    await expect(page.locator(TOPIC.form)).toHaveAttribute('data-writing-layout', 'page');
    const summary = page.locator(`${TOPIC.who} > summary`), panel = page.locator('.writing-identity-panel');
    await summary.tap();
    const on = await drawn(page, { panel: '.writing-identity-panel', line: TOPIC.line, choice: '.writing-identity-panel label' }) as Record<'panel' | 'line' | 'choice', Rect>;
    expect(on.panel.right, 'a menu, 8px from the edge').toBe(382);
    expect(on.panel.top - on.line.bottom, 'right under its line').toBeLessThanOrEqual(8);
    expect(on.choice.height, 'a whole target').toBeGreaterThanOrEqual(44);
    await panel.getByRole('checkbox', { name: 'Anonymous' }).tap();
    await expect(panel).toBeHidden();
    expect(await drawnWords(summary)).toBe('Posting anonymously');
    const line = await drawn(page, { where: TOPIC.where, who: TOPIC.who }) as Record<'where' | 'who', Rect>;
    expect(line.who.left, 'beside the board').toBeGreaterThanOrEqual(line.where.right);
    expect(line.who.right).toBe(374);
    await openPostingIdentity(page.locator(TOPIC.form));
    await page.touchscreen.tap(195, 600);
    await expect(panel).toBeHidden();
  });

  test('comes before the product tour, which waits for a page with the header', async ({ page }) => {
    const tell = (path: string) => page.evaluate(async (to) => {
      const body = new FormData();
      body.append('_token', document.querySelector<HTMLInputElement>('input[name="_token"]')!.value);
      return (await fetch(to, { method: 'POST', body, headers: { 'X-Requested-With': 'XMLHttpRequest' } })).ok;
    }, path);
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/discussions');
    expect(await tell('/onboarding/replay'), 'the tour is due').toBe(true);
    try {
      await TOPIC.open(page);
      await expect(page.locator('body')).toHaveAttribute('data-tour', '1');
      await expect(page.locator('.tour-popover'), 'nothing lies over the tools').toHaveCount(0);
      await chooseInsert(page.locator(TOPIC.form), 'emoji');
      await expect(page.getByRole('dialog', { name: 'Emoji' })).toBeVisible();
      await page.goto('/discussions');
      await expect(page.locator('.tour-popover h3')).toHaveText('Welcome');
    } finally {
      await tell('/onboarding/complete');
    }
  });

  test('keeps its foot on the screen under an announcement', async ({ page }) => {
    fixture('announce');
    try {
      await page.setViewportSize({ width: 390, height: 664 });
      await TOPIC.open(page);
      const on = await parts(page, TOPIC);
      expect(on.name.top, 'the announcement is above the page').toBeGreaterThan(NAME_ROW);
      expect(on.foot.bottom).toBe(664);
      expect(await pageScroll(page)).toBeLessThanOrEqual(0);
      for (const name of ['back', 'action'] as const) { expect(Math.abs(middle(on[name]) - middle(on.name)), name).toBeLessThanOrEqual(1); }
    } finally { fixture('quiet'); }
  });

  test('keeps pictures and what became of them between the words and the tools', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await TOPIC.open(page);
    const before = await parts(page, TOPIC);
    const chooser = page.waitForEvent('filechooser');
    await chooseInsert(page.locator(TOPIC.form), 'image');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await (await chooser).setFiles([1, 2, 3, 4].map((n) => ({ name: `boots-${n}.png`, mimeType: 'image/png', buffer: png })));
    await expect(page.locator(`${TOPIC.form} .composer-upload-card`)).toHaveCount(4);
    const after = await drawn(page, { tray: `${TOPIC.form} .composer-upload-tray`, words: WORDS(TOPIC), foot: FOOT(TOPIC) }) as Record<'tray' | 'words' | 'foot', Rect>;
    expect(after.foot, 'the tools do not move').toEqual(before.foot);
    expect(after.words.height, 'room to write is left').toBeGreaterThanOrEqual(128);
    expect(after.tray.top, 'under the words').toBeGreaterThanOrEqual(after.words.bottom - 1);
    expect(after.tray.bottom, 'above the tools').toBeLessThanOrEqual(after.foot.top + 1);
    await shot(page, 'writing-new-topic-pictures');
  });
});

test.describe('now and then', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    await forget(page);
    await page.setViewportSize({ width: 390, height: 664 });
  });

  test('Preview of an empty page says that there is nothing yet', async ({ page }) => {
    await TOPIC.open(page);
    const toggle = page.locator(`${TOPIC.form} .composer-preview-toggle`);
    await toggle.tap();
    await expect(page.locator(`${TOPIC.form} [data-composer-after-box]`).getByText('Nothing to preview yet.')).toBeVisible();
    await toggle.tap();
    await expect(editor(page, TOPIC)).toBeFocused();
  });

  test('a draft that the account cannot keep is said on one line', async ({ page }) => {
    await page.route('**/api/drafts/**', (route) => route.fulfill({ status: 503, body: '' }));
    await TOPIC.open(page);
    await editor(page, TOPIC).tap();
    await page.keyboard.type('Wool, always.');
    const line = `${TOPIC.form} .composer-draft-sync`;
    await expect(page.locator(line)).toContainText('Account drafts unavailable.');
    await expect.poll(() => drawnWords(page.locator(STATUS(TOPIC)))).toMatch(/this (tab|device)/);
    const on = await drawn(page, { line, retry: `${line} button`, status: STATUS(TOPIC), words: WORDS(TOPIC), foot: FOOT(TOPIC) }) as Record<'line' | 'retry' | 'status' | 'words' | 'foot', Rect>;
    expect(on.line.height, 'one line').toBeLessThanOrEqual(46);
    expect(on.retry.height, 'a whole target').toBeGreaterThanOrEqual(44);
    expect(on.line.top, 'under the words').toBeGreaterThanOrEqual(on.words.bottom - 1);
    expect(on.line.bottom, 'over what was saved').toBeLessThanOrEqual(on.status.top + 1);
    expect(on.foot.bottom).toBe(664);
    expect(await holderScroll(page, TOPIC)).toBeLessThanOrEqual(0);
  });

  test('a topic begun on another board is asked about first', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('[data-compose-title]').fill('Which socks?');
    await editor(page, TOPIC).tap();
    await page.keyboard.type('Wool, always.');
    await expect(editor(page, TOPIC)).toHaveText('Wool, always.');
    await expect(page.locator(STATUS(TOPIC))).toContainText('Saved to your account');
    await page.goto('/compose?board=feedback&origin=board');
    await expect(page.locator(TOPIC.form)).toHaveAttribute('data-writing-layout', 'page');
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask.locator('.compose-draft-shared')).toContainText('Which socks? in #Field notes');
    await expect(ask.getByRole('link', { name: 'Resume account draft' })).toHaveAccessibleDescription(/Which socks.*Field notes.*Wool, always.*Account draft/);
    await expect(ask.getByRole('link', { name: 'Resume device draft' })).toHaveAccessibleDescription(/Which socks.*Field notes.*Wool, always.*Device draft/);
    const on = await drawn(page, { ask: '[data-compose-cross-board-slot]', heading: '.writing-page-heading', line: TOPIC.line, foot: FOOT(TOPIC) }) as Record<'ask' | 'heading' | 'line' | 'foot', Rect>;
    expect(on.ask.top, 'right under the name').toBeCloseTo(on.heading.bottom, 0);
    expect(on.line.top, 'over the page it is about').toBeGreaterThanOrEqual(on.ask.bottom - 1);
    expect([on.ask.left, on.ask.right], 'a part of the page, not a card on it').toEqual([0, 390]);
    for (const answer of await ask.locator('a, button').all()) { expect((await answer.boundingBox())!.height, await answer.innerText()).toBeGreaterThanOrEqual(44); }
    await expect(page.locator(TOPIC.action), 'nothing can be sent before the answer').toBeHidden();
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, 'writing-new-topic-other-board');
    await ask.getByRole('link', { name: 'Resume account draft' }).tap();
    await expect(page.locator(TOPIC.action)).toBeVisible();
    await expect(page.locator('[data-compose-title]')).toHaveValue('Which socks?');
  });

  test('New in a board asks first about a topic begun on another', async ({ page }) => {
    await TOPIC.open(page);
    await page.locator('[data-compose-title]').fill('Which socks?');
    await editor(page, TOPIC).tap();
    await page.keyboard.type('Wool, always.');
    await expect(page.locator(STATUS(TOPIC))).toContainText('Saved to your account');
    await page.goto('/c/feedback');
    await page.locator('.forum-bar [data-create-trigger]').tap();
    await page.locator('.create-menu-panel').getByRole('link', { name: 'New topic', exact: true }).tap();
    const ask = page.getByRole('region', { name: 'Topic draft recovery' });
    await expect(ask.locator('.compose-draft-shared')).toContainText('Which socks? in #Field notes');
    await expect(ask.getByRole('link', { name: 'Resume account draft' })).toHaveAccessibleDescription(/Which socks.*Field notes.*Wool, always.*Account draft/);
    await expect(ask.getByRole('link', { name: 'Resume device draft' })).toHaveAccessibleDescription(/Which socks.*Field notes.*Wool, always.*Device draft/);
    await expect(page.locator('[data-compose-title]')).toHaveValue('');
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', true);
    await ask.getByRole('button', { name: 'Discard both drafts and start here' }).tap();
    await expect(page.locator(TOPIC.form)).toHaveJSProperty('inert', false);
    await expect(page.locator(TOPIC.line), 'the topic is for the board that was open').toContainText('Feedback');
    await expect(editor(page, TOPIC)).toHaveText('');
  });

  test('a correction resumed from a conflict has its page to itself', async ({ page }) => {
    await EDIT.open(page);
    await editor(page, EDIT).tap();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Wool, always.');
    await page.locator(`${EDIT.form} [name="edit_base"]`).evaluate((field) => { (field as HTMLInputElement).value = '0'.repeat(64); });
    await page.locator(EDIT.action).tap();
    const review = page.locator('.post-edit-conflict-banner');
    await expect(review).toBeVisible();
    await page.getByText('Resume my correction', { exact: true }).tap();
    await page.locator(EDIT.back).tap();
    await expect(page.locator(EDIT.form)).toHaveAttribute('data-writing-layout', 'page');
    await expect(review, 'the review waits behind the way back').toBeHidden();
    await expect(editor(page, EDIT)).toContainText('Wool, always.');
    const on = await parts(page, EDIT);
    for (const name of ['back', 'name', 'action'] as const) { expect(Math.abs(middle(on[name]) - NAME_ROW / 2), name).toBeLessThanOrEqual(1); }
    expect(on.line.top).toBe(NAME_ROW);
    expect([on.words.left, on.words.right]).toEqual([0, 390]);
    expect(on.foot.bottom).toBe(664);
    expect(await holderScroll(page, EDIT)).toBeLessThanOrEqual(0);
    await shot(page, 'writing-a-full-screen-edit-resumed');
    await page.locator(EDIT.back).tap();
    await expect(review).toBeVisible();
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('New topic is a plain form with the same first line', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the phone layout');
    await signInAs(page, 'perry@retro.test');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await page.goto(`/compose?board=phone-rows&origin=board&return=${encodeURIComponent(at.board)}`);
      const where = `${width}px`;
      const on = await drawn(page, { back: TOPIC.back, name: TOPIC.name, title: '[data-compose-title]', words: `${TOPIC.form} textarea.composer-input`, send: TOPIC.action }) as Record<'back' | 'name' | 'title' | 'words' | 'send', Rect>;
      expect(Math.abs(middle(on.back) - middle(on.name)), where).toBeLessThanOrEqual(1);
      expect(on.name.bottom, where).toBeLessThanOrEqual(NAME_ROW);
      for (const name of ['title', 'words'] as const) {
        expect(on[name].left, `${where}: ${name} inside the gutter`).toBeGreaterThanOrEqual(16);
        expect(on[name].right, `${where}: ${name} inside the gutter`).toBeLessThanOrEqual(width - 16);
      }
      expect(await page.locator('[data-compose-title]').evaluate((el) => getComputedStyle(el).borderTopWidth), `${where}: fields keep their boxes`).not.toBe('0px');
      await expect(page.getByText('Body', { exact: true })).toBeVisible();
      expect(on.send.height, where).toBeGreaterThanOrEqual(44);
      expect(await sideways(page), where).toBeLessThanOrEqual(0);
      const cut = await page.locator('.app-shell, .main').evaluateAll((boxes) => boxes.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.className));
      expect(cut, `${where}: the page scrolls as one, to its last line`).toEqual([]);
      await shot(page, `writing-new-topic-no-scripts-${width}`, true);
    }
  });

  for (const [board, url] of topicBoards) {
    test(`Return in the title neither posts nor switches boards on a ${board} board`, async ({ page }) => {
      await signInAs(page, 'perry@retro.test');
      await forget(page);
      const posts = await watchTopicActions(page);
      await page.goto(url);
      const title = page.locator('[data-compose-title]');
      const body = page.locator('#compose-topic-form textarea[name="body"]');
      await title.fill('Wet ground');
      await title.press('Enter');
      // An empty required field alone would hide an accidental publish.
      await body.fill('Which boots?');
      await title.press('Enter');
      await expect(title).toBeFocused();
      await expect(title).toHaveValue('Wet ground');
      await expect(body).toHaveValue('Which boots?');
      await expect(page.locator('[data-compose]')).toHaveAttribute('data-compose-selected-board', 'phone-rows');
      expect(posts).toEqual([]);

      // The visible action still submits a valid draft. Intercept it so the fixture stays intact.
      const submitted = page.waitForResponse('**/threads');
      await page.locator(TOPIC.action).click();
      expect((await submitted).request().method()).toBe('POST');
      expect(posts).toEqual(['/threads']);
    });
  }
});

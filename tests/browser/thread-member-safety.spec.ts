import { expect, test, type Locator, type Page } from '@playwright/test';
import { seed, setWysiwygComposer, shot, signIn, type Safety } from './thread-member-safety-helpers';

/**
 * Member safety in the thread view — Stage 1 of the 9 December 2026 audit.
 *
 *   D1  Delete asks before it submits; Keep it and Escape cancel to ⋯.
 *   D8  Deleting a reply returns to the page that held it, with focused feedback.
 *   D2  Discard empties the reply box but keeps both draft copies until its
 *       Undo window closes.
 *
 * Runs against tests/browser/thread-view-fixture.php and
 * tests/browser/thread-member-safety-fixture.php (a three-page topic with the
 * member's replies on page 3). Both reseed before every test.
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test thread-member-safety.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-member-safety.spec.ts
 */

let safety: Safety;

test.beforeEach(() => {
  safety = seed();
});

/**
 * A one-page topic that ends in the member's one-line reply: that reply stands
 * directly above the sticky reply box, so its menu runs down into the box. Opens
 * the confirmation there and proves its button takes the pointer. A trial click
 * runs every actionability check, including that the button itself receives the
 * click rather than the reply box drawn over it.
 */
async function expectLastPostConfirmationReachable(page: Page): Promise<void> {
  const target = safety.last_word_post;
  await page.goto(`${safety.last_word}#p${target}`);
  await expect(page.locator('article[data-post]').last()).toHaveAttribute('id', `p${target}`);
  const post = page.locator(`#p${target}`);
  await post.locator('[data-post-menu] > summary').click({ timeout: 5000 });
  await post.locator('[data-post-delete] > summary').click({ timeout: 5000 });
  await post.getByRole('button', { name: 'Delete reply' }).click({ trial: true, timeout: 5000 });
}

test.describe('D1 · delete asks first', () => {
  test('Delete opens a confirmation and submits nothing; Keep it and Escape return to ⋯', async ({ page }, info) => {
    const deletes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/posts\/\d+\/delete$/.test(request.url())) deletes.push(request.url());
    });
    await signIn(page);
    const target = safety.elladan_posts[0];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    const more = post.locator('[data-post-menu] > summary');
    const confirm = post.locator('[data-post-delete]');

    await more.click();
    await confirm.locator(':scope > summary').click();
    await expect(confirm.locator('.post-delete-question')).toHaveText('Delete this reply? A moderator with permission can restore it.');
    await expect(confirm.getByRole('button', { name: 'Delete reply' })).toBeVisible();
    await expect(confirm.getByRole('button', { name: 'Keep it' })).toBeVisible();
    await shot(page, info, 'd1-delete-confirmation');
    expect(deletes, 'opening the confirmation posts nothing').toEqual([]);

    await confirm.getByRole('button', { name: 'Keep it' }).click();
    await expect(post.locator('[data-post-menu]')).not.toHaveAttribute('open', '');
    await expect(more).toBeFocused();

    // The menu forgets the half-made delete, and Escape cancels as Keep it does.
    await more.click();
    await expect(confirm).not.toHaveAttribute('open', '');
    await confirm.locator(':scope > summary').click();
    await expect(confirm).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(post.locator('[data-post-menu]')).not.toHaveAttribute('open', '');
    await expect(more).toBeFocused();
    await expect(post).toBeVisible();
    expect(deletes).toEqual([]);
  });

  test('without JavaScript Delete is still a two-step disclosure', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one no-JavaScript pass covers both layouts');
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await signIn(page);
    const target = safety.elladan_posts[1];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    await post.locator('[data-post-menu] > summary').click();
    const submit = post.getByRole('button', { name: 'Delete reply' });
    await expect(submit).toBeHidden();
    await post.locator('[data-post-delete] > summary').click();
    await expect(submit).toBeVisible();
    await expect(post.getByRole('button', { name: 'Keep it' })).toBeHidden();
    await submit.click();
    await expect(page).toHaveURL(new RegExp(`${safety.ledger}\\?page=3#post-delete-feedback$`));
    await expect(page.locator('#post-delete-feedback')).toHaveText('Reply deleted. A moderator with permission can restore it.');
    await expect(page.locator(`#p${target}`)).toHaveCount(0);
    await context.close();
  });

  test('the last post’s confirmation stands above the reply box', async ({ page }) => {
    await signIn(page);
    await expectLastPostConfirmationReachable(page);
    await page.locator(`#p${safety.last_word_post}`).getByRole('button', { name: 'Keep it' }).click({ trial: true, timeout: 5000 });
  });

  test('without JavaScript the last post’s confirmation stands above the reply box too', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'one no-JavaScript pass covers both layouts');
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await signIn(page);
    await expectLastPostConfirmationReachable(page);
    await context.close();
  });
});

test.describe('D4 · the reaction picker', () => {
  test('on the last post the picker stands above the reply box', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'coarse pointers pick from the post menu');
    await signIn(page);
    const target = safety.last_word_post;
    await page.goto(`${safety.last_word}#p${target}`);
    const post = page.locator(`#p${target}`);
    await post.hover();
    const picker = post.locator('[data-reaction-picker]');
    await picker.locator(':scope > summary').click();
    const options = picker.locator('.reaction-menu button.reaction');
    await expect(options).toHaveCount(9);
    for (let index = 0; index < 9; index += 1) {
      await options.nth(index).click({ trial: true, timeout: 5000 });
    }
  });
});

test.describe('D8 · deleting keeps your place', () => {
  test('Delete reply on page 3 lands on page 3 with the feedback focused where the reply was', async ({ page }, info) => {
    await signIn(page);
    const target = safety.elladan_posts[0];
    await page.goto(`${safety.ledger}?page=3#p${target}`);
    const post = page.locator(`#p${target}`);
    await post.locator('[data-post-menu] > summary').click();
    await post.locator('[data-post-delete] > summary').click();
    await post.getByRole('button', { name: 'Delete reply' }).click();

    await expect(page).toHaveURL(new RegExp(`${safety.ledger}\\?page=3#post-delete-feedback$`));
    const feedback = page.locator('#post-delete-feedback');
    await expect(feedback).toHaveText('Reply deleted. A moderator with permission can restore it.');
    await expect(feedback).toBeFocused();
    await expect(page.locator(`#p${target}`)).toHaveCount(0);
    // It stands where the reply stood: directly before the post that followed it.
    const next = await feedback.evaluate((el) => el.nextElementSibling?.id ?? '');
    expect(next).toBe(`p${safety.elladan_posts[0] + 1}`);
    const box = await feedback.boundingBox();
    expect(box && box.y >= 0 && box.y < (page.viewportSize()?.height ?? 0), 'the feedback is on screen').toBeTruthy();
    await shot(page, info, 'd8-after-delete');
  });
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`Moderator Remove with JavaScript ${javaScriptEnabled ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled });

    test('Remove and Restore stay on page 3', async ({ page }, info) => {
      await signIn(page, 'admin');
      const target = safety.elladan_posts[1];
      await page.goto(`${safety.ledger}?page=3#p${target}`, { waitUntil: 'domcontentloaded' });
      const post = page.locator(`#p${target}`);
      const removal = post.locator(`#post-remove-${target}`);
      if (javaScriptEnabled) {
        await post.getByLabel('More post actions').click();
        await post.getByRole('button', { name: 'Remove post' }).click();
      } else {
        await removal.locator(':scope > summary').click();
      }
      await expect(removal.getByText('You can restore it.')).toBeVisible();
      await removal.getByLabel('Reason for removal (required)').fill('Temporary removal for review');
      await removal.getByRole('button', { name: 'Remove post' }).click();
      await expect(page).toHaveURL(`${safety.ledger}?page=3#post-feedback-${target}`);

      const feedback = post.getByRole('status');
      await expect(feedback).toHaveText('Reply removed. You can restore it.');
      await expect(feedback).toBeFocused();
      await expect(post.getByText('Removed by a moderator')).toBeVisible();
      const deletedContent = post.locator('.post-deleted-disclosure');
      const showDeleted = deletedContent.locator(':scope > summary');
      await expect(showDeleted).toBeVisible();
      await showDeleted.click();
      await expect(deletedContent.locator('.post-deleted-body')).toBeVisible();
      await expect(deletedContent.locator('.post-deleted-body')).toContainText('Ledger note 46 from Elladan');
      const restore = post.getByRole('button', { name: `Restore reply #p${target}` });
      await expect(restore).toBeVisible();
      await shot(page, info, `moderator-remove-${javaScriptEnabled ? 'enhanced' : 'native'}`);

      await restore.click();
      await expect(page).toHaveURL(`${safety.ledger}?page=3#p${target}`);
      // The post's own body: since Stage 2 (U13) the post's report form quotes
      // the same opening words, so a bare text match finds two.
      await expect(post.locator('.post-body').getByText('Ledger note 46 from Elladan', { exact: false })).toBeVisible();
      await expect(post.getByText('Removed by a moderator')).toHaveCount(0);
    });
  });
}

function replyEditor(form: Locator, rich: boolean): Locator {
  return rich ? form.locator('.wysiwyg-composer .ProseMirror') : form.locator('textarea[name="body"]');
}

async function resumeUndoTimer(undo: Locator): Promise<void> {
  await undo.evaluate((element) => {
    const editor = element.closest('form')?.querySelector('.wysiwyg-composer .ProseMirror, textarea[name="body"]');
    if (editor instanceof HTMLElement) { editor.focus(); }
    else { (element as HTMLElement).blur(); }
  });
}

async function openDraftReply(page: Page, rich: boolean) {
  await page.goto(safety.last_word, { waitUntil: 'domcontentloaded' });
  const form = page.locator('#reply');
  await expect(form).toHaveAttribute('data-composer-dock', '1');
  const editor = replyEditor(form, rich);
  const action = (await form.getAttribute('action'))!;
  const key = encodeURIComponent(action).replace(/%/g, '~');
  const contextUrl = `/api/drafts/${key}`;
  return {
    form, editor, contextUrl,
    assurance: form.locator('[data-composer-draft-message]'),
    discard: form.getByRole('button', { name: 'Discard draft' }),
    undo: form.getByRole('button', { name: 'Undo', exact: true }),
    markdown: form.locator('textarea[name="body"]'),
    localBody: () => page.evaluate((name) => localStorage.getItem(name), `rb-draft:elladan:${action}`),
    localState: () => page.evaluate((name) => JSON.parse(localStorage.getItem(name) || 'null'), `rb-draft-state:elladan:${action}`),
    async serverRow() {
      const response = await page.request.get(contextUrl);
      expect(response.status()).toBe(200);
      return (await response.json()).draft;
    },
    async serverBody() {
      const response = await page.request.get(contextUrl, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      expect(response.ok()).toBe(true);
      return (await response.json()).draft?.body ?? null;
    },
  };
}

for (const rich of [false, true]) {
  const mode = rich ? 'rich' : 'textarea';

  test(`D2 · Discard keeps both copies for Undo and removes them on expiry (${mode})`, async ({ page }, info) => {
    setWysiwygComposer(rich);
    await signIn(page);
    const reply = await openDraftReply(page, rich);
    const body = 'I am still deciding whether to send this reply.';
    await reply.editor.fill(body);
    await expect.poll(reply.serverBody).toBe(body);
    const status = reply.form.locator('[data-composer-draft-slot]');
    await expect(reply.assurance).toHaveText('Saved to your account');
    await expect(status.getByRole('button', { name: 'Discard draft' })).toHaveCount(0);
    await page.clock.install();

    await reply.discard.click();
    await expect(reply.markdown).toHaveValue('');
    await expect(reply.undo).toBeFocused();
    await expect(status).toContainText('Draft discarded');
    expect(await reply.localBody()).toBe(body);
    expect(await reply.serverBody()).toBe(body);
    // Undo holds the countdown while it has focus, so only the preview's
    // 350 ms render runs. The capture shows the cleared preview a member sees.
    await page.clock.fastForward(400);
    await expect(reply.undo).toBeFocused();
    await expect(reply.form.locator('.composer-preview')).not.toContainText(body);
    await shot(page, info, `d2-discard-undo-${mode}`);

    await reply.undo.click();
    await expect(reply.markdown).toHaveValue(body);
    await expect(reply.editor).toBeFocused();
    expect(await reply.localBody()).toBe(body);
    expect(await reply.serverBody()).toBe(body);

    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    await resumeUndoTimer(reply.undo);
    await page.clock.fastForward(10_000);
    await expect(reply.undo).toBeHidden();
    await expect(reply.markdown).toHaveValue('');
    expect(await reply.localBody()).toBeNull();
    await expect.poll(reply.serverBody).toBeNull();
  });

  test(`D2 · New input and pagehide commit a pending discard (${mode})`, async ({ page }) => {
    setWysiwygComposer(rich);
    await signIn(page);
    const reply = await openDraftReply(page, rich);
    const first = 'The reply I meant to discard.';
    // Re-entering the same words is still new input after a rich editor clear.
    const second = rich ? first : 'This is a new reply with different words.';
    await reply.editor.fill(first);
    await expect.poll(reply.serverBody).toBe(first);

    const discarded = () => page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === `${reply.contextUrl}/discard`);
    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    const afterInput = discarded();
    await reply.editor.fill(second);
    expect((await afterInput).ok()).toBe(true);
    await expect(reply.undo).toBeHidden();
    await expect.poll(reply.serverBody).toBe(second);
    expect(await reply.localBody()).toBe(second);

    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    await page.goto('/drafts', { waitUntil: 'domcontentloaded' });
    await expect.poll(reply.serverBody).toBeNull();
    expect(await reply.localBody()).toBeNull();
  });
}

test('D2 · Undo pauses for focus and hover, then resumes its remaining time', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop keyboard and pointer hover contract');
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const body = 'This draft waits while its Undo control is in use.';
  await reply.editor.fill(body);
  await expect.poll(reply.serverBody).toBe(body);
  await page.clock.install();
  await reply.discard.click();
  await expect(reply.undo).toBeFocused();

  await page.clock.fastForward(5_000);
  await expect(reply.undo).toBeVisible();
  expect(await reply.serverBody()).toBe(body);

  // Moving focus back to the editor resumes the ten seconds left by the pause.
  await reply.editor.focus();
  await expect(reply.undo).not.toBeFocused();
  await page.clock.fastForward(4_000);
  await reply.undo.hover();
  await page.clock.fastForward(10_000);
  await expect(reply.undo).toBeVisible();
  expect(await reply.serverBody()).toBe(body);

  // Pointer departure resumes about six seconds, not a fresh ten-second window.
  await page.mouse.move(0, 0);
  await page.clock.fastForward(4_000);
  await expect(reply.undo).toBeVisible();
  await page.clock.fastForward(2_000);
  await expect(reply.undo).toBeHidden();
  await expect.poll(reply.serverBody).toBeNull();
});

test('D2 · A pending discard preserves a newer draft saved in another tab', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const original = 'The version this tab is discarding.';
  const newer = 'The newer edit that the other tab is keeping.';
  await reply.editor.fill(original);
  await expect.poll(reply.serverBody).toBe(original);
  await page.clock.install();
  await reply.discard.click();
  await expect(reply.undo).toBeVisible();

  const otherPage = await page.context().newPage();
  const otherReply = await openDraftReply(otherPage, false);
  await expect(otherReply.markdown).toHaveValue(original);
  await expect(otherReply.assurance).toHaveText('Saved to your account');
  await otherReply.editor.fill(newer);
  await expect.poll(otherReply.serverBody).toBe(newer);

  await resumeUndoTimer(reply.undo);
  await page.clock.fastForward(10_000);
  await expect(reply.undo).toBeHidden();
  await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toContainText(newer);
  expect(await reply.localBody()).toBe(newer);
  expect(await reply.serverBody()).toBe(newer);
  await otherPage.close();
});

for (const equal of [false,true]) test(`D2 · A stale tab discards its visible draft without deleting a newer ${equal ? 'identical' : 'different'} saved copy`, async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const original = 'These are the words still open in the first tab.';
  const newer = equal ? original : 'The other tab had already saved an edit.';
  await reply.editor.fill(original);
  await expect(reply.assurance).toHaveText('Saved to your account');
  const opening=await reply.serverRow();
  const openingDevice=await reply.localState();

  const otherPage = await page.context().newPage();
  const otherReply = await openDraftReply(otherPage, false);
  await expect(otherReply.assurance).toHaveText('Saved to your account');
  const written=otherPage.waitForResponse(r=>new URL(r.url()).pathname===otherReply.contextUrl && r.request().method()==='POST' && r.ok());
  if (equal) await otherReply.editor.fill('The other writer is deliberately revising this draft.');
  await otherReply.editor.fill(newer);
  await written; await expect(otherReply.assurance).toHaveText('Saved to your account');
  const independent=await otherReply.serverRow(), device=await otherReply.localState();
  expect(independent.id).toBe(opening.id); expect(independent.revision).toBeGreaterThan(opening.revision);
  expect(device.device_write).not.toBe(openingDevice.device_write);

  await page.clock.install();
  await reply.discard.click();
  await expect(reply.undo).toBeVisible();
  await resumeUndoTimer(reply.undo);
  await page.clock.fastForward(10_000);
  await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toContainText(newer);
  expect(await reply.localBody()).toBe(newer);
  expect(await reply.serverBody()).toBe(newer);
  expect((await reply.localState()).device_write).toBe(device.device_write);
  expect((await reply.serverRow()).revision).toBe(independent.revision);
  await otherPage.close();
});

for (const rewritten of [false,true]) test(`D2 · Reload after an interrupted first autosave ${rewritten ? 'preserves a higher revision with the same write token' : 'discards the originally written row'}`, async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  let acknowledge!: () => void;
  let allowResponse!: () => void;
  const autosaved = new Promise<void>(resolve => { acknowledge = resolve; });
  const release = new Promise<void>(resolve => { allowResponse = resolve; });
  await page.route(url => url.pathname === reply.contextUrl, async route => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    const saved = await route.fetch();
    expect(saved.ok()).toBe(true);
    acknowledge();
    await release;
    // The original document can disappear before it gets the response.
    await route.fulfill({ response: saved }).catch(() => {});
  });

  try {
    const body = 'The first autosave reached the server before its response.';
    await reply.editor.fill(body);
    await autosaved;
    const original=await reply.serverRow(); expect(original.body).toBe(body);
    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    if (rewritten) {
      const replacement=await page.request.post(reply.contextUrl,{form:{_token:await reply.form.locator('[name=_token]').inputValue(),
        draft_id:String(original.id),revision:String(original.revision),title:original.title,body:original.body,metadata:JSON.stringify(original.metadata)}});
      expect(replacement.status()).toBe(200);
      const saved=(await replacement.json()).draft;
      expect(Number(saved.revision)).toBe(Number(original.revision)+1);
      expect(saved.metadata.save_token).toBe(original.metadata.save_token);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });

    if (rewritten) {
      await expect(reply.assurance).toHaveText('Saved to your account');
      const remaining=await reply.serverRow();
      expect([remaining.id,Number(remaining.revision),remaining.body]).toEqual([original.id,Number(original.revision)+1,body]);
      await expect(reply.markdown).toHaveValue(body);
      expect(await reply.localBody()).toBe(body);
    } else {
      await expect.poll(reply.serverBody).toBeNull();
      await expect(reply.markdown).toHaveValue('');
      expect(await reply.localBody()).toBeNull();
    }
  } finally {
    allowResponse();
  }
});

test('D2 · A same-content autosave conflict during Undo preserves the independent account revision', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const original = 'The revision this tab originally accepted.';
  const discarded = 'The same held words in the conflicting server revision.';
  await reply.editor.fill(original);
  await expect.poll(reply.serverBody).toBe(original);
  await expect(reply.assurance).toHaveText('Saved to your account');
  const opening = await reply.serverRow();

  const otherPage = await page.context().newPage();
  const otherReply = await openDraftReply(otherPage, false);
  await expect(otherReply.markdown).toHaveValue(original);
  await expect(otherReply.assurance).toHaveText('Saved to your account');
  await otherReply.editor.fill(discarded);
  await expect.poll(otherReply.serverBody).toBe(discarded);
  await expect(otherReply.assurance).toHaveText('Saved to your account');
  const independent=await otherReply.serverRow();
  const independentDevice = await otherReply.localState();
  expect(independentDevice.account_base).toBe(`${independent.id}:${independent.revision}`);

  let acknowledge!: () => void;
  let allowResponse!: () => void;
  const conflicted = new Promise<void>(resolve => { acknowledge = resolve; });
  const release = new Promise<void>(resolve => { allowResponse = resolve; });
  await page.route(url => url.pathname === reply.contextUrl, async route => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    const conflict = await route.fetch();
    expect(conflict.status()).toBe(409);
    acknowledge();
    await release;
    await route.fulfill({ response: conflict }).catch(() => {});
  });

  try {
    await page.clock.install();
    await reply.editor.fill(discarded);
    await page.clock.fastForward(800);
    await conflicted;
    const staleDevice = await reply.localState();
    expect(staleDevice.device_write).not.toBe(independentDevice.device_write);
    expect(staleDevice.account_base).toBe(`${opening.id}:${opening.revision}`);
    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    await resumeUndoTimer(reply.undo);
    await page.clock.fastForward(10_000);
    allowResponse();

    await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toContainText(discarded);
    const surviving=await reply.serverRow();
    expect([surviving.id,surviving.revision,surviving.body]).toEqual([independent.id,independent.revision,discarded]);
    await expect(reply.markdown).toHaveValue('');
    // The other editor remains open. Its independent device copy can heal
    // after the stale copy is cleared, even when both have the same words.
    await expect.poll(reply.localState).toMatchObject({
      body: discarded, fields: independentDevice.fields,
      account_base: `${independent.id}:${independent.revision}`,
      device_write: expect.stringMatching(/.+/),
    });
    const healed = await reply.localState();
    expect(healed.device_write).not.toBe(staleDevice.device_write);
    expect(healed.device_write).not.toBe(independentDevice.device_write);
    expect(await reply.localBody()).toBe(discarded);
    const clearKey = `rb-draft-cleared:elladan:${await reply.form.getAttribute('action')}`;
    const clears = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), clearKey);
    expect(clears).toContainEqual(expect.objectContaining({ token: staleDevice.device_write, phase: 'done' }));
    expect(clears).not.toContainEqual(expect.objectContaining({ token: independentDevice.device_write }));
  } finally {
    allowResponse();
    await otherPage.close();
  }
});

test('D2 · A failed draft load keeps the discard retry for the next reload', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const body = 'This draft should stay discarded across a temporary server error.';
  await reply.editor.fill(body);
  await expect.poll(reply.serverBody).toBe(body);
  await expect(reply.assurance).toHaveText('Saved to your account');
  const discardEndpoint = (url: URL) => url.pathname === `${reply.contextUrl}/discard`;
  await page.route(discardEndpoint, route => route.abort());
  await page.route(url => url.pathname === reply.contextUrl, async route => {
    await route.fulfill({ status: 503, json: { error: 'unavailable' } });
  }, { times: 1 });

  await reply.discard.click();
  await expect(reply.undo).toBeVisible();
  const failedLoad = page.waitForResponse(response => new URL(response.url()).pathname === reply.contextUrl && response.status() === 503);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await failedLoad;
  expect(await reply.serverBody()).toBe(body);
  await expect(reply.markdown).toHaveValue('');

  await page.unroute(discardEndpoint);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(reply.serverBody).toBeNull();
  await expect(reply.markdown).toHaveValue('');
});

test('D2 · Expiry after a failed initial load clears the identical server copy', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const body = 'The initial load fails before this held discard expires.';
  await reply.editor.fill(body);
  await expect.poll(reply.serverBody).toBe(body);
  await expect(reply.assurance).toHaveText('Saved to your account');
  await page.route(url => url.pathname === reply.contextUrl, async route => {
    if (route.request().method() !== 'GET') { await route.continue(); return; }
    await route.fulfill({ status: 503, json: { error: 'unavailable' } });
  }, { times: 1 });

  const failedLoad = page.waitForResponse(response => new URL(response.url()).pathname === reply.contextUrl && response.status() === 503);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await failedLoad;
  await expect(reply.markdown).toHaveValue(body);
  // Its last confirmed row/revision is recoverable in the device record.
  // A failed current lookup cannot claim a conflict with an unseen row.
  const conflict = reply.form.getByRole('region', { name: 'Draft conflict' });
  await expect(reply.assurance).toHaveText('Saved on this device');
  await expect(reply.form.getByRole('button',{name:'Retry account check'})).toBeVisible();
  await expect(conflict).toHaveCount(0);
  await page.clock.install();
  await reply.discard.click();
  await expect(reply.undo).toBeVisible();
  await resumeUndoTimer(reply.undo);
  await page.clock.fastForward(10_000);
  await expect(reply.undo).toBeHidden();
  await expect.poll(reply.serverBody).toBeNull();
  await expect(conflict).toHaveCount(0);
  expect(await reply.localBody()).toBeNull();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(reply.markdown).toHaveValue('');
  await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toHaveCount(0);
});

for (const matching of [true, false]) {
  test(`D2 · Navigation during an interrupted initial load ${matching ? 'retries the identical server copy' : 'loads a different server copy'}`, async ({ page }) => {
    setWysiwygComposer(false);
    await signIn(page);
    const reply = await openDraftReply(page, false);
    const original = 'The held snapshot from the interrupted initial load.';
    const newer = 'Different words saved by another tab must survive.';
    await reply.editor.fill(original);
    await expect.poll(reply.serverBody).toBe(original);
    await expect(reply.assurance).toHaveText('Saved to your account');

    let acknowledge!: () => void;
    let allowLoad!: () => void;
    const interrupted = new Promise<void>(resolve => { acknowledge = resolve; });
    const release = new Promise<void>(resolve => { allowLoad = resolve; });
    let initialGets = 0;
    await page.route(url => url.pathname === reply.contextUrl, async route => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      initialGets += 1;
      if (initialGets > 1) { await route.continue(); return; }
      acknowledge();
      await release;
      await route.continue().catch(() => {});
    });

    let otherPage: Page | null = null;
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await interrupted;
      await expect(reply.markdown).toHaveValue(original);
      await reply.discard.click();
      await expect(reply.undo).toBeVisible();

      if (!matching) {
        otherPage = await page.context().newPage();
        const otherReply = await openDraftReply(otherPage, false);
        await expect(otherReply.markdown).toHaveValue(original);
        await expect(otherReply.assurance).toHaveText('Saved to your account');
        await otherReply.editor.fill(newer);
        await expect.poll(otherReply.serverBody).toBe(newer);
      }

      await page.reload({ waitUntil: 'domcontentloaded' });
      if (matching) {
        await expect.poll(reply.serverBody).toBeNull();
        await expect(reply.markdown).toHaveValue('');
        expect(await reply.localBody()).toBeNull();
        await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toHaveCount(0);
      } else {
        // Only the held words were discarded. The newer copy loads normally.
        await expect(reply.markdown).toHaveValue(newer);
        await expect(reply.assurance).toHaveText('Saved to your account');
        await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toHaveCount(0);
        expect(await reply.serverBody()).toBe(newer);
        expect(await reply.localBody()).toBe(newer);
      }
    } finally {
      allowLoad();
      if (otherPage) { await otherPage.close(); }
    }
  });
}

test('D2 · Saving the same words again cancels an older held-content discard', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const words = 'Discarded once during a slow load, then deliberately written again.';
  await reply.editor.fill(words);
  await expect.poll(reply.serverBody).toBe(words);
  await expect(reply.assurance).toHaveText('Saved to your account');

  let allowLoad!: () => void;
  const release = new Promise<void>(resolve => { allowLoad = resolve; });
  let gets = 0;
  await page.route(url => url.pathname === reply.contextUrl, async route => {
    if (route.request().method() !== 'GET') { await route.continue(); return; }
    gets += 1;
    if (gets === 1) { await release; await route.continue().catch(() => {}); return; }
    if (gets === 2) { await route.fulfill({ status: 503, json: { error: 'unavailable' } }); return; }
    await route.continue();
  });

  try {
    // The first load never answers, so only the held words identify this discard.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(reply.markdown).toHaveValue(words);
    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    const token = await reply.form.locator('input[name="_token"]').first().inputValue();
    // The copy is cleared elsewhere, and the next load fails before it can tell.
    const cleared = await page.request.post(`${reply.contextUrl}/discard`, {
      form: { _token: token },
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    expect(cleared.ok()).toBe(true);
    const failedLoad = page.waitForResponse(response => new URL(response.url()).pathname === reply.contextUrl && response.status() === 503);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await failedLoad;
    await expect(reply.markdown).toHaveValue('');

    await reply.editor.fill(words);
    await expect(reply.assurance).toHaveText('Saved on this device');
    expect(await reply.serverBody()).toBeNull();
    await reply.form.getByRole('button',{name:'Retry account check'}).click();
    await expect.poll(reply.serverBody).toBe(words);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(reply.assurance).toHaveText('Saved to your account');
    await expect(reply.markdown).toHaveValue(words);
    expect(await reply.serverBody()).toBe(words);
  } finally {
    allowLoad();
  }
});

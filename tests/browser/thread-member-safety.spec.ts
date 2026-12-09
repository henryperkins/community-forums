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
      await expect(post.getByText('Ledger note 46 from Elladan', { exact: false })).toBeVisible();
      await expect(post.getByText('Removed by a moderator')).toHaveCount(0);
    });
  });
}

function replyEditor(form: Locator, rich: boolean): Locator {
  return rich ? form.locator('.wysiwyg-composer .ProseMirror') : form.locator('textarea[name="body"]');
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
    discard: form.getByRole('button', { name: 'Discard draft' }),
    undo: form.getByRole('button', { name: 'Undo', exact: true }),
    markdown: form.locator('textarea[name="body"]'),
    localBody: () => page.evaluate((name) => localStorage.getItem(name), `rb-draft:elladan:${action}`),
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
    await expect(status).toHaveText('Draft saved', { useInnerText: true });
    await expect(status.getByRole('button', { name: 'Discard draft' })).toHaveCount(0);
    await page.clock.install();

    await reply.discard.click();
    await expect(reply.markdown).toHaveValue('');
    await expect(reply.undo).toBeFocused();
    await expect(status).toContainText('Draft discarded');
    expect(await reply.localBody()).toBe(body);
    expect(await reply.serverBody()).toBe(body);
    await shot(page, info, `d2-discard-undo-${mode}`);

    await reply.undo.click();
    await expect(reply.markdown).toHaveValue(body);
    await expect(reply.editor).toBeFocused();
    expect(await reply.localBody()).toBe(body);
    expect(await reply.serverBody()).toBe(body);

    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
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
  await expect(otherReply.form.locator('.composer-draft-sync')).toHaveText('Loaded server draft.');
  await otherReply.editor.fill(newer);
  await expect.poll(otherReply.serverBody).toBe(newer);

  await page.clock.fastForward(10_000);
  await expect(reply.undo).toBeHidden();
  await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toContainText(newer);
  expect(await reply.localBody()).toBe(newer);
  expect(await reply.serverBody()).toBe(newer);
  await otherPage.close();
});

test('D2 · A stale tab discards its visible draft without deleting a newer saved copy', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const original = 'These are the words still open in the first tab.';
  const newer = 'The other tab had already saved an edit.';
  await reply.editor.fill(original);
  await expect.poll(reply.serverBody).toBe(original);

  const otherPage = await page.context().newPage();
  const otherReply = await openDraftReply(otherPage, false);
  await expect(otherReply.form.locator('.composer-draft-sync')).toHaveText('Loaded server draft.');
  await otherReply.editor.fill(newer);
  await expect.poll(otherReply.serverBody).toBe(newer);

  await page.clock.install();
  await reply.discard.click();
  await expect(reply.undo).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(reply.form.getByRole('region', { name: 'Draft conflict' })).toContainText(newer);
  expect(await reply.localBody()).toBe(newer);
  expect(await reply.serverBody()).toBe(newer);
  await otherPage.close();
});

test('D2 · Reload retries a discard when the first autosave response was interrupted', async ({ page }) => {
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
    expect(await reply.serverBody()).toBe(body);
    await reply.discard.click();
    await expect(reply.undo).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect.poll(reply.serverBody).toBeNull();
    await expect(reply.markdown).toHaveValue('');
    expect(await reply.localBody()).toBeNull();
  } finally {
    allowResponse();
  }
});

test('D2 · A failed draft load keeps the discard retry for the next reload', async ({ page }) => {
  setWysiwygComposer(false);
  await signIn(page);
  const reply = await openDraftReply(page, false);
  const body = 'This draft should stay discarded across a temporary server error.';
  await reply.editor.fill(body);
  await expect.poll(reply.serverBody).toBe(body);
  await expect(reply.form.locator('.composer-draft-sync')).toHaveText('Saved to server drafts.');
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

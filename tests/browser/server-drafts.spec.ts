import { openBoardTopic } from './composer-discussion-helpers';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import { draftFailureEvidence } from './draft-failure-evidence';

test.afterEach(async ({ page }, info) => draftFailureEvidence(page, info));

const EVIDENCE_DIR = path.resolve(__dirname, '..', '..', process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/browser');

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, info.project.name, `${name}.png`),
    fullPage: true,
  });
}

async function visit(page: Page, url: string): Promise<void> {
  const resp = await page.goto(url);
  expect(resp, `no response for ${url}`).not.toBeNull();
  expect(resp!.status(), `GET ${url} should not be an error`).toBeLessThan(400);
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));
  await dismissTour(page);
}

async function dismissTour(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await page.locator('body[data-tour="1"]').count()) {
    await expect(skip).toBeVisible();
    await skip.click();
  }
  await expect(page.locator('.tour-popover')).toHaveCount(0);
}

async function openNewTopicComposer(page: Page): Promise<void> {
  await openBoardTopic(page);
}

function serverDraftKey(context: string): string {
  return encodeURIComponent(context).replace(/%/g, '~');
}

async function postServerDraft(page: Page, key: string, revision: number, body: string): Promise<void> {
  const token = await page.locator('input[name="_token"]').first().inputValue();
  const status = await page.evaluate(
    async ({ key, revision, body, token }) => {
      const data = new FormData();
      data.append('_token', token);
      data.append('revision', String(revision));
      data.append('title', 'Remote draft');
      data.append('body', body);
      const board = document.querySelector<HTMLInputElement>('#compose-topic-form [name=board_id]')!;
      data.append('metadata', JSON.stringify({ context: '/threads', source: 'playwright',
        state:{version:1,fields:{board_id:board.value,title:'Remote draft',is_anonymous:false,tag_ids:[]}} }));
      const response = await fetch(`/api/drafts/${key}`, {
        method: 'POST',
        body: data,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      return response.status;
    },
    { key, revision, body, token },
  );
  expect(status).toBe(200);
}

async function discardServerDraft(page: Page, key: string): Promise<void> {
  const token = await page.locator('input[name="_token"]').first().inputValue();
  await page.evaluate(
    async ({ key, token }) => {
      const data = new FormData();
      data.append('_token', token);
      await fetch(`/api/drafts/${key}/discard`, {
        method: 'POST',
        body: data,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      localStorage.removeItem('rb-draft:bob:/threads');
    },
    { key, token },
  );
}

async function savedDraftBody(page: Page, key: string): Promise<string | null> {
  const response = await page.request.get(`/api/drafts/${key}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  expect(response.ok()).toBe(true);
  return (await response.json()).draft?.body ?? null;
}

async function expectServerDraftSaved(page: Page, key: string, body: string): Promise<void> {
  await expect.poll(() => savedDraftBody(page, key), { timeout: 10000 }).toBe(body);
  await expect(page.locator('#compose-topic-form [data-composer-draft-message]')).toHaveText('Saved to your account');
  await expect(page.locator('[data-compose-draft-copy]')).toHaveText('Saved to your account');
}

test('server drafts expose conflict choices and save local as next revision', async ({ page }, info) => {
  await login(page, 'bob@retro.test');
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  const title = page.locator('form.composer input[name="title"]').first();
  const body = page.locator('form.composer textarea.composer-input').first();
  const key = serverDraftKey('/threads');
  await discardServerDraft(page, key);
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  await title.fill('Local conflict title');
  await body.fill('Local first draft');
  await expectServerDraftSaved(page, key, 'Local first draft');

  await postServerDraft(page, key, 1, 'Remote draft from another device');

  await body.fill('Local second draft');
  await expect(page.getByText('Draft conflict detected.')).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('button', { name: 'Keep device copy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use account copy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Overwrite account copy' })).toBeVisible();
  await shot(page, info, '28-server-draft-conflict');

  await page.getByRole('button', { name: 'Overwrite account copy' }).click();
  await expectServerDraftSaved(page, key, 'Local second draft');

  const saved = await page.evaluate(async ({ key }) => {
    const response = await fetch(`/api/drafts/${key}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    return response.json();
  }, { key });
  expect(saved.draft.body).toBe('Local second draft');
  expect(saved.draft.revision).toBe(3);
});

test('server draft validation errors replace stale success status', async ({ page }) => {
  await login(page, 'bob@retro.test');
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  const title = page.locator('form.composer input[name="title"]').first();
  const body = page.locator('form.composer textarea.composer-input').first();
  const key = serverDraftKey('/threads');
  await discardServerDraft(page, key);
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  await title.fill('Validation status topic');
  await body.fill('Saved before validation error');
  await expectServerDraftSaved(page, key, 'Saved before validation error');

  await body.evaluate((node) => {
    const textarea = node as HTMLTextAreaElement;
    textarea.value = 'x'.repeat(20001);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await expect(page.getByText('Draft body must be 20000 characters or fewer.')).toBeVisible({ timeout: 5000 });
});

test('drafts page keeps browser-local drafts visible while server drafts are enabled', async ({ page }) => {
  await login(page, 'bob@retro.test');
  await page.evaluate(() => {
    localStorage.setItem('rb-draft:bob:/threads', 'Browser-only draft that has not synced');
  });

  await visit(page, '/drafts');

  const localDrafts = page.locator('[data-local-drafts-list]');
  await expect(page.locator('[data-drafts-list][data-server-drafts]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saved in this browser' })).toBeVisible();
  await expect(localDrafts).toContainText('Browser-only draft that has not synced');
  await expect(localDrafts.getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '/compose?resume=local');

  await localDrafts.getByRole('button', { name: 'Remove local copy' }).click();
  await expect(localDrafts).toContainText('No browser-local drafts in this browser.');
  const remaining = await page.evaluate(() => localStorage.getItem('rb-draft:bob:/threads'));
  expect(remaining).toBeNull();
});

test('failed submits keep server drafts and successful submits clear them after navigation', async ({ page }) => {
  await login(page, 'bob@retro.test');
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  const title = page.locator('form.composer input[name="title"]').first();
  const body = page.locator('form.composer textarea.composer-input').first();
  const key = serverDraftKey('/threads');
  await discardServerDraft(page, key);
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  await title.fill('Draft retention topic');
  await body.fill('Keep this shared draft on failed submit');
  await expectServerDraftSaved(page, key, 'Keep this shared draft on failed submit');

  await body.evaluate((node) => {
    const textarea = node as HTMLTextAreaElement;
    textarea.value = 'x'.repeat(20001);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await expect(page.getByRole('button', { name: 'Create topic' })).toBeDisabled();
  const rejected = page.waitForResponse(response => new URL(response.url()).pathname === '/threads' && response.status() === 422);
  // The enhanced writer now enforces the server's length limit. Exercise the
  // real server rejection with native form submission, as a direct client can.
  await page.locator('#compose-topic-form').evaluate(form => HTMLFormElement.prototype.submit.call(form));
  await rejected;
  await expect(page.getByText('Your post is too long.')).toBeVisible({ timeout: 5000 });

  const afterFailedSubmit = await page.evaluate(async ({ key }) => {
    const response = await fetch(`/api/drafts/${key}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    return response.json();
  }, { key });
  expect(afterFailedSubmit.draft.body).toBe('Keep this shared draft on failed submit');

  // The 422 form keeps the rejected input and can advance its known prior
  // account revision when the writer corrects the length.
  await expect(body).toHaveAttribute('data-rb-enhanced', '1');
  await expect(body).toHaveValue('x'.repeat(20001));
  await body.fill('');
  await body.fill('Now submit successfully');
  await expect(body).toHaveValue('Now submit successfully');
  await expectServerDraftSaved(page, key, 'Now submit successfully');

  await page.getByRole('button', { name: 'Create topic' }).click();
  await page.waitForURL(/\/t\/\d+-/);

  const afterSuccess = await page.evaluate(async ({ key }) => {
    const response = await fetch(`/api/drafts/${key}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    return response.json();
  }, { key });
  expect(afterSuccess.draft).toBeNull();
});

test('composer discard can restore the title and body before it removes the server draft', async ({ page }) => {
  await login(page, 'bob@retro.test');
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  const title = page.locator('form.composer input[name="title"]').first();
  const body = page.locator('form.composer textarea.composer-input').first();
  const key = serverDraftKey('/threads');
  await discardServerDraft(page, key);
  await visit(page, '/c/general');
  await openNewTopicComposer(page);

  await title.fill('Discard synced draft');
  await body.fill('This draft should disappear from both stores');
  await expectServerDraftSaved(page, key, 'This draft should disappear from both stores');
  await page.clock.install();

  const discard = page.getByRole('button', { name: 'Discard draft' });
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await discard.click();
  await expect(body).toHaveValue('');
  await expect(title).toHaveValue('');
  expect(await savedDraftBody(page, key)).toBe('This draft should disappear from both stores');
  await undo.click();
  await expect(title).toHaveValue('Discard synced draft');
  await expect(body).toHaveValue('This draft should disappear from both stores');

  await discard.click();
  await body.focus();
  await page.clock.fastForward(10_000);
  await expect(undo).toBeHidden();
  await expect.poll(() => savedDraftBody(page, key)).toBeNull();
  await expect(body).toHaveValue('');
});

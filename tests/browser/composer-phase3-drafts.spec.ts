import { openPostingIdentity, openTopicDetails } from './composer-discussion-helpers';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const endpoint = '/api/drafts/~2Fthreads';
const deviceKey = 'rb-draft:carol:/threads';
const stateKey = 'rb-draft-state:carol:/threads';
const form = (page: Page) => page.locator('#compose-topic-form');
const status = (page: Page) => form(page).locator('[data-composer-draft-message]');
const body = (page: Page) => form(page).locator('[name=body]');
const title = (page: Page) => form(page).locator('[name=title]');
let cookies: Awaited<ReturnType<BrowserContext['cookies']>>;

function configure(rich: boolean, server = true) {
  execFileSync('php', ['-r', String.raw`
    require 'vendor/autoload.php'; \App\Core\Env::load('.env');
    $cfg=\App\Core\Config::fromFile('config/config.php');
    if (!preg_match('/^retroboards_(draftfix_[a-z0-9_]+|e2e(?:_[a-z0-9_]+)?)$/D',$cfg->get('db.database'))) throw new RuntimeException('Select a disposable browser database.');
    $repo=new \App\Repository\SettingRepository(new \App\Core\Database($cfg->get('db')));
    $flags=$repo->get('features',[]); $flags['wysiwyg_composer']=${rich ? 'true':'false'}; $flags['server_drafts']=${server ? 'true':'false'}; $repo->set('features',$flags);
  `], {cwd:root});
}

async function row(page: Page) {
  const response = await page.request.get(endpoint);
  expect(response.status()).toBe(200);
  return (await response.json()).draft;
}
async function token(page: Page) { return page.locator('[name=_token]').first().inputValue(); }
async function save(page: Page, text: string, fields: Record<string,unknown>, previous: {id:number;revision:number}|null = null) {
  const response = await page.request.post(endpoint, {form:{_token:await token(page), draft_id:String(previous?.id || 0),
    revision:String(previous?.revision || 0),title:String(fields.title || ''),body:text,
    metadata:JSON.stringify({context:'/threads',state:{version:1,fields}})}});
  expect(response.status()).toBe(200);
  return (await response.json()).draft;
}
async function discard(page: Page, previous: {id:number;revision:number}) {
  const response = await page.request.post(endpoint + '/discard', {form:{_token:await token(page),
    draft_id:String(previous.id),revision:String(previous.revision)}});
  expect(response.status()).toBe(200);
}
async function open(page: Page, destination = '/compose?board=general') {
  await page.goto(destination);
  await expect(body(page)).toHaveAttribute('data-rb-enhanced','1');
}
async function start(page: Page, rich = false) {
  configure(rich);
  await page.goto('/drafts');
  const previous = await row(page);
  if (previous) await discard(page,previous);
  await open(page);
  await expect(status(page)).toHaveText('');
}
async function completeDraft(page: Page, text: string) {
  await title(page).fill('A saved topic title');
  await body(page).fill(text);
  await expect(status(page)).toHaveText('Saved to your account');
  return row(page);
}
function latch() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return {release,wait};
}

test.beforeAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({baseURL});
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email',{exact:true}).fill('carol@retro.test');
  await page.getByLabel('Password',{exact:true}).fill('password123');
  await page.getByRole('button',{name:'Log in',exact:true}).click();
  await page.waitForURL(url => url.pathname !== '/login');
  if (await page.locator('body[data-tour="1"]').count()) await page.getByRole('button',{name:'Skip',exact:true}).click();
  cookies = await context.cookies();
  await context.close();
});
test.beforeEach(async ({context}) => { await context.addCookies(cookies); });
test.afterAll(() => configure(false));

test('shipped fingerprint function agrees with all PHP vectors', async ({ page }) => {
  await page.goto('/compose');
  const vectors = JSON.parse(readFileSync(path.join(root,'tests/fixtures/submission-fingerprints.json'),'utf8'));
  const actual = await page.evaluate(values => values.map((vector: {payload:unknown}) =>
    (window as any).RetroBoardsComposer.fingerprint(vector.payload)), vectors);
  expect(actual).toEqual(vectors.map((vector:{fingerprint:string}) => vector.fingerprint));
});

test('A survives partial device write plus account 503 for B; Retry confirms B on this device', async ({page}) => {
  await start(page);
  const saved = await completeDraft(page,'Device and account A');
  const previous = await page.evaluate(key => localStorage.getItem(key),stateKey);
  await page.evaluate(key => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k:string,v:string) {
      if (this === localStorage && k === key && v.includes('B unsaved')) throw new DOMException('Quota','QuotaExceededError');
      put.call(this,k,v);
    };
  },deviceKey);
  const failed = page.waitForResponse(r => r.url().endsWith(endpoint) && r.request().method() === 'POST' && r.status() === 503);
  await page.route('**' + endpoint, route => route.request().method() === 'POST'
    ? route.fulfill({status:503,json:{error:'unavailable'}}) : route.continue());
  await body(page).fill('B unsaved');
  await failed;
  await expect(status(page)).toHaveText('Unsaved in this tab');
  await expect(form(page).getByRole('button',{name:'Copy text',exact:true})).toBeVisible();
  expect(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)),[deviceKey,stateKey])).toEqual(['Device and account A',previous]);
  expect((await row(page)).revision).toBe(saved.revision);
  await page.reload();
  await expect(body(page)).toHaveValue('Device and account A');
  await expect(status(page)).toHaveText('Saved to your account');
  await body(page).fill('Device-only B');
  await expect(status(page)).toHaveText('Saved on this device');
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k),deviceKey)).toBe('Device-only B');
  await page.reload();
  await expect(body(page)).toHaveValue('Device-only B');
  await expect(status(page)).toHaveText('Saved on this device');
  expect((await row(page)).body).toBe('Device and account A');
});

test('delayed A acknowledgement cannot label unpersisted B as saved; Retry saves the current account snapshot', async ({page}) => {
  await start(page);
  await page.evaluate(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k:string,v:string) {
      if (this === localStorage && k.startsWith('rb-draft')) throw new DOMException('Quota','QuotaExceededError');
      put.call(this,k,v);
    };
  });
  const hold = latch(), arrived = latch(), rejected = latch();
  let writes = 0;
  await page.route('**' + endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    if (++writes === 1) {
      const response = await route.fetch(); arrived.release(); await hold.wait;
      return route.fulfill({response});
    }
    if (writes === 2) { rejected.release(); return route.fulfill({status:503,json:{error:'offline'}}); }
    return route.continue();
  });
  await body(page).fill('In-flight account A');
  await arrived.wait;
  await body(page).fill('Unconfirmed B');
  await expect(status(page)).toHaveText('Unsaved in this tab');
  await page.evaluate(() => {
    (window as any).labels = [];
    document.addEventListener('rb:draft-status', event => (window as any).labels.push((event as CustomEvent).detail.state));
  });
  hold.release(); await rejected.wait;
  await expect(form(page).locator('.composer-draft-sync')).toContainText('Account drafts unavailable.');
  expect(await page.evaluate(() => (window as any).labels)).not.toContain('account');
  expect((await row(page)).body).toBe('In-flight account A');
  await form(page).locator('[data-composer-draft-slot]').getByRole('button',{name:'Retry',exact:true}).click();
  await expect(status(page)).toHaveText('Saved to your account');
  expect((await row(page)).body).toBe('Unconfirmed B');
  expect(await page.evaluate(k => localStorage.getItem(k),deviceKey)).toBeNull();
});

for (const rich of [false,true]) test('delayed initial lookup keeps early clears and advances the unchanged account base ' + (rich ? 'rich' : 'source'), async ({page}) => {
  await start(page);
  await title(page).fill('Old title');
  await openPostingIdentity(form(page));
  await form(page).locator('[name=is_anonymous]').check();
  await body(page).fill('Unchanged base body');
  await expect(status(page)).toHaveText('Saved to your account');
  const base = await row(page);
  configure(rich);
  const get = latch(), requested = latch(), bundle = latch();
  await page.route('**' + endpoint, async route => {
    if (route.request().method() === 'GET') { requested.release(); await get.wait; }
    await route.continue();
  });
  const entry = '**/assets/dist/wysiwyg-composer-*.js';
  const entryRequested = rich ? page.waitForRequest(entry) : null;
  if (rich) await page.route(entry, async route => {
    const script = await route.fetch();
    expect(script.status()).toBe(200);
    expect(script.headers()['content-type']).toMatch(/javascript/);
    await bundle.wait;
    await route.fulfill({response:script});
  });
  await page.reload({waitUntil:'domcontentloaded'});
  if (entryRequested) await entryRequested;
  await expect(status(page)).toHaveText('Checking draft…');
  await title(page).fill('Transient');
  await title(page).fill('');
  await openPostingIdentity(form(page));
  await form(page).locator('[name=is_anonymous]').check();
  await openPostingIdentity(form(page));
  await form(page).locator('[name=is_anonymous]').uncheck();
  bundle.release(); await requested.wait; get.release();
  await expect(status(page)).toHaveText('Saved to your account');
  await expect(title(page)).toHaveValue('');
  await expect(form(page).locator('[name=is_anonymous]')).not.toBeChecked();
  await expect(body(page)).toHaveValue('Unchanged base body');
  if (rich) await expect(form(page).locator('.ProseMirror')).toHaveText('Unchanged base body', {timeout:15000});
  const current = await row(page);
  expect(Number(current.revision)).toBe(Number(base.revision) + 1);
  expect(current.metadata.state.fields).toMatchObject({title:'',is_anonymous:false});
});

test('failed lookup preserves the unknown account base and presents both copies after Retry', async ({ page }) => {
  await start(page);
  const board = await form(page).locator('[name=board_id]').inputValue();
  const remote = await save(page,'Account-only text',{board_id:board,title:'Account-only title',is_anonymous:false});
  await page.evaluate(({k,s,board}) => {
    localStorage.setItem(k,'Device-only text'); localStorage.setItem(s,JSON.stringify({version:1,body:'Device-only text',fields:{board_id:board,title:'Device-only title',is_anonymous:false}}));
  },{k:deviceKey,s:stateKey,board});
  let fail = true, writes = 0;
  await page.route('**' + endpoint, async route => {
    if (route.request().method() === 'POST') ++writes;
    if (fail && route.request().method() === 'GET') return route.fulfill({status:503,json:{}});
    await route.continue();
  });
  await open(page);
  await body(page).fill('Still my device text');
  await expect(form(page).getByRole('button',{name:'Retry account check'})).toBeVisible();
  fail = false;
  await form(page).getByRole('button',{name:'Retry account check'}).click();
  const panel = page.getByRole('region',{name:'Draft conflict',exact:true});
  await expect(panel).toContainText('Account-only text');
  await expect(panel).toContainText('Still my device text');
  await panel.getByRole('button',{name:'Keep device copy'}).click();
  await body(page).fill('Private subsequent device edit');
  await expect(status(page)).toHaveText('Saved on this device');
  expect(writes).toBe(0);
  expect((await row(page)).revision).toBe(remote.revision);
});

test('relevant storage changes revoke device confirmation without replacing the open editor', async ({page,context}) => {
  await start(page); configure(false,false); await open(page);
  await body(page).fill('Only recoverable in this browser');
  await expect(status(page)).toHaveText('Saved on this device');
  const sibling=await context.newPage(); await sibling.goto('/drafts');
  await sibling.evaluate(k => localStorage.removeItem(k),stateKey);
  await expect(status(page)).toHaveText('Unsaved in this tab');
  await expect(body(page)).toHaveValue('Only recoverable in this browser');
  await form(page).locator('[data-composer-draft-slot]').getByRole('button',{name:'Retry',exact:true}).click();
  await expect(status(page)).toHaveText('Saved on this device');
  await sibling.close();
});

test('two independent writers retain both copies; a recreated row requires another explicit overwrite', async ({page,browser,baseURL}) => {
  await start(page);
  const original = await completeDraft(page,'Common baseline');
  const other = await browser.newContext({baseURL}); await other.addCookies(cookies);
  const sibling = await other.newPage(); await open(sibling);
  await expect(body(sibling)).toHaveValue('Common baseline');
  await body(sibling).fill('Changed independently on account');
  await expect(status(sibling)).toHaveText('Saved to your account');
  await body(page).fill('Changed independently on device');
  const panel = page.getByRole('region',{name:'Draft conflict'});
  await expect(panel).toContainText('Changed independently on account');
  await expect(panel).toContainText('Changed independently on device');
  const latest = await row(sibling);
  await discard(sibling,latest);
  const recreated=await save(sibling,'Recreated account row',latest.metadata.state.fields);
  expect(recreated.id).not.toBe(original.id);
  await panel.getByRole('button',{name:'Overwrite account copy'}).click();
  await expect(panel).toContainText('Recreated account row');
  expect((await row(page)).body).toBe('Recreated account row');
  await panel.getByRole('button',{name:'Use account copy'}).click();
  await expect(body(page)).toHaveValue('Recreated account row');
  expect(await page.evaluate(k=>localStorage.getItem(k),deviceKey)).toBe('Recreated account row');
  await other.close();
});

test('fixed board will not apply, submit or retire an off-board draft on a stale discard; Undo restores its original destination', async ({page}) => {
  await start(page);
  const original = await completeDraft(page,'Never post this on Feedback');
  await open(page,'/compose?board=feedback&origin=board');
  const choice = page.getByRole('region',{name:'Topic draft recovery'});
  await expect(choice.getByRole('button',{name:'Discard both drafts and start here'})).toBeEnabled();
  await expect(body(page)).toHaveValue('');
  expect(await form(page).evaluate(el => (el as HTMLElement).inert)).toBe(true);
  await expect(choice.getByRole('link',{name:'Resume device draft'})).toHaveAttribute('href',/resume=local.*board_id=/);
  const newer = await save(page,'Newer account version',original.metadata.state.fields,original);
  const compare = page.waitForResponse(r => r.url().endsWith(endpoint+'/discard') && r.status() === 409);
  await choice.getByRole('button',{name:'Discard both drafts and start here'}).click(); await compare;
  expect((await row(page)).revision).toBe(newer.revision);
  expect(await page.evaluate(k=>localStorage.getItem(k),deviceKey)).toBe('Never post this on Feedback');
  await expect(choice).toContainText('Review it again');
  await expect(body(page)).toHaveValue('');
  await choice.getByRole('button',{name:'Discard both drafts and start here'}).click();
  await expect(choice.getByRole('button',{name:'Undo',exact:true})).toBeVisible();
  expect(await row(page)).toBeNull();
  expect(await page.evaluate(k=>localStorage.getItem(k),deviceKey)).toBeNull();
  await choice.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(choice).toContainText('Previous draft restored.');
  await expect(body(page)).toHaveValue('');
  expect(await page.evaluate(k=>localStorage.getItem(k),deviceKey)).toBe('Never post this on Feedback');
  const restored=await row(page);
  expect(restored.body).toBe('Newer account version');
  expect(restored.metadata.state.fields.board_id).toBe(original.metadata.state.fields.board_id);
  const restoredDevice = await page.evaluate(k => JSON.parse(localStorage.getItem(k)!),stateKey);
  expect(restoredDevice.account_base).toBeUndefined();
});

for (const anotherTab of [false, true]) {
  test(`Undo after loading a different account topic ${anotherTab ? 'keeps a newer device edit' : 'restores the discarded device topic'}`, async ({page,context}) => {
    await start(page);
    const original = await completeDraft(page,'General on this device only');
    const device = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'),stateKey);
    const before = await device();
    const feedback = await form(page).locator('option[data-board-slug="feedback"]').getAttribute('value');
    await discard(page,original);
    const account = await save(page,'Feedback in my account',{board_id:feedback,title:'Feedback plans',tag_ids:[]});

    await page.goto('/compose?board=feedback');
    const prompt = page.getByRole('region',{name:'Topic draft recovery'});
    await expect(prompt).toContainText('#General');
    await prompt.getByRole('button',{name:'Discard previous draft and start here'}).click();
    await expect(body(page)).toHaveValue(account.body);
    await expect.poll(device).toMatchObject({body:account.body,fields:{board_id:feedback}});
    const undo = prompt.getByRole('button',{name:'Undo',exact:true});
    await expect(undo).toBeVisible();
    if (anotherTab) {
      const sibling = await context.newPage();
      try {
        await open(sibling,'/compose?board=feedback');
        await expect(status(sibling)).toHaveText('Saved to your account');
        await body(sibling).fill('A later edit from another tab');
        await expect.poll(device).toMatchObject({body:'A later edit from another tab'});
        await undo.click();
        await expect(prompt).toContainText('Another device draft has replaced this slot.');
        expect((await device()).body).toBe('A later edit from another tab');
      } finally { await sibling.close(); }
    } else {
      await undo.click();
      await expect(prompt.getByRole('link',{name:'Resume device draft'})).toBeVisible();
      const restored = await device();
      expect(restored).toMatchObject({body:before.body,fields:before.fields});
      expect(restored.device_write).not.toBe(before.device_write);
      expect(restored.account_base).toBeUndefined();
      expect(await row(page)).toEqual(account);
    }
  });
}

for (const action of ['discard','receipt']) test('fixed-board Undo survives an older pending ' + action + ' at the same first revision', async ({page,context}) => {
  await start(page);
  const firstSave = latch(), deliverSave = latch(), submitted = latch(), deliverPost = latch();
  let initial = true;
  await page.route('**' + endpoint, async route => {
    if (route.request().method() !== 'POST' || !initial) return route.continue();
    initial = false;
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    firstSave.release();
    await deliverSave.wait;
    await route.fulfill({response}).catch(() => {});
  });
  const text = 'Restored as a new generation ' + action + ' ' + Date.now();
  await title(page).fill('A new lifetime for this draft');
  await body(page).fill(text);
  await firstSave.wait;
  const original = await row(page);
  const firstDevice = await page.evaluate(k => JSON.parse(localStorage.getItem(k)!),stateKey);
  expect(Number(original.revision)).toBe(1);
  expect(original.metadata.save_token).toBeTruthy();
  let navigation: Promise<void> | undefined;
  try {
    if (action === 'discard') {
      await form(page).getByRole('button',{name:'Discard draft'}).click();
      await expect(form(page).getByRole('button',{name:'Undo',exact:true})).toBeVisible();
    } else {
      await page.route('**/threads', async route => {
        submitted.release(); await deliverPost.wait; await route.continue();
      });
      navigation = form(page).getByRole('button',{name:'Create topic',exact:true}).click();
      await submitted.wait;
    }
    const sibling = await context.newPage();
    await open(sibling,'/compose?board=feedback&origin=board');
    const recovery = sibling.getByRole('region',{name:'Topic draft recovery'});
    expect((await row(sibling)).id).toBe(original.id);
    expect(await sibling.evaluate(k => JSON.parse(localStorage.getItem(k)!).device_write, stateKey)).toBe(firstDevice.device_write);
    await expect(recovery.getByRole('link',{name:/^Resume (account|device) draft$/})).toHaveCount(2);
    await recovery.getByRole('button',{name:'Discard both drafts and start here'}).click();
    const undo = recovery.getByRole('button',{name:'Undo',exact:true});
    await expect(undo).toBeVisible();
    expect(await row(sibling)).toBeNull();
    await undo.click();
    await expect(recovery).toContainText('Previous draft restored.');
    const restored = await row(sibling);
    const restoredDevice = await sibling.evaluate(k => JSON.parse(localStorage.getItem(k)!),stateKey);
    expect(restored.id).not.toBe(original.id);
    expect(Number(restored.revision)).toBe(1);
    expect(restored.metadata.save_token).not.toBe(original.metadata.save_token);
    expect(restored.metadata.submission).not.toBe(original.metadata.submission);
    expect(restoredDevice.device_write).not.toBe(firstDevice.device_write);
    expect(restoredDevice).toMatchObject({body:text,fields:firstDevice.fields,account_base:restored.id + ':1'});
    const native = await sibling.evaluate(async id => {
      const response = await fetch('/compose?draft=' + id);
      const form = new DOMParser().parseFromString(await response.text(),'text/html').querySelector('#compose-topic-form')!;
      return {status:response.status,source:form.querySelector<HTMLInputElement>('[name=draft_source]')?.value,
        title:form.querySelector<HTMLInputElement>('[name=title]')?.value,body:form.querySelector<HTMLTextAreaElement>('[name=body]')?.value};
    },restored.id);
    expect(native).toEqual({status:200,source:restored.id + ':1',title:firstDevice.fields.title,body:text});
    if (action === 'discard') {
      // Navigation expires the original tab's Undo with the old save still in flight.
      await page.reload({waitUntil:'domcontentloaded'});
    } else {
      deliverPost.release();
      await navigation;
      await expect(page.locator('.post-body').filter({hasText:text})).toHaveCount(1);
      await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]')
        .some((item:{completed:boolean}) => item.completed))).toBe(true);
      await open(page);
    }
    deliverSave.release();
    await expect(status(page)).toHaveText('Saved to your account');
    await expect(body(page)).toHaveValue(text);
    const remaining = await row(sibling);
    expect([remaining.id,remaining.revision,remaining.metadata.save_token]).toEqual([restored.id,restored.revision,restored.metadata.save_token]);
    expect(await sibling.evaluate(k => JSON.parse(localStorage.getItem(k)!).device_write,stateKey)).toBe(restoredDevice.device_write);
    await sibling.close();
  } finally { deliverSave.release(); deliverPost.release(); }
});

test('wrong user, context, row, revision, write token or returned contents cannot acknowledge a save', async ({page}) => {
  await start(page);
  await completeDraft(page,'Authenticated account anchor');
  await page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k:string,v:string) {
      if (this === localStorage && k.startsWith('rb-draft')) throw new DOMException('Quota','QuotaExceededError');
      put.call(this,k,v);
    };
  });
  const defects = ['user','context','id','revision','write','body','fields'];
  let defect = '';
  await page.route('**' + endpoint,async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    const draft = json.draft;
    if (defect === 'user') draft.user_id = Number(draft.user_id) + 1;
    if (defect === 'context') draft.context_key = '~2Fmessages';
    if (defect === 'id') draft.id = Number(draft.id) + 1;
    if (defect === 'revision') draft.revision = Number(draft.revision) + 1;
    if (defect === 'write') draft.metadata.save_token = 'another-write';
    if (defect === 'body') draft.body += 'wrong ACK content';
    if (defect === 'fields') draft.metadata.state.fields.title = 'wrong ACK title';
    await route.fulfill({response,json});
  });
  for (const failure of defects) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(status(page)).toHaveText('Saved to your account');
    defect = failure;
    await body(page).fill('Verify account response binding ' + failure);
    await expect(form(page).locator('.composer-draft-sync')).toContainText('Account drafts unavailable.');
    await expect(status(page)).toHaveText('Unsaved in this tab');
    expect((await row(page)).body).toBe('Verify account response binding ' + failure);
  }
});

for (const receipt of ['mismatched','legacy']) test(receipt + ' discussion receipt preserves the local snapshot and unresolved attempt after a real post', async ({page}) => {
  await start(page);
  const text='Receipt binding ' + receipt + ' ' + Date.now();
  await completeDraft(page,text);
  const key=await form(page).locator('[name=idempotency_key]').inputValue();
  let intercepted = false, target='';
  await page.route('**/threads',async route => {
    const posted=await route.fetch({maxRedirects:0}); expect(posted.status()).toBe(303);
    target=posted.headers().location; expect(target).toMatch(/^\/t\/\d+/);
    const landing=await page.request.get(target);
    const html=await landing.text();
    const modified=html.replace(/data-composer-completion="([^"]+)"/,(attribute,encoded:string)=>{
      const actual=JSON.parse(encoded.replaceAll('&quot;','"').replaceAll('&amp;','&'));
      expect(actual.submission).toBe(key); expect(actual.fingerprint).toMatch(/^[a-f0-9]{64}$/);
      if(receipt==='legacy') delete actual.fingerprint; else actual.fingerprint='0'.repeat(64);
      intercepted=true;
      return 'data-composer-completion="'+JSON.stringify(actual).replaceAll('"','&quot;')+'"';
    });
    await route.fulfill({status:200,contentType:'text/html',body:modified});
  });
  await form(page).getByRole('button',{name:'Create topic',exact:true}).click();
  await expect(page.locator('.post-body').filter({hasText:text})).toHaveCount(1);
  await expect(page.locator('#reply textarea')).toHaveAttribute('data-rb-enhanced','1');
  expect(intercepted).toBe(true);
  expect(await (await page.request.get(target)).text()).toContain(text);
  expect(await page.evaluate(k=>localStorage.getItem(k),deviceKey)).toBe(text);
  const pending=await page.evaluate(k=>JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]').find((v:{submission:string})=>v.submission===k),key);
  expect(pending.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(pending.completed).toBeUndefined();
});

test('device-only and legacy destinations must be chosen before composing on a fixed board', async ({page}) => {
  await start(page); configure(false,false);
  await page.evaluate(k=>localStorage.setItem(k,'Legacy body with no destination'),deviceKey);
  await open(page,'/compose?board=feedback&origin=board');
  const choice=page.getByRole('region',{name:'Topic draft recovery'});
  await expect(choice).toContainText('a board that was not saved');
  await expect(body(page)).toHaveValue('');
  await choice.getByRole('link',{name:'Resume device draft'}).click();
  await expect(form(page).locator('select[name=board_id]')).toHaveValue('');
  await expect(body(page)).toHaveValue('Legacy body with no destination');
  await openTopicDetails(form(page));
  await form(page).locator('select[name=board_id]').selectOption({label:'General'});
  await expect(status(page)).toHaveText('Saved on this device');
  await open(page,'/compose?board=feedback&origin=board');
  await expect(choice).toContainText('#General');
  await choice.getByRole('button',{name:'Discard previous draft and start here'}).click();
  await expect(choice.getByRole('button',{name:'Undo',exact:true})).toBeVisible();
  await body(page).fill('First intentional Feedback draft');
  await expect(choice.getByRole('button',{name:'Undo',exact:true})).toHaveCount(0);
  const fields=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).fields,stateKey);
  expect(fields.board_id).toBe(await form(page).locator('[name=board_id]').inputValue());
  await page.evaluate(({deviceKey,stateKey})=>{
    localStorage.setItem(deviceKey,'Damaged device destination');
    localStorage.setItem(stateKey,JSON.stringify({version:1,body:'Damaged device destination',fields:{board_id:'constructor',title:'Protected malformed draft'}}));
  },{deviceKey,stateKey});
  await page.reload(); await expect(choice).toContainText('an unavailable board');
  await expect(choice).not.toContainText('Protected malformed draft');
  await expect(choice.getByRole('link',{name:/Resume/})).toHaveCount(0);
});

async function acknowledgeDuringUndo(page: Page, beforeAcknowledgement?: () => Promise<void>) {
  await start(page);
  const written = latch(), acknowledge = latch();
  await page.route('**' + endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    written.release();
    await acknowledge.wait;
    await route.fulfill({response});
  });
  const device = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), stateKey);
  try {
    await title(page).fill('Which boots?');
    await body(page).fill('For wet ground.');
    await written.wait;
    await form(page).getByRole('button',{name:'Discard draft'}).click();
    await expect(form(page).getByRole('button',{name:'Undo',exact:true})).toBeVisible();
    if (beforeAcknowledgement) await beforeAcknowledgement();
  } finally {
    acknowledge.release();
  }
  // The acknowledgement adds account metadata to this same device write.
  await expect.poll(async () => (await device())?.account_base).toBeTruthy();
  // Leaving the page commits the discard. A request sent then is lost now and
  // again while the browser still hands every request to this check first.
  await page.unrouteAll({ behavior: 'wait' });
  if (beforeAcknowledgement) {
    // The sibling may have supplied the local metadata first. Wait for this
    // form's own acknowledgement before committing the discard.
    await expect.poll(() => form(page).evaluate(el => (el as HTMLElement & {_rbDraftBase?: string})._rbDraftBase))
      .toBe((await device()).account_base);
  }
  return device;
}

test('an autosave acknowledged during Undo does not resurrect a discarded topic on another board', async ({page}) => {
  const device = await acknowledgeDuringUndo(page);
  await page.goto('/drafts');
  expect(await device()).toBeNull();
  expect(await page.evaluate(k => localStorage.getItem(k), deviceKey)).toBeNull();
  await expect.poll(() => row(page)).toBeNull();
  await open(page, '/compose?board=feedback');
  await expect(title(page)).toHaveValue('');
  await expect(body(page)).toHaveValue('');
  await expect(form(page).locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
});

test('one edit replacing a discarded topic is saved while the account is unavailable', async ({page}) => {
  await page.route('**' + endpoint, route => route.fulfill({status:503,json:{error:'unavailable'}}));
  await start(page);
  await expect(form(page).getByRole('button',{name:'Retry account check'})).toBeVisible();
  await title(page).fill('Discard this title');
  await expect(status(page)).toHaveText('Saved on this device');
  await form(page).getByRole('button',{name:'Discard draft'}).click();
  await expect(form(page).getByRole('button',{name:'Undo',exact:true})).toBeVisible();
  await title(page).fill('A replacement in one paste');
  await expect(status(page)).toHaveText('Saved on this device');
  await page.reload();
  await expect(title(page)).toHaveValue('A replacement in one paste');
  expect(await row(page)).toBeNull();
});

test('New on another board accepts a device move ahead of the account save', async ({page}) => {
  await start(page);
  const original = await completeDraft(page,'A topic moved from General');
  const board = form(page).locator('[data-compose-board-select]');
  const feedback = await board.locator('option[data-board-slug="feedback"]').getAttribute('value');
  const offline = page.waitForResponse(r => r.url().endsWith(endpoint) && r.status() === 503);
  await page.route('**' + endpoint, route => route.fulfill({status:503,json:{error:'unavailable'}}), {times:1});
  await openTopicDetails(form(page));
  await board.selectOption({label:'Feedback'});
  await offline;
  expect((await row(page)).revision).toBe(original.revision);
  await page.reload();
  await expect(board.locator('option:checked')).toHaveText('Feedback');
  await expect(body(page)).toHaveValue(original.body);
  await expect(status(page)).toHaveText('Saved to your account');
  expect((await row(page)).metadata.state.fields.board_id).toBe(feedback);
});

for (const action of ['discard', 'publish'] as const) {
  for (const newer of [false, true]) {
    test(`New on another board ${newer ? 'protects a newer revision' : 'clears the exact first save'} after ${action}`, async ({page}) => {
      await start(page);
      const text = 'First save during ' + action + ' ' + Date.now();
      const release = latch();
      // Deliver the actual write independently of its acknowledgement. In the
      // publishing case the write itself arrives after the posting receipt.
      await page.route('**' + endpoint, async route => {
        if (route.request().method() !== 'POST') return route.continue();
        await release.wait;
        await route.abort().catch(() => {});
      });
      let saved;
      try {
        const sending = page.waitForRequest(r => r.url().endsWith(endpoint) && r.method() === 'POST');
        await title(page).fill('First trip to the lake');
        await body(page).fill(text);
        const write = await sending;
        if (action === 'publish') {
          await form(page).getByRole('button',{name:'Create topic',exact:true}).click();
          await expect(page.locator('.post-body').filter({hasText:text})).toHaveCount(1);
          await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]')
            .some((item:{completed:boolean}) => item.completed))).toBe(true);
        }
        const delivered = await page.request.fetch(write);
        expect(delivered.status()).toBe(200);
        saved = (await delivered.json()).draft;
        expect(saved).toMatchObject({body:text, revision:1});
        if (action === 'discard') {
          await form(page).getByRole('button',{name:'Discard draft'}).click();
          await expect(form(page).getByRole('button',{name:'Undo',exact:true})).toBeVisible();
        }
        if (newer) {
          // Even identical content, submission and save token cannot retire a newer revision.
          const revised = await page.request.post(endpoint,{form:{_token:await token(page),
            draft_id:String(saved.id),revision:String(saved.revision),title:saved.title,
            body:saved.body,metadata:JSON.stringify(saved.metadata)}});
          expect(revised.status()).toBe(200);
          saved = (await revised.json()).draft;
          expect(Number(saved.revision)).toBe(2);
        }
        await page.goto('/compose?board=feedback');
      } finally {
        release.release();
        await page.unrouteAll({behavior:'wait'});
      }
      const prompt = page.getByRole('region',{name:'Topic draft recovery'});
      if (newer) {
        await expect(prompt.getByRole('link',{name:'Resume account draft'})).toBeVisible();
        expect(await row(page)).toEqual(saved);
      } else {
        await expect.poll(() => row(page)).toBeNull();
        await expect(prompt).toBeHidden();
        await expect(form(page).locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
        await expect(title(page)).toHaveValue('');
        await expect(body(page)).toHaveValue('');
      }
    });
  }
}

test('a tab that only opens the held draft during Undo does not restore it after Discard', async ({page,context}) => {
  const device = await acknowledgeDuringUndo(page, async () => {
    const held = await page.evaluate(k => JSON.parse(localStorage.getItem(k)!), stateKey);
    const sibling = await context.newPage();
    try {
      await open(sibling);
      await expect(title(sibling)).toHaveValue(held.fields.title);
      await expect(status(sibling)).toHaveText('Saved to your account');
      const observed = await sibling.evaluate(k => JSON.parse(localStorage.getItem(k)!), stateKey);
      const account = await row(sibling);
      expect(observed).toEqual({...held, account_base:`${account.id}:${account.revision}`});
    } finally {
      await sibling.close();
    }
  });
  await page.goto('/drafts');
  expect(await device()).toBeNull();
  expect(await page.evaluate(k => localStorage.getItem(k), deviceKey)).toBeNull();
  await expect.poll(() => row(page)).toBeNull();
  await open(page, '/compose?board=feedback');
  await expect(title(page)).toHaveValue('');
  await expect(body(page)).toHaveValue('');
  await expect(form(page).locator('[data-compose-board-select] option:checked')).toHaveText('Feedback');
});

test('an autosave acknowledged during Undo leaves a newer identical topic from another tab intact', async ({page,context}) => {
  const device = await acknowledgeDuringUndo(page);
  const held = await device();
  const sibling = await context.newPage();
  await open(sibling);
  await expect(title(sibling)).toHaveValue(held.fields.title);
  await title(sibling).fill('Other boots?');
  await expect(status(sibling)).toHaveText('Saved to your account');
  await title(sibling).fill(held.fields.title);
  await expect.poll(async () => (await row(sibling))?.title).toBe(held.fields.title);
  await expect(status(sibling)).toHaveText('Saved to your account');
  const newer = await device();
  expect(newer.device_write).not.toBe(held.device_write);
  expect(newer.account_base).not.toBe(held.account_base);
  expect(newer.fields).toEqual(held.fields);
  expect(newer.body).toBe(held.body);
  const account = await row(sibling);
  await page.goto('/drafts');
  expect(await device()).toEqual(newer);
  expect(await row(sibling)).toEqual(account);
  await sibling.close();
});

test('Undo after the autosave acknowledgement restores the saved topic and its revision', async ({page}) => {
  const device = await acknowledgeDuringUndo(page);
  const saved = await device();
  await form(page).getByRole('button',{name:'Undo',exact:true}).click();
  await expect(title(page)).toHaveValue(saved.fields.title);
  await expect(body(page)).toHaveValue(saved.body);
  await page.goto('/drafts');
  expect(await device()).toEqual(saved);
  const account = await row(page);
  expect(`${account.id}:${account.revision}`).toBe(saved.account_base);
});

test('clearing every field survives an unavailable account discard and a fresh navigation', async ({page}) => {
  await start(page);
  const original=await completeDraft(page,'Previous body must not reappear');
  await page.route('**' + endpoint + '/discard', route => route.fulfill({status:503,json:{error:'unavailable'}}));
  await title(page).fill('');
  await body(page).fill('');
  await expect(form(page).locator('.composer-draft-sync')).toContainText('Account drafts unavailable.');
  await expect(status(page)).toHaveText('Saved on this device');
  expect((await row(page)).id).toBe(original.id);
  await page.reload();
  await expect(body(page)).toHaveValue('');
  await expect(title(page)).toHaveValue('');
  await expect(status(page)).toHaveText('Saved on this device');
  await expect(page.getByRole('region',{name:'Draft conflict'})).toHaveCount(0);
  await page.unroute('**' + endpoint + '/discard');
  await page.reload();
  await expect.poll(() => row(page)).toBeNull();
  await expect(status(page)).toHaveText('');
});

test('an empty lookup for another account cannot establish an absent account base', async ({page}) => {
  await start(page);
  let writes=0;
  await page.route('**' + endpoint,async route => {
    if (route.request().method() !== 'GET') { writes++; return route.continue(); }
    return route.fulfill({json:{draft:null,context_key:'~2Fthreads',user_id:-1}});
  });
  await page.reload();
  await body(page).fill('Keep this tab bound to Carol');
  await expect(form(page).locator('.composer-draft-sync')).toContainText('Account drafts unavailable.');
  await expect(status(page)).toHaveText('Saved on this device');
  await expect(form(page).getByRole('button',{name:'Retry account check'})).toBeVisible();
  expect(writes).toBe(0);
});

for (const timing of ['before submit','during receipt']) test('another blank editor pasting identical text '+timing+' owns a separate device generation', async ({page,context}) => {
  await start(page); configure(false,false); await open(page);
  const text='A deliberately repeated device copy '+Date.now();
  await title(page).fill('Independent local generations');
  await expect(status(page)).toHaveText('Saved on this device');
  const sibling=await context.newPage(); await open(sibling);
  await expect(title(sibling)).toHaveValue('Independent local generations'); await expect(body(sibling)).toHaveValue('');
  await body(page).fill(text);
  const original=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).device_write,stateKey);
  const received=latch(),release=latch();
  await page.route('**/threads',async route=>{
    const response=await route.fetch({maxRedirects:0}); expect(response.status()).toBe(303);
    const target=response.headers().location; expect(target).toMatch(/^\/t\/\d+/);
    received.release(); await release.wait;
    // WebKit cannot fulfill a synthetic 303. Fetch the real signed landing
    // document after the sibling's edit and deliver its unmodified receipt.
    const landing=await page.request.get(target); expect(landing.status()).toBe(200);
    await route.fulfill({status:200,contentType:'text/html',body:await landing.body()});
  });
  if (timing==='before submit') await body(sibling).fill(text);
  const submitting=form(page).getByRole('button',{name:'Create topic',exact:true}).click(); await received.wait;
  if (timing==='during receipt') await body(sibling).fill(text);
  const newer=await sibling.evaluate(k=>JSON.parse(localStorage.getItem(k)!).device_write,stateKey);
  expect(newer).not.toBe(original);
  release.release(); await submitting;
  await expect(page.locator('.post-body').filter({hasText:text})).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]').some((i:{completed:boolean})=>i.completed))).toBe(true);
  const remaining=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!),stateKey);
  expect(remaining).toMatchObject({device_write:newer,body:text,fields:{title:'Independent local generations'}});
  await sibling.close();
});

for (const generation of ['revised','recreated']) test('an identical '+generation+' account draft survives even when a sibling repeats the same submission key', async ({page,context}) => {
  await start(page);
  const text='Preserve a separate account generation '+Date.now();
  const original=await completeDraft(page,text);
  const sibling=await context.newPage(); await sibling.goto('/drafts');
  if (generation==='recreated') await discard(sibling,original);
  const sameRow=generation==='revised';
  const response=await sibling.request.post(endpoint,{form:{_token:await token(sibling),
    draft_id:sameRow ? String(original.id):'0', revision:sameRow ? String(original.revision):'0',
    title:original.title,body:original.body,metadata:JSON.stringify(original.metadata)}});
  expect(response.status()).toBe(200); const different=(await response.json()).draft;
  if (sameRow) expect(different.revision).not.toBe(original.revision);
  else expect(different.id).not.toBe(original.id);
  await form(page).getByRole('button',{name:'Create topic',exact:true}).click();
  await expect(page.locator('.post-body').filter({hasText:text})).toHaveCount(1);
  expect((await row(sibling)).id).toBe(different.id);
  await open(page); await expect(body(page)).toHaveValue(text);
  await expect(status(page)).toHaveText('Saved to your account');
  const surviving=await row(sibling);
  expect([surviving.id,surviving.revision,surviving.metadata.submission]).toEqual([different.id,different.revision,original.metadata.submission]);
  await sibling.close();
});

test('a committed linked successor cannot retire its unresolved predecessor in another tab', async ({page,context,browserName},info) => {
  await start(page); const a=await completeDraft(page,'Unresolved predecessor '+Date.now());
  const originalKey=await form(page).locator('[name=idempotency_key]').inputValue();
  const sibling=await context.newPage(); await sibling.goto('/drafts');
  await page.route('**/threads',route=>route.abort('internetdisconnected'));
  const failed=page.waitForEvent('requestfailed',r=>r.isNavigationRequest()&&r.method()==='POST');
  await form(page).getByRole('button',{name:'Create topic',exact:true}).click({noWaitAfter:true}); await failed;
  await page.unroute('**/threads');
  if (browserName==='chromium') await page.goBack(); else await page.reload();
  await expect(body(page)).toHaveValue(a.body);
  const restored = await form(page).evaluate((f:HTMLFormElement,k)=>({url:location.pathname,key:f.querySelector<HTMLInputElement>('[name=idempotency_key]')?.value,
    status:f.querySelector('[data-composer-draft-message]')?.textContent,history:history.state, pending:JSON.parse(sessionStorage.getItem('rb-draft:pending-submits')||'[]'),
    local:JSON.parse(localStorage.getItem(k)||'null'),title:f.querySelector<HTMLInputElement>('[name=title]')?.value,
    board:f.querySelector<HTMLSelectElement>('[name=board_id]')?.value,
    tags:Array.from(f.querySelectorAll<HTMLInputElement>('[name="tag_ids[]"]:checked')).map(t=>t.value)}),stateKey);
  await info.attach('restored-attempt',{body:JSON.stringify(restored,null,2),contentType:'application/json'});
  await expect(title(page)).toHaveValue(a.title);
  await expect(form(page).locator('[name=idempotency_key]')).toHaveValue(originalKey);
  // Preserve the first account version while the edited successor is posted.
  await page.route('**'+endpoint,route=>route.request().method()==='POST' ? route.fulfill({status:503,json:{}}) : route.continue());
  const successor='Published successor '+Date.now(); await body(page).fill(successor);
  const second=await form(page).locator('[name=idempotency_key]').inputValue(); expect(second).not.toBe(originalKey);
  await form(page).getByRole('button',{name:'Create topic',exact:true}).click();
  await expect(page.locator('.post-body').filter({hasText:successor})).toHaveCount(1);
  await expect.poll(()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]').find((i:{submission:string})=>i.submission===k)?.completed,second)).toBe(true);
  const pending=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('rb-draft:pending-submits') || '[]'));
  expect(pending.find((i:{submission:string})=>i.submission===originalKey)).toMatchObject({superseded_by:second});
  expect(pending.find((i:{submission:string})=>i.submission===second)).toMatchObject({completed:true});
  await open(page);
  await expect(body(page)).toHaveValue(a.body); await expect(status(page)).toHaveText('Saved to your account');
  const remaining=await row(sibling); expect([remaining.id,remaining.revision,remaining.body]).toEqual([a.id,a.revision,a.body]);
  await sibling.close();
});

test('a legacy body never confirms a newly chosen wrapper or permits leaving after both current writes fail', async ({page})=>{
  await start(page);
  const response=await page.request.post(endpoint,{form:{_token:await token(page),draft_id:'0',revision:'0',title:'Legacy',
    body:'Legacy row body',metadata:'{}'}});
  expect(response.status()).toBe(200);
  await page.addInitScript(()=>{
    const put=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k:string,v:string) {
      if(this===localStorage && k.startsWith('rb-draft')) throw new DOMException('Quota','QuotaExceededError');
      put.call(this,k,v);
    };
  });
  await page.route('**'+endpoint,route=>route.request().method()==='POST' ? route.fulfill({status:503,json:{}}) : route.continue());
  await open(page); await expect(body(page)).toHaveValue('Legacy row body');
  await openTopicDetails(form(page));
  await form(page).locator('select[name=board_id]').selectOption({label:'General'});
  await openPostingIdentity(form(page));
  await form(page).locator('[name=is_anonymous]').check();
  await expect(form(page).locator('.composer-draft-sync')).toContainText('Account drafts unavailable.');
  await expect(status(page)).toHaveText('Unsaved in this tab');
  expect(await form(page).evaluate(node=>(node as any)._rbDraftController.canLeave())).toBe(false);
  expect(await form(page).locator('[name=draft_source]').inputValue()).toBe('');
  expect((await row(page)).metadata.state).toBeUndefined();
});

for (const visibility of ['hidden','private']) test('fixed recovery checks a '+visibility+' saved destination before disclosing its title or offering resume', async ({page})=>{
  await start(page);
  const id=execFileSync('php',['-r',String.raw`
    require 'vendor/autoload.php'; \App\Core\Env::load('.env'); $c=\App\Core\Config::fromFile('config/config.php');
    if (!preg_match('/^retroboards_(draftfix_[a-z0-9_]+|e2e(?:_[a-z0-9_]+)?)$/D',$c->get('db.database'))) throw new RuntimeException('Private test database required.');
    $boards=new \App\Repository\BoardRepository(new \App\Core\Database($c->get('db')));
    $slug='p3-draft-${visibility}';$row=$boards->findBySlug($slug);
    echo $row['id']??$boards->create(['slug'=>$slug,'name'=>'P3 saved ${visibility}','visibility'=>'${visibility}','category_id'=>$boards->findBySlug('general')['category_id']]);
  `],{cwd:root}).toString().trim();
  const secret='Private unfinished title '+Date.now(), text='Text kept in the saved board';
  await save(page,text,{title:secret,board_id:id,is_anonymous:false});
  await page.evaluate(({s,k,id,secret,text})=>{
    localStorage.setItem(k,text);localStorage.setItem(s,JSON.stringify({version:1,body:text,fields:{board_id:id,title:secret,is_anonymous:false}}));
  },{s:stateKey,k:deviceKey,id,secret,text});
  await open(page,'/compose?board=feedback&origin=board');
  const choice=page.getByRole('region',{name:'Topic draft recovery'});
  await expect(choice).toBeVisible(); await expect(body(page)).toHaveValue('');
  if (visibility==='private') {
    const denied=await page.request.get('/compose?draft_destination='+id); expect(denied.status()).toBe(404);
    expect((await denied.json()).board).toBeNull(); await expect(choice).not.toContainText(secret);
    await expect(choice).not.toContainText(text);
    await expect(choice).not.toContainText('Both copies have the same');
    await expect(choice.locator('time')).toHaveCount(0);
    await expect(choice.getByRole('link',{name:/Resume/})).toHaveCount(0);
    expect(await page.locator('[data-compose]').textContent()).not.toContain(secret);
  } else {
    await expect(choice).toContainText(secret); await expect(choice).toContainText('#P3 saved hidden');
    await expect(choice).toContainText(text);
    await choice.getByRole('link',{name:'Resume device draft'}).click();
    await expect(form(page)).toHaveAttribute('data-compose-fixed-board',id);
    await expect(body(page)).toHaveValue(text); await expect(title(page)).toHaveValue(secret);
  }
});

test('a stale receipt clear for an older token self-heals a newer open-tab draft while deliberate discard stays cleared', async ({page,context}) => {
  await start(page);
  configure(false, false);
  await open(page);
  const olderBody = 'Older submitted draft ' + Date.now();
  await body(page).fill(olderBody);
  await expect(status(page)).toHaveText('Saved on this device');
  const olderToken = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}').device_write, stateKey);
  expect(olderToken).toBeTruthy();

  const newerBody = 'Newer simultaneous tab draft ' + Date.now();
  await body(page).fill(newerBody);
  await expect(status(page)).toHaveText('Saved on this device');
  const newerToken = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}').device_write, stateKey);
  expect(newerToken).toBeTruthy();
  expect(newerToken).not.toBe(olderToken);

  // Simulate another tab holding a stale snapshot of olderToken clearing both
  // storage keys right after this tab saved newerToken.
  const sibling = await context.newPage();
  await sibling.goto('/drafts');
  await sibling.evaluate(({ clearedKey, sKey, dKey, staleToken }) => {
    const seq = 'stale-clear-' + Date.now();
    localStorage.setItem(clearedKey, JSON.stringify([{ token: staleToken, seq, phase: 'start', at: Date.now() }]));
    localStorage.removeItem(sKey);
    localStorage.removeItem(dKey);
    localStorage.setItem(clearedKey, JSON.stringify([{ token: staleToken, seq, phase: 'done', at: Date.now() }]));
  }, { clearedKey: 'rb-draft-cleared:carol:/threads', sKey: stateKey, dKey: deviceKey, staleToken: olderToken });

  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), deviceKey)).toBe(newerBody);
  await expect(status(page)).toHaveText('Saved on this device');
  const healedToken = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}').device_write, stateKey);
  expect(healedToken).toBeTruthy();
  expect(healedToken).not.toBe(newerToken);

  // Deliberately discarding the healed draft from /drafts records its exact token
  // and must NOT be resurrected by the open tab.
  await sibling.reload();
  await sibling.getByRole('button', { name: 'Discard' }).first().click();
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), deviceKey)).toBeNull();
  await expect(status(page)).toHaveText('Unsaved in this tab');
  await sibling.close();
});

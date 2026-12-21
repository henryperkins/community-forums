import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { interceptToolStartup } from './topic-tools-helpers';

const root = path.resolve(__dirname, '../..');
const evidence = path.resolve(root, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/browser/topic-tools');
test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium' });

type Topic = { id: number; url: string };
type Fixture = { board: number; source: Topic; target: Topic };

function fixture<T>(action: string, id?: number): T {
  return JSON.parse(execFileSync('php', ['tests/browser/topic-tools-fixture.php', action, String(id ?? '')], {
    cwd: root, encoding: 'utf8', env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }));
}

async function login(page: Page, name: string) {
  await page.goto('/login');
  await page.locator('input[name=email]').fill(name + '@retro.test');
  await page.locator('input[name=password]').fill('password123');
  await page.locator('.auth-form button[type=submit]').click();
  await page.waitForURL(url => url.pathname !== '/login');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible()) await skip.click();
}

async function openDrawer(page: Page, url: string, native = false) {
  await page.goto(url);
  const tools = page.locator('[data-topic-tools]');
  if (!native) {
    await page.locator('[data-topic-tools-open]').click();
    await expect(tools).toHaveAttribute('aria-modal', 'true');
  } else if (!await tools.isVisible()) {
    await page.locator('[data-topic-tools-fallback]').click();
  }
  await expect(tools).toBeVisible();
  return tools;
}

/** The topic head's Watch control: opens its panel when it is closed. */
async function openThreadWatch(page: Page) {
  const watch = page.locator('.thread-facts-actions [data-thread-watch]');
  if (!await watch.evaluate(element => (element as HTMLDetailsElement).open)) {
    await watch.locator(':scope > summary').click();
  }
  await expect(watch).toHaveAttribute('open', '');
  return watch;
}

async function management(tools: Locator) {
  const section = tools.locator('[data-topic-tools-section="management"]');
  await section.locator(':scope > summary').click();
  return section;
}

async function capture(page: Page, info: TestInfo, name: string) {
  const dir = path.join(evidence, info.project.name);
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + '.png'), scale: 'css', animations: 'disabled' });
}

async function checkWidth(page: Page) {
  const overflows = await page.locator('html, .topic-tools, .topic-tools-body, .thread-restructure-dialog').evaluateAll(nodes =>
    nodes.filter(node => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1)
      .map(node => [node.className, node.scrollWidth, node.clientWidth]));
  expect(overflows).toEqual([]);
}

async function checkAccessibility(page: Page, scope: string) {
  const result = await new AxeBuilder({ page }).include(scope)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.filter(v => ['serious', 'critical'].includes(v.impact ?? ''))
    .map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
}

async function expectValidation(page: Page, button: Locator) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().isNavigationRequest() && r.request().method() === 'POST'),
    button.click(),
  ]);
  expect(response.status()).toBe(422);
  await expect(page.locator('.flash-success')).toHaveCount(0);
}

test('member tools have a static status, and the topic head holds a working star and reachable watch controls', async ({ page }, info) => {
  const { source } = fixture<Fixture>('topics');
  await login(page, 'carol');
  const tools = await openDrawer(page, source.url);
  const status = tools.locator('[data-topic-tools-section="standing"]');
  await expect(status).toContainText('Open');
  await expect(status.locator('summary')).toHaveCount(0);
  await expect(tools.locator('[data-topic-tools-section="management"]')).toHaveCount(0);
  // The reader's own Star and Watch stand in the topic head (thread-view audit
  // U1); the drawer repeats neither.
  await expect(tools.locator('form[action$="/star"]')).toHaveCount(0);
  await expect(tools.locator('[data-topic-tools-section="watch"]')).toHaveCount(0);
  await checkWidth(page);
  await capture(page, info, 'member-tools');
  await checkAccessibility(page, '[data-topic-tools]');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-topic-tools-open]')).toBeFocused();

  const head = page.locator('.thread-facts-actions');
  const star = head.locator('.star-btn');
  const watch = await openThreadWatch(page);
  await expect(watch.getByRole('group', { name: 'Inbox visibility' })).toBeVisible();
  await checkWidth(page);
  await capture(page, info, 'member-watch');
  await checkAccessibility(page, '.thread-facts-actions');
  await page.keyboard.press('Escape');
  await expect(watch.locator(':scope > summary')).toBeFocused();
  await expect(star.locator('.is-outline')).toHaveCount(1);
  await head.getByRole('button', { name: 'Star', exact: true }).click();
  await expect(head.getByRole('button', { name: 'Starred', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(star.locator('.is-outline')).toHaveCount(0);
});

test('a rejected poll on a later page keeps its draft, reading context and first error', async ({ page }, info) => {
  const { source, board } = fixture<Fixture>('topics');
  await page.emulateMedia({ colorScheme: 'dark' });
  await login(page, 'bob');
  const address = source.url + '?page=2&from_board=' + board + '&board_page=3';
  const tools = await openDrawer(page, address);
  const group = await management(tools);
  await expect(group).not.toContainText('Unassigned');
  await group.getByText('Add poll', { exact: true }).click();
  const editor = group.locator('.poll-builder');
  const options = editor.locator('textarea');
  const raw = 'Saturday morning\nSunday afternoon\nSaturday morning';
  await editor.getByLabel('Question').fill('When should the next workshop start?');
  await editor.getByLabel('Mode').selectOption('multiple');
  await editor.getByLabel('Closes').selectOption('3d');
  await options.fill(raw);
  await expectValidation(page, editor.getByRole('button', { name: 'Create poll' }));
  const error = editor.getByRole('alert');
  await expect(error).toBeFocused();
  await expect(error).toBeInViewport();
  await expect(error).toContainText('more than once');
  await expect(options).toHaveValue(raw);
  await expect(options).toHaveAttribute('aria-describedby', 'poll-error-options');
  await expect(editor.getByLabel('Question')).toHaveValue('When should the next workshop start?');
  await expect(editor.getByLabel('Mode')).toHaveValue('multiple');
  await expect(editor.getByLabel('Closes')).toHaveValue('3d');
  await expect(page.locator('[data-thread-watch]')).not.toHaveAttribute('open', '');
  await expect(page.getByText('Workshop suggestion 22', { exact: true }).first()).toBeAttached();
  await expect(page.locator('.post-body').getByText('Workshop suggestion 1', { exact: true })).toHaveCount(0);
  await checkWidth(page);
  await capture(page, info, 'poll-recovery-dark');
  await checkAccessibility(page, '[data-topic-tools]');
  if (info.project.name === 'mobile') {
    // A software keyboard can shrink only the visual viewport, leaving
    // the layout viewport unchanged. Exercise both resize models.
    await page.locator('html').evaluate(el => {
      el.style.setProperty('--keyboard-inset', '330px');
      el.style.setProperty('--visual-viewport-height', '514px');
    });
    const box = await tools.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(515);
    await options.tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(tools).toHaveAttribute('aria-modal', 'true');
    await expect(options).toBeFocused();
    await expect(options).toHaveValue(raw);
    await checkWidth(page);
    await editor.getByRole('button', { name: 'Create poll' }).scrollIntoViewIfNeeded();
    await expect(editor.getByRole('button', { name: 'Create poll' })).toBeInViewport();
    await capture(page, info, 'poll-landscape');
    await page.setViewportSize({ width: 320, height: 480 });
    await options.focus();
    await checkWidth(page);
    await expect(options).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(editor.getByRole('button', { name: 'Create poll' })).toBeFocused();
    await expect(editor.getByRole('button', { name: 'Create poll' })).toBeInViewport();
    await capture(page, info, 'poll-keyboard-320');
  }
  await options.fill('Saturday morning\nSunday afternoon');
  await editor.getByRole('button', { name: 'Create poll' }).click();
  await expect(page).toHaveURL(new URL(address, page.url()).toString());
  await expect(page.locator('.flash')).toContainText('Poll created.');
  await page.goto(source.url);
  await expect(page.locator('.poll-panel')).toHaveCount(1);
});

test('a removed destination focuses the refreshed picker or explains why no boards remain', async ({ page }, info) => {
  const { source } = fixture<Fixture>('topics');
  await login(page, 'toolsmod');
  for (const otherBoards of [false, true]) {
    if (otherBoards) {
      await page.context().clearCookies();
      await login(page, 'admin');
    }
    const destination = fixture<number>('destination');
    const tools = await openDrawer(page, source.url + '?page=2&return=%2Fdiscussions');
    const group = await management(tools);
    const picker = group.getByLabel('Move to board');
    await picker.selectOption(String(destination));
    fixture('remove-destination');
    await expectValidation(page, group.getByRole('button', { name: 'Move topic' }));
    if (otherBoards) {
      await expect(picker).toBeFocused();
      await expect(picker).toHaveAttribute('aria-invalid', 'true');
      await expect(picker).toHaveValue('');
      await expect(group).toContainText('Choose a destination board.');
      await capture(page, info, 'move-refreshed');
    } else {
      await expect(picker).toHaveCount(0);
      const alert = group.getByRole('alert');
      await expect(alert).toBeFocused();
      await expect(alert).toContainText('No other boards are available.');
      await expect(group.getByRole('link', { name: 'Back to topic' })).toHaveAttribute('href', source.url + '?page=2&return=%2Fdiscussions');
      await capture(page, info, 'move-unavailable');
    }
    await checkWidth(page);
  }
});

test('independent moderators can repeat all four switch requests without reversing each other', async ({ page, browser, baseURL }, info) => {
  const { source } = fixture<Fixture>('topics');
  const peer = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  try {
    await Promise.all([login(page, 'admin'), login(peer, 'toolsmod')]);
    const actions = [];
    for (const [name, action] of [['Pinned above the board', 'pin'], ['Locked to replies', 'lock']]) {
      for (const on of [true, false]) {
        const switches = await Promise.all([page, peer].map(async actor => {
          const tools = await openDrawer(actor, source.url);
          const section = await management(tools);
          const control = section.getByRole('switch', { name });
          await expect(control).toHaveAttribute('aria-checked', String(!on));
          return control;
        }));
        if (name.startsWith('Pinned') && on) {
          await capture(page, info, 'moderator-management');
          await checkAccessibility(page, '[data-topic-tools]');
        }
        await Promise.all(switches.map(control => control.click()));
        actions.push({ action: on ? action : 'un' + action });
        expect(fixture('actions', source.id)).toEqual(actions);
        await expect(page.locator('.thread-state-chip.is-' + (action === 'pin' ? 'pinned' : 'locked'))).toHaveCount(on ? 1 : 0);
      }
    }
  } finally {
    await peer.close();
  }
});

test('a new accepted answer blocks a stale split and keeps the other selections', async ({ page, browser, baseURL }, info) => {
  const { source } = fixture<Fixture>('topics');
  const url = source.url + '?page=2';
  await login(page, 'toolsmod');
  const tools = await openDrawer(page, url);
  const group = await management(tools);
  await group.locator('[data-thread-restructure-open]').click();
  const panel = page.locator('.thread-restructure-dialog');
  const boxes = panel.getByRole('checkbox');
  const answer = await boxes.nth(0).inputValue();
  const other = await boxes.nth(1).inputValue();
  const title = 'Materials for the workshop';
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await panel.getByLabel('New topic title').fill(title);
  // The author accepts a reply while the moderator is still selecting posts.
  const author = await browser.newPage({ baseURL });
  try {
    await login(author, 'bob');
    await author.goto(url);
    const form = author.locator('form[action="/posts/' + answer + '/accept"]').first();
    const accepted = await author.request.post('/posts/' + answer + '/accept', {
      form: {
        _token: await form.locator('input[name="_token"]').inputValue(),
        thread_id: await form.locator('input[name="thread_id"]').inputValue(),
      },
      maxRedirects: 0,
    });
    expect(accepted.status()).toBe(303);
  } finally {
    await author.close();
  }
  await expectValidation(page, panel.getByRole('button', { name: 'Split replies out' }));
  await expect(panel.getByRole('alert')).toBeFocused();
  await expect(panel.getByRole('alert')).toContainText('Clear the accepted answer');
  await expect(panel.locator('input[value="' + answer + '"][type="checkbox"]')).toHaveCount(0);
  await expect(panel.locator('input[value="' + other + '"][type="checkbox"]')).toBeChecked();
  await expect(panel.getByLabel('New topic title')).toHaveValue(title);
  await expect(panel.getByRole('button', { name: 'Review merge' })).toHaveCount(0);
  await checkWidth(page);
  await capture(page, info, 'protected-split');
  await checkAccessibility(page, '.thread-restructure-dialog');
  await panel.locator('[data-thread-answer-tools]').click();
  await expect(panel).toBeHidden();
  const clear = group.locator('[data-clear-answer]');
  await expect(clear.locator('summary')).toBeFocused();
  await page.keyboard.press('Enter');
  await clear.getByRole('button', { name: 'Clear the accepted answer' }).click();
  await expect(page).toHaveURL(new URL(url, page.url()).toString());
  await page.locator('[data-topic-tools-open]').click();
  await management(tools);
  await group.locator('[data-thread-restructure-open]').click();
  await panel.locator('input[value="' + answer + '"][type="checkbox"]').check();
  await panel.getByLabel('New topic title').fill(title);
  await panel.getByRole('button', { name: 'Split replies out' }).click();
  await expect(page.locator('.flash')).toContainText('Thread split.');
  await expect(page.locator('.thread-study-title')).toContainText(title);
});

test('merge review names the new audience and traps keyboard focus until dismissed', async ({ page }, info) => {
  const { source, target } = fixture<Fixture>('topics');
  await login(page, 'admin');
  const tools = await openDrawer(page, source.url + '?page=2');
  const group = await management(tools);
  await group.locator('[data-thread-restructure-open]').click();
  const panel = page.locator('.thread-restructure-dialog');
  await panel.getByLabel('Target topic ID').fill(String(target.id));
  await panel.getByRole('button', { name: 'Review merge' }).click();
  await expect(panel.getByRole('heading', { name: 'Review merge' })).toBeFocused();
  await expect(panel).toContainText('Staff Room · Private');
  await expect(panel).toContainText('Some readers may gain or lose access.');
  await expect(panel).toContainText('23 posts');
  await checkWidth(page);
  await capture(page, info, 'merge-review');
  await checkAccessibility(page, '.thread-restructure-dialog');
  await page.keyboard.press('Shift+Tab');
  await expect(panel.getByRole('button', { name: 'Merge topics' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: 'Close split or merge' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('[data-topic-tools-open]')).toBeFocused();
  expect(fixture('actions', source.id)).toEqual([]);
});

test('delayed startup adopts the rejected poll and leaves a focused correction alone', async ({ page }, info) => {
  const { source } = fixture<Fixture>('topics');
  await login(page, 'bob');
  const tools = await openDrawer(page, source.url);
  const group = await management(tools);
  await group.getByText('Add poll', { exact: true }).click();
  const editor = group.locator('.poll-builder');
  await editor.getByLabel('Question').fill('Which workshop?');
  await editor.locator('textarea').fill('One option');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await interceptToolStartup(page, `/t/${source.id}/poll`, async route => {
    requested = true;
    await gate;
    await route.continue().catch(() => {});
  });
  const submitted = expectValidation(page, editor.getByRole('button', { name: 'Create poll' }));
  try {
    await expect.poll(() => requested).toBe(true);
    await expect(page.locator('[data-thread-enhanced]')).toHaveCount(0);
    await expect(editor.getByRole('alert')).toBeInViewport();
    await expect(group).toHaveAttribute('open', '');
    await editor.locator('textarea').fill('One option\nAnother option');
  } finally {
    release();
    await submitted;
  }
  await expect(tools).toHaveAttribute('aria-modal', 'true');
  await expect(editor.locator('textarea')).toBeFocused();
  await expect(editor.locator('textarea')).toHaveValue('One option\nAnother option');
  await capture(page, info, 'delayed-poll');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-topic-tools-open]')).toBeFocused();
});

test('archiving removes shared tools and preserves personal actions and the unread poll', async ({ page }, info) => {
  const { source } = fixture<Fixture>('topics');
  await login(page, 'admin');
  const tools = await openDrawer(page, source.url);
  const group = await management(tools);
  await group.getByText('Add poll', { exact: true }).click();
  const editor = group.locator('.poll-builder');
  await editor.getByLabel('Question').fill('Which month works for you?');
  await editor.locator('textarea').fill('September\nOctober');
  await editor.getByRole('button', { name: 'Create poll' }).click();
  await expect(page.locator('.poll-panel')).toBeVisible();
  fixture('archive');
  try {
    await page.goto(source.url);
    await expect(page.getByText('This board is archived. You can still read this topic.')).toBeVisible();
    await expect(page.locator('.poll-panel')).toContainText('September');
    await expect(page.locator('.poll-panel .poll-results, .poll-panel a, .poll-panel form')).toHaveCount(0);
    await checkWidth(page);
    await capture(page, info, 'archive-poll');
    await page.locator('[data-topic-tools-open]').click();
    await expect(group).toHaveCount(0);
    await expect(tools.locator('[data-topic-tools-section="standing"] > summary')).toHaveCount(0);
    await capture(page, info, 'archive-reader');
    await page.keyboard.press('Escape');
    // The reader's own Star and Inbox switch stay, in the topic head.
    await expect(page.locator('.thread-facts-actions .star-btn')).toBeVisible();
    const watch = await openThreadWatch(page);
    await expect(watch.getByRole('switch', { name: 'Show in Inbox' })).toBeVisible();
    await capture(page, info, 'archive-reader-watch');
    await page.keyboard.press('Escape');
  } finally {
    fixture('unarchive');
  }
  await page.reload();
  await expect(page.locator('.poll-panel form')).toHaveCount(1);
});

test.describe('native forms', () => {
  test.use({ javaScriptEnabled: false });

  test('Watch and Poll recover without scripts and the reader can close the tools', async ({ page }, info) => {
    const { source } = fixture<Fixture>('topics');
    await login(page, 'bob');
    // Watch is the reader's own control in the topic head: a native disclosure
    // whose refused choice comes back open, with the reason and the choice kept.
    await page.goto(source.url + '?page=2');
    const watch = await openThreadWatch(page);
    await expectValidation(page, watch.getByRole('button', { name: 'Every reply', exact: true }));
    await expect(watch).toHaveAttribute('open', '');
    await expect(watch.getByRole('alert')).toBeFocused();
    await expect(watch.getByRole('alert')).toBeInViewport();
    await expect(watch.locator('.thread-watch-channel-form input[name="frequency"]')).toHaveValue('instant');
    await expect(watch.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await capture(page, info, 'native-watch');
    await watch.getByRole('switch', { name: 'In-app notifications' }).check();
    await watch.getByRole('button', { name: 'Save channels' }).click();
    await expect(page.locator('.thread-head > [data-thread-feedback]')).toHaveText('Watching this topic: every reply.');
    await expect((await openThreadWatch(page)).getByRole('button', { name: 'Every reply', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const tools = await openDrawer(page, source.url + '?page=2', true);
    const group = await management(tools);
    await group.getByText('Add poll', { exact: true }).click();
    const editor = group.locator('.poll-builder');
    await editor.getByLabel('Question').fill('What should we learn?');
    await editor.locator('textarea').fill('One\nTwo\nTwo');
    await expectValidation(page, editor.getByRole('button', { name: 'Create poll' }));
    await expect(editor.getByRole('alert')).toBeFocused();
    await expect(editor.getByRole('alert')).toBeInViewport();
    await expect(editor.locator('textarea')).toHaveValue('One\nTwo\nTwo');
    await expect(page.locator('[data-thread-watch]')).not.toHaveAttribute('open', '');
    await checkWidth(page);
    await capture(page, info, 'native-poll');
    if (info.project.name === 'mobile') {
      await tools.getByRole('link', { name: 'Close Topic tools' }).click();
      await expect(tools).toBeHidden();
      await page.locator('[data-topic-tools-fallback]').click();
      await expect(editor).toBeVisible();
    }
  });

  test('a cross-board merge can be reviewed, cancelled and confirmed without scripts', async ({ page }, info) => {
    const { source, target } = fixture<Fixture>('topics');
    await login(page, 'admin');
    await page.goto(source.url + '?page=2');
    const panel = page.locator('[data-thread-restructure]');
    const review = async () => {
      await panel.locator(':scope > summary').click();
      await panel.getByLabel('Target topic ID').fill(String(target.id));
      await panel.getByRole('button', { name: 'Review merge' }).click();
      await expect(panel.getByRole('heading', { name: 'Review merge' })).toBeFocused();
      await expect(panel.locator('[data-thread-restructure-close]')).toBeHidden();
      await expect(panel).toContainText('23 posts');
      await expect(panel).toContainText('Workshop dates and volunteers');
      await expect(panel).toContainText('Staff Room · Private');
      await expect(panel).toContainText('lose access');
      await expect(panel).toContainText('no automatic undo');
      await checkWidth(page);
    };
    await review();
    await capture(page, info, 'native-merge-review');
    await panel.getByRole('link', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(new URL(source.url + '?page=2', page.url()).toString());
    expect(fixture('actions', source.id)).toEqual([]);
    await review();
    await panel.getByRole('button', { name: 'Merge topics' }).click();
    await expect(page).toHaveURL(new URL(target.url, page.url()).toString());
    expect(fixture('actions', source.id)).toEqual([{ action: 'merge_thread' }]);
    await page.goto(source.url);
    await expect(page).toHaveURL(new URL(target.url, page.url()).toString());
  });
});

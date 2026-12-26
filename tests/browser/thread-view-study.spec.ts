import { openBoardTopic, switchEditorMode } from './composer-discussion-helpers';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/browser');

function setWysiwygComposer(enabled: boolean | null): boolean | null {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$settings = new \\App\\Repository\\SettingRepository($db);
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
$previous = array_key_exists('wysiwyg_composer', $features) ? (bool) $features['wysiwyg_composer'] : null;
${enabled === null ? "unset($features['wysiwyg_composer']);" : `$features['wysiwyg_composer'] = ${enabled ? 'true' : 'false'};`}
$settings->set('features', $features);
echo json_encode($previous);
`;
  const previous = execFileSync('php', ['-r', php], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString().trim();
  return JSON.parse(previous) as boolean | null;
}

function purgeEvidenceRepliesWithText(text: string): number {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$body = (string) ($argv[1] ?? '');
$rows = $db->fetchAll(
    'SELECT p.id FROM posts p JOIN users u ON u.id = p.user_id WHERE p.is_op = 0 AND p.body = ? AND u.email = ?',
    [$body, 'alice@retro.test'],
);
$db->transaction(function () use ($db, $rows): void {
    foreach ($rows as $row) {
        $id = (int) $row['id'];
        $db->run('DELETE FROM notifications WHERE post_id = ?', [$id]);
        $db->run('DELETE FROM email_deliveries WHERE idempotency_key LIKE ?', [(string) $id . ':%']);
        $db->run("DELETE FROM submission_idempotency WHERE result_type = 'post' AND result_id = ?", [$id]);
        $db->run("DELETE FROM content_references WHERE source_type = 'post' AND source_id = ?", [$id]);
        $db->run("DELETE FROM link_previews WHERE source_type = 'post' AND source_id = ?", [$id]);
        $db->run('DELETE FROM attachments WHERE post_id = ?', [$id]);
        $db->run('UPDATE posts SET parent_post_id = NULL WHERE parent_post_id = ?', [$id]);
        $db->run('UPDATE threads SET accepted_answer_post_id = NULL WHERE accepted_answer_post_id = ?', [$id]);
        $db->run('UPDATE thread_user SET last_read_post_id = NULL WHERE last_read_post_id = ?', [$id]);
        $db->run('DELETE FROM posts WHERE id = ?', [$id]);
    }
});
echo (string) count($rows);
`;
  const value = execFileSync('php', ['-r', php, text], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString().trim();
  const count = Number(value);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Unexpected evidence-reply purge result: ${JSON.stringify(value)}`);
  }
  return count;
}

/**
 * Close this member's unhandled reports the way a moderator's dismissal does.
 * A post reads "Reported" and offers no form while its report is open, and the
 * desktop and mobile projects report the same seeded post from one database.
 */
function dismissOpenReportsBy(email: string): void {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$db->run(
    "UPDATE reports r JOIN users u ON u.id = r.reporter_id
     SET r.status = 'dismissed', r.resolved_at = UTC_TIMESTAMP()
     WHERE u.email = ? AND r.status IN ('open','triaged')",
    [(string) ($argv[1] ?? '')],
);
`;
  execFileSync('php', ['-r', php, email], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  });
}

type ShotName =
  | '80-thread-study'
  | '81-thread-tools'
  | '89-thread-standing-chips'
  | '90-thread-star-pill'
  | '91-thread-reaction-chip';

async function shot(page: Page, info: TestInfo, name: ShotName): Promise<void> {
  await expect(page.locator('.error-card')).toHaveCount(0);
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, info.project.name, `${name}.png`),
    fullPage: true,
    animations: 'disabled',
  });
}

async function login(page: Page, email = 'alice@retro.test'): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/\/inbox(?:\?|$)/);
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await page.locator('body[data-tour="1"]').count()) {
    await expect(skip).toBeVisible();
    await skip.click();
  }
  await expect(page.locator('.tour-popover')).toHaveCount(0);
}

async function openSeedTopic(page: Page): Promise<void> {
  await page.goto('/c/general');
  await page.getByRole('link', { name: 'Share your favourite keyboard shortcuts' }).click();
  await expect(page.locator('[data-thread-study]')).toBeVisible();
}

async function openLongFeedbackTopic(page: Page, label: string): Promise<void> {
  await page.goto('/c/general');
  const draft = await openBoardTopic(page);
  const response = await page.request.post('/threads', {
    maxRedirects: 0,
    form: {
      _token: await draft.locator('[name="_token"]').inputValue(),
      board_id: await draft.locator('[name="board_id"]').inputValue(),
      idempotency_key: await draft.locator('[name="idempotency_key"]').inputValue(),
      title: `Long post feedback ${label} ${Date.now()}`,
      body: 'This paragraph makes the post taller than the reading viewport so the confirmation needs to be visible near the byline.\n\n'.repeat(24),
    },
  });
  expect(response.status()).toBe(303);
  await page.goto(response.headers().location);
}

/**
 * Quote a post the way the viewer's pointer type actually presents the control.
 * A fine pointer gets the quick tools beside the time; a coarse pointer finds
 * them in the post's menu (there is no hover to reveal them, and four in-flow
 * 44px targets cost a whole band under every post), so quote lives there.
 * Same user-facing outcome either way.
 */
async function quotePost(post: Locator): Promise<void> {
  await post.hover();
  const inToolbar = post.locator('.post-toolbar-quick > [data-quote-post]');
  if (await inToolbar.isVisible()) {
    await inToolbar.click();
    return;
  }
  await post.locator('[data-post-menu] > summary').click();
  // On your own post Quote is a row of the menu at every width (Edit took its
  // place beside the time, U2); elsewhere it is the menu's touch copy.
  await post.locator('[data-post-menu] [data-quote-post]').click();
}

async function openManagement(page: Page): Promise<void> {
  const management = page.locator('[data-topic-tools-section="management"]');
  if (!(await management.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await management.locator(':scope > summary').click();
  }
}

async function tabTo(page: Page, target: Locator, limit = 160): Promise<number> {
  await expect(target).toHaveCount(1);
  for (let presses = 0; presses <= limit; presses += 1) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      return presses;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab order did not reach ${await target.evaluate((element) => element.outerHTML.slice(0, 160))}`);
}

async function activeReaction(post: Locator, emoji: string): Promise<Locator | null> {
  const active = post.locator(`.reactions button.reaction-on[value="${emoji}"]`);
  return (await active.count()) ? active : null;
}

async function setReactionState(post: Locator, emoji: string, enabled: boolean): Promise<void> {
  const active = await activeReaction(post, emoji);
  const isEnabled = active !== null;
  if (isEnabled === enabled) return;
  if (isEnabled && active) {
    await active.click();
    return;
  }

  await post.hover();
  const picker = post.locator('[data-post-toolbar] .reaction-add');
  if (!(await picker.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await picker.locator(':scope > summary').click();
  }
  await picker.locator(`button.reaction[value="${emoji}"]`).click();
}

async function deleteOwnedRepliesWithText(page: Page, text: string): Promise<void> {
  for (let attempts = 0; attempts < 20; attempts += 1) {
    const matches = page.locator('article[data-post]').filter({
      has: page.locator('.post-body').filter({ hasText: text }),
    });
    if (await matches.count() === 0) {
      purgeEvidenceRepliesWithText(text);
      return;
    }

    const post = matches.first();
    const menu = post.locator('[data-post-menu]');
    if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await menu.locator(':scope > summary').click();
    }
    // Delete asks first (D1): open the confirmation, then confirm.
    await menu.locator('[data-post-delete] > summary').click();
    await menu.getByRole('button', { name: 'Delete reply' }).click();
    await expect(page.locator('[data-thread-study]')).toBeVisible();
  }
  throw new Error(`Could not clean every browser-evidence reply matching ${JSON.stringify(text)}`);
}

test('desktop Topic tools accords, traps focus, and restores each opener', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop drawer contract');
  await login(page);
  await openSeedTopic(page);

  const trigger = page.getByRole('button', { name: /^Topic tools/ });
  const tools = page.locator('[data-topic-tools]');
  const closeTools = page.getByRole('button', { name: 'Close Topic tools' });

  await trigger.click();
  await expect(tools).toBeVisible();
  await expect(tools).toHaveAttribute('aria-modal', 'true');
  await expect(closeTools).toBeFocused();
  const management = tools.locator('[data-topic-tools-section="management"]');
  await expect(management).not.toHaveAttribute('open', '');
  expect(await management.locator('details > summary').count()).toBeGreaterThan(0);
  await page.keyboard.press('Shift+Tab');
  // Closed outer sections must exclude their nested disclosure summaries.
  await expect(management.locator(':scope > summary')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeTools).toBeFocused();

  await tools.locator('[data-topic-tools-section="standing"] > summary').click();
  await expect(tools.locator('[data-topic-tools-section="standing"]')).toHaveAttribute('open', '');
  await expect(management).not.toHaveAttribute('open', '');
  await closeTools.click();
  await expect(tools).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.evaluate((element) => element.setAttribute('data-topic-tools-open', 'standing'));
  await trigger.click();
  await expect(tools.locator('[data-topic-tools-section="standing"]')).toHaveAttribute('open', '');
  await expect(management).not.toHaveAttribute('open', '');
  await page.locator('[data-topic-tools-scrim]').click({ position: { x: 5, y: 5 } });
  await expect(tools).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(tools).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('split or merge closes by every dismissal path and restores focus', async ({ page }, info) => {
  await login(page);
  await openSeedTopic(page);

  const topicTrigger = page.getByRole('button', { name: /^Topic tools/ });
  const dialog = page.locator('.thread-restructure-dialog');
  const closeRestructure = dialog.getByRole('button', { name: 'Close split or merge' });

  const openRestructure = async () => {
    await topicTrigger.click();
    await openManagement(page);
    await page.locator('[data-topic-tools-section="management"]').getByRole('button', { name: 'Split or merge' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(closeRestructure).toBeFocused();
  };

  await openRestructure();
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(closeRestructure).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(topicTrigger).toBeFocused();

  await openRestructure();
  await closeRestructure.click();
  await expect(dialog).toBeHidden();
  await expect(topicTrigger).toBeFocused();

  if (info.project.name === 'desktop') {
    await openRestructure();
    await page.locator('[data-thread-restructure-scrim]').click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeHidden();
    await expect(topicTrigger).toBeFocused();
  }
});

test('post menus are exclusive, dismiss outside, and open real disclosures safely', async ({ page }, info) => {
  dismissOpenReportsBy('alice@retro.test');
  await login(page);
  await openSeedTopic(page);

  const posts = page.locator('article[data-post]');
  const firstMenu = posts.nth(0).locator('[data-post-menu]');
  const secondMenu = posts.nth(1).locator('[data-post-menu]');
  expect(await posts.count()).toBeGreaterThanOrEqual(2);

  await posts.nth(0).hover();
  await firstMenu.locator(':scope > summary').click();
  await expect(firstMenu).toHaveAttribute('open', '');
  if (info.project.name === 'mobile') {
    await secondMenu.locator(':scope > summary').press('Enter');
  } else {
    await posts.nth(1).hover();
    await secondMenu.locator(':scope > summary').click();
  }
  await expect(firstMenu).not.toHaveAttribute('open', '');
  await expect(secondMenu).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(secondMenu).not.toHaveAttribute('open', '');
  await expect(secondMenu.locator(':scope > summary')).toBeFocused();
  await secondMenu.locator(':scope > summary').click();
  await page.locator('.thread-study-title').click();
  await expect(secondMenu).not.toHaveAttribute('open', '');

  // Your own post's Edit stands in the pill where a mouse reaches it, and is a
  // row of the folded menu on touch (thread-view audit U2). Closing the form
  // gives focus back to whichever opened it.
  const touch = info.project.name === 'mobile';
  const editOpener = touch
    ? firstMenu.getByRole('button', { name: 'Edit', exact: true })
    : posts.nth(0).locator('.post-toolbar-quick > button[data-post-disclosure-open^="post-edit-"]');
  await posts.nth(0).hover();
  if (touch) await firstMenu.locator(':scope > summary').click();
  await editOpener.click();
  const editDisclosure = posts.nth(0).locator('.post-native-disclosure.post-edit');
  await expect(firstMenu).not.toHaveAttribute('open', '');
  await expect(editDisclosure).toHaveAttribute('open', '');
  expect(await editDisclosure.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(editDisclosure).not.toHaveAttribute('open', '');
  await expect(touch ? firstMenu.locator(':scope > summary') : editOpener).toBeFocused();

  await posts.nth(1).hover();
  await secondMenu.locator(':scope > summary').click();
  await secondMenu.getByRole('button', { name: 'Report' }).click();
  const reportDisclosure = posts.nth(1).locator('.post-native-disclosure[id^="post-report-"]');
  await expect(reportDisclosure).toHaveAttribute('open', '');
  const reportReason = reportDisclosure.getByRole('combobox', { name: 'Report reason' });
  await expect(reportReason).toBeFocused();
  await expect(reportReason).toBeInViewport();
  // The form says whose post it is about, quotes it, and says who receives the report.
  const reportedAuthor = await posts.nth(1).getAttribute('data-quote-author');
  await expect(posts.nth(1).getByRole('form', { name: `Report ${reportedAuthor}’s reply` })).toBeVisible();
  await expect(reportDisclosure.locator('.post-report-excerpt')).not.toBeEmpty();
  await expect(reportDisclosure.getByRole('button', { name: 'Submit report', exact: true }))
    .toHaveAccessibleDescription('Your report goes to the people who moderate this board. It is never shown on the topic.');
  const reportClose = reportDisclosure.getByRole('button', { name: 'Close report form' });
  if (info.project.name === 'mobile') {
    const closeBox = await reportClose.boundingBox();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
  }
  await reportClose.click();
  await expect(reportDisclosure).not.toHaveAttribute('open', '');
  await expect(secondMenu.locator(':scope > summary')).toBeFocused();

  await secondMenu.locator(':scope > summary').click();
  await secondMenu.getByRole('button', { name: 'Report', exact: true }).click();
  await reportReason.selectOption('other');
  await reportDisclosure.getByRole('button', { name: 'Submit report', exact: true }).click();
  const reportStatus = posts.nth(1).locator('[data-thread-feedback]');
  await expect(reportStatus).toHaveText('Thanks — our moderators will review this.');
  await expect(reportStatus).toBeFocused();
  await expect(reportStatus).toBeInViewport();

  // While that report waits on a moderator the menu says so where Report stood,
  // and the post offers no second form.
  await posts.nth(1).hover();
  await secondMenu.locator(':scope > summary').click();
  await expect(secondMenu.locator('.post-menu-reported')).toBeVisible();
  await expect(secondMenu.locator('.post-menu-reported')).toHaveText('Reported');
  await expect(secondMenu.getByRole('button', { name: 'Report', exact: true })).toHaveCount(0);
  await expect(reportDisclosure).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(secondMenu).not.toHaveAttribute('open', '');

  await page.context().clearCookies();
  await login(page, 'admin@retro.test');
  await openSeedTopic(page);
  const adminPost = page.locator('article[data-post]').first();
  const adminMenu = adminPost.locator('[data-post-menu]');
  await adminPost.hover();
  await adminMenu.locator(':scope > summary').click();
  await adminMenu.getByRole('button', { name: 'Remove topic', exact: true }).click();
  const removeDisclosure = adminPost.locator('.post-native-disclosure[id^="post-remove-"]');
  await expect(removeDisclosure).toHaveAttribute('open', '');
  await removeDisclosure.getByRole('button', { name: 'Close remove form' }).click();
  await expect(removeDisclosure).not.toHaveAttribute('open', '');
  await expect(adminMenu.locator(':scope > summary')).toBeFocused();
});

test('copy link keeps anchor navigation when Clipboard is absent or rejects', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'fallback contract only needs one browser project');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  await login(page);
  await openSeedTopic(page);

  const post = page.locator('article[data-post]').nth(1);
  await post.hover();
  await post.locator('[data-post-menu] > summary').click();
  const copy = post.getByRole('link', { name: 'Open post link' });
  const href = await copy.getAttribute('href');
  expect(href).toMatch(/#p\d+$/);
  await copy.click();
  await expect(page).toHaveURL(new RegExp(`${href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('clipboard denied for fallback evidence')) },
    });
  });
  const firstPost = page.locator('article[data-post].post-op');
  await firstPost.hover();
  await firstPost.locator('[data-post-menu] > summary').click();
  const rejectedCopy = firstPost.locator('[data-copy-post]');
  const rejectedHref = await rejectedCopy.getAttribute('href');
  expect(rejectedHref).toMatch(/#p\d+$/);
  await rejectedCopy.click();
  await expect(page).toHaveURL(new RegExp(`${rejectedHref!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
});

test('copying a long post shows success in view and restores focus to its menu button', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  });
  await login(page);
  await openLongFeedbackTopic(page, `copy ${info.project.name}`);
  const post = page.locator('article[data-post].post-op');
  expect((await post.locator('.post-body').boundingBox())!.height).toBeGreaterThan(page.viewportSize()!.height);
  const menu = post.locator('[data-post-menu]');
  const trigger = menu.locator(':scope > summary');
  await trigger.press('Enter');
  await menu.getByRole('link', { name: 'Copy link' }).press('Enter');
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(trigger).toBeFocused();
  const confirmation = post.locator('[data-post-copy-status]');
  await expect(confirmation).toHaveText('Link copied.');
  await expect(confirmation).toBeInViewport();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, info.project.name, 'post-copy-confirmation.jpg') });
});

test('native reporting on a long phone post lands on the visible confirmation', async ({ page, browser, baseURL }, info) => {
  test.skip(info.project.name !== 'mobile', 'the long-post native confirmation is exercised on the phone viewport');
  await login(page, 'bob@retro.test');
  await openLongFeedbackTopic(page, 'native report');
  const context = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, javaScriptEnabled: false,
  });
  try {
    const nativePage = await context.newPage();
    await login(nativePage);
    await nativePage.goto(page.url());
    const post = nativePage.locator('article[data-post].post-op');
    expect((await post.locator('.post-body').boundingBox())!.height).toBeGreaterThan(nativePage.viewportSize()!.height);
    await post.locator('details.post-native-disclosure[id^="post-report-"] > summary').click();
    await post.getByRole('combobox', { name: 'Report reason' }).selectOption('other');
    await post.getByRole('button', { name: 'Submit report' }).click();
    const confirmation = post.getByRole('status').filter({ hasText: 'Thanks — our moderators will review this.' });
    await expect(confirmation).toBeInViewport();
    await expect(confirmation).toBeFocused();
    await nativePage.screenshot({ path: path.join(EVIDENCE_DIR, info.project.name, 'post-native-report-confirmation.jpg') });
  } finally {
    await context.close();
  }
});

test('activating a watch with both channels off opens the channel editor', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the channel recovery flow is exercised on the phone viewport');
  await login(page);
  await openLongFeedbackTopic(page, 'watch channels');
  // Watch is the reader's own control in the topic head (thread-view audit U1).
  // A saved choice returns with its panel closed; a refused one comes back open.
  const watch = page.locator('.thread-facts-actions [data-thread-watch]');
  const openWatch = async (): Promise<void> => {
    if (!(await watch.evaluate((element) => (element as HTMLDetailsElement).open))) await watch.locator(':scope > summary').click();
    await expect(watch).toHaveAttribute('open', '');
  };
  const inApp = watch.getByRole('switch', { name: 'In-app notifications' });
  const email = watch.getByRole('switch', { name: 'Email notifications' });
  const save = watch.getByRole('button', { name: 'Save channels' });

  await openWatch();
  await watch.getByText('Edit delivery channels', { exact: true }).click();
  await inApp.uncheck();
  await email.uncheck();
  await save.click();
  await openWatch();
  await expect(watch.getByText('In-app off · Email off')).toBeVisible();

  await watch.getByRole('button', { name: 'Every reply', exact: true }).click();
  const error = watch.getByRole('alert');
  await expect(error).toHaveText('Choose at least one delivery channel to turn on this watch.');
  await expect(error).toBeFocused();
  await expect(watch).toHaveAttribute('open', '');
  await expect(watch.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // The refused choice travels with the channel form, so turning a channel on finishes it.
  await expect(watch.locator('.thread-watch-channel-form input[name="frequency"]')).toHaveValue('instant');
  await expect(inApp).not.toBeChecked();
  await expect(email).not.toBeChecked();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, info.project.name, 'watch-choose-delivery-channel.jpg') });

  await inApp.check();
  await save.click();
  await openWatch();
  await expect(watch.getByRole('button', { name: 'Every reply', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(watch.getByText('In-app on · Email off')).toBeVisible();
});

test('quote controls stay hidden when the rendered topic has no reply composer target', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'negative enhancement contract only needs one browser project');
  await login(page);
  await page.route('**/t/*', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(' id="reply" ', ' ');
    await route.fulfill({ response, body });
  });
  await openSeedTopic(page);

  await expect(page.locator('#reply textarea[name="body"]')).toHaveCount(0);
  const quoteButtons = page.locator('[data-thread-study] [data-quote-post]');
  expect(await quoteButtons.count()).toBeGreaterThan(0);
  await expect(quoteButtons.first()).toBeHidden();
});

test('quote inserts through the active WYSIWYG adapter and survives submit synchronization', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project proves the default WYSIWYG adapter contract');
  const previous = setWysiwygComposer(true);
  try {
    await login(page);
    await openSeedTopic(page);

    const form = page.locator('#reply');
    const editor = form.locator('.wysiwyg-composer .ProseMirror');
    await expect(editor).toBeVisible();
    await editor.fill('My response');

    const post = page.locator('article[data-post]').nth(1);
    await post.hover();
    await post.getByRole('button', { name: 'Quote in your reply' }).click();

    await expect.poll(async () => form.evaluate((element) => {
      const adapter = (element as HTMLFormElement & { _rbComposerAdapter?: { getMarkdown?: () => string } })._rbComposerAdapter;
      return adapter?.getMarkdown?.() ?? '';
    })).toMatch(/^My response\n+> \[Quoted from [^\n]+\]\(\/posts\/\d+\)/);
    await expect(editor.getByRole('link', { name: /^Quoted from / })).toHaveAttribute('href', /\/posts\/\d+$/);

    const adapterMarkdown = await form.evaluate((element) => {
      const adapter = (element as HTMLFormElement & { _rbComposerAdapter?: { getMarkdown?: () => string } })._rbComposerAdapter;
      return adapter?.getMarkdown?.() ?? '';
    });

    const submittedMarkdown = await form.evaluate((element) => {
      const composer = element as HTMLFormElement;
      composer.addEventListener('submit', (event) => event.preventDefault(), { once: true });
      composer.requestSubmit();
      return (composer.querySelector('textarea[name="body"]') as HTMLTextAreaElement).value;
    });
    expect(submittedMarkdown).toBe(adapterMarkdown);
  } finally {
    setWysiwygComposer(previous);
  }
});

test('quote inserts exactly once through the source adapter', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project proves the source adapter contract');
  const previous = setWysiwygComposer(true);
  try {
    await login(page);
    await openSeedTopic(page);

    const form = page.locator('#reply');
    // Source is exposed after the reader enters the compact reply dock.
    await form.locator('.wysiwyg-composer .ProseMirror').click();
    await expect(form).toHaveClass(/is-expanded/);
    await switchEditorMode(form);
    const reply = form.locator('textarea[name="body"]');
    await expect(reply).toBeVisible();
    await reply.fill('');

    await expect.poll(() => form.evaluate((element) => {
      const adapter = (element as HTMLFormElement & { _rbComposerAdapter?: { isSourceMode?: () => boolean } })._rbComposerAdapter;
      return adapter?.isSourceMode?.();
    })).toBe(true);
    const post = page.locator('article[data-post]').nth(1);
    await post.hover();
    const quote = post.locator('.post-toolbar-quick > [data-quote-post]');
    await quote.scrollIntoViewIfNeeded();
    const box = await quote.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    // A held press must not shrink the empty dock and move Quote before release.
    await page.evaluate(() => new Promise((resolve) => window.setTimeout(resolve, 0)));
    await expect(form).toHaveClass(/is-expanded/);
    await page.mouse.up();
    const sourceQuote = /^> \[Quoted from [^\n]+\]\(\/posts\/\d+\)\n>\n> [^\n]+\n\n$/;
    await expect(reply).toHaveValue(sourceQuote);
    const quotedValue = await reply.inputValue();
    expect(quotedValue.match(/\[Quoted from /g) ?? []).toHaveLength(1);
    await expect(reply).toBeFocused();
  } finally {
    setWysiwygComposer(previous);
  }
});

test('Study layout matches desktop and mobile geometry', async ({ page }, info) => {
  if (info.project.name === 'desktop') {
    await page.setViewportSize({ width: 1280, height: 1200 });
  }
  await login(page);
  await openSeedTopic(page);

  const thread = page.locator('[data-thread-study]');
  // The topic is one column, a post's picture and the text beside it, declared
  // once (ADRs 0030 #2 and 0078). The reply box in the dock is as wide.
  const measure = info.project.name === 'desktop' ? '780px' : '358px';
  await expect(thread.locator('.thread-scroll')).toHaveCSS('width', measure);
  await expect(thread.locator('.reply-composer .composer-box')).toHaveCSS('width', measure);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // Thread-view audit D6: the line of facts wraps at every width, so the byline
  // is never cut short.
  await expect(thread.locator('.thread-facts')).toHaveCSS('flex-wrap', 'wrap');
  await expect(thread.locator('#reply textarea.composer-input')).toHaveAttribute('data-rb-enhanced', '1');
  await expect(thread.locator('#reply .composer-toolbar')).toHaveCount(1);
  await expect(thread.locator('#reply [data-composer-tool="image"]')).toHaveText('Attach images');
  await shot(page, info, '80-thread-study');

  if (info.project.name === 'desktop') {
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  await page.getByRole('button', { name: /^Topic tools/ }).click();
  const tools = page.locator('[data-topic-tools]');
  await tools.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const toolsBox = await tools.boundingBox();
  expect(toolsBox).not.toBeNull();
  const closeStyles = await page.getByRole('button', { name: 'Close Topic tools' }).evaluate((element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return { width: box.width, height: box.height, borderWidth: style.borderTopWidth, borderRadius: style.borderRadius, background: style.backgroundColor };
  });
  // The Topic tools mark is the conventional settings icon in the control's
  // own ink, not a decorative gold star (ADR 0057).
  const markColors = await page.locator('.topic-tools-open .icon-settings, .topic-tools-head .icon-settings').evaluateAll((icons) =>
    icons.map((icon) => [getComputedStyle(icon).color, getComputedStyle(icon.parentElement!).color]));
  expect(markColors.length).toBeGreaterThan(0);
  expect(markColors.every(([icon, parent]) => icon === parent)).toBe(true);
  if (info.project.name === 'desktop') {
    expect(toolsBox!.width).toBeLessThanOrEqual(392);
    expect(closeStyles.width).toBeGreaterThanOrEqual(44);
    expect(closeStyles.height).toBeGreaterThanOrEqual(44);
    expect(closeStyles.borderWidth).toBe('0px');
    expect(closeStyles.borderRadius).toBe('999px');
    expect(closeStyles.background).toBe('rgba(0, 0, 0, 0)');
    const layoutViewportRight = await page.evaluate(() => document.body.getBoundingClientRect().right);
    expect(
      Math.abs((toolsBox!.x + toolsBox!.width) - layoutViewportRight),
    ).toBeLessThanOrEqual(2);
  } else {
    expect(toolsBox!.width).toBeCloseTo(390, 0);
    expect(toolsBox!.height).toBeLessThanOrEqual(844 * 0.86 + 1);
    const actionBoxes = await page.locator('[data-post-toolbar] button:visible, [data-post-toolbar] summary:visible').evaluateAll((items) => items.map((item) => {
      const itemBox = item.getBoundingClientRect();
      return { width: itemBox.width, height: itemBox.height };
    }));
    expect(actionBoxes.length).toBeGreaterThan(0);
    expect(actionBoxes.every((item) => item.width >= 44 && item.height >= 44)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, info, '81-thread-tools');

  await openManagement(page);
  await page.locator('[data-topic-tools-section="management"]').getByRole('button', { name: 'Split or merge' }).click();
  const dialog = page.locator('.thread-restructure-dialog');
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  const restructureChrome = await dialog.evaluate((element) => {
    const header = element.querySelector(':scope > header');
    const close = element.querySelector('[data-thread-restructure-close]');
    const style = getComputedStyle(close!);
    const box = close!.getBoundingClientRect();
    return {
      headerDisplay: getComputedStyle(header!).display,
      width: box.width,
      height: box.height,
      borderWidth: style.borderTopWidth,
      borderRadius: style.borderRadius,
      background: style.backgroundColor,
    };
  });
  expect(restructureChrome.headerDisplay).toBe('flex');
  expect(restructureChrome.borderWidth).toBe('0px');
  expect(restructureChrome.borderRadius).toBe('999px');
  expect(restructureChrome.background).toBe('rgba(0, 0, 0, 0)');
  if (info.project.name === 'desktop') {
    expect(dialogBox!.width).toBeLessThanOrEqual(600);
    expect(restructureChrome.width).toBeGreaterThanOrEqual(44);
    expect(restructureChrome.height).toBeGreaterThanOrEqual(44);
  } else {
    expect(dialogBox!.x).toBeLessThanOrEqual(1);
    expect(dialogBox!.y).toBeLessThanOrEqual(1);
    expect(dialogBox!.width).toBeCloseTo(390, 0);
    expect(dialogBox!.height).toBeCloseTo(844, 0);
    expect(restructureChrome.width).toBe(44);
    expect(restructureChrome.height).toBe(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('coarse pointers keep post actions in the byline across the mobile shell breakpoint', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile');
  await page.setViewportSize({ width: 820, height: 1000 });
  await login(page);

  for (const width of [390, 820, 860, 861, 900]) {
    await test.step(`${width}px touch viewport`, async () => {
      await page.setViewportSize({ width, height: 1000 });
      await openSeedTopic(page);

      expect(await page.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(true);
      const post = page.locator('article[data-post]').first();
      const toolbar = post.locator('[data-post-toolbar]');
      await expect(toolbar).toBeVisible();
      await expect(toolbar).toHaveCSS('opacity', '1');
      const targetBoxes = await toolbar.locator('button:visible, summary:visible').evaluateAll((items) => items.map((item) => {
        const box = item.getBoundingClientRect();
        return { width: box.width, height: box.height };
      }));
      expect(targetBoxes).toHaveLength(1);
      expect(targetBoxes.every((item) => item.width >= 44 && item.height >= 44)).toBe(true);

      // ADR 0050 shares the compact avatar/byline grid row with the menu.
      // Assert the space and overlap contract for both layouts.
      const overlap = await post.evaluate((element) => {
        const bar = element.querySelector('[data-post-toolbar] [data-post-menu] > summary')!.getBoundingClientRect();
        // The byline holds what is drawn; its 44px target may reach past a one-line byline (ADR 0077).
        const mark = element.querySelector('[data-post-toolbar] [data-post-menu] > summary .icon')!.getBoundingClientRect();
        const body = element.querySelector('.post-body')!.getBoundingClientRect();
        const head = element.querySelector('.post-byline')!.getBoundingClientRect();
        const avatar = element.querySelector('.post-avatar > :first-child')?.getBoundingClientRect();
        return {
          body: bar.bottom > body.top && bar.top < body.bottom && bar.right > body.left && bar.left < body.right,
          withinByline: mark.top >= Math.min(head.top, avatar?.top ?? head.top) - 1
            && mark.bottom <= Math.max(head.bottom, avatar?.bottom ?? head.bottom) + 1,
        };
      });
      expect(overlap.body).toBe(false);
      expect(overlap.withinByline).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

      // The only touch target must actually open the actions it replaced.
      const trigger = toolbar.locator('[data-post-menu] > summary');
      await expect(trigger).toBeInViewport();
      const box = (await trigger.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect(post.locator('[data-post-menu] [data-quote-post]')).toBeInViewport();
      await expect(post.locator('[data-copy-post]')).toBeInViewport();
      // The reactions lead the menu with no second disclosure to open (U2).
      const reactions = post.locator('.post-menu-react');
      await expect(reactions).toBeVisible();
      await expect(reactions.locator('.reaction').first()).toBeVisible();
    });
  }
});

/**
 * The overflow menu is a column of rows, not a bag of default-chrome buttons.
 *
 * Regression guard: `.post-menu-pop` shipped with the popover box styled and no
 * rule at all for what sits inside it. The reference carries each row on the
 * element (ThreadView.dc.html:436), so the port had nothing to copy and the
 * items fell back to user-agent chrome — the <a> ran `inline` and the <button>
 * `inline-block`, putting "Copy link" and "Edit" on one line, while the <form>
 * wrapping every POST action broke the next row onto its own, all of it in 2px
 * outset borders and 13px Arial.
 */
test('post menu rows stack full-width with no user-agent chrome', async ({ page }) => {
  await login(page);
  await openSeedTopic(page);

  const post = page.locator('[data-post]:has([data-post-menu] > summary)').first();
  const menuTrigger = post.locator('[data-post-menu] > summary');
  // Fine-pointer post actions are deliberately revealed by hovering the post.
  // Establish that interaction state before asking Playwright to click the
  // otherwise pointer-events:none trigger.
  await post.hover();
  await expect(menuTrigger).toHaveCSS('pointer-events', 'auto');
  await menuTrigger.click();
  const pop = post.locator('.post-menu-pop');
  await expect(pop).toBeVisible();

  const menu = await pop.evaluate((element) => {
    const popStyle = getComputedStyle(element);
    // clientWidth, not the border box: a row's `width: 100%` resolves against
    // the padding box, and the popover carries a 1px border on each side.
    const inner = element.clientWidth
      - parseFloat(popStyle.paddingLeft)
      - parseFloat(popStyle.paddingRight);
    // The touch duplicates are display:none on a mouse; a child of a hidden
    // parent still reports its own cascaded `display`, so filter on real boxes.
    const rows = [...element.querySelectorAll<HTMLElement>(
      ':scope > a, :scope > button, :scope > form > button,'
      + ' :scope > .post-menu-touch > button, :scope > .post-menu-touch > form > button',
    )].filter((row) => row.getClientRects().length > 0);
    return {
      inner,
      direction: popStyle.flexDirection,
      interfaceFont: getComputedStyle(document.body).fontFamily,
      bodySize: getComputedStyle(document.documentElement).fontSize,
      rows: rows.map((row) => {
        const style = getComputedStyle(row);
        return {
          label: (row.textContent ?? '').trim(),
          top: Math.round(row.getBoundingClientRect().top),
          width: Math.round(row.getBoundingClientRect().width),
          height: row.getBoundingClientRect().height,
          borderTop: parseFloat(style.borderTopWidth),
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
        };
      }),
    };
  });

  expect(menu.direction).toBe('column');
  expect(menu.rows.length).toBeGreaterThan(1);
  // One row per line: no two share a top edge.
  expect(new Set(menu.rows.map((row) => row.top)).size).toBe(menu.rows.length);
  // On a computer a menu's choices are as large as the words that open one, 15px of 16 (ADR 0078).
  const menuSize = `${parseFloat(menu.bodySize) * (page.viewportSize()!.width > 860 ? 0.9375 : 1)}px`;
  for (const row of menu.rows) {
    expect(row.width, `${row.label} fills the menu`).toBe(Math.round(menu.inner));
    // The rule above Report or Delete is an <hr> of its own, not a row's border.
    expect(row.borderTop, `${row.label} carries no user-agent button border`).toBeLessThanOrEqual(1);
    expect(row.fontFamily, `${row.label} uses the label face`).toBe(menu.interfaceFont);
    expect(row.fontSize, `${row.label} uses the menus' text size`).toBe(menuSize);
  }

  // On a coarse pointer this menu is not a convenience — it is where the four
  // toolbar targets went when hover stopped existing, so its rows owe the same
  // 44px the toolbar buttons pay. The shared row above is sized for a mouse.
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches
    || matchMedia('(hover: none)').matches
    || window.innerWidth <= 768);
  if (coarse) {
    for (const row of menu.rows) {
      expect(row.height, `${row.label} clears the 44px touch target`).toBeGreaterThanOrEqual(44);
    }
    const pill = pop.locator('.post-menu-reactions .reaction').first();
    if (await pill.count()) {
      const box = (await pill.boundingBox())!;
      expect(box.height, 'reaction pills clear the 44px touch target').toBeGreaterThanOrEqual(44);
    }
  }
});

test('reduced motion removes Study animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page);
  await openSeedTopic(page);
  await page.getByRole('button', { name: /^Topic tools/ }).click();
  const duration = await page.locator('[data-topic-tools]').evaluate((element) => getComputedStyle(element).animationDuration);
  expect(duration).toBe('0s');
});

test('light and dark Study surfaces retain readable semantic colors', async ({ page }) => {
  await login(page);
  await openSeedTopic(page);
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, value) => element.setAttribute('data-theme', value), theme);
    const semanticContrast = await page.locator('[data-thread-study]').evaluate((element) => {
      const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (value: string) => {
        const linear = channels(value).map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const contrast = (foreground: string, background: string) => {
        const foregroundLuminance = luminance(foreground);
        const backgroundLuminance = luminance(background);
        return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05)
          / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
      };
      const pageProbe = document.createElement('span');
      pageProbe.style.background = 'var(--surface-page)';
      document.body.appendChild(pageProbe);
      const pageBackground = getComputedStyle(pageProbe).backgroundColor;
      pageProbe.remove();
      const title = element.querySelector('.thread-study-title')!;
      const chip = element.querySelector('.thread-status-chip')!;
      const titleStyle = getComputedStyle(title);
      const chipStyle = getComputedStyle(chip);
      // The status is words on the page (ADRs 0077, 0078).
      const chipGround = chipStyle.backgroundColor === 'rgba(0, 0, 0, 0)' ? pageBackground : chipStyle.backgroundColor;
      return {
        title: contrast(titleStyle.color, pageBackground),
        chip: contrast(chipStyle.color, chipGround),
      };
    });
    expect(semanticContrast.title).toBeGreaterThanOrEqual(4.5);
    expect(semanticContrast.chip).toBeGreaterThanOrEqual(4.5);
    const toolsContrast = await page.getByRole('button', { name: /^Topic tools/ }).evaluate((element) => {
      const style = getComputedStyle(element);
      const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (value: string) => {
        const linear = channels(value).map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const pageProbe = document.createElement('span');
      pageProbe.style.background = 'var(--surface-page)';
      document.body.appendChild(pageProbe);
      const ground = style.backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(pageProbe).backgroundColor : style.backgroundColor;
      pageProbe.remove();
      const foreground = luminance(style.color);
      const background = luminance(ground);
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
    expect(toolsContrast).toBeGreaterThanOrEqual(4.5);
  }
});

test('mobile composer honors a representative keyboard inset', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile');
  await login(page);
  await openSeedTopic(page);
  await page.locator('#reply textarea[name="body"]').focus();
  await page.locator('html').evaluate((element) => element.style.setProperty('--keyboard-inset', '240px'));
  const composer = page.locator('[data-thread-composer]');
  const box = await composer.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(844 - 240 + 2);
  await expect.poll(() => page.evaluate(() => {
    const dockHeight = Math.ceil(document.querySelector('.thread-dock')!.getBoundingClientRect().height);
    return parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) - dockHeight;
  })).toBe(12);
});

test('the staff badge flips register and clears AA in both', async ({ page }) => {
  await login(page);
  await openSeedTopic(page);

  const measured: Record<string, { ratio: number; ground: string }> = {};
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, value) => element.setAttribute('data-theme', value), theme);
    measured[theme] = await page.locator('[data-thread-study]').evaluate((element) => {
      const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
      const luminance = (rgb: number[]) => {
        const linear = rgb.map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const contrast = (a: number[], b: number[]) => {
        const [x, y] = [luminance(a), luminance(b)];
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };

      const probe = document.createElement('span');
      probe.className = 'badge badge-staff';
      probe.textContent = 'Staff';
      element.appendChild(probe);
      const style = getComputedStyle(probe);
      const ink = channels(style.color);
      const chip = channels(style.backgroundColor);
      probe.remove();

      // The chip ground is translucent in the twilight register, so it has to be
      // composited over the surface it actually sits on before being measured.
      const under = document.createElement('span');
      under.style.background = 'var(--surface-raised)';
      element.appendChild(under);
      const surface = channels(getComputedStyle(under).backgroundColor);
      under.remove();

      const alpha = chip.length > 3 ? chip[3] : 1;
      const ground = [0, 1, 2].map((i) => alpha * chip[i] + (1 - alpha) * surface[i]);
      return { ratio: contrast(ink, ground), ground: ground.map(Math.round).join(',') };
    });
  }

  expect(measured.light.ratio, JSON.stringify(measured)).toBeGreaterThanOrEqual(4.5);
  expect(measured.dark.ratio, JSON.stringify(measured)).toBeGreaterThanOrEqual(4.5);
  // A pair built from the numbered gold ramp clears both ratios while never
  // flipping: the chip stays light-register cream sitting on a twilight page.
  // The ratio alone cannot catch that, so assert the ground actually changes.
  expect(measured.dark.ground, JSON.stringify(measured)).not.toBe(measured.light.ground);
});
/**
 * B1/B2 from the round-2 thread-view handoff. The standing chips used to be
 * children of the <h1>, so the page heading announced itself as "Pinned Locked
 * Solved Where should…", and the solved chip alone carried a check glyph while
 * the Topic tools drawer stated the identical state as a bare word. Since ADR
 * 0072 (release 3) the chip and the drawer state it alike: one word led by one
 * mark, drawn from the same partial.
 */
test('the topic\'s state is said beside its facts, as one word and one mark, and never in its title', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one pointer type is enough for a markup contract');
  await login(page);
  await openSeedTopic(page);

  const heading = page.getByRole('heading', { level: 1 });
  const title = (await heading.textContent())?.trim() ?? '';
  expect(title.length).toBeGreaterThan(0);

  const setStatus = async (value: string): Promise<void> => {
    await page.getByRole('button', { name: /^Topic tools/ }).click();
    const tools = page.locator('[data-topic-tools]');
    await tools.locator('[data-topic-tools-section="standing"] > summary').click();
    await tools.locator('select[name="status"]').selectOption(value);
    await tools.getByRole('button', { name: 'Update status' }).click();
    await expect(page.locator('[data-thread-study]')).toBeVisible();
  };

  try {
    await setStatus('solved');

    const chip = page.locator('.thread-status-chip');
    await expect(chip).toHaveCount(1);
    // One word and one mark, as the drawer states the same status: two labels
    // for one status is the defect (ADR 0072). The mark is decorative.
    await expect(chip).toHaveText('Solved');
    await expect(chip.locator(':scope > svg.icon-solved[aria-hidden="true"]')).toHaveCount(1);
    await expect(page.locator('[data-topic-tools] [data-topic-tools-section="standing"] .topic-tools-value > svg.icon-solved')).toHaveCount(1);
    await expect(chip).toHaveAttribute('data-thread-status', 'solved');

    // The state leads the line of facts under the heading, never inside it, so
    // the heading's accessible name is the topic title and nothing else.
    await expect(page.locator('.thread-study-chips')).toHaveCount(1);
    expect(await chip.evaluate((el) => el.closest('h1') !== null)).toBe(false);
    expect(await chip.evaluate((el) => {
      const facts = document.querySelector('.thread-study-title')!.nextElementSibling!;
      return facts.classList.contains('thread-facts') && facts.firstElementChild === el.closest('.thread-study-chips');
    })).toBe(true);
    await expect(heading).toHaveAccessibleName(title);
    expect(title).not.toContain('Solved');

    await shot(page, info, '89-thread-standing-chips');
  } finally {
    await setStatus('open');
  }
});

/**
 * Starring and commends share the Fluent star (ADR 0060). The control draws it in
 * outline until the topic is starred and filled once it is (ADR 0036; thread-view
 * audit D9). Changing "Star" to "Starred" never moves the facts row: the controls
 * stand beside the way back (audit D6, ADR 0078), so neither label can reflow the
 * byline.
 */
test('the star control draws the outline star until starred and keeps the facts row still', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the reflow this guards against is a desktop-width failure');
  await login(page);
  await openSeedTopic(page);

  const FILLED = 'M9.1 2.9a1 1 0 0 1 1.8 0l1.93 3.91 4.31.63a1 1 0 0 1 .56 1.7l-3.12 3.05.73 4.3a1 1 0 0 1-1.45 1.05L10 15.51l-3.86 2.03a1 1 0 0 1-1.45-1.05l.74-4.3L2.3 9.14a1 1 0 0 1 .56-1.7l4.31-.63z';
  const star = page.locator('.star-btn');
  await expect(star).toHaveCount(1);
  // The SVG is decorative, so the accessible name is exactly the label.
  await expect(star).toHaveAccessibleName(/^Star(red)?$/);
  await expect(star.locator('svg.icon-commend-star')).toHaveCount(1);
  await expect(star.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  await expect(star.locator('svg')).toHaveAttribute('viewBox', '0 0 20 20');
  // No second star glyph anywhere in the head.
  expect(await page.locator('.thread-study-head').innerText()).not.toMatch(/[★☆]/);

  // One glyph, two shapes: Star Regular (the filled contour plus its inner
  // cut-out) while unset, Star Filled once set.
  const expectGlyphFor = async (starred: boolean): Promise<void> => {
    const svg = page.locator('.star-btn svg');
    if (starred) {
      await expect(svg).not.toHaveClass(/(^|\s)is-outline(\s|$)/);
      await expect(svg.locator('path')).toHaveAttribute('d', FILLED);
      return;
    }
    await expect(svg).toHaveClass(/(^|\s)is-outline(\s|$)/);
    const d = await svg.locator('path').getAttribute('d');
    expect(d).not.toBe(FILLED);
    expect(d?.startsWith(FILLED)).toBe(true);
  };

  const rowHeight = async (): Promise<number> =>
    page.locator('.thread-facts').evaluate((el) => el.getBoundingClientRect().height);
  const before = await rowHeight();
  const labelBefore = (await star.innerText()).trim();
  const initiallyStarred = await star.getAttribute('aria-pressed') === 'true';
  await expectGlyphFor(initiallyStarred);

  try {
    await star.click();
    await expect(page.locator('.star-btn')).not.toHaveText(labelBefore);
    await expectGlyphFor(!initiallyStarred);
    const after = await rowHeight();
    expect(Math.abs(after - before)).toBeLessThanOrEqual(1);

    await shot(page, info, '90-thread-star-pill');
  } finally {
    const current = await page.locator('.star-btn').getAttribute('aria-pressed') === 'true';
    if (current !== initiallyStarred) {
      // The star flips in place: wait for the answer, or the test ends with the request still out.
      await page.locator('.star-btn').click();
      await expect(page.locator('.star-btn')).toHaveAttribute('aria-pressed', String(initiallyStarred));
    }
  }
});

/**
 * The chip draws the gesture's mark and its count, and speaks the gesture's name
 * before the number. The stored glyph stays in the form value.
 */
test('a reaction chip draws its mark and its count, and says the gesture\'s name', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the reaction picker differs only in placement by pointer type');
  await login(page);
  await openSeedTopic(page);

  const post = page.locator('[data-post]').first();
  // The picker is filled from the page's one palette when it opens
  // (thread-view audit U17), so read its first option there, then close it.
  const picker = post.locator('[data-post-toolbar] [data-reaction-picker]');
  await post.hover();
  await picker.locator(':scope > summary').click();
  const menuButton = picker.locator('.reaction-menu button.reaction').first();
  const emoji = (await menuButton.getAttribute('value'))!;
  const label = (await menuButton.locator('.reaction-name').textContent())!.trim();
  expect(label).not.toBe('');
  await page.keyboard.press('Escape');
  await expect(picker).not.toHaveAttribute('open', '');
  const initiallyOn = (await activeReaction(post, emoji)) !== null;
  await setReactionState(post, emoji, false);
  try {
    await setReactionState(post, emoji, true);
    await expect(page.locator('[data-thread-study]')).toBeVisible();

    const chip = post.locator('.reactions .reaction-on').filter({ hasText: label }).first();
    await expect(chip).not.toHaveClass(/reaction-bare/);
    await expect(chip.locator('.reaction-name')).toHaveText(label);
    await expect(chip.locator('svg.icon-commend-star')).toHaveCount(1);
    await expect(chip).toHaveAccessibleName(new RegExp(`^${label} \\d+$`));
    // The number stands beside its mark, with nothing drawn between them (ADR 0078).
    const count = chip.locator('.reaction-n');
    expect(await count.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('none');
    const [mark, number] = [(await chip.locator('.reaction-mark').boundingBox())!, (await count.boundingBox())!];
    expect(number.x - mark.x - mark.width).toBeGreaterThanOrEqual(2);
    expect(number.x - mark.x - mark.width).toBeLessThanOrEqual(6);

    await shot(page, info, '91-thread-reaction-chip');
  } finally {
    await setReactionState(post, emoji, initiallyOn);
  }
});

/**
 * Thread-view audit D4. The desktop picker listed nine labelled reactions in a
 * 280px scrolling column (Surprise, Sorrow and Illuminating needed scrolling),
 * ignored Escape and outside clicks, and posted the form: the page reloaded and
 * focus fell to <body>. Now the nine show at once in a labelled grid (the names
 * stay visible, as ADR 0050 keeps them on the phone), the picker dismisses like
 * the ⋯ menu, and a pick lands in place with focus on the chip.
 */
test('the desktop reaction picker shows all nine, dismisses like a menu and adds in place', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'coarse pointers pick from the post menu');
  await login(page);
  await openSeedTopic(page);

  const post = page.locator('article[data-post]').first();
  const picker = post.locator('[data-post-toolbar] [data-reaction-picker]');
  const summary = picker.locator(':scope > summary');
  const menu = picker.locator('.reaction-menu');
  const options = menu.locator('button.reaction');

  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await post.scrollIntoViewIfNeeded();
    await post.hover();
    await summary.click();
    await expect(picker).toHaveAttribute('open', '');
    await expect(options).toHaveCount(9);
    const fit = await menu.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        scrolls: element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1,
        reachable: [...element.querySelectorAll('button.reaction')].every((button) => {
          const r = button.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.bottom <= window.innerHeight
            && r.height >= 44 && hit !== null && button.contains(hit);
        }),
      };
    });
    expect(fit.scrolls, `${width}px: the picker does not scroll`).toBe(false);
    expect(fit.reachable, `${width}px: all nine options are on screen and take the pointer`).toBe(true);
    for (let index = 0; index < 9; index += 1) {
      await expect(options.nth(index).locator('.reaction-name')).toBeVisible();
    }
    if (width === 1440) await shot(page, info, '93-thread-reaction-picker');

    // Escape closes it and gives focus back to Add a reaction.
    await page.keyboard.press('Escape');
    await expect(picker).not.toHaveAttribute('open', '');
    await expect(summary).toBeFocused();
  }

  // A click outside closes it too.
  await post.hover();
  await summary.click();
  await expect(picker).toHaveAttribute('open', '');
  await post.locator('.post-body').click({ position: { x: 4, y: 4 } });
  await expect(picker).not.toHaveAttribute('open', '');

  // A pick lands in place: no navigation, the picker closes, focus is on the chip.
  const option = menu.locator('button.reaction').nth(8);
  const emoji = (await option.getAttribute('value'))!;
  const label = (await option.locator('.reaction-name').textContent())!.trim();
  const initiallyOn = (await activeReaction(post, emoji)) !== null;
  await setReactionState(post, emoji, false);
  await expect.poll(async () => (await activeReaction(post, emoji)) === null).toBe(true);
  const navigations: string[] = [];
  const onNavigate = (frame: import('@playwright/test').Frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  };
  page.on('framenavigated', onNavigate);
  try {
    await post.hover();
    await summary.click();
    await option.click();
    const chip = post.locator('.reactions button.reaction-on').filter({ has: page.locator('.reaction-name', { hasText: label }) });
    await expect(chip).toBeFocused();
    await expect(picker).not.toHaveAttribute('open', '');
    await expect(chip.locator('.reaction-n-val')).toHaveText(/^\d+$/);
    // Like the chips the server draws, the name is spoken, not shown.
    await expect(chip.locator('.reaction-name')).toHaveClass(/(^|\s)sr-only(\s|$)/);
    expect(navigations, 'the pick does not reload the page').toEqual([]);
  } finally {
    page.off('framenavigated', onNavigate);
    await setReactionState(post, emoji, initiallyOn);
  }
});

// Until 2026-09-13 the engraved frame was a clip-path octagon whose edge was
// eight background-gradient layers, so this probe counted layers and matched
// --danger inside backgroundImage. ADR 0033 retired the chamfer: the edge is a
// real border, so the danger state is an honest border-color plus a halo.
test('server-invalid engraved controls receive the effective danger frame', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'cascade is viewport-independent');
  await page.goto('/login');
  const input = page.locator('.input-engraved').first();
  const before = await input.evaluate((element) => {
    const style = getComputedStyle(element);
    return `${style.borderColor}|${style.boxShadow}`;
  });
  const result = await input.evaluate((element) => {
    element.setAttribute('aria-invalid', 'true');
    const probe = document.createElement('span');
    probe.style.color = 'var(--danger)';
    document.body.appendChild(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();
    const style = getComputedStyle(element);
    return {
      frame: `${style.borderColor}|${style.boxShadow}`,
      border: style.borderColor,
      width: style.borderTopWidth,
      danger,
    };
  });
  expect(result.frame).not.toBe(before);
  expect(result.border.replace(/\s/g, '')).toBe(result.danger.replace(/\s/g, ''));
  // A colour is only a frame if the edge it paints has width.
  expect(Number.parseFloat(result.width)).toBeGreaterThan(0);
});

/**
 * Part D's no-JS pass. Every flow on this surface is server-rendered first; the
 * enhancement only swaps which copy of a control is exposed.
 */
test('the Study reads and replies with JavaScript disabled', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'the no-JS contract is pointer-independent');
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const evidenceReply = 'A no-JavaScript reply owned by the thread-view evidence run.';
  try {
    await page.goto('/login');
    await page.fill('input[name="email"]', 'alice@retro.test');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.goto('/c/general');
    await page.getByRole('link', { name: 'Share your favourite keyboard shortcuts' }).click();
    await expect(page.locator('[data-thread-study]')).toBeVisible();
    await deleteOwnedRepliesWithText(page, evidenceReply);

    // Nothing is enhanced, so the toolbar stands at full opacity with no pointer.
    await expect(page.locator('[data-thread-study]')).not.toHaveAttribute('data-thread-enhanced', '1');
    const toolbar = page.locator('[data-post-toolbar]').first();
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toHaveCSS('opacity', '1');

    // Edit / Report / Remove reach the reader through the in-flow native
    // disclosures, which JS hides in favour of the menu copies.
    await expect(page.locator('.post-native-disclosure > summary').first()).toBeVisible();

    // Topic tools is a JS-only affordance and stays hidden rather than dead.
    await expect(page.locator('[data-topic-tools-open]').first()).toBeHidden();

    // The composer degrades to a plain Markdown textarea that still posts.
    const composer = page.locator('form[data-thread-composer]');
    await expect(composer).toHaveCount(1);
    await expect(composer.locator('.wysiwyg-surface')).toHaveCount(0);
    const body = composer.locator('textarea[name="body"]');
    await expect(body).toBeVisible();
    await body.fill(evidenceReply);
    await composer.locator('button.composer-send').click();
    // Scoped to the stream: the same words also land in the split/merge picker
    // and the catch-me-up strip, which is itself proof the plain POST went
    // through every downstream consumer.
    await expect(
      page.locator('[data-post] .post-body').filter({ hasText: evidenceReply }),
    ).toHaveCount(1);

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, info.project.name, '92-thread-no-js.png'),
      fullPage: true,
      animations: 'disabled',
    });
  } finally {
    if (!page.isClosed()) await deleteOwnedRepliesWithText(page, evidenceReply);
    await context.close();
  }
});

/** Part D's keyboard pass: every post action reachable without a pointer. */
test('post actions are reachable by keyboard alone', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'touch has one control on a post, its menu');
  await login(page);
  await openSeedTopic(page);

  const posts = page.locator('[data-post]:has([data-post-menu] > summary)');
  const post = posts.first();
  const quick = post.locator('.post-toolbar-quick');
  // More remains visible at rest; the other action controls join it on focus.
  // Park the pointer first — Playwright leaves it wherever the last click was,
  // and openSeedTopic's own click lands inside the reading column, so "at rest"
  // was a claim this test never actually established.
  await page.mouse.move(0, 0);
  await expect(quick).toHaveCount(1);
  // The first post is the member's own, so its quick tools offer Edit where
  // another member's post offers Quote (thread-view audit U2).
  const edit = quick.locator(':scope > button[data-post-disclosure-open^="post-edit-"]');
  const menu = post.locator('[data-post-menu] > summary');
  await expect(menu).toBeVisible();
  await expect(quick).toHaveCSS('opacity', '0');

  // The resting More control is tabbable, and focus reveals its sibling actions.
  expect(await tabTo(page, edit)).toBeGreaterThan(0);
  await expect(quick).toHaveCSS('opacity', '1');
  await expect(edit).toBeVisible();
  expect(await tabTo(page, menu)).toBeGreaterThan(0);
  await expect(menu).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(post.locator('[data-post-menu]')).toHaveAttribute('open', '');
  await expect(post.locator('.post-menu-pop')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(post.locator('[data-post-menu]')).not.toHaveAttribute('open', '');
  await expect(menu).toBeFocused();

  // Edit sits just before ⋯ in the tab order.
  await page.keyboard.press('Shift+Tab');
  await expect(edit).toBeFocused();
  await page.keyboard.press('Enter');
  const editDisclosure = post.locator('.post-native-disclosure.post-edit');
  await expect(editDisclosure).toHaveAttribute('open', '');

  const secondMenu = posts.nth(1).locator('[data-post-menu] > summary');
  expect(await tabTo(page, secondMenu)).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(posts.nth(1).locator('[data-post-menu]')).toHaveAttribute('open', '');

  // Escape peels the topmost keyboard layer only: the second post menu closes,
  // while the earlier edit disclosure remains open until the next keypress.
  await page.keyboard.press('Escape');
  await expect(posts.nth(1).locator('[data-post-menu]')).not.toHaveAttribute('open', '');
  await expect(secondMenu).toBeFocused();
  await expect(editDisclosure).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(editDisclosure).not.toHaveAttribute('open', '');
  await expect(edit).toBeFocused();
});

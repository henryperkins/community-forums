import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * One topic row, one star (ADR 0035).
 *
 * The inbox rendered its own row partial with its own five-point star, the board
 * printed a literal ★, and the topic head drew the four-point commend star: two
 * rows for one object and three stars for one bookmark. The row is now one
 * partial with a presentation axis and the star is one control in two sizes.
 * Runs against the design's own dataset (tests/browser/forum-inbox-fixture.php).
 *
 *   DB_DATABASE=retroboards_e2e bash tests/browser/prepare.sh
 *   npx playwright test topic-row-consolidation.spec.ts
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? 'docs/evidence/topic-row-consolidation');

if (process.env.RB_BASE_URL) {
  test.use({ baseURL: process.env.RB_BASE_URL });
}

test.beforeAll(() => {
  if (process.env.RB_SKIP_FIXTURE === '1') return;
  execFileSync('php', ['tests/browser/forum-inbox-fixture.php'], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
    stdio: 'inherit',
  });
});

function shot(project: string, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  return path.join(OUT, `${project}-${name}.png`);
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('input[name="email"]', 'erestor@retro.test');
  await page.fill('input[name="password"]', 'password123');
  await page.click('form.auth-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

function setFixtureTopicStatus(status: string, title = 'Retention windows for anonymised IPs'): string {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$title = $argv[2];
$topic = $db->fetch('SELECT id, status FROM threads WHERE title = ? ORDER BY id LIMIT 1', [$title]);
if ($topic === null) {
    throw new RuntimeException('Missing workflow status fixture topic.');
}
$db->run('UPDATE threads SET status = ? WHERE id = ?', [$argv[1], $topic['id']]);
echo $topic['status'];
`;
  return execFileSync('php', ['-r', php, status, title], {
    cwd: repoRoot,
    env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' },
  }).toString().trim();
}

async function register(page: Page, density: 'comfortable' | 'compact') {
  await page.evaluate((d) => document.documentElement.setAttribute('data-density', d), density);
  await page.evaluate(() => document.fonts.ready);
  // The pointer is left where the sign-in button was; keep it off the rows.
  await page.mouse.move(0, 0);
}

/**
 * A phone keeps a row's star in its menu, and the starred row carries a small
 * star after its title (ADR 0077). Everywhere else the star is on the row.
 */
const onPhone = (page: Page) => page.viewportSize()!.width <= 860;
async function starOf(page: Page, row: Locator) {
  if (!onPhone(page)) return row.locator('.star-toggle');
  await row.locator('[data-inbox-row-menu] > summary').click();
  const star = row.locator('.thread-row-menu-star button');
  await expect(star).toBeVisible();
  return star;
}

const glyph = (el: Element) => {
  const svg = el.querySelector('svg')!;
  const style = getComputedStyle(svg);
  return {
    classes: svg.getAttribute('class'),
    fill: style.fill,
    stroke: style.stroke,
    color: style.color,
    box: svg.getBoundingClientRect().width,
    d: svg.querySelector('path')?.getAttribute('d') ?? '',
  };
};

test('the queue star is the commend star, outlined until the topic is starred', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/inbox');
  await register(page, 'comfortable');

  const starredRow = page.locator('[data-inbox-row][data-inbox-starred="1"]').first();
  const plainRow = page.locator('[data-inbox-row][data-inbox-starred="0"]').first();
  if (onPhone(page)) {
    await expect(page.locator('[data-inbox-row] .star-toggle').first()).toBeHidden();
    await expect(starredRow.locator('.thread-star-mark svg')).toHaveAttribute('class', 'icon icon-commend-star');
    await expect(plainRow.locator('.thread-star-mark')).toHaveCount(0);
    const unstar = await starOf(page, starredRow);
    await expect(unstar).toHaveText('Unstar');
    await expect(unstar.locator('svg')).toHaveAttribute('class', 'icon icon-commend-star label-mark');
    const star = await starOf(page, plainRow);
    await expect(star).toHaveText('Star');
    await expect(star.locator('svg')).toHaveAttribute('class', 'icon icon-commend-star label-mark is-outline');
    await page.keyboard.press('Escape');
    await page.locator('[data-inbox-list]').screenshot({ path: shot(info.project.name, 'queue-stars') });
    return;
  }

  const on = starredRow.locator('.star-toggle');
  const off = plainRow.locator('.star-toggle');

  await expect(on).toHaveAttribute('aria-pressed', 'true');
  await expect(off).toHaveAttribute('aria-pressed', 'false');
  // The name carries the topic, because a list holds many of these buttons.
  const plainTitle = (await plainRow.locator('.thread-title').innerText()).trim();
  await expect(off).toHaveAccessibleName(`Star ${plainTitle}`);

  const onGlyph = await on.evaluate(glyph);
  const offGlyph = await off.evaluate(glyph);
  expect(onGlyph.classes).toBe('icon icon-commend-star');
  expect(offGlyph.classes).toBe('icon icon-commend-star is-outline');
  // Shape, not only ink: the two inks are close in lightness. The unset star is
  // Fluent's Star Regular outline and the set star Star Filled (ADR 0060);
  // both are painted shapes, so the artwork differs rather than the stroke.
  expect(onGlyph.fill).not.toBe('none');
  expect(offGlyph.fill).not.toBe('none');
  expect(offGlyph.stroke).toBe('none');
  expect(offGlyph.d).not.toBe(onGlyph.d);
  expect(onGlyph.color).not.toBe(offGlyph.color);

  await page.locator('[data-inbox-list]').screenshot({ path: shot(info.project.name, 'queue-stars') });
});

test('the archived status word is readable in both inbox themes', async ({ page }, info) => {
  const previous = setFixtureTopicStatus('archived');
  try {
    await signIn(page);
    await page.goto('/inbox?scope=starred');

    const row = page.locator('[data-inbox-row]').filter({ hasText: 'Retention windows for anonymised IPs' });
    await expect(row.locator('.chip-archived')).toHaveText('Archived');
    // The pointer is left where the sign-in button was. Beside the reading pane
    // the 410px queue's taller rows put this one under it, and a hovered row
    // eases its background between registers when the theme flips in place,
    // so axe sampled a mid-transition grey. Measure the chip at rest.
    await page.mouse.move(0, 0);
    await expect.poll(() => row.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');

    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      const result = await new AxeBuilder({ page })
        .include('[data-inbox-row] .chip-archived')
        .withRules(['color-contrast'])
        .analyze();
      expect(result.violations, `${theme} inbox Archived contrast`).toEqual([]);
      await row.screenshot({ path: shot(info.project.name, `archived-${theme}`) });
    }
  } finally {
    setFixtureTopicStatus(previous);
  }
});

test('starring from the queue is a round trip that keeps one glyph and one name', async ({ page }) => {
  await signIn(page);
  await page.goto('/inbox');

  const row = page.locator('[data-inbox-row][data-inbox-starred="0"]').first();
  const id = await row.getAttribute('data-thread-id');
  const title = (await row.locator('.thread-title').innerText()).trim();

  await (await starOf(page, row)).click();
  await page.waitForLoadState('domcontentloaded');
  const starred = page.locator(`[data-inbox-row][data-thread-id="${id}"]`);
  await expect(starred).toHaveAttribute('data-inbox-starred', '1');
  if (onPhone(page)) {
    await expect(starred.locator('.thread-star-mark svg')).toHaveAttribute('class', 'icon icon-commend-star');
  } else {
    await expect(starred.locator('.star-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(starred.locator('.star-toggle')).toHaveAccessibleName(`Star ${title}`);
    await expect(starred.locator('.star-toggle svg')).toHaveAttribute('class', 'icon icon-commend-star');
  }

  // The topic head reads the same bookmark, at its labelled size.
  await page.goto(await starred.locator('.thread-title').getAttribute('href') ?? '/inbox');
  await expect(page.locator('.star-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.star-btn svg.icon-commend-star')).toHaveCount(1);

  await page.goto('/inbox');
  await (await starOf(page, starred)).click();
  await page.waitForLoadState('domcontentloaded');
  await expect(starred).toHaveAttribute('data-inbox-starred', '0');
  await expect(starred.locator('.star-toggle')).toHaveAttribute('aria-pressed', 'false');
});

test('the index marks a starred topic with the same star, quietly', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/c/audit-trails');
  await register(page, 'comfortable');

  const row = page.locator('.thread-row-board').filter({ hasText: 'Retention windows for anonymised IPs' });
  const marker = row.locator(onPhone(page) ? '.thread-star-mark' : '.thread-row-star .thread-star');
  await expect(marker).toHaveAttribute('role', 'img');
  await expect(marker).toHaveAccessibleName('Starred');
  await expect(marker.locator('svg')).toHaveAttribute('class', 'icon icon-commend-star');

  await page.locator('.board-topics-list').screenshot({ path: shot(info.project.name, 'board-marker') });
});

test('a long board title wraps in compact density instead of collapsing into single words', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/c/audit-trails');
  await register(page, 'compact');

  const row = page.locator('.thread-row-board').filter({ hasText: 'Amending a decision after it has been cited' });
  const measured = await row.evaluate((el) => {
    const title = el.querySelector('.thread-title') as HTMLElement;
    const main = el.querySelector('.thread-row-main') as HTMLElement;
    // The byline's wrapper renders no box of its own on a phone; who wrote it does.
    const meta = [el.querySelector('.thread-meta')!, el.querySelector('.row-who')!].find((part) => part.getBoundingClientRect().height > 0)!;
    const cs = getComputedStyle(title);
    return {
      mainDisplay: getComputedStyle(main).display,
      whiteSpace: cs.whiteSpace,
      textOverflow: cs.textOverflow,
      titleWidth: title.getBoundingClientRect().width,
      overflowing: title.scrollWidth > title.clientWidth + 1,
      metaBelowTitle: meta.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1,
    };
  });
  // On a phone the copy column is display: contents and its title, tags and
  // byline take the row's own lines (ADRs 0072 and 0077); on a wider screen it stacks.
  expect(measured.mainDisplay).toBe(info.project.name === 'mobile' ? 'contents' : 'block');
  expect(measured.whiteSpace).toBe('normal');
  expect(measured.textOverflow).toBe('clip');
  expect(measured.overflowing).toBe(false);
  expect(measured.metaBelowTitle).toBe(true);
  expect(measured.titleWidth).toBeGreaterThan(info.project.name === 'mobile' ? 150 : 250);

  await page.locator('.board-topics-list').screenshot({ path: shot(info.project.name, 'board-compact') });
});

test('tag discussion rows retain last activity and workflow status', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/tags/conduct');
  await register(page, 'comfortable');

  const list = page.getByRole('list', { name: 'Discussions' });
  const title = 'Council conduct — read before posting';
  const row = list.locator('.discussion-row').filter({ hasText: title });
  await expect(row.locator('.discussion-title')).toHaveText(title);
  await expect(row.locator('.discussion-board')).toHaveAttribute('href', '/c/announcements');
  // Pinned and Locked are named marks after the title, not pills (ADR 0072).
  await expect(row.locator('.chip-locked, .chip-pinned')).toHaveCount(0);
  await expect(row.locator('.discussion-headline').getByRole('img', { name: 'Locked', exact: true })).toHaveCount(1);
  await expect(row.locator('.discussion-headline').getByRole('img', { name: 'Pinned', exact: true })).toHaveCount(1);
  const time = row.locator('.discussion-activity time');
  await expect(time).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|\+00:00)$/);
  await expect(time).toHaveAttribute('title', / UTC$/);
  await expect(time).not.toHaveText(/ UTC$/);

  const previous = setFixtureTopicStatus('decision_made', title);
  try {
    await page.reload();
    await expect(row.locator('.chip-decision_made')).toHaveText('Decision');
    if (info.project.name === 'desktop') await list.screenshot({ path: shot(info.project.name, 'decision-tag-discussions') });
    setFixtureTopicStatus('solved', title);
    await page.reload();
    await expect(row.locator('.chip-solved')).toHaveText('Solved');
    if (info.project.name === 'mobile') await list.screenshot({ path: shot(info.project.name, 'solved-tag-discussions') });
  } finally {
    setFixtureTopicStatus(previous, title);
  }
});

test('no surface prints a star character', async ({ page }) => {
  await signIn(page);
  for (const url of ['/inbox', '/inbox?scope=starred', '/c/audit-trails', '/tags/conduct', '/settings/boards']) {
    await page.goto(url);
    const text = await page.locator('main').innerText();
    expect(text, url).not.toMatch(/[★☆]/);
  }
});

test('the queue star keeps its touch target on a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone floor');
  await signIn(page);
  await page.goto('/inbox');
  const row = page.locator('[data-inbox-row]').first();
  const star = await starOf(page, row);
  for (const target of [row.locator('[data-inbox-row-menu] > summary'), star]) {
    const box = (await target.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: shot(info.project.name, 'queue-star-menu') });
});

test('phone board opens from the far edge of the native topic link', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const title = 'Share your favourite keyboard shortcuts';
  const firstUnread = execFileSync('php', ['-r', String.raw`
require 'vendor/autoload.php';
\App\Core\Env::load(getcwd() . '/.env');
$db = new \App\Core\Database(\App\Core\Config::fromFile(getcwd() . '/config/config.php')->get('db'));
$topic = (int) $db->fetchValue('SELECT id FROM threads WHERE title = ?', [$argv[1]]);
$member = (int) $db->fetchValue('SELECT id FROM users WHERE username = ?', ['erestor']);
$posts = $db->fetchAll('SELECT id FROM posts WHERE thread_id = ? AND is_deleted = 0 AND is_pending = 0 ORDER BY created_at, id LIMIT 2', [$topic]);
$reads = new \App\Repository\ThreadUserRepository($db);
$reads->markUnread($member, $topic);
$reads->markRead($member, $topic, (int) $posts[0]['id']);
echo $posts[1]['id'];
`, title], { cwd: repoRoot, env: { ...process.env, DB_DATABASE: process.env.DB_DATABASE ?? 'retroboards_e2e' } }).toString();
  await page.goto('/c/general');
  const row = page.locator('.thread-row-board').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const link = row.locator('a.thread-title');
  const url = new URL((await link.getAttribute('href'))!, page.url());
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  const point = { x: box.x + box.width - 8, y: box.y + box.height / 2 };
  expect(await link.evaluate((a, p) => document.elementFromPoint(p.x, p.y)?.closest('a') === a, point)).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL(u => u.pathname === url.pathname);
  expect(url.searchParams.get('unread')).toBe('1');
  await expect(page).toHaveURL(u => u.hash === '#p' + firstUnread && u.searchParams.get('board_page') === '1');
});

test('phone board read marker toggles without opening its topic', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/c/ti-briefs?page=2');
  const first = page.locator('.thread-row-board').first();
  const button = first.locator('.unread-toggle');
  const state = await button.getAttribute('aria-label');
  await button.click();
  await expect(page).toHaveURL(/\/c\/ti-briefs\?page=2$/);
  await expect(button).not.toHaveAttribute('aria-label', state!);
});

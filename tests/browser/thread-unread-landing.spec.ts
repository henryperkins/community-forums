import { expect, test, type Page } from '@playwright/test';
import { seed, shot, signIn, type Safety } from './thread-member-safety-helpers';

/**
 * Unread landing — D5 of the 9 December 2026 thread-view audit.
 *
 * `?unread=1` jumped to the first unread post, so the "New since you last read"
 * divider above it came to rest 52px from the top, under the 72px sticky bar,
 * and Catch me up rendered above the posts, 190px out of view. The divider is
 * now the jump target (html's scroll padding sets it clear of the bar) and
 * Catch me up stands right after it.
 *
 * Elladan has read "The keeping of the ledger" to reply 24, so the jump lands
 * on page 2 with 35 unread replies (tests/browser/thread-member-safety-fixture.php).
 *
 *   npx playwright test thread-unread-landing.spec.ts
 *   RB_COLOR_SCHEME=dark npx playwright test thread-unread-landing.spec.ts
 */

let safety: Safety;

test.beforeEach(() => {
  safety = seed();
});

async function expectDividerLanding(page: Page): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`${safety.ledger}\\?page=2#first-unread$`));
  const divider = page.locator('#first-unread');
  await expect(divider).toHaveText(/New since you last read · 35 replies/);

  // Divider, then the strip, then the first unread reply.
  const strip = page.locator('#first-unread + .catch-up');
  await expect(strip).toBeVisible();
  await expect(strip.locator('.catch-up-line')).toContainText('First 6 of 35 new replies');
  await expect(page.locator('.catch-up')).toHaveCount(1);
  await expect(page.locator('#first-unread + .catch-up + article[data-post]')).toHaveAttribute('id', `p${safety.unread_post}`);

  // The divider rests below the sticky bar with air between them, and the
  // strip under it is whole above the reply dock.
  await expect.poll(() => page.evaluate(() => {
    const bar = document.querySelector('.forum-bar')!.getBoundingClientRect();
    const rule = document.getElementById('first-unread')!.getBoundingClientRect();
    return Math.round(rule.top - bar.bottom);
  }), { message: 'gap between the sticky bar and the divider' }).toBeGreaterThanOrEqual(8);
  const geometry = await page.evaluate(() => {
    const bar = document.querySelector('.forum-bar')!.getBoundingClientRect();
    const rule = document.getElementById('first-unread')!.getBoundingClientRect();
    const catchUp = document.querySelector('#first-unread + .catch-up')!.getBoundingClientRect();
    const dock = document.querySelector('.thread-dock')!.getBoundingClientRect();
    const hit = document.elementFromPoint(rule.left + 40, rule.top + rule.height / 2);
    return {
      gap: Math.round(rule.top - bar.bottom),
      stripBottom: Math.round(catchUp.bottom),
      dockTop: Math.round(dock.top),
      dividerOnTop: !!hit && !!hit.closest('#first-unread'),
    };
  });
  expect(geometry.gap, 'the divider sits just under the bar, not further down the page').toBeLessThanOrEqual(32);
  expect(geometry.dividerOnTop, 'nothing paints over the divider').toBe(true);
  expect(geometry.stripBottom, 'Catch me up is whole above the reply dock').toBeLessThanOrEqual(geometry.dockTop);
}

test('Jumping to unread lands on the divider, below the bar, with Catch me up after it', async ({ page }, info) => {
  await signIn(page);
  await page.goto(`${safety.ledger}?unread=1`);
  await expectDividerLanding(page);
  await shot(page, info, 'd5-unread-landing');

  // The strip still opens to the replies it names.
  await page.locator('#first-unread + .catch-up > summary').click();
  await expect(page.locator('#first-unread + .catch-up .catch-up-points li').first()).toBeVisible();
});

test('without JavaScript the jump lands on the divider too', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'one no-JavaScript pass covers both layouts');
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await signIn(page);
  await page.goto(`${safety.ledger}?unread=1`);
  await expectDividerLanding(page);
  await context.close();
});

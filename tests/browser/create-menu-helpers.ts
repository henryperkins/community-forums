import { expect, type Page } from '@playwright/test';

export async function openNewMessage(page: Page) {
  // On a phone a conversation opens with the header's first row away (ADR 0077), and any scrolling closes an open menu.
  // It can still bring its message box into view a frame after it has loaded, so go up until the page stays there.
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    return page.evaluate(() => window.scrollY);
  }).toBe(0);
  await page.locator('[data-create-trigger]:visible').click();
  await page.locator('.create-menu-panel [data-new-message]').click();
}

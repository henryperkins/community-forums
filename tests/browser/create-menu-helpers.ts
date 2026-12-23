import { expect, type Page } from '@playwright/test';

export async function openNewMessage(page: Page) {
  // On a phone a conversation opens with the header's first row away (ADR 0077), and any scrolling closes an open menu.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator('[data-create-trigger]:visible').click();
  await page.locator('.create-menu-panel [data-new-message]').click();
}

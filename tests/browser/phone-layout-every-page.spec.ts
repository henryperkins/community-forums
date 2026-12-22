import { expect, test, type Page } from '@playwright/test';
import { NAME_ROW, SECTIONS_ROW, crushedLines, drawn, enlarge, fixture, sideways, signInAs, smallestText, splitWords, type Fixture } from './phone-layout-helpers';

/**
 * What holds on every page of the forum in the phone layout (ADR 0077), whatever
 * the page is for: it starts right under the sections, its name stands at the
 * margin, no text is smaller than 14px, nothing is wider than the screen, and a
 * reader who doubles the size of the text still gets whole words.
 */

test.use({ browserName: process.env.E2E_LAYOUT_BROWSER === 'webkit' ? 'webkit' : 'chromium', reducedMotion: 'reduce' });

const HEADER = NAME_ROW + SECTIONS_ROW;
const MARGIN = 16;

let made: Fixture;
test.beforeAll(() => { made = fixture('setup'); });
test.afterAll(() => { fixture('cleanup'); });
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'mobile', 'the phone layout'); });

/** Pages anyone can open, then the ones that need an account. */
const everyone = () => [
  '/', '/?view=newest', '/discussions', '/discussions?sort=newest', made.board,
  made.locked, made.solved, made.mine, made.wiki,
  '/search?q=missing', '/search?q=nothingmatchesthis', '/tags', '/tags/phone-questions', '/tags/phone-access', '/leaderboard', '/leaderboard?window=week', '/users-online',
  '/u/wren', '/u/wren?tab=threads', '/u/wren?tab=posts', '/u/bartholomew', '/u/wren/followers', '/privacy',
];
const members = () => [
  '/c/phone-attic', '/inbox', '/inbox?filter=unread', '/messages', made.talk, made.group, made.long, '/messages/new', '/notifications', '/feed', made.saved,
  '/u/perry', '/u/perry?tab=connections', '/?pane=connections', '/compose', `/compose?board=${made.board.split('/').pop()}`,
];

async function whole(page: Page, routes: string[]) {
  const broken: string[] = [];
  for (const route of routes) {
    expect((await page.goto(route))!.status(), route).toBe(200);
    await enlarge(page);
    const [wide, crushed, split] = [await sideways(page), await crushedLines(page, '.main'), await splitWords(page, '.main')];
    if (wide > 0) { broken.push(`${route}: ${wide}px wider than the screen`); }
    for (const line of crushed) { broken.push(`${route}: lines touch in ${line}`); }
    for (const word of split) { broken.push(`${route}: ${word}`); }
  }
  return broken;
}

for (const width of [390, 320]) {
  test(`keeps every word whole when a member doubles the text at ${width}px`, async ({ page }) => {
    await signInAs(page, 'perry@retro.test');
    await page.setViewportSize({ width, height: 664 });
    expect(await whole(page, [...everyone(), ...members()])).toEqual([]);
  });

  test(`keeps every word whole when a visitor doubles the text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 664 });
    expect(await whole(page, everyone())).toEqual([]);
  });
}

test('starts under the sections, at the margin, in readable text', async ({ page }) => {
  await signInAs(page, 'perry@retro.test');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 664 });
    for (const route of [...everyone(), ...members()]) {
      expect((await page.goto(route))!.status(), route).toBe(200);
      const where = `${route} at ${width}px`;
      expect(await sideways(page), where).toBe(0);
      expect(await smallestText(page, '.main'), where).toBeGreaterThanOrEqual(14);
      const { name } = await drawn(page, { name: '.main h1' });
      if (!name) { continue; }
      expect(name.top, `${where}: the name comes first`).toBeLessThanOrEqual(HEADER + 60);
      expect(name.left, where).toBeGreaterThanOrEqual(MARGIN - 1);
    }
  }
});

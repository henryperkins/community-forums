import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Delay or block app.js only on the page returned by a Topic tools form.
 * WebKit can reuse the login page's script without issuing a request, even
 * with routing enabled. Give that script a fresh URL in the real response.
 * Keep the server's validation, status, fields and script bytes intact.
 */
export async function interceptToolStartup(page: Page, formPath: string, handler: (route: Route) => Promise<void>) {
  const manifest = JSON.parse(readFileSync(path.resolve(__dirname, '../../config/assets.json'), 'utf8'));
  const src = manifest.urls['app.js'] ?? '/assets/app.js';
  const script = new URL(src, page.url());
  if (page.context().browser()?.browserType().name() === 'webkit') {
    script.searchParams.set('tool-reload', '1');
    await page.route(url => url.pathname === formPath, async route => {
      const response = await route.fetch({ maxRedirects: 0 });
      const body = (await response.text()).replace(`src="${src}"`, `src="${script.pathname}${script.search}"`);
      await route.fulfill({ response, body });
    }, { times: 1 });
  }
  await page.route(url => url.pathname === script.pathname, handler, { times: 1 });
}

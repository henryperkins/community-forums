// Resolves --text-body inside and outside .writing-form in real browser engines.
// Usage: node cascade.mjs <emit.json> [label]
// Playwright is resolved from tests/browser/node_modules.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../../../tests/browser/package.json'));
const { chromium, webkit } = require('playwright');

const css = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const label = process.argv[3] ?? 'candidate';

// The Forum's own alias values, as resources/forum/tokens.css sets them.
const forum = ':root{--text-body:#243247}'
    + '[data-theme="dark"]{--text-body:#e5e7eb}'
    + '@media (prefers-color-scheme: dark){[data-theme="system"]{--text-body:#e5e7eb}}';

const modes = [
    { name: 'light', theme: 'light', scheme: 'light' },
    { name: 'dark', theme: 'dark', scheme: 'light' },
    { name: 'system, OS dark', theme: 'system', scheme: 'dark' },
    { name: 'system, OS light', theme: 'system', scheme: 'light' },
];

const rows = [];
for (const [engineName, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
    const browser = await engine.launch();
    for (const mode of modes) {
        const page = await browser.newPage({ colorScheme: mode.scheme });
        await page.setContent(`<!doctype html><html data-theme="${mode.theme}"><head>`
            + `<style>${forum}</style><style>${css.package}</style><style>${css.writer}</style></head>`
            + '<body><p id="outside">outside</p><form class="writing-form"><p id="inside">inside</p></form></body></html>');
        const read = (id) => page.$eval(id, (el) => getComputedStyle(el).getPropertyValue('--text-body').trim());
        rows.push({ engine: engineName, mode: mode.name, outside: await read('#outside'), inside: await read('#inside') });
        await page.close();
    }
    await browser.close();
}

console.log(`--text-body (${label})`);
console.log('| Engine | Mode | Page | Writer form |');
console.log('|---|---|---|---|');
for (const r of rows) {
    console.log(`| ${r.engine} | ${r.mode} | \`${r.outside}\` | \`${r.inside}\` |`);
}

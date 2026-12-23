import type { Page, TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Shared by thread-member-safety.spec.ts and thread-unread-landing.spec.ts
 * (Stage 1 of the 9 December 2026 thread-view audit) and by
 * thread-control-hierarchy.spec.ts (Stage 2): reseeding, Elladan's sign-in,
 * the WYSIWYG flag and the evidence screenshots.
 *
 * Screenshots land in `{evidence folder}/{project}-{light|dark}/`, so one run
 * per colour scheme (RB_COLOR_SCHEME=dark) keeps both sets side by side.
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';

export type Safety = {
  /** The shared thread-view fixture topic ("Where should ratified decisions live…"). */
  study: string;
  ledger: string;
  ledger_id: number;
  elladan_posts: number[];
  unread_post: number;
  own_topic: string;
  last_word: string;
  last_word_post: number;
};

/** Reseeds the shared thread-view fixture and the member-safety topics; returns their paths and ids. */
export function seed(): Safety {
  const env = { ...process.env, DB_DATABASE: database };
  const study = execFileSync('php', ['tests/browser/thread-view-fixture.php'], { cwd: repoRoot, env }).toString().trim();
  const safety = JSON.parse(execFileSync('php', ['tests/browser/thread-member-safety-fixture.php'], { cwd: repoRoot, env }).toString().trim());
  return { study, ...safety } as Safety;
}

/** Turns one of the forum's features on or off; null leaves it at its default again. */
export function setFeature(name: string, enabled: boolean | null): void {
  const php = `
require 'vendor/autoload.php';
\\App\\Core\\Env::load(getcwd() . '/.env');
$config = \\App\\Core\\Config::fromFile(getcwd() . '/config/config.php');
$db = new \\App\\Core\\Database($config->get('db'));
$settings = new \\App\\Repository\\SettingRepository($db);
$features = $settings->get('features', []);
if (!is_array($features)) { $features = []; }
${enabled === null ? `unset($features['${name}']);` : `$features['${name}'] = ${enabled};`}
$settings->set('features', $features);
`;
  execFileSync('php', ['-r', php], { cwd: repoRoot, env: { ...process.env, DB_DATABASE: database } });
}

/** The browser seed pins the WYSIWYG composer off; production has it on. */
export const setWysiwygComposer = (enabled: boolean): void => setFeature('wysiwyg_composer', enabled);

export async function signIn(page: Page, username = 'elladan'): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="email"]', `${username}@retro.test`);
  await page.fill('input[name="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/**
 * A screenshot writer for one stage's evidence folder. RB_EVIDENCE_DIR sends a
 * run's captures somewhere else, so a scratch run leaves the committed set alone.
 */
export function evidenceShots(folder: string): (page: Page, info: TestInfo, name: string) => Promise<void> {
  const out = path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR ?? folder);
  return async (page, info, name) => {
    const scheme = process.env.RB_COLOR_SCHEME === 'dark' ? 'dark' : 'light';
    const dir = path.join(out, `${info.project.name}-${scheme}`);
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, `${name}.png`), animations: 'disabled' });
  };
}

export const shot = evidenceShots('docs/evidence/thread-view-stage1-2026-12-08');

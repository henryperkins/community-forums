import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Browser-evidence harness for RetroBoards Gate A.
 *
 * Boots the real server-rendered app (PHP built-in server) against a dedicated,
 * pre-seeded database and captures full-page screenshots of every key Gate A
 * surface at a desktop and a mobile viewport. The DB is prepared by prepare.sh
 * (run via `npm run evidence`) BEFORE Playwright launches the web server.
 *
 * Screenshots are written to docs/evidence/browser/<viewport>/<page>.png.
 */

const repoRoot = path.resolve(__dirname, '..', '..');
const uploadIni = readFileSync(path.join(repoRoot, 'deploy/php-uploads.ini'), 'utf8');
const uploadArgs = ['upload_max_filesize', 'post_max_size', 'display_errors', 'display_startup_errors', 'log_errors'].map(key => {
  const value = uploadIni.match(new RegExp(`^${key}=([0-9A-Za-z]+)$`, 'm'))?.[1];
  if (!value) throw new Error(`Missing upload transport setting: ${key}`);
  return `-d ${key}=${value}`;
}).join(' ');
const PORT = Number(process.env.E2E_PORT ?? 8011);
// WebAuthn treats localhost as a development exception, while 127.0.0.1 is
// rejected as an invalid RP ID by Chromium's real credential APIs.
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const parsedBaseURL = new URL(baseURL);
const serverHost = parsedBaseURL.hostname;
const serverPort = Number(parsedBaseURL.port || (parsedBaseURL.protocol === 'https:' ? 443 : 80));
const database = process.env.DB_DATABASE ?? 'retroboards_e2e';
const rateLimitPath = process.env.RATELIMIT_PATH ?? path.join(repoRoot, 'storage', 'ratelimit-e2e');
const packagesPath = process.env.PACKAGES_STORAGE_PATH ?? path.join(repoRoot, 'storage', 'packages-e2e');
const skipWebServer = process.env.E2E_SKIP_WEBSERVER === '1';
const browserChannel = process.env.E2E_BROWSER_CHANNEL?.trim() || undefined;
// Opt-in OS colour scheme for a whole run (RB_COLOR_SCHEME=dark). Members on the
// default `system` theme follow it, so one run covers the dark register.
const colorScheme = process.env.RB_COLOR_SCHEME === 'dark' ? 'dark' as const
  : process.env.RB_COLOR_SCHEME === 'light' ? 'light' as const : undefined;
const appKey = process.env.APP_KEY?.trim() || '0000000000000000000000000000000000000000000000000000000000000000';
const openAiApiKey = process.env.OPENAI_API_KEY?.trim() || 'browser-thread-intelligence-dummy-credential';

process.env.APP_KEY = appKey;
process.env.OPENAI_API_KEY = openAiApiKey;

const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
);

// The checks measure lines, and on Linux the interface font can be any font, so the
// browser gets a known one there (fonts.conf). A FONTCONFIG_FILE of your own wins.
const fontconfig = process.env.FONTCONFIG_FILE
  ?? (process.platform === 'linux' && existsSync('/etc/fonts/fonts.conf') ? path.join(__dirname, 'fonts.conf') : undefined);

export default defineConfig({
  testDir: __dirname,
  outputDir: process.env.RB_EVIDENCE_DIR
    ? path.resolve(repoRoot, process.env.RB_EVIDENCE_DIR, '.artifacts')
    : path.join(repoRoot, 'docs/evidence/browser/.artifacts'),
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    baseURL,
    channel: browserChannel,
    colorScheme,
    launchOptions: fontconfig ? { env: { ...inheritedEnv, FONTCONFIG_FILE: fontconfig } } : undefined,
    // The spec writes its own named screenshots; disable Playwright's automatic ones.
    screenshot: 'off',
    trace: 'off',
  },
  // The app uses HTTP locally, so the session cookie must not require Secure; mail
  // is captured in-memory. The DB is already migrated + seeded by prepare.sh.
  webServer: skipWebServer ? undefined : {
    command: `php ${uploadArgs} -S ${serverHost}:${serverPort} -t public public/index.php`,
    cwd: repoRoot,
    env: {
      ...inheritedEnv,
      APP_KEY: appKey,
      OPENAI_API_KEY: openAiApiKey,
      DB_DATABASE: database,
      RATELIMIT_PATH: rateLimitPath,
      PACKAGES_STORAGE_PATH: packagesPath,
      SESSION_SECURE: 'false',
      MAIL_DRIVER: 'array',
      APP_URL: baseURL,
      WEBHOOK_ALLOW_HTTP: 'true',
      WEBHOOK_ALLOWED_PRIVATE_CIDRS: '127.0.0.1/32',
    },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});

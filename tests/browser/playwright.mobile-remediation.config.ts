import { defineConfig } from '@playwright/test';
import recovery from './playwright.draft-recovery.config';

export default defineConfig({
  ...recovery,
  testMatch: ['composer-phase3-journeys.spec.ts', 'composer-phase3-tools.spec.ts', '*-phase3-drafts.spec.ts', 'draft-recovery.spec.ts', 'server-drafts.spec.ts', 'thread-mobile-recovery.spec.ts', 'resumed-draft-completion.spec.ts', 'mobile-account-menu.spec.ts', 'mobile-board-topic.spec.ts'],
});

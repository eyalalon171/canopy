import { defineConfig } from '@playwright/test';

/** End-to-end tests drive the built app (`out/`) with Playwright's Electron support (sprint 1.2, P10). */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 5_000 },
  workers: 1,
  reporter: process.env['CI'] === undefined ? 'list' : [['list'], ['github']],
});

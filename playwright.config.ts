import { defineConfig } from '@playwright/test';

/** End-to-end tests drive the built app (`out/`) with Playwright's Electron support (sprint 1.2, P10). */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 5_000 },
  workers: 1,
  // No retries (maintainer, 2026-12-13, sprint 4.4): a test that fails while the code is right is a flake, and gets a
  // row and a fix (CLAUDE.md → *Toolchain*). A pass on a retry would hide it.
  retries: 0,
  reporter: process.env['CI'] === undefined ? 'list' : [['list'], ['github']],
});

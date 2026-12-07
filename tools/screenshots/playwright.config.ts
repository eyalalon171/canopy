import { defineConfig } from '@playwright/test';

/**
 * The README's screenshots (sprint 4.2, P3): `pnpm screenshots` builds the app, then runs this config.
 * Outside `pnpm e2e`'s test folder, so CI never runs it; it rewrites `docs/images/`.
 */
export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'list',
});

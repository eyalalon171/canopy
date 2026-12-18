import { defineConfig } from '@playwright/test';

/** End-to-end tests drive the built app (`out/`) with Playwright's Electron support (sprint 1.2, P10). */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // T4-68: `toPass` looks every 50 ms, where its own intervals are 100, 250 and 500 ms, then a look every second.
  expect: { timeout: 5_000, toPass: { intervals: [50] } },
  // Measured on an Apple silicon Mac (14 cores), the whole suite (sprint 4.4, P11): 5.5 min at 1 worker, 2.8 at 2, 1.9
  // at 3, 1.5 at 4. Each spec file runs in one worker, with its own temporary folder, data folders and sockets. GitHub's
  // runners (3 or 4 cores), where the release's tag run drives the builds, get 2: a loaded runner is where T4-29's and
  // T5-95's races showed. `ci:report`'s scrubbed environment has no `CI`, so the gate runs at 4.
  workers: process.env['CI'] === undefined ? 4 : 2,
  // No retries (maintainer, 2026-12-13, sprint 4.4): a test that fails while the code is right is a flake, and gets a
  // row and a fix (CLAUDE.md → *Toolchain*). A pass on a retry would hide it.
  retries: 0,
  // Sprint 4.4, P7: every test's time, slowest first, in `test-results/e2e-timings.txt` (`e2e/timings.ts`).
  reporter:
    process.env['CI'] === undefined
      ? [['list'], ['./e2e/timings.ts']]
      : [['list'], ['github'], ['./e2e/timings.ts']],
});

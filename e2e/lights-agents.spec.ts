/**
 * Lights for a background agent (T1-9) and an Esc before the first registry read (T1-6), sprint 1.6: the built app,
 * its own temporary app data, and the fake `claude` (`e2e/fake-agent/claude`) replaying the sequences measured in the
 * sprint's trials. Its own file, beside `canopy.spec.ts`, as other sprints ran at the same time (sprint 1.6, Parallel
 * work).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { launchCanopy, type Run } from './app';

let work = '';
let repo = '';
let run: Run | undefined;

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-e2e-'));
  repo = join(work, 'agents-repo');
  execFileSync('git', ['init', '-q', repo]);
});

test.afterEach(async () => {
  await run?.app.close();
  run = undefined;
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);

/** Types a line into a session's terminal, as the user would. */
async function type(page: Page, key: string, line: string): Promise<void> {
  await terminal(page, key).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

/** Launches the app with a fresh data folder, adds the repo and starts one session, `s1`. */
async function oneSession(name: string): Promise<Page> {
  run = await launchCanopy({
    data: join(work, `data-${name}`),
    pick: repo,
    claudeConfigDir: join(work, `claude-config-${name}`),
  });
  const { page } = run;
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('fake agent ready');
  return page;
}

test("a background agent's light: background through its own hooks and after its prompt (T1-9)", async () => {
  const page = await oneSession('agent');

  // The turn ends with the agent running, and the agent's tool calls follow: still background, not working.
  await type(page, 's1', 'agent');
  await expect(session(page, 's1').locator('.session-label')).toHaveText(
    'start a background agent',
  );
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  await page.waitForTimeout(600);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');

  // Its permission prompt needs you; approving it goes back to background, as the turn is over.
  await type(page, 's1', 'agentask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  await page.waitForTimeout(600);
  await type(page, 's1', 'agentok');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  await page.waitForTimeout(600);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');

  // Its end wakes the session, whose next Stop lists nothing: the turn ended (seen, so idle).
  await type(page, 's1', 'agentdone');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
});

test('an Esc so early that the registry is idle before the prompt arrives leaves working (T1-6)', async () => {
  const page = await oneSession('esc');

  await type(page, 's1', 'escearly');
  await expect(session(page, 's1').locator('.session-label')).toHaveText('stopped at once');
  // No hook and no registry change ends it: the registry's idle held for a second after the prompt does.
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle', { timeout: 2_500 });
});

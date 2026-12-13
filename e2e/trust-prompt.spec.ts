/**
 * Claude Code's folder-trust prompt lights *needs you* (T1-18): the built app, its own temporary app data, and the fake
 * `claude` (`e2e/fake-agent/claude`) drawing the prompt's real bytes and replaying what T1-18's trial measured on
 * 2.1.346: nothing at all while it shows, and once trusted the input box, the registry entry and `SessionStart`.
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
  repo = join(work, 'trust-repo');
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

/** Launches the app with a fake `claude` that asks for trust, adds the repo and starts one session, `s1`. */
async function atTrustPrompt(name: string): Promise<Page> {
  run = await launchCanopy({
    data: join(work, `data-${name}`),
    pick: repo,
    claudeConfigDir: join(work, `claude-config-${name}`),
    env: { CANOPY_FAKE_CLAUDE_TRUST: 'ask' },
  });
  const { page } = run;
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText(
    'Yes, I trust this folder',
  );
  return page;
}

test('needs you while the folder-trust prompt shows, idle once the folder is trusted (T1-18)', async () => {
  const page = await atTrustPrompt('yes');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  // A window that must pass (sprint 4.4, P8): it stays so, as nothing else comes while the prompt waits.
  await page.waitForTimeout(600);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');

  // Yes, I trust this folder: the session starts, and has had no turn yet.
  await terminal(page, 's1').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('fake agent ready');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  // From there it is any session: a prompt works, and a second session in the folder, trusted now, never asks.
  await page.keyboard.type('work');
  await page.keyboard.press('Enter');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in trust-repo' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(terminal(page, 's2').locator('.xterm-rows')).toContainText('fake agent ready');
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
});

test('No, exit at the folder-trust prompt ends the session (T1-18)', async () => {
  const page = await atTrustPrompt('no');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  await terminal(page, 's1').click();
  await page.keyboard.press('Enter');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText(
    "Claude Code didn't start because this folder isn't trusted.",
  );
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'exited');
});

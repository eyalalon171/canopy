/**
 * Lights for a background agent (T1-9) and an Esc before the first registry read (T1-6), sprint 1.6; the seen light
 * (sprint 2.14); and a conversation's start, new or resumed (T2-29): the built app, its own temporary app data, and the
 * fake `claude` (`e2e/fake-agent/claude`) replaying the sequences measured in the sprints' trials. Its own file, beside
 * `canopy.spec.ts`, as other sprints ran at the same time (sprint 1.6, Parallel work).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { expectCardLabel, launchCanopy, type Run } from './app';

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
  await expectCardLabel(session(page, 's1'), 'start a background agent');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  // A window that must pass (sprint 4.4, P8): the agent's own hooks never make it working.
  await page.waitForTimeout(600);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');

  // Its permission prompt needs you; approving it goes back to background, as the turn is over.
  await type(page, 's1', 'agentask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  // A race-maker (sprint 4.4, P8): main's registry read sees the prompt before the approval.
  await page.waitForTimeout(600);
  await type(page, 's1', 'agentok');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  // A window that must pass (sprint 4.4, P8): approved, it stays background.
  await page.waitForTimeout(600);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');

  // Its end wakes the session, whose next Stop lists nothing: the turn ended, and seen (sprint 2.14).
  await type(page, 's1', 'agentdone');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');
});

test('an Esc so early that the registry is idle before the prompt arrives leaves working (T1-6)', async () => {
  const page = await oneSession('esc');

  await type(page, 's1', 'escearly');
  await expectCardLabel(session(page, 's1'), 'stopped at once');
  // No hook and no registry change ends it: the registry's idle held for a second after the prompt does. The turn
  // ended while seen (sprint 2.14).
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen', { timeout: 2_500 });
});

test('a finished turn stays green once seen: a green ring, until /clear makes it grey (sprint 2.14)', async () => {
  const page = await oneSession('seen');

  // A second session in the same folder, never prompted, to look at while s1's turn ends.
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in agents-repo' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(where).toBeHidden();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');

  await session(page, 's1').locator('.session-select').click();
  await type(page, 's1', 'work');
  await type(page, 's1', 'later');
  // `later` sends its `Stop` 1.5 s on, and that `Stop` ends the turn, as `work` sets the registry busy (T5-11). A
  // `Stop` that landed after `compact` below would end the compaction at once, so `compact` also waits until it's
  // past: before T5-11 the held idle (T1-6) ended the turn at 1 s, ahead of it.
  const stopSent = Date.now() + 1_500;
  await session(page, 's2').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'finished');

  // Seen in Claude: the green ring on the dot, the edge bar and the pill, not idle's grey.
  await session(page, 's1').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');
  await expect(session(page, 's1').locator('.light')).toHaveClass(/\blight-seen\b/);
  await expect(session(page, 's1').locator('.light')).not.toHaveClass(/\blight-idle\b/);
  await expect(session(page, 's1').locator('.light')).toHaveCSS(
    'border-top-color',
    'rgb(137, 209, 133)',
  );
  await expect(session(page, 's1').locator('.light-edge')).toHaveClass(/\blight-edge-seen\b/);
  await expect(page.locator('.pane-header .light-pill')).toHaveText('Seen');
  await expect(page.locator('.pane-header .light-pill')).toHaveClass(/\blight-pill-seen\b/);
  // The session never prompted is still grey.
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');

  // `/compact` keeps the conversation: working, then seen again. A race-maker (sprint 4.4, P8): the turn's end is
  // read before the compaction starts.
  await page.waitForTimeout(Math.max(0, stopSent + 300 - Date.now()));
  await type(page, 's1', 'compact');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen', { timeout: 5_000 });

  // `/clear` starts a conversation with no turn yet: grey.
  await type(page, 's1', 'clear');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(session(page, 's1').locator('.light')).toHaveClass(/\blight-idle\b/);
});

test('a reopened session that /clears before any prompt goes grey, and a /resume stays seen (T2-29)', async () => {
  const page = await oneSession('restart');
  // A conversation from before, with a turn, for /resume to switch to.
  const older = '99999999-9999-4999-8999-999999999999';
  const conversations = join(work, 'claude-config-restart', 'fake-conversations');
  mkdirSync(conversations, { recursive: true });
  writeFileSync(join(conversations, older), 'an older task\n');

  await type(page, 's1', 'work');
  await type(page, 's1', 'done');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');

  // Reopened: `--resume`, whose `SessionStart` (`source: resume`) changes no state in main. Seen, as it has a turn.
  await session(page, 's1').getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'exited');
  await session(page, 's1').getByRole('button', { name: 'Reopen' }).click();
  const key = (await page.locator('.session').getAttribute('data-session-key')) ?? '';
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText('fake agent resumed');
  await expect(session(page, key)).toHaveAttribute('data-light', 'seen');

  // `/clear` before any prompt: main's state stays `idle`, so no state comes; the new conversation it reports is
  // grey (2.14's accepted gap: it stayed seen).
  await type(page, key, 'clear');
  await expect(session(page, key)).toHaveAttribute('data-light', 'idle');
  await expect(session(page, key).locator('.light')).toHaveClass(/\blight-idle\b/);
  await expect(page.locator('.pane-header .light-pill')).toHaveText('Idle');

  // `/resume` of a conversation with turns, before any prompt: seen, the green ring (2.14's other gap: grey).
  await type(page, key, `resume ${older}`);
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText('earlier: an older task');
  await expect(session(page, key)).toHaveAttribute('data-light', 'seen');
  await expect(session(page, key).locator('.light')).toHaveClass(/\blight-seen\b/);
  await expect(page.locator('.pane-header .light-pill')).toHaveText('Seen');
});

/**
 * What sessions ask Canopy to do (sprint 5.11; ADR 0021, amended): a tool that acts makes an ask, which waits in the
 * sidebar's top bar for the user's *Confirm*, and answers at once. Nothing happens before *Confirm*: a declined
 * `start_session` leaves no worktree, branch or session behind (the plans brief's criterion), and a confirmed one makes
 * the worktree and starts a session there with its prompt typed and not sent. The outcome reaches the asking session as
 * a notice from Canopy. The action tools are left out of the session's allow list. The built app, its own app data and
 * the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { launchCanopy } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: config,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-act-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('start_session: nothing until Confirm, nothing left by Decline, a session with its prompt typed on Confirm', async () => {
  const repo = join(work, 'act-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'act-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
        },
      ],
    }),
  );

  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    // Its row first: only the selected session's terminal shows.
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const branch = 'task-t9-asked';
  const folder = join(work, `act-repo-${branch}`);
  const nothingMade = () => {
    expect(git(repo, 'branch', '--list', branch)).toBe('');
    expect(existsSync(folder)).toBe(false);
  };

  // A session in the repo's folder, which asks.
  await page.getByRole('button', { name: 'New session in act-repo' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');

  // Its --settings allows the read tools and leaves the tools that act to the window's Confirm.
  await type('s1', 'allowed');
  await expect(terminal('s1')).toContainText('mcp__canopy__sessions');
  await expect(terminal('s1')).toContainText('allowed:');
  await expect(terminal('s1')).not.toContainText('mcp__canopy__start_session');

  // A refused ask makes nothing to confirm.
  await type('s1', 'api start_session {"where":"worktree","branch":"nope"}');
  await expect(terminal('s1')).toContainText(
    'api error: No worktree of this repo has nope checked out.',
  );
  await expect(asks).toHaveCount(0);

  // An ask waits in the top bar, saying exactly what will happen; the tool has answered, and nothing exists yet.
  const ask = JSON.stringify({ where: 'new_worktree', branch, prompt: '/task start T9' });
  await type('s1', `api start_session ${ask}`);
  await expect(terminal('s1')).toContainText(
    "api: waiting for the user's OK in Canopy: Start a session in a new worktree of act-repo",
  );
  await expect(asks).toContainText('Start a session in a new worktree of act-repo');
  await expect(asks).toContainText(`New branch ${branch}, from main`);
  await expect(asks).toContainText(`Folder: ${folder}`);
  await expect(asks).toContainText('Its prompt, typed and not sent: /task start T9');
  nothingMade();
  await expect(session('s2')).toHaveCount(0);

  // Decline: the ask goes, nothing is made, and the asking session is told.
  await asks.getByRole('button', { name: 'Decline' }).click();
  await expect(asks).toHaveCount(0);
  await expect(terminal('s1')).toContainText('Message from @Canopy: The user declined');
  nothingMade();
  await expect(session('s2')).toHaveCount(0);

  // Asked again and confirmed: the worktree on its new branch, a session there with its prompt typed and not sent.
  await type('s1', `api start_session ${ask}`);
  await expect(asks).toContainText('Start a session in a new worktree of act-repo');
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await expect(asks).toHaveCount(0);
  await expect(session('s2')).toBeVisible();
  await expect(terminal('s2')).toContainText('> /task start T9', { timeout: 10_000 });
  expect(git(repo, 'branch', '--list', '--format=%(refname:short)', branch).trim()).toBe(branch);
  expect(git(folder, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe(branch);
  // Not sent: no turn started from it, so it labels nothing.
  await expect(session('s2').locator('.session-label')).toHaveText('Session 2');
  await expect(session('s2')).toHaveAttribute('data-light', 'idle');
  // The other session runs on the new branch.
  await type('s1', 'api sessions');
  await expect(terminal('s1')).toContainText(`api: other repo=act-repo branch=${branch}`);
  await expect(terminal('s1')).toContainText(
    'Message from @Canopy: The user confirmed a session in a new worktree',
  );

  await app.close();
});

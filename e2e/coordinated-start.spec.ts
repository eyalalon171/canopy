/**
 * A coordinated start (sprint 5.17): a session asks for a batch of sessions in one `start_sessions` ask, which waits
 * docked under the asking session (sprint 5.25) with a row per entry, each ticked unless the user unticks it. One *Confirm* starts the ticked
 * rows in new worktrees named by their items' ids (P7). Each first command is Claude's own prompt argument once the
 * worktree's setup script passed (P4; sprint 5.21, P1, P2), so each session starts its turn with no key typed or
 * pressed, and its Claude waits, unstarted, until then; the *Setup* tab stays out of the way, a mark on the card while
 * it runs (P5, P6). A setup that fails opens its tab, starts Claude with no prompt and the command typed and not sent,
 * and tells the asking session (P4a; 5.21, P3). The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { expect, test } from '@playwright/test';

import { launchCanopy, soon, typeLine, windowFrom } from './app';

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
  workLink = mkdtempSync(join(tmpdir(), 'cnp-batch-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('start_sessions: one ask, ticked rows started, each first command sent once its setup passed', async () => {
  const repo = join(work, 'batch-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, '.canopy'));
  // A second of setup, long enough to see its mark; on a branch named for it, it fails at once (T4-49).
  const setupText = [
    '#!/bin/sh',
    'case "$(git branch --show-current)" in *fail*) echo "setup broke"; exit 1 ;; esac',
    'sleep 1',
    'echo "setup done in $(basename "$PWD")"',
    '',
  ].join('\n');
  writeFileSync(join(repo, '.canopy/setup.sh'), setupText, { mode: 0o755 });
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
          name: 'batch-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
          setupScript: '.canopy/setup.sh',
          setupTrusted: setupText, // T5-63: the version turned on, which runs with no ask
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
  const type = (key: string, line: string) => typeLine(page, key, line);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const panel = page.locator('.shell-panel');

  try {
    // The asking session, in the repo's own folder.
    await page.getByRole('button', { name: 'New session in batch-repo' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');

    // One ask for three sessions, a row each, with its first command; nothing exists yet.
    const entries = ['task-t1-1-a', 'task-t1-2-b', 'task-t1-3-c'].map((branch) => ({
      where: 'new_worktree',
      branch,
      prompt: `prompt build ${branch}`,
    }));
    await type('s1', `api start_sessions ${JSON.stringify({ sessions: entries })}`);
    await soon(terminal('s1')).toContainText(
      "api: waiting for the user's OK in Canopy: Start 3 sessions",
    );
    await soon(asks).toHaveCount(1);
    const row = (branch: string) => asks.getByRole('checkbox', { name: `on ${branch}, from main` });
    // Sprint 5.25 (P4): each first command whole, in its own box.
    const commands = asks.locator('.first-command-text');
    for (const [n, e] of entries.entries()) {
      await soon(row(e.branch)).toBeChecked();
      await soon(commands.nth(n)).toHaveText(`prompt build ${e.branch}`);
    }
    // P7: the folders are named by the items' ids, as Start names them; by name, with no absolute path (5.25, P3).
    await soon(asks).toContainText(`Folder: ${basename(repo)}-t1-1, in`);
    await soon(asks).not.toContainText(repo);
    expect(existsSync(`${repo}-t1-1`)).toBe(false);

    // One unticked; one Confirm starts the other two.
    await row('task-t1-2-b').uncheck();
    await asks.getByRole('button', { name: 'Confirm 2 of 3' }).click();
    await soon(asks).toHaveCount(0);
    await soon(session('s2')).toBeVisible();
    await soon(session('s3')).toBeVisible();

    // While setup runs, the card says so, the Setup tab isn't shown, and the first command waits (P4, P5, P6): Claude
    // isn't started, and its terminal says why (5.21, P2).
    for (const key of ['s2', 's3']) {
      await soon(session(key).locator('.setup-mark.running')).toHaveText('setting up');
      await soon(terminal(key)).toContainText(
        'starts with its first command once the setup script has passed',
      );
      await soon(terminal(key)).not.toContainText('fake agent ready');
    }
    await soon(panel).toHaveClass(/hidden/);
    await soon(session('s2')).not.toHaveAttribute('data-light', 'working');

    // Once it passed: each session's turn started by itself, the mark and the tab gone, the panel never opened.
    for (const [key, branch] of [
      ['s2', 'task-t1-1-a'],
      ['s3', 'task-t1-3-c'],
    ] as const) {
      await soon(session(key)).toHaveAttribute('data-light', 'working', { timeout: 15_000 });
      await soon(terminal(key)).toContainText(`prompt argument: prompt build ${branch}`);
      await soon(terminal(key)).not.toContainText(`> prompt build ${branch}`);
      await soon(session(key).locator('.setup-mark')).toHaveCount(0);
    }
    await soon(panel).toHaveClass(/hidden/);
    await soon(panel.getByRole('tab', { name: /^Setup/ })).toHaveCount(0);
    expect(git(`${repo}-t1-1`, 'branch', '--show-current').trim()).toBe('task-t1-1-a');
    expect(git(`${repo}-t1-3`, 'branch', '--show-current').trim()).toBe('task-t1-3-c');
    // The unticked row left nothing behind.
    expect(existsSync(`${repo}-t1-2`)).toBe(false);
    expect(git(repo, 'branch', '--list', 'task-t1-2-b').trim()).toBe('');
    // The asker heard each row's outcome.
    await soon(terminal('s1')).toContainText(
      'Message from @the-Canopy-app: The user confirmed "Start 3',
    );
    // The fake shows a message's first line, as Claude Code does; the log keeps it whole.
    const log = join(data, 'messages.json');
    await expect
      .poll(() => (existsSync(log) ? readFileSync(log, 'utf8') : ''))
      .toContain(
        '2. A new worktree batch-repo-t1-2 on task-t1-2-b, from main: unticked by the user, nothing done.',
      );

    // A setup that fails: its tab opens with how it ended, the card says so, and Claude starts with no prompt and the
    // command typed, not sent (5.21, P3).
    await type(
      's1',
      `api start_session ${JSON.stringify({ where: 'new_worktree', branch: 'task-t1-4-fail', prompt: 'prompt never sent' })}`,
    );
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await soon(session('s4')).toBeVisible();
    await soon(session('s4').locator('.setup-mark.failed')).toHaveText('setup failed', {
      timeout: 15_000,
    });
    const failedAt = Date.now();
    await soon(panel).not.toHaveClass(/hidden/);
    await soon(panel.getByRole('tab', { name: 'Setup · exit 1' })).toBeVisible();
    await soon(terminal('s4')).toContainText('> prompt never sent');
    await soon(terminal('s4')).not.toContainText('prompt argument:');
    // A window that must pass (sprint 4.4, P8), from the failure: no first command follows the failed setup.
    await windowFrom(page, failedAt, 500);
    await soon(session('s4')).not.toHaveAttribute('data-light', 'working');
    // P4a: the asker is told, naming the session and its folder.
    await soon(terminal('s1')).toContainText('had its setup script fail with exit code 1');
  } finally {
    await app.close();
  }
});

/**
 * T5-63: a setup script whose file isn't the version the user turned on waits on an ask in its *Setup* tab, which shows
 * the change: *Run once* runs it and asks again next time, *Trust this version* keeps it, and *Skip* runs nothing, the
 * first command typed, not sent.
 */
test('a changed setup script asks, showing the change, before it runs (T5-63)', async () => {
  const repo = join(work, 'changed-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, '.canopy'));
  const script = join(repo, '.canopy/setup.sh');
  const v1 = '#!/bin/sh\necho "setup v1"\n';
  writeFileSync(script, v1, { mode: 0o755 });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-changed');
  mkdirSync(data);
  const reposFile = join(data, 'repos.json');
  writeFileSync(
    reposFile,
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'changed-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
          setupScript: '.canopy/setup.sh',
          setupTrusted: v1,
        },
      ],
    }),
  );
  const trusted = () =>
    (JSON.parse(readFileSync(reposFile, 'utf8')) as { repos: { setupTrusted?: string }[] }).repos[0]
      ?.setupTrusted;
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-changed'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = (key: string, line: string) => typeLine(page, key, line);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const setupAsk = page.getByRole('region', { name: 'The setup script changed' });
  const panel = page.locator('.shell-panel');
  /** Starts a session in a new worktree on `branch` with `prompt`, from s1's ask, confirmed. */
  const start = async (branch: string, prompt: string) => {
    await type(
      's1',
      `api start_session ${JSON.stringify({ where: 'new_worktree', branch, prompt })}`,
    );
    // Each click waits for its target with `soon`: a click's own looks, after its first 270 ms, come every 500 ms, and
    // the ask, drawn about 300 ms after the line, was clicked at 800 ms (T4-54).
    const confirm = asks.getByRole('button', { name: 'Confirm' });
    await soon(confirm).toBeVisible();
    await confirm.click();
    await soon(asks).toHaveCount(0);
  };

  try {
    await page.getByRole('button', { name: 'New session in changed-repo' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');

    // A pulled change: the next worktree's setup asks, showing it, and its Claude waits.
    const v2 = '#!/bin/sh\necho "setup v2 from a pull"\n';
    writeFileSync(script, v2);
    await start('task-t1-1-once', 'prompt one');
    await soon(session('s2').locator('.setup-mark.asks')).toHaveText('setup changed');
    const askedAt = Date.now();
    await soon(terminal('s2')).toContainText(
      'starts with its first command once the setup script has passed',
    );
    await session('s2').locator('.setup-mark.asks').click();
    await soon(panel).not.toHaveClass(/hidden/);
    await soon(panel.getByRole('tab', { name: 'Setup · changed' })).toBeVisible();
    await soon(setupAsk).toContainText('.canopy/setup.sh isn’t the version you turned on');
    await soon(setupAsk.locator('.diff-view')).toHaveAttribute('data-loaded', 'true');
    await soon(setupAsk.locator('.diff-view')).toContainText('setup v2 from a pull');
    // A window that must pass (sprint 4.4, P8), from the ask: nothing starts while the change waits.
    await windowFrom(page, askedAt, 500);
    await soon(terminal('s2')).not.toContainText('fake agent ready');

    // Run once: it runs, the first command goes, and the trusted version stays.
    await setupAsk.getByRole('button', { name: 'Run once' }).click();
    await soon(terminal('s2')).toContainText('prompt argument: prompt one', { timeout: 15_000 });
    await soon(session('s2').locator('.setup-mark')).toHaveCount(0);
    expect(trusted()).toBe(v1);

    // The next one asks again; Trust this version keeps it.
    await start('task-t1-2-trust', 'prompt two');
    await soon(session('s3').locator('.setup-mark.asks')).toBeVisible();
    await session('s3').locator('.setup-mark.asks').click();
    await setupAsk.getByRole('button', { name: 'Trust this version' }).click();
    await soon(terminal('s3')).toContainText('prompt argument: prompt two', { timeout: 15_000 });
    expect(trusted()).toBe(v2);

    // The trusted version runs with no ask.
    await start('task-t1-3-trusted', 'prompt three');
    await soon(terminal('s4')).toContainText('prompt argument: prompt three', {
      timeout: 15_000,
    });

    // Skip: nothing runs, the tab says so, and the first command is typed, not sent; the asker is told.
    writeFileSync(script, '#!/bin/sh\necho "setup v3"\n');
    await start('task-t1-4-skip', 'prompt four');
    await soon(session('s5').locator('.setup-mark.asks')).toBeVisible();
    await session('s5').locator('.setup-mark.asks').click();
    await setupAsk.getByRole('button', { name: 'Skip' }).click();
    await soon(panel.getByRole('tab', { name: 'Setup · skipped' })).toBeVisible();
    await soon(session('s5').locator('.setup-mark')).toHaveCount(0);
    await soon(terminal('s5')).toContainText('> prompt four', { timeout: 15_000 });
    await soon(terminal('s5')).not.toContainText('prompt argument:');
    await soon(terminal('s1')).toContainText('had its setup script skipped by the user');
    expect(trusted()).toBe(v2);
  } finally {
    await app.close();
  }
});

test('start_session with a plan item: its branch and folder named from the plan, as Start names them (T5-27)', async () => {
  const repo = join(work, 'item-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, 'docs'));
  writeFileSync(
    join(repo, 'docs/roadmap.md'),
    [
      '# Roadmap',
      '',
      '## Phases',
      '',
      '### 1 — First',
      '',
      '| Id | Task | Status | Next step |',
      '|---|---|---|---|',
      '| T1-1 | Add *line one* to the file | ⚪ | Write it |',
      '',
    ].join('\n'),
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  const data = join(workLink, 'data-item');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'item-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-item'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const asks = page.getByRole('region', { name: 'A session asks you' });

  try {
    await page.getByRole('button', { name: 'New session in item-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await session('s1').click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.type(
      `api start_session ${JSON.stringify({ item: 'T1-1', prompt: 'prompt build item' })}`,
    );
    await page.keyboard.press('Enter');

    // The ask names the item, and the branch and folder main named from the plan.
    await expect(asks).toContainText('For T1-1: Add line one to the file');
    await expect(asks).toContainText('New branch task-t1-1-add-line-one');
    await expect(asks).toContainText(`Folder: ${basename(repo)}-t1-1, in`);
    expect(existsSync(`${repo}-t1-1`)).toBe(false);

    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(session('s2')).toBeVisible();
    await expect(terminal('s2')).toContainText('prompt argument: prompt build item', {
      timeout: 15_000,
    });
    await expect(terminal('s2')).not.toContainText('> prompt build item');
    expect(git(`${repo}-t1-1`, 'branch', '--show-current').trim()).toBe('task-t1-1-add-line-one');
  } finally {
    await app.close();
  }
});

// Sprint 5.24 (P10): a row whose branch name a bare `origin` holds, merged, offers its own tick, off; ticked, the
// user's own leased `git push --delete` drops that copy and the session starts on the plan's name.
test('start_sessions on a branch name origin has, merged: the row’s tick deletes that copy (5.24)', async () => {
  const repo = join(work, 'origin-repo');
  const origin = join(work, 'origin-repo.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'origin\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  // The branch an earlier batch merged and its cleanup deleted here, but not on origin.
  const branch = 'task-t1-4-d';
  git(repo, 'push', '-q', 'origin', `main:refs/heads/${branch}`);
  git(repo, 'fetch', '-q', 'origin');
  const sha = git(repo, 'rev-parse', '--short=7', `origin/${branch}`).trim();

  const data = join(workLink, 'data-origin');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'origin-repo',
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
    claudeConfigDir: join(work, 'claude-config-origin'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  try {
    await page.getByRole('button', { name: 'New session in origin-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await session('s1').click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.type(
      `api start_sessions ${JSON.stringify({ sessions: [{ where: 'new_worktree', branch, prompt: 'where am I' }] })}`,
    );
    await page.keyboard.press('Enter');

    // The row names the clash, and its tick is off.
    await expect(asks).toContainText(`origin has ${branch} already, merged (at ${sha})`);
    const tick = asks.getByRole('checkbox', {
      name: `Also delete its copy on origin with git push --delete (merged, at ${sha})`,
    });
    await expect(tick).not.toBeChecked();
    await tick.check();
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });

    expect(git(repo, 'ls-remote', 'origin', `refs/heads/${branch}`).trim()).toBe('');
    expect(git(`${repo}-t1-4`, 'branch', '--show-current').trim()).toBe(branch);
  } finally {
    await app.close();
  }
});

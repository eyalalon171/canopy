/**
 * A repo listed by a path through a link (T5-92, T5-89), as macOS's temporary folder `/var/folders/…` is a link to
 * `/private/var/…`: git spells its worktrees by their real path, the sidebar by the one Canopy made them by. A worktree a
 * session's `start_session` makes shows once, holding its session, and a second session asked into it joins that row;
 * its `remove_worktree` takes the group and its ended cards from the sidebar (maintainer, 2026-12-13). Plans' *Start*
 * and *New session* on an existing worktree start in its row too (T5-94). The built app, its own app data and the fake
 * `claude`.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { launchCanopy, ROOT } from './app';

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
  // App data under the temporary folder as given, so the sockets' paths stay short; git under its real path.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-lnk-'));
  work = realpathSync(workLink);
  // `via` links back to the folder it's in, so a repo is listed through a link on any system (T5-85's unit tests).
  symlinkSync(work, join(work, 'via'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('a worktree an ask makes in a repo listed through a link shows once, with its sessions, and goes when removed', async () => {
  const repo = join(work, 'lk-repo');
  const listed = join(workLink, 'via', 'lk-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const origin = join(work, 'lk-origin.git');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');

  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: listed,
          name: 'lk-repo',
          worktrees: 'ask',
          // As T4-27's repo: worktrees git lists are added at once, so a listing before the session's start marks one.
          found: 'add',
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
    pick: listed,
    claudeConfigDir: join(work, 'claude-config'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const confirmed = async (line: string, title: string) => {
    await type('s1', line);
    await expect(asks).toContainText(title);
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(asks).toHaveCount(0);
  };
  // The repo's own folder has a heading too once a worktree sits beside it: not counted.
  const rows = page.locator(`.repo[data-repo="${listed}"] .worktree:not(.own)`);

  await page.getByRole('button', { name: 'New session in lk-repo' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');

  // T5-92: a new worktree, made by the listed spelling. Its row is that spelling's, not gone, and holds its session;
  // git's spelling gets no second row once the worktrees are read again.
  const branch = 'task-t9-linked';
  const folder = join(workLink, 'via', `lk-repo-${branch}`);
  await confirmed(
    `api start_session ${JSON.stringify({ where: 'new_worktree', branch })}`,
    'Start a session in a new worktree of lk-repo',
  );
  await expect(terminal('s2')).toContainText('fake agent ready');
  const row = page.locator(`.worktree[data-worktree="${folder}"]`);
  await expect(row.locator('.gone-chip')).toHaveCount(0);
  await expect(row.locator('.session[data-session-key="s2"]')).toBeVisible();
  await expect(row.locator('.worktree-new-session')).toBeVisible();
  await expect(rows).toHaveCount(1);

  // A second session asked into it by its branch, which git names by its real path: the same row.
  await confirmed(
    `api start_session ${JSON.stringify({ where: 'worktree', branch })}`,
    `Start a session in lk-repo’s worktree on ${branch}`,
  );
  await expect(terminal('s3')).toContainText('fake agent ready');
  await expect(row.locator('.session[data-session-key="s3"]')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(page.locator('.gone-chip')).toHaveCount(0);

  // T5-89: merged (origin/main is its head) and clean, removed. Its sessions end first, and the group goes with their
  // cards, with no refresh of the window's own.
  git(repo, 'fetch', '-q', 'origin');
  await confirmed(
    `api remove_worktree ${JSON.stringify({ branch })}`,
    `Remove lk-repo’s worktree on ${branch}`,
  );
  await expect(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: The user confirmed: the worktree',
  );
  expect(existsSync(join(work, `lk-repo-${branch}`))).toBe(false);
  await expect(session('s2')).toHaveCount(0);
  await expect(session('s3')).toHaveCount(0);
  await expect(rows).toHaveCount(0);
  await expect(page.locator('.gone-chip')).toHaveCount(0);
  await expect(session('s1')).toBeVisible();

  await app.close();
});

test('Plans’ Start and New session on an existing worktree start in its row, in a repo listed through a link (T5-94)', async () => {
  const repo = join(work, 'lx-repo');
  const listed = join(workLink, 'via', 'lx-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  // T2-16's branch, checked out in a worktree git spells by its real path; its row has the listed spelling, as one
  // Canopy made.
  const branch = 'task-t2-16-wrap-files';
  git(repo, 'worktree', 'add', '-q', '-b', branch, join(work, 'lx-repo-t2-16'));
  const folder = join(workLink, 'via', 'lx-repo-t2-16');

  const data = join(workLink, 'data-lx');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: listed,
          name: 'lx-repo',
          worktrees: 'ask',
          found: 'add',
          added: [folder],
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
    pick: listed,
    claudeConfigDir: join(work, 'claude-config-lx'),
  });
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const rows = page.locator(`.repo[data-repo="${listed}"] .worktree:not(.own)`);
  const row = page.locator(`.worktree[data-worktree="${folder}"]`);
  await expect(rows).toHaveCount(1);

  // Plans' *Start* on the task: its branch is checked out already, so it starts in that worktree, in its row.
  const plans = page.getByRole('region', { name: 'Plans' });
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  const task = plans.locator('tr[data-task="T2-16"]');
  await task.hover();
  await task.getByRole('button', { name: 'Start T2-16' }).click();
  await expect(terminal('s1')).toContainText('> Work on T2-16 (its row in docs/roadmap.md)');
  await expect(row.locator('.session[data-session-key="s1"]')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(page.locator('.gone-chip')).toHaveCount(0);

  // *New session*'s existing worktree: the dialog sees the session running there, and the new one joins the row.
  const dialog = page.getByRole('dialog', { name: 'New session in lx-repo' });
  await page.getByRole('button', { name: 'New session in lx-repo' }).click();
  await dialog.getByRole('radio', { name: /Existing worktree/ }).check();
  const choice = dialog.getByRole('radio', { name: /^lx-repo-t2-16 / });
  await expect(choice).toHaveAccessibleName(/a session runs here$/);
  await choice.check();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(terminal('s2')).toContainText('fake agent ready');
  await expect(row.locator('.session[data-session-key="s2"]')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(page.locator('.gone-chip')).toHaveCount(0);

  await app.close();
});

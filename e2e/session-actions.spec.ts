/**
 * What sessions ask Canopy to do (sprint 5.11; ADR 0021, amended): a tool that acts makes an ask, which waits under the
 * asking session's Claude tab (sprint 5.25) for the user's *Confirm*, and answers at once. Nothing happens before *Confirm*: a declined
 * `start_session` leaves no worktree, branch or session behind (the plans brief's criterion), and a confirmed one makes
 * the worktree and starts a session there, its first command sent once it's ready (sprint 5.17, P4). Batches of starts
 * are in `coordinated-start.spec.ts`. The outcome reaches the asking session as
 * a notice from Canopy. The action tools are left out of the session's allow list. The built app, its own app data and
 * the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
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

import { expectCardLabel, launchCanopy, ROOT, soon, typeLine } from './app';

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

/**
 * A repo `name` with one commit, the only one Canopy knows, and Canopy launched on it with helpers. `plan`: with the
 * plan parser's fixture roadmap, read as its plan.
 */
async function launchOn(name: string, plan = false) {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  if (plan)
    cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, `data-${name}`);
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name,
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: plan ? { kind: 'canopy', path: 'docs/roadmap.md' } : { kind: 'none' },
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
  return { repo, data, app, page, session, terminal, type, asks };
}

test('start_session: nothing until Confirm, nothing left by Decline, a session that sends its first command on Confirm', async () => {
  const { repo, app, page, session, terminal, type, asks } = await launchOn('act-repo');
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
  // show and rename_session need no confirm (P5): allowed, so they run with no prompt.
  await expect(terminal('s1')).toContainText('mcp__canopy__show');
  await expect(terminal('s1')).toContainText('mcp__canopy__rename_session');
  // Sprint 5.17: a batch waits for the Confirm too.
  for (const tool of [
    'start_session',
    'remove_worktree',
    'end_session',
    'start_sessions',
    'remove_worktrees',
    'end_sessions',
  ])
    await expect(terminal('s1')).not.toContainText(`mcp__canopy__${tool}`);

  // A refused ask makes nothing to confirm.
  await type('s1', 'api start_session {"where":"worktree","branch":"nope"}');
  await expect(terminal('s1')).toContainText(
    'api error: No worktree of this repo has nope checked out.',
  );
  await expect(asks).toHaveCount(0);
  // Sprint 5.21 (P6a): a first command of one bare word, which `claude` could run as a command of its own.
  await type('s1', 'api start_session {"where":"folder","prompt":"update"}');
  await expect(terminal('s1')).toContainText('api error: The prompt is one word');
  await expect(asks).toHaveCount(0);

  // An ask waits under the asking session's Claude tab (sprint 5.25), saying exactly what will happen; the tool has answered, and nothing exists yet.
  // The fake takes `prompt <text>` as a turn, labelled with the text.
  const ask = JSON.stringify({
    where: 'new_worktree',
    branch,
    prompt: 'prompt fix the asked thing',
  });
  await type('s1', `api start_session ${ask}`);
  await expect(terminal('s1')).toContainText(
    "api: waiting for the user's OK in Canopy: Start a session in a new worktree of act-repo",
  );
  await expect(asks).toContainText('Start a session in a new worktree of act-repo');
  await expect(asks).toContainText(`New branch ${branch}, from main`);
  // Sprint 5.25: the folder by its name, never its path (P3); the first command whole, in its own box (P4).
  await expect(asks).toContainText(`Folder: ${basename(folder)}, in`);
  await expect(asks).not.toContainText(folder);
  await expect(asks.locator('.first-command-text')).toHaveText('prompt fix the asked thing');
  nothingMade();
  await expect(session('s2')).toHaveCount(0);

  // Decline: the ask goes, nothing is made, and the asking session is told.
  await asks.getByRole('button', { name: 'Decline' }).click();
  await expect(asks).toHaveCount(0);
  await expect(terminal('s1')).toContainText('Message from @the-Canopy-app: The user declined');
  nothingMade();
  await expect(session('s2')).toHaveCount(0);

  // Asked again and confirmed: the worktree on its new branch, a session there whose first command is Claude's own
  // prompt argument: its turn starts with no key typed or pressed (sprint 5.17, P4; sprint 5.21, P1).
  await type('s1', `api start_session ${ask}`);
  await expect(asks).toContainText('Start a session in a new worktree of act-repo');
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await expect(asks).toHaveCount(0);
  await expect(session('s2')).toBeVisible();
  await expect(terminal('s2')).toContainText('prompt argument: prompt fix the asked thing', {
    timeout: 10_000,
  });
  await expect(terminal('s2')).not.toContainText('> prompt fix the asked thing');
  expect(git(repo, 'branch', '--list', '--format=%(refname:short)', branch).trim()).toBe(branch);
  expect(git(folder, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe(branch);
  await expect(session('s2')).toHaveAttribute('data-light', 'working');
  // Sent, so the user's prompt labels it; it's named after its branch (sprint 5.14, P2).
  await expect(session('s2').locator('.session-select')).toHaveAttribute(
    'title',
    /fix the asked thing/,
  );
  // The other session runs on the new branch.
  await type('s1', 'api sessions');
  await expect(terminal('s1')).toContainText(`api: other repo=act-repo branch=${branch}`);
  await expect(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: The user confirmed a session in a new worktree',
  );

  await app.close();
});

test('remove_worktree refuses a dirty worktree, ends its sessions before checking again, and removes a merged one, keeping its branch; end_session ends another', async () => {
  const { repo, app, page, session, terminal, asks } = await launchOn('rm-repo');
  // One look per line, where each took two clicks (T4-54).
  const type = (key: string, line: string) => typeLine(page, key, line);
  const branch = 'task-t8-done';
  const folder = join(work, `rm-repo-${branch}`);
  const confirmed = async (line: string, title: string) => {
    await type('s1', line);
    await soon(asks).toContainText(title);
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await soon(asks).toHaveCount(0);
  };

  // Local files in the repo's folder (the test's own fixtures). A worktree Canopy makes gets a copy of its `.env`
  // (T5-54), and none of its local settings, which Claude Code reads from the repo's folder in a worktree (T5-140). Its
  // removal must still go through (T5-58), and names a copy once it changed (T5-54).
  writeFileSync(join(repo, '.gitignore'), '.claude/settings.local.json\n.env\n');
  git(repo, 'add', '.gitignore');
  git(repo, 'commit', '-q', '-m', 'ignore local files');
  mkdirSync(join(repo, '.claude'));
  // As Claude Code writes them: one entry a line.
  const rules = (...allow: string[]) =>
    JSON.stringify({ permissions: { allow: ['Bash(ls)', ...allow] } }, null, 2) + '\n';
  writeFileSync(join(repo, '.claude', 'settings.local.json'), rules());
  writeFileSync(join(repo, '.env'), 'A=1\n');

  await page.getByRole('button', { name: 'New session in rm-repo' }).click();
  await soon(terminal('s1')).toContainText('fake agent ready');
  // A second session, in the repo's folder; then a third, in a new worktree whose work gets merged.
  await confirmed('api start_session {}', 'Start a session in rm-repo’s own folder');
  await soon(terminal('s2')).toContainText('fake agent ready');
  await confirmed(
    `api start_session ${JSON.stringify({ where: 'new_worktree', branch })}`,
    'Start a session in a new worktree of rm-repo',
  );
  await soon(terminal('s3')).toContainText('fake agent ready');
  const settings = join(folder, '.claude', 'settings.local.json');
  expect(existsSync(join(folder, '.claude'))).toBe(false);
  expect(lstatSync(join(folder, '.env')).isFile()).toBe(true);
  expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('A=1\n');
  await soon(page.getByRole('region', { name: 'A session asks you' })).toHaveCount(0);

  // end_session: the other session in its repo ends after Confirm, as the sidebar's Stop ends it.
  await type('s1', 'api end_session {"session":"Session 2"}');
  await soon(terminal('s1')).toContainText(
    "api: waiting for the user's OK in Canopy: End Session 2",
  );
  await soon(asks).toContainText('Its shells end with it.');
  await soon(session('s2')).not.toHaveAttribute('data-light', 'exited');
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await soon(session('s2')).toHaveAttribute('data-light', 'exited');
  await soon(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: The user confirmed: Session 2 is ended.',
  );

  // remove_worktree: work committed there, and a file left untracked: refused, with the reason, before any ask.
  writeFileSync(join(folder, 'work.txt'), 'work\n');
  git(folder, 'add', 'work.txt');
  git(folder, 'commit', '-q', '-m', 'work');
  writeFileSync(join(folder, 'notes.txt'), 'mine\n');
  await type('s1', `api remove_worktree {"branch":"${branch}"}`);
  await soon(terminal('s1')).toContainText(
    'api error: The worktree on task-t8-done has uncommitted or untracked',
  );
  await soon(asks).toHaveCount(0);

  // Clean by git status, but a tracked file's edit hidden from it with skip-worktree: refused, naming it (T5-60).
  rmSync(join(folder, 'notes.txt'));
  git(folder, 'update-index', '--skip-worktree', 'work.txt');
  writeFileSync(join(folder, 'work.txt'), 'edited, hidden from git status\n');
  await type('s1', `api remove_worktree {"branch":"${branch}"}`);
  await soon(terminal('s1')).toContainText(
    'api error: The worktree on task-t8-done has tracked files git status doesn’t check, marked skip-worktree or assume-unchanged (work.txt)',
  );
  await soon(asks).toHaveCount(0);
  git(folder, 'update-index', '--no-skip-worktree', 'work.txt');
  git(folder, 'checkout', '--', 'work.txt');

  // Clean, but not merged: refused too.
  git(repo, 'update-ref', 'refs/remotes/origin/main', git(repo, 'rev-parse', 'main').trim());
  await type('s1', `api remove_worktree {"branch":"${branch}"}`);
  await soon(terminal('s1')).toContainText('api error: task-t8-done isn’t merged');

  // Its branch pushed to a bare origin (T5-56): the copy there gets a tick of its own.
  const origin = join(work, 'rm-origin.git');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(folder, 'push', '-q', 'origin', branch);

  // Merged (origin/main moved onto it) and clean: the ask names the session that ends first, and nothing goes before
  // Confirm.
  git(repo, 'update-ref', 'refs/remotes/origin/main', git(folder, 'rev-parse', 'HEAD').trim());
  await type('s1', `api remove_worktree {"branch":"${branch}"}`);
  await soon(asks).toContainText(`Remove rm-repo’s worktree on ${branch}`);
  // Named after its branch, as a session in a worktree is (sprint 5.14, P2).
  await soon(asks).toContainText(`Ends first: rm-repo-${branch}, running there.`);
  await soon(
    asks.getByRole('checkbox', {
      name: `Also delete the branch ${branch} (only if its head is in origin/main)`,
    }),
  ).not.toBeChecked();

  // A file written there while the ask waited: on Confirm the session there ends first, then the check runs again and
  // refuses, with the reason; the session stays ended and the folder stays (T5-61).
  writeFileSync(join(folder, 'late.txt'), 'written while the ask waited\n');
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await soon(asks).toHaveCount(0);
  await soon(session('s3')).toHaveAttribute('data-light', 'exited');
  await soon(terminal('s1')).toContainText('but it failed: The worktree on task-t8-done has');
  await soon(terminal('s1')).toContainText(`rm-repo-${branch} ended first, and stays ended.`);
  expect(existsSync(folder)).toBe(true);

  // Removed, asked again: no session runs there now. Its `.env` changed there: the ask names the copy, for the user to
  // decide (T5-54). It also holds a copy of the local settings, as T5-54's builds made one, which the repo folder's
  // file only grew from since, as a session's "don't ask again" saves its rule there: stale, so not named (T5-140).
  // The folder goes, the copies with it and the repo folder's kept, the branch stays, and its copy on origin goes on
  // its tick.
  rmSync(join(folder, 'late.txt'));
  writeFileSync(join(folder, '.env'), 'A=2\n');
  mkdirSync(join(folder, '.claude'));
  writeFileSync(settings, rules());
  writeFileSync(join(repo, '.claude', 'settings.local.json'), rules('Bash(git commit *)'));
  await type('s1', `api remove_worktree {"branch":"${branch}"}`);
  await soon(asks).toContainText(`Remove rm-repo’s worktree on ${branch}`);
  await soon(asks).not.toContainText('Ends first');
  await soon(asks).toContainText('Changed here, and different from the repo’s own folder: .env.');
  // The stale copy only in its notes, behind *Details*: nothing of the user's to decide.
  await soon(asks).toContainText(
    '.claude/settings.local.json: an older copy of the repo folder’s, which only gained lines since',
  );
  const onOrigin = asks.getByRole('checkbox', {
    name: /^Also delete its copy on origin with git push --delete/,
  });
  await soon(onOrigin).not.toBeChecked();
  await onOrigin.check();
  expect(git(origin, 'branch', '--list', '--format=%(refname:short)', branch).trim()).toBe(branch);
  expect(existsSync(folder)).toBe(true);
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await soon(asks).toHaveCount(0);
  await soon(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: The user confirmed: the worktree',
  );
  await soon(terminal('s1')).toContainText('Its copy on origin is deleted.');
  await expect.poll(() => existsSync(folder)).toBe(false);
  expect(git(repo, 'branch', '--list', '--format=%(refname:short)', branch).trim()).toBe(branch);
  expect(git(origin, 'branch', '--list', branch).trim()).toBe('');
  expect(readFileSync(join(repo, '.claude', 'settings.local.json'), 'utf8')).toBe(
    rules('Bash(git commit *)'),
  );
  expect(readFileSync(join(repo, '.env'), 'utf8')).toBe('A=1\n');

  await app.close();
});

test('show offers a file, a diff and a plan row, each opened only on a click; rename_session names the session', async () => {
  const { repo, app, page, session, terminal, type } = await launchOn('show-repo', true);
  mkdirSync(join(repo, 'src'));
  writeFileSync(
    join(repo, 'src', 'app.ts'),
    Array.from({ length: 30 }, (_, i) => `const v${String(i + 1)} = ${String(i + 1)};`).join('\n') +
      '\n',
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'app');
  writeFileSync(join(repo, 'README.md'), 'test, changed\n');
  writeFileSync(join(work, 'outside.ts'), 'x\n');

  await page.getByRole('button', { name: 'New session in show-repo' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');
  // A prompt labels it, and saves it, so it can be reopened.
  await type('s1', 'prompt review the docs');
  await expectCardLabel(session('s1'), 'review the docs');
  const messagesTab = page.getByRole('tab', { name: /Messages/ });
  const log = page.getByRole('region', { name: /^Messages of / });

  // Refused, with the reason: a path out of the folder, a file with no changes, an item the plan hasn't.
  await type('s1', 'api show {"note":"x","file":"../outside.ts"}');
  await expect(terminal('s1')).toContainText(
    "api error: ../outside.ts isn't a path inside your folder",
  );
  await type('s1', 'api show {"note":"x","diff":"src/app.ts"}');
  await expect(terminal('s1')).toContainText('api error: src/app.ts has no uncommitted changes');
  await type('s1', 'api show {"note":"x","plan":"9.9"}');
  await expect(terminal('s1')).toContainText(
    "api error: Your repo's plan has no sprint or task 9.9",
  );

  // Three links, in the session's Messages tab; nothing opens until a click.
  await type('s1', 'api show {"note":"The value to change","file":"src/app.ts","line":20}');
  await type('s1', 'api show {"note":"The README edit","diff":"README.md"}');
  await type('s1', 'api show {"note":"Next up","plan":"1.3"}');
  await expect(terminal('s1')).toContainText('in your Messages tab in Canopy');
  await expect(page.getByRole('tab', { name: /Claude/ })).toHaveAttribute('aria-selected', 'true');
  await messagesTab.click();
  const row = (text: string) => log.locator('.message-row', { hasText: text });
  await expect(row('The value to change')).toContainText('to You');

  await row('The value to change')
    .getByRole('button', { name: 'Open src/app.ts:20 in Files' })
    .click();
  await expect(page.getByRole('tab', { name: /Files/ })).toHaveAttribute('aria-selected', 'true');
  const editor = page.locator('.code-view[data-loaded="true"]');
  await expect(editor.locator('.view-lines')).toContainText(/const\s+v20\s+=\s+20;/);
  await expect(editor.locator('.active-line-number')).toHaveText('20');

  await messagesTab.click();
  await row('The README edit')
    .getByRole('button', { name: 'Open the diff of README.md in Changes' })
    .click();
  await expect(page.getByRole('tab', { name: /Changes/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.diff-path')).toContainText('README.md');

  await messagesTab.click();
  await row('Next up').getByRole('button', { name: 'Open 1.3 in Plans' }).click();
  const plans = page.getByRole('region', { name: 'Plans' });
  await expect(plans).toBeVisible();
  await expect(plans.locator('tr[data-sprint="1.3"]')).toHaveClass(/plans-focus/);
  await plans.getByRole('button', { name: 'Close plans' }).click();

  // rename_session: refused for a name Canopy uses, then taken: the card, the sessions tool and the tooltip's label.
  await type('s1', 'api rename_session {"name":"Session 4"}');
  await expect(terminal('s1')).toContainText('api error: Session 4 is a name Canopy uses itself.');
  await type('s1', 'api rename_session {"name":"docs review"}');
  await expect(session('s1').locator('.session-label')).toHaveText('docs review');
  await expect(session('s1').locator('.session-select')).toHaveAttribute(
    'title',
    /\nreview the docs\n/,
  );
  await type('s1', 'api sessions');
  await expect(terminal('s1')).toContainText(
    /api: you repo=show-repo branch=main light=\w+ name=docs review/,
  );
  await messagesTab.click();
  await expect(page.getByRole('region', { name: 'Messages of docs review' })).toBeVisible();

  // Stopped and reopened: Claude Code is given the name with -n.
  await app.evaluate(() => {
    (globalThis as unknown as { __answers: number[] }).__answers.push(0);
  });
  await session('s1').getByRole('button', { name: 'Stop' }).click();
  await expect(session('s1')).toHaveAttribute('data-light', 'exited');
  await session('s1').getByRole('button', { name: 'Reopen' }).click();
  const again = page.locator('.session', { hasText: 'docs review' });
  await expect(again).not.toHaveAttribute('data-light', 'exited');
  const key = (await again.getAttribute('data-session-key')) ?? '';
  await expect(terminal(key)).toContainText('name: docs review');

  await app.close();
});

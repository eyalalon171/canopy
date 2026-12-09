/**
 * Messages between sessions (sprint 5.6, ADR 0022): a session sends one with the session API's `message` tool, and
 * Canopy applies the trust rule. One between sessions of one repo is delivered to the receiver's inbox at once; one
 * from another repo is held until the user's *Deliver*; one for a closed session waits, and reopening it asks which to
 * deliver. A message's turn never relabels its receiver; its card shows *✉ N new* until it's selected, and a closed
 * card how many wait. The fake `claude` listens on its inbox and replays the turn a message starts, as measured
 * (`e2e/fake-agent/inbox.ts`). The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { launchCanopy } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): void {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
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

function repoEntry(path: string, name: string, worktrees: 'ask' | 'always') {
  return {
    path,
    name,
    worktrees,
    found: 'show',
    added: [],
    dismissed: [],
    collapsed: false,
    collapsedGroups: [],
    plan: { kind: 'none' },
  };
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-msg-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('messages: one repo delivered, another held for Deliver, a closed session asked on reopening', async () => {
  const repoA = join(work, 'repo-a');
  const repoB = join(work, 'repo-b');
  for (const repo of [repoA, repoB]) {
    git(work, 'init', '-q', '-b', 'main', repo);
    writeFileSync(join(repo, 'README.md'), 'test\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'first');
  }
  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      // A repo's first session starts in its folder, and the next ones in new worktrees, with no question.
      repos: [repoEntry(repoA, 'repo-a', 'always'), repoEntry(repoB, 'repo-b', 'always')],
    }),
  );

  const { app, page } = await launchCanopy({
    data,
    pick: repoA,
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
  /** A session labelled by its first prompt, then idle again: the name a message is sent to. */
  const labelled = async (key: string, label: string) => {
    await type(key, `prompt ${label}`);
    await expect(session(key)).toContainText(label);
    await type(key, 'done');
  };
  const send = (key: string, to: string, text: string) =>
    type(key, `api message ${JSON.stringify({ to, text })}`);
  const held = page.getByRole('region', { name: 'A message waits for you' });

  // Two sessions in repo-a (its folder, then a new worktree) and one in repo-b's folder, each labelled.
  await page.getByRole('button', { name: 'New session in repo-a' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');
  await labelled('s1', 'sender-a');
  await page.getByRole('button', { name: 'New session in repo-a' }).click();
  await expect(terminal('s2')).toContainText('fake agent ready');
  await labelled('s2', 'receiver-a');
  await page.getByRole('button', { name: 'New session in repo-b' }).click();
  await expect(terminal('s3')).toContainText('fake agent ready');
  await labelled('s3', 'sender-b');

  // One repo: delivered at once, a turn in the receiver that doesn't relabel it, and a mark on its card until seen.
  await send('s1', 'receiver-a', 'same-repo-hello');
  await expect(terminal('s1')).toContainText('api: message to=receiver-a status=delivered');
  await expect(session('s2').locator('.messages-new')).toHaveText('✉ 1 new');
  await expect(session('s2').locator('.session-label')).toHaveText('receiver-a');
  await session('s2').click();
  await expect(terminal('s2')).toContainText('› Message from @sender-a: same-repo-hello');
  // The message's turn ends as a typed one does.
  await expect(session('s2')).toHaveAttribute('data-light', 'seen');
  await expect(session('s2').locator('.messages-new')).toHaveCount(0);

  // Another repo: held, shown in the sidebar's bar and counted on both repos' rows; nothing reaches the receiver.
  await send('s3', 'receiver-a', 'cross-repo-hello');
  await expect(terminal('s3')).toContainText('api: message to=receiver-a status=held');
  await expect(held).toContainText('sender-b (repo-b) → receiver-a (repo-a)');
  await expect(held).toContainText('cross-repo-hello');
  await expect(page.locator(`.repo[data-repo="${repoA}"] .repo-messages-held`)).toHaveText('1');
  await expect(page.locator(`.repo[data-repo="${repoB}"] .repo-messages-held`)).toHaveText('1');
  await session('s2').click();
  // Longer than a delivery takes (the fake's turn starts 80 ms after a post).
  await page.waitForTimeout(1000);
  await expect(terminal('s2')).not.toContainText('cross-repo-hello');
  await held.getByRole('button', { name: 'Deliver' }).click();
  await expect(terminal('s2')).toContainText('› Message from @sender-b: cross-repo-hello');
  await expect(held).toHaveCount(0);
  await expect(page.locator('.repo-messages-held')).toHaveCount(0);

  // repo-a's log, from its row: both messages, newest first, delivered.
  await page.getByRole('button', { name: 'Messages in repo-a' }).click();
  const log = page.getByRole('region', { name: 'Repo messages' });
  await expect(log.locator('.message-row')).toHaveCount(2);
  await expect(log.locator('.message-row').nth(0)).toContainText('cross-repo-hello');
  await expect(log.locator('.message-row').nth(0)).toHaveAttribute('data-status', 'delivered');
  await expect(log.locator('.message-row').nth(1)).toContainText('same-repo-hello');
  await log.getByRole('button', { name: 'Close messages' }).click();
  // The same log in a session's *Messages* tab.
  await session('s1').click();
  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(page.locator('.messages-pane .message-row')).toHaveCount(2);
  await page.getByRole('tab', { name: /Claude/ }).click();

  // A closed session: messages wait, its card says how many, and reopening it asks which to deliver.
  // Its actions show on the selected card.
  await session('s2').click();
  await session('s2').getByRole('button', { name: 'Stop' }).click();
  await expect(session('s2').getByRole('button', { name: 'Reopen' })).toBeVisible();
  await send('s1', 'receiver-a', 'queued-first');
  await expect(terminal('s1')).toContainText('api: message to=receiver-a status=queued');
  await send('s1', 'receiver-a', 'queued-second');
  await expect(session('s2').locator('.messages-waiting')).toHaveText('2 waiting');
  await session('s2').click();
  await session('s2').getByRole('button', { name: 'Reopen' }).click();
  const ask = page.getByRole('dialog', { name: '2 messages wait for receiver-a' });
  await expect(ask).toBeVisible();
  await ask.getByRole('checkbox', { name: /queued-second/ }).uncheck();
  await ask.getByRole('button', { name: 'Deliver 1' }).click();
  await expect(ask).toHaveCount(0);
  // The reopened session gets a new key; it's the selected one.
  const reopened = page.locator('.session.selected');
  const reopenedKey = (await reopened.getAttribute('data-session-key')) ?? '';
  await expect(terminal(reopenedKey)).toContainText('fake agent resumed');
  await expect(terminal(reopenedKey)).toContainText('› Message from @sender-a: queued-first');
  await page.waitForTimeout(1000);
  await expect(terminal(reopenedKey)).not.toContainText('queued-second');
  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(page.locator('.messages-pane .message-row[data-status="declined"]')).toContainText(
    'queued-second',
  );

  // A message never labels its receiver: a session with no prompt yet, sent to by its id, keeps its number.
  await page.getByRole('button', { name: 'New session in repo-b' }).click();
  const inRepoB = page.locator(`.repo[data-repo="${repoB}"] .session`);
  await expect(inRepoB).toHaveCount(2);
  const fresh = inRepoB.last();
  const freshKey = (await fresh.getAttribute('data-session-key')) ?? '';
  await expect(terminal(freshKey)).toContainText('fake agent ready');
  await type(freshKey, 'api sessions');
  await expect(terminal(freshKey)).toContainText(/api: you .*? id=[0-9a-f-]{36}/);
  const own = /api: you [^\n]*? id=([0-9a-f-]{36})/.exec(
    (await terminal(freshKey).textContent()) ?? '',
  );
  expect(own).not.toBeNull();
  const freshLabel = (await fresh.locator('.session-label').textContent()) ?? '';
  expect(freshLabel).toMatch(/^Session \d+$/);
  await send('s3', own?.[1] ?? '', 'no-label-hello');
  await expect(terminal('s3')).toContainText('status=delivered');
  await fresh.click();
  await expect(terminal(freshKey)).toContainText('› Message from @sender-b: no-label-hello');
  await expect(fresh).toHaveAttribute('data-light', 'seen');
  await expect(fresh.locator('.session-label')).toHaveText(freshLabel);

  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
});

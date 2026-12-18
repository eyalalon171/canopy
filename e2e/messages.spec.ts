/**
 * Messages between sessions (sprint 5.6, ADR 0022): a session sends one with the session API's `message` tool, and
 * Canopy applies the trust rule. One between sessions of one repo is delivered to the receiver's inbox at once; one
 * from another repo is held until the user's *Deliver*; one for a closed session waits, and reopening it asks which to
 * deliver. A message's turn never relabels its receiver; its card shows *✉ N new* until it's selected, and a closed
 * card how many wait. The fake `claude` listens on its inbox and replays the turn a message starts, as measured
 * (`e2e/fake-agent/inbox.ts`). The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { expectCardLabel, launchCanopy, soon, typeLine, windowFrom } from './app';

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

function repoEntry(path: string, name: string, worktrees: 'ask' | 'always' | 'never') {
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

/** T7-46, T7-51: the Window rows *Activity* wrote in a data folder, as [action, text], oldest first. */
function windowLines(data: string): string[][] {
  const dir = join(data, 'activity');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .flatMap((name) => readFileSync(join(dir, name), 'utf8').split('\n'))
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((row) => row['kind'] === 'window')
    .map((row) => [String(row['action']), String(row['text'])]);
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
      // Every session starts in its repo's folder, with no question: a session in a worktree is named after its
      // branch (sprint 5.14, P2), and these sessions are sent to by their labels.
      repos: [repoEntry(repoA, 'repo-a', 'never'), repoEntry(repoB, 'repo-b', 'never')],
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
  const type = (key: string, line: string) => typeLine(page, key, line);
  /** A session labelled by its first prompt, then idle again: a message may name it so (T5-23). */
  const labelled = async (key: string, label: string) => {
    await type(key, `prompt ${label}`);
    await expectCardLabel(session(key), label);
    await type(key, 'done');
  };
  const send = (key: string, to: string, text: string) =>
    type(key, `api message ${JSON.stringify({ to, text })}`);
  const held = page.getByRole('region', { name: 'A message waits for you' });

  // Two sessions in repo-a's folder and one in repo-b's, started together so their starts overlap (T4-49), then each
  // labelled, shown first: only the selected session's terminal shows.
  for (const [key, repo] of [
    ['s1', 'repo-a'],
    ['s2', 'repo-a'],
    ['s3', 'repo-b'],
  ] as const) {
    await page.getByRole('button', { name: `New session in ${repo}` }).click();
    await soon(session(key)).toBeVisible();
  }
  for (const [key, label] of [
    ['s1', 'sender-a'],
    ['s2', 'receiver-a'],
    ['s3', 'sender-b'],
  ] as const) {
    await session(key).click();
    await soon(terminal(key)).toContainText('fake agent ready');
    await labelled(key, label);
  }

  // One repo: delivered at once, a turn in the receiver that doesn't relabel it, and a mark on its card until seen.
  // Sent to its label, it answers with the name each session goes by: Session N (T5-23).
  await send('s1', 'receiver-a', 'same-repo-hello');
  await soon(terminal('s1')).toContainText('api: message to=Session 2 status=delivered');
  await soon(session('s2').locator('.messages-new')).toHaveText('✉ 1 new');
  await soon(session('s2').locator('.session-label')).toHaveText('Session 2');
  await expectCardLabel(session('s2'), 'receiver-a');
  await session('s2').click();
  await soon(terminal('s2')).toContainText('› Message from @Session-1: same-repo-hello');
  // The message's turn ends as a typed one does.
  await soon(session('s2')).toHaveAttribute('data-light', 'seen');
  await soon(session('s2').locator('.messages-new')).toHaveCount(0);

  // Another repo: held, docked under its receiver (sprint 5.25, P9) and counted on both repos' rows; nothing reaches
  // the receiver. The sender is selected, so Fly's card shows the way (sprint 7.1, P8).
  await send('s3', 'receiver-a', 'cross-repo-hello');
  await soon(terminal('s3')).toContainText('api: message to=Session 2 status=held');
  const heldAt = Date.now();
  await soon(held).toHaveCount(0);
  await page.getByRole('button', { name: /^Fly:/ }).click();
  // Sprint 7.7: the receiver's row in Fly's inbox, then *Open* in its detail.
  const fly = page.getByRole('region', { name: 'Fly' });
  await fly
    .locator('.fly-row', { has: page.locator('.fly-row-name', { hasText: 'Session 2' }) })
    .click();
  await fly
    .getByRole('region', { name: 'Selected' })
    .getByRole('button', { name: 'Open', exact: true })
    .click();
  await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's2');
  await soon(held).toContainText('Session 1 (repo-b) → Session 2 (repo-a)');
  await soon(held).toContainText('cross-repo-hello');
  await soon(page.locator(`.repo[data-repo="${repoA}"] .repo-messages-held`)).toHaveText('1');
  await soon(page.locator(`.repo[data-repo="${repoB}"] .repo-messages-held`)).toHaveText('1');
  // A session's *Messages* tab counts only its own held messages (sprint 5.10): s1's none, s2's one.
  const tabCount = page.getByRole('tab', { name: /Messages/ }).locator('.tab-count');
  await session('s1').click();
  await soon(tabCount).toHaveCount(0);
  await session('s2').click();
  await soon(tabCount).toHaveText('1');
  // A window that must pass (sprint 4.4, P8), from the hold: longer than a delivery takes (the fake's turn starts 80 ms
  // after a post).
  await windowFrom(page, heldAt, 1000);
  await soon(terminal('s2')).not.toContainText('cross-repo-hello');
  await held.getByRole('button', { name: 'Deliver' }).click();
  await soon(terminal('s2')).toContainText('› Message from @Session-1: cross-repo-hello');
  await soon(held).toHaveCount(0);
  await soon(page.locator('.repo-messages-held')).toHaveCount(0);

  // repo-a's log, from its row: both messages, oldest first as a chat (sprint 5.10), delivered.
  await page.getByRole('button', { name: 'Messages in repo-a' }).click();
  const log = page.getByRole('region', { name: 'Repo messages' });
  await soon(log.locator('.message-row')).toHaveCount(2);
  await soon(log.locator('.message-row').nth(0)).toContainText('same-repo-hello');
  await soon(log.locator('.message-row').nth(1)).toContainText('cross-repo-hello');
  await soon(log.locator('.message-row').nth(1)).toHaveAttribute('data-status', 'delivered');
  await log.getByRole('button', { name: 'Close messages' }).click();
  // A session's *Messages* tab shows only its own (sprint 5.10): s1 sent one of the two.
  await session('s1').click();
  await page.getByRole('tab', { name: /Messages/ }).click();
  await soon(page.locator('.messages-pane .message-row')).toHaveCount(1);
  await soon(page.locator('.messages-pane .message-row')).toContainText('same-repo-hello');
  await page.getByRole('tab', { name: /Claude/ }).click();

  // A closed session: messages wait, its card says how many, and reopening it asks which to deliver.
  // Its actions show on the selected card.
  await session('s2').click();
  await session('s2').getByRole('button', { name: 'Stop' }).click();
  await soon(session('s2').getByRole('button', { name: 'Reopen' })).toBeVisible();
  await send('s1', 'receiver-a', 'queued-first');
  await soon(terminal('s1')).toContainText('api: message to=Session 2 status=queued');
  await send('s1', 'receiver-a', 'queued-second');
  await soon(session('s2').locator('.messages-waiting')).toHaveText('2 waiting');
  await session('s2').click();
  // T5-115: selected, with *Reopen* and ×, its name shows whole at 240 px, the chip on a line of its own below it.
  // At 180, the narrowest full width, *Reopen* is ↻ alone and the name keeps its first five characters.
  // Runs in the window, as a string: the test's own types have no DOM.
  const nameRoom = () =>
    page.evaluate<{ shown: number; needs: number }>(`(() => {
      const label = document.querySelector('.session[data-session-key="s2"] .session-label');
      return { shown: label.clientWidth, needs: label.scrollWidth };
    })()`);
  await soon(page.locator('aside.sidebar')).toHaveAttribute('data-width', '240');
  await soon(session('s2').getByRole('button', { name: 'Remove' })).toBeVisible();
  const at240 = await nameRoom();
  expect(at240.shown).toBeGreaterThanOrEqual(at240.needs);
  const line = await session('s2').locator('.session-line').boundingBox();
  const chip = await session('s2').locator('.messages-waiting').boundingBox();
  expect(line !== null && chip !== null && chip.y >= line.y + line.height - 1).toBe(true);
  const border = page.getByRole('separator', { name: 'Sidebar width' });
  const edge = await border.boundingBox();
  if (edge === null) throw new Error('no border');
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 - 60, edge.y + edge.height / 2, { steps: 4 });
  await page.mouse.up();
  await soon(page.locator('aside.sidebar')).toHaveAttribute('data-width', '180');
  await soon(session('s2').locator('.reopen-glyph')).toBeVisible();
  await soon(session('s2').locator('.reopen-word')).toBeHidden();
  // Five characters of "Session 2" and the ellipsis: about 7 px each at 13 px.
  expect((await nameRoom()).shown).toBeGreaterThanOrEqual(40);
  await border.dblclick();
  await soon(page.locator('aside.sidebar')).toHaveAttribute('data-width', '240');
  await session('s2').getByRole('button', { name: 'Reopen' }).click();
  // Docked under the reopened session (sprint 5.25, P10), in place of 5.6's dialog.
  const ask = page.getByRole('region', { name: 'Messages wait for you' });
  await soon(ask).toContainText('2 messages wait for Session 2');
  await ask.getByRole('checkbox', { name: /queued-second/ }).uncheck();
  await ask.getByRole('button', { name: 'Deliver 1' }).click();
  const deliveredAt = Date.now();
  await soon(ask).toHaveCount(0);
  // The reopened session gets a new key; it's the selected one.
  const reopened = page.locator('.session.selected');
  const reopenedKey = (await reopened.getAttribute('data-session-key')) ?? '';
  await soon(terminal(reopenedKey)).toContainText('fake agent resumed');
  await soon(terminal(reopenedKey)).toContainText('› Message from @Session-1: queued-first');
  // A window that must pass (sprint 4.4, P8), from the Deliver: longer than a delivery takes, and the declined one
  // never comes. The last part's session starts within it (T4-49), and the reopened one is shown again, its terminal
  // drawn, before the window ends.
  await page.getByRole('button', { name: 'New session in repo-b' }).click();
  const inRepoB = page.locator(`.repo[data-repo="${repoB}"] .session`);
  await soon(inRepoB).toHaveCount(2);
  const fresh = inRepoB.last();
  const freshKey = (await fresh.getAttribute('data-session-key')) ?? '';
  await soon(terminal(freshKey)).toContainText('fake agent ready');
  await session(reopenedKey).click();
  await soon(terminal(reopenedKey)).toContainText('› Message from @Session-1: queued-first');
  await windowFrom(page, deliveredAt, 1000);
  await soon(terminal(reopenedKey)).not.toContainText('queued-second');
  await page.getByRole('tab', { name: /Messages/ }).click();
  await soon(page.locator('.messages-pane .message-row[data-status="declined"]')).toContainText(
    'queued-second',
  );
  await page.getByRole('tab', { name: /Claude/ }).click();
  // T7-46, T7-51: the Stop, the reopening and the choice among the queued messages are each a Window row.
  await expect
    .poll(() =>
      windowLines(data).filter(([, text]) =>
        /the user's Stop|Session reopened|waited for/.test(text ?? ''),
      ),
    )
    .toEqual([
      ['ended', "Session ended: the user's Stop"],
      ['started', 'Session reopened'],
      [
        'confirm',
        'Messages that waited for Session 2, on reopening it: 1 message delivered, 1 message declined',
      ],
    ]);

  // A message never labels its receiver: a session with no prompt yet, sent to by its id, keeps its number.
  await type(freshKey, 'api sessions');
  await soon(terminal(freshKey)).toContainText(/api: you .*? id=[0-9a-f-]{36}/);
  const own = /api: you [^\n]*? id=([0-9a-f-]{36})/.exec(
    (await terminal(freshKey).textContent()) ?? '',
  );
  expect(own).not.toBeNull();
  const freshLabel = (await fresh.locator('.session-label').textContent()) ?? '';
  expect(freshLabel).toMatch(/^Session \d+$/);
  await send('s3', own?.[1] ?? '', 'no-label-hello');
  await soon(terminal('s3')).toContainText('status=delivered');
  await fresh.click();
  await soon(terminal(freshKey)).toContainText('› Message from @Session-1: no-label-hello');
  await soon(fresh).toHaveAttribute('data-light', 'seen');
  await soon(fresh.locator('.session-label')).toHaveText(freshLabel);
  await soon(fresh.locator('.session-select')).not.toHaveAttribute('title', /no-label-hello/);

  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
});

/**
 * One name for a session (sprint 5.10, T5-13): a session with no label is *Session N* in the sidebar, the sessions
 * tool, the log and a message's `from-name`; a sender whose label has spaces and `…` is answered by the id its
 * message's reply line gives; a session's *Messages* tab shows only its own messages, as a chat.
 */
test('message names: Session N everywhere, an answer by the reply line, a tab with its own messages', async () => {
  const repo = join(work, 'repo-names');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-names');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    // In the repo's folder, unnamed: a session in a worktree is named after its branch (sprint 5.14, P2).
    JSON.stringify({ version: 4, repos: [repoEntry(repo, 'repo-names', 'never')] }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-names'),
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
  const send = (key: string, to: string, text: string) =>
    type(key, `api message ${JSON.stringify({ to, text })}`);
  const newSession = async (key: string) => {
    await page.getByRole('button', { name: 'New session in repo-names' }).click();
    await expect(terminal(key)).toContainText('fake agent ready');
  };

  // s1 labelled by a long first prompt, cut with `…`, and still Session 1 (T5-23); s2 with no prompt; s3 a bystander.
  const label = 'Tell the other canopy session through…';
  const sender = 'Session 1';
  await newSession('s1');
  await type('s1', 'prompt Tell the other canopy session through the message tool now');
  await expectCardLabel(session('s1'), label);
  await expect(session('s1').locator('.session-label')).toHaveText(sender);
  await type('s1', 'done');
  await newSession('s2');
  await expect(session('s2').locator('.session-label')).toHaveText('Session 2');
  await newSession('s3');
  await type('s3', 'prompt bystander');
  await type('s3', 'done');

  // The sessions tool calls s2 what the sidebar does, and a message finds it so.
  await type('s1', 'api sessions');
  await expect(terminal('s1')).toContainText('name=Session 2 ');
  const ownId = /api: you [^\n]*? id=([0-9a-f-]{36})/.exec(
    (await terminal('s1').textContent()) ?? '',
  )?.[1];
  expect(ownId).toBeDefined();
  await send('s1', 'Session 2', 'hello-session-2');
  await expect(terminal('s1')).toContainText('api: message to=Session 2 status=delivered');

  // s2 reads the sender's name and the id to answer to; the answer by it arrives, signed Session 2.
  await session('s2').click();
  await expect(terminal('s2')).toContainText('› Message from @Session-1: hello-session-2');
  await expect(terminal('s2')).toContainText(`reply-to: ${ownId ?? ''}`);
  await send('s2', ownId ?? '', 'answer-from-2');
  await expect(terminal('s2')).toContainText(`api: message to=${sender} status=delivered`);
  await session('s1').click();
  await expect(terminal('s1')).toContainText('› Message from @Session-2: answer-from-2');
  // The bystander's message doesn't involve s1.
  await send('s3', 'Session 2', 'bystander-hello');
  await expect(terminal('s3')).toContainText('status=delivered');

  // The repo's log: all three, oldest first, each under From → To.
  await page.getByRole('button', { name: 'Messages in repo-names' }).click();
  const log = page.getByRole('region', { name: 'Repo messages' });
  const rows = log.locator('.message-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).locator('.message-meta')).toContainText(`${sender} → Session 2`);
  await expect(rows.nth(1).locator('.message-meta')).toContainText(`Session 2 → ${sender}`);
  await expect(rows.nth(2).locator('.message-meta')).toContainText('Session 3 → Session 2');
  await log.getByRole('button', { name: 'Close messages' }).click();

  // s1's tab: only its two, sent on the right, received on the left, the newest in view.
  await session('s1').click();
  await page.getByRole('tab', { name: /Messages/ }).click();
  const own = page.locator('.messages-pane .message-row');
  await expect(page.getByRole('region', { name: `Messages of ${sender}` })).toBeVisible();
  await expect(own).toHaveCount(2);
  await expect(own.nth(0)).toHaveAttribute('data-side', 'out');
  await expect(own.nth(0).locator('.message-meta')).toContainText('to Session 2');
  await expect(own.nth(1)).toHaveAttribute('data-side', 'in');
  await expect(own.nth(1).locator('.message-meta')).toContainText('Session 2');
  await expect(own.nth(1)).toBeInViewport();
  // Another session's tab, then s1's again (a click on a session opens its *Claude* tab, T2-27): each its own.
  await session('s2').click();
  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(page.locator('.messages-pane .message-row')).toHaveCount(3);
  await session('s1').click();
  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(page.locator('.messages-pane .message-row')).toHaveCount(2);

  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
});

/**
 * T5-126: what waits for a closed session is counted on its card across a restart, on T4-47's walk's path (stopped,
 * reopened, then `/exit`). The log is saved with its queue (`messages.json`), and the card's *N waiting* reads it on
 * launch, as *Reopen* does. The walk's card had no chip as its sidebar was kept at 150 px: a compact card puts the count
 * in its tooltip (sprint 1.7, P2).
 */
test('messages: a closed card keeps its N waiting across a relaunch', async () => {
  const repo = join(work, 'repo-relaunch');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-relaunch');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({ version: 4, repos: [repoEntry(repo, 'repo-relaunch', 'never')] }),
  );
  const options = { data, pick: repo, claudeConfigDir: join(work, 'claude-config-relaunch') };
  const quit = async (app: Awaited<ReturnType<typeof launchCanopy>>['app']) => {
    const closed = app.waitForEvent('close');
    await app.evaluate(({ app: electronApp }) => {
      electronApp.quit();
    });
    await closed;
  };

  const first = await launchCanopy(options);
  const page = first.page;
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  // Two sessions with a prompt each, so both are saved (ADR 0010); the second stopped, and sent two messages.
  for (const key of ['s1', 's2']) {
    await page.getByRole('button', { name: 'New session in repo-relaunch' }).click();
    await soon(terminal(key)).toContainText('fake agent ready');
    await type(key, `prompt work-${key}`);
    await type(key, 'done');
  }
  await session('s2').click();
  await session('s2').getByRole('button', { name: 'Stop' }).click();
  await session('s2').getByRole('button', { name: 'Reopen' }).click();
  const reopened = page.locator('.session.selected');
  const key = (await reopened.getAttribute('data-session-key')) ?? '';
  await soon(terminal(key)).toContainText('fake agent resumed');
  await type(key, '/exit');
  await soon(session(key).getByRole('button', { name: 'Reopen' })).toBeVisible();
  for (const text of ['kept-first', 'kept-second'])
    await type('s1', `api message ${JSON.stringify({ to: 'Session 2', text })}`);
  await soon(session(key).locator('.messages-waiting')).toHaveText('2 waiting');
  await quit(first.app);

  // Back after a restart: both sessions closed, Session 2's card still counting its two.
  const second = await launchCanopy(options);
  const back = (n: number) =>
    second.page.locator('.session', {
      has: second.page.locator('.session-label', { hasText: `Session ${String(n)}` }),
    });
  await soon(second.page.locator('.session')).toHaveCount(2);
  await soon(back(2)).toHaveAttribute('data-light', 'closed');
  await soon(back(2).locator('.messages-waiting')).toHaveText('2 waiting');
  await soon(back(1).locator('.messages-waiting')).toHaveCount(0);
  await quit(second.app);
});

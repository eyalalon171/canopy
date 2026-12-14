/**
 * Docked asks (sprint 5.25): what waits on the user's answer docks under the Claude tab of the session it's for, in a
 * *CANOPY* frame outside the terminal, which it pushes down (P5, P6). The session's card shows *asks you*, a red dot
 * since sprint 1.7 (T5-83), and its Claude tab a dot (P7); Fly's count on its button counts it, and its card on Fly's
 * page opens the dock (sprint 7.1, P8, in place of 5.25's pointer). An ask's
 * text names no absolute path (P3), and each first command shows whole in a scroll box with its length (P4). A held
 * message for a closed session docks under it, and *Deliver* there queues it (P9). A changed setup script's diff shows
 * only in its own session's view (T5-81). The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { expectCardLabel, launchCanopy } from './app';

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

/** A repo with one commit, so worktrees can be made from it. */
function makeRepo(name: string): string {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  return repo;
}

function repoEntry(path: string, name: string, extra: Record<string, unknown> = {}) {
  return {
    path,
    name,
    worktrees: 'never',
    found: 'show',
    added: [],
    dismissed: [],
    collapsed: false,
    collapsedGroups: [],
    plan: { kind: 'none' },
    ...extra,
  };
}

/** App data with these repos listed. */
function dataWith(name: string, repos: readonly object[]): string {
  const data = join(workLink, name);
  mkdirSync(data);
  writeFileSync(join(data, 'repos.json'), JSON.stringify({ version: 4, repos }));
  return data;
}

function helpers(page: Page) {
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const terminal = (key: string) => pane(key).locator('.xterm-rows');
  const type = async (key: string, line: string) => {
    // Its row first: only the selected session's terminal shows.
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  // Sprint 7.1 (P8): Fly's count, and its card's *Open*, in place of 5.25's pointer and its *Show*.
  const flyCount = page.getByTestId('fly-count');
  const fly = page.getByRole('region', { name: 'Fly' });
  const openFromFly = async (name: string) => {
    await page.getByRole('button', { name: /^Fly:/ }).click();
    // Sprint 7.7: the session's row in Fly's inbox, then *Open* in its detail.
    await fly
      .locator('.fly-row', { has: page.locator('.fly-row-name', { hasText: name }) })
      .click();
    await fly
      .getByRole('region', { name: 'Selected' })
      .getByRole('button', { name: 'Open', exact: true })
      .click();
  };
  const claudeTab = page.getByRole('tab', { name: /Claude/ });
  return { session, pane, terminal, type, flyCount, fly, openFromFly, claudeTab };
}

/** A `/`-rooted path at the start of a word; `~/w` and `origin/main` aren't. */
const ROOTED = /(^|[\s(:`'"])\/[^\s]/;

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-dock-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('an ask docks under the session that asked: Fly’s count, Open, frame, whole first commands, ticks kept, Confirm', async () => {
  const repo = makeRepo('dock-repo');
  const data = dataWith('data-ask', [repoEntry(repo, 'dock-repo')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-ask'),
  });
  const { session, pane, terminal, type, flyCount, fly, openFromFly, claudeTab } = helpers(page);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const rows = () => terminal('s1').locator(':scope > div').count();

  try {
    await page.getByRole('button', { name: 'New session in dock-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    const fullRows = await rows();
    await page.getByRole('button', { name: 'New session in dock-repo' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');

    // An 8 KiB first command (P4), one line of words: typed, it would pass a terminal's 1,024-byte line.
    const tail = ' TAIL-0123456789-END';
    const words = 'read the plan and ';
    const long = `${words.repeat(Math.ceil(8192 / words.length)).slice(0, 8192 - tail.length)}${tail}`;
    const args = join(work, 'start-sessions.json');
    writeFileSync(
      args,
      JSON.stringify({
        sessions: [
          { where: 'new_worktree', branch: 'task-a', prompt: long },
          { where: 'new_worktree', branch: 'task-b', prompt: 'short one' },
          { where: 'new_worktree', branch: 'task-c' },
        ],
      }),
    );
    await type('s1', `apifile start_sessions ${args}`);
    await expect(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
    await expect(asks).toBeVisible();

    // Another session selected: the ask's dock is out of view; Fly counts it, and its card keeps the dot (P7, P8).
    await session('s2').click();
    await expect(asks).toHaveCount(0);
    await expect(flyCount).toHaveText('1');
    await expect(session('s1').locator('.asks-dot')).toHaveAccessibleName('Asks you');
    await expect(session('s2').locator('.asks-dot')).toHaveCount(0);
    await openFromFly('Session 1');
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await expect(claudeTab).toHaveAttribute('aria-selected', 'true');
    // The card with its dot and the dock with the ask show together; Fly's page closes, its count stays (7.1, P8).
    await expect(session('s1').locator('.asks-dot')).toBeVisible();
    await expect(asks).toBeVisible();
    await expect(fly).toBeHidden();
    await expect(flyCount).toHaveText('1');
    await expect(asks).toContainText('Start 3 sessions');
    await expect(asks.locator('.canopy-frame-label')).toHaveText('Canopy');

    // P6: outside the terminal's element, from the tab strip's bottom edge, the terminal below it.
    await expect(
      page.locator('.xterm').getByRole('region', { name: 'A session asks you' }),
    ).toHaveCount(0);
    const dock = page.locator('.waiting-dock');
    const strip = (await page.getByRole('tablist', { name: 'Session tabs' }).boundingBox()) ?? {
      y: 0,
      height: 0,
    };
    const docked = (await dock.boundingBox()) ?? { y: -1, height: 0 };
    expect(Math.abs(docked.y - (strip.y + strip.height))).toBeLessThanOrEqual(1);
    const term = (await pane('s1').boundingBox()) ?? { y: 0 };
    expect(term.y).toBeGreaterThanOrEqual(docked.y + docked.height - 1);
    await expect(claudeTab).toHaveClass(/docked/);
    // P5: pushed down, the terminal refits to fewer rows.
    await expect.poll(rows).toBeLessThan(fullRows);

    // P3: no absolute path in the panel's text, its folded details included.
    const text = (await asks.textContent()) ?? '';
    expect(text).not.toContain(work);
    expect(text).not.toContain(workLink);
    expect(text).not.toContain(homedir());
    expect(text).not.toMatch(ROOTED);
    await expect(asks.locator('.ask-row-title').first()).toHaveText(
      /A new worktree dock-repo-task-a on task-a, from main/,
    );

    // P4: the whole command, its length, and its end once the box scrolls, with nothing else on the panel moved.
    const first = asks.locator('.first-command').first();
    await expect(first.locator('.first-command-length')).toHaveText('8,192 characters');
    const box = first.locator('.first-command-text');
    await expect(box).toHaveText(long);
    const before = await asks.getByRole('button', { name: 'Confirm' }).boundingBox();
    const boxBefore = await box.boundingBox();
    // The box scrolls, and its text ends with the tail: the tail shows once the box's bottom is reached. (This file is
    // checked as Node code, with no DOM types: the box is typed by what is read of it.)
    interface Scrolled {
      scrollTop: number;
      readonly scrollHeight: number;
      readonly clientHeight: number;
    }
    const tailShown = () =>
      box.evaluate((el: Scrolled) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
    expect(await tailShown()).toBe(false);
    await box.evaluate((el: Scrolled) => {
      el.scrollTop = el.scrollHeight;
    });
    expect(await tailShown()).toBe(true);
    expect(await box.boundingBox()).toEqual(boxBefore);
    expect(await asks.getByRole('button', { name: 'Confirm' }).boundingBox()).toEqual(before);

    // P5: a switch to another session and back keeps an unticked row unticked.
    await asks.getByRole('checkbox', { name: /task-b/ }).uncheck();
    await expect(asks.getByRole('button', { name: 'Confirm 2 of 3' })).toBeVisible();
    await session('s2').click();
    await expect(asks).toHaveCount(0);
    await session('s1').click();
    await expect(asks.getByRole('checkbox', { name: /task-b/ })).not.toBeChecked();
    await expect(asks.getByRole('checkbox', { name: /task-a/ })).toBeChecked();
    await expect(asks.getByRole('button', { name: 'Confirm 2 of 3' })).toBeVisible();

    // P5, P7: *Files* hides the dock; the Claude tab's dot stays, and Fly still counts it.
    await page.getByRole('tab', { name: /Files/ }).click();
    await expect(asks).toHaveCount(0);
    await expect(claudeTab.locator('.tab-dot')).toBeVisible();
    await expect(flyCount).toHaveText('1');
    await claudeTab.click();
    await expect(asks).toBeVisible();

    // *Confirm* starts the ticked rows; the card's and the tab's dots go within 1 s.
    await asks.getByRole('button', { name: 'Confirm 2 of 3' }).click();
    await expect(asks).toHaveCount(0);
    await expect(session('s1').locator('.asks-dot')).toHaveCount(0, { timeout: 1000 });
    await expect(claudeTab.locator('.tab-dot')).toHaveCount(0, { timeout: 1000 });
    await expect(page.locator('.session')).toHaveCount(4, { timeout: 15_000 });
    // Rows 1 and 3 started, in order; row 2, unticked, didn't. Row 1's Claude starts with its whole command.
    await expect(session('s3')).toContainText('task-a');
    await expect(session('s4')).toContainText('task-c');
    // Its start has scrolled off the screen; its end shows.
    await expect(terminal('s3')).toContainText(`read the plan and${tail}`, { timeout: 15_000 });
    await expect(terminal('s4')).toContainText('fake agent ready');
    await expect(terminal('s4')).not.toContainText('prompt argument');
  } finally {
    await app.close();
  }
});

test('a held message for a closed session docks under it, and Deliver keeps it for the reopen (P9)', async () => {
  const repoA = makeRepo('held-a');
  const repoB = makeRepo('held-b');
  const data = dataWith('data-held', [repoEntry(repoA, 'held-a'), repoEntry(repoB, 'held-b')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repoA,
    claudeConfigDir: join(work, 'claude-config-held'),
  });
  const { session, terminal, type, flyCount, openFromFly } = helpers(page);
  const held = page.getByRole('region', { name: 'A message waits for you' });

  try {
    await page.getByRole('button', { name: 'New session in held-a' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await type('s1', 'prompt receiver-a');
    await expectCardLabel(session('s1'), 'receiver-a');
    await type('s1', 'done');
    await session('s1').getByRole('button', { name: 'Stop' }).click();
    await expect(session('s1').getByRole('button', { name: 'Reopen' })).toBeVisible();
    await page.getByRole('button', { name: 'New session in held-b' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');

    await type(
      's2',
      `api message ${JSON.stringify({ to: 'receiver-a', text: 'held-for-closed' })}`,
    );
    await expect(terminal('s2')).toContainText('status=held');
    await expect(held).toHaveCount(0);
    await expect(flyCount).toHaveText('1');
    await expect(session('s1').locator('.asks-dot')).toHaveAccessibleName('Asks you');

    // Fly's *Open* selects the session that isn't running; the message docks in its view, over its ended terminal.
    await openFromFly('Session 1');
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await expect(held).toContainText('held-for-closed');
    await expect(held).toContainText('Session 1 (held-b) → Session 1 (held-a)');
    await expect(held).toContainText('isn’t running');
    await expect(page.locator(`.repo[data-repo="${repoA}"] .repo-messages-held`)).toHaveText('1');

    // *Deliver* queues it for the reopen, as `deliverHeld` does; the card counts it, and the dot goes.
    await held.getByRole('button', { name: 'Deliver' }).click();
    await expect(held).toHaveCount(0);
    await expect(session('s1').locator('.messages-waiting')).toHaveText('1 waiting');
    await expect(session('s1').locator('.asks-dot')).toHaveCount(0, { timeout: 1000 });
    await expect(flyCount).toHaveCount(0);

    // Reopened, its queued message docks under it (P10), and nothing reaches Claude before the answer.
    await session('s1').getByRole('button', { name: 'Reopen' }).click();
    const queued = page.getByRole('region', { name: 'Messages wait for you' });
    await expect(queued).toContainText('A message waits for Session 1');
    const reopened = page.locator('.session.selected');
    const key = (await reopened.getAttribute('data-session-key')) ?? '';
    await expect(terminal(key)).toContainText('fake agent resumed');
    await expect(terminal(key)).not.toContainText('held-for-closed');
    await queued.getByRole('button', { name: 'Deliver 1' }).click();
    await expect(queued).toHaveCount(0);
    await expect(terminal(key)).toContainText('held-for-closed');
  } finally {
    await app.close();
  }
});

test('a changed setup script’s diff shows only in its own session’s view (T5-81)', async () => {
  const repo = join(work, 'setup-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, '.canopy'));
  const script = join(repo, '.canopy/setup.sh');
  const v1 = '#!/bin/sh\necho "setup v1"\n';
  writeFileSync(script, v1, { mode: 0o755 });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = dataWith('data-setup', [
    repoEntry(repo, 'setup-repo', {
      worktrees: 'ask',
      setupScript: '.canopy/setup.sh',
      setupTrusted: v1,
    }),
  ]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-setup'),
  });
  const { session, pane, terminal, type } = helpers(page);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const setupAsk = page.getByRole('region', { name: 'The setup script changed' });

  try {
    await page.getByRole('button', { name: 'New session in setup-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    writeFileSync(script, '#!/bin/sh\necho "setup v2 from a pull"\n');
    await type(
      's1',
      `api start_session ${JSON.stringify({ where: 'new_worktree', branch: 'task-t1-1-x', prompt: 'prompt go on' })}`,
    );
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(asks).toHaveCount(0);
    await session('s2').locator('.setup-mark.asks').click();
    await expect(setupAsk.locator('.diff-view')).toHaveAttribute('data-loaded', 'true');
    await expect(setupAsk.locator('.diff-view')).toContainText('setup v2 from a pull');
    await expect(setupAsk.getByRole('button', { name: 'Run once' })).toBeVisible();

    // Another session: neither the change nor its answers show over its view.
    await session('s1').click();
    await expect(pane('s1')).toBeVisible();
    await expect(page.getByText('setup v2 from a pull')).toBeHidden();
    await expect(setupAsk.locator('.diff-view')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Run once' })).toBeHidden();

    // Back in its own session, both show again.
    await session('s2').click();
    await expect(setupAsk.locator('.diff-view')).toBeVisible();
    await expect(setupAsk.getByText('setup v2 from a pull').first()).toBeVisible();
    await expect(setupAsk.getByRole('button', { name: 'Run once' })).toBeVisible();
    await expect(setupAsk.getByRole('button', { name: 'Trust this version' })).toBeVisible();
    await expect(setupAsk.getByRole('button', { name: 'Skip' })).toBeVisible();
  } finally {
    await app.close();
  }
});

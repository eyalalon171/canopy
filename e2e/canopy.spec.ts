/**
 * Canopy end to end (sprint 1.2, P10; worktrees, sprint 1.4, P10; reopening, sprint 1.5, P8; usage, sprint
 * 2.1; changes, sprint 2.2; files, sprint 2.3; history, sprint 2.5; the shells, in `session-tabs.spec.ts` since 2.10):
 * the built app, its own temporary app data, and a fake `claude`
 * (`e2e/fake-agent/claude`) first on PATH that sends real hook payloads through the real `nc` forwarder.
 * Native dialogs are stubbed in the main process before anything is clicked.
 *
 * The window is hidden (`CANOPY_HIDE_WINDOW=1`), except on Linux: there a window never shown doesn't paint, so a test
 * waiting for animation frames waits forever and everything else runs slowly. On Linux run it shown, on xvfb's own
 * screen (`CANOPY_E2E_SHOW=1 xvfb-run -a …`), as the release workflow does (maintainer, 2026-12-06, sprint 4.1 retro).
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';

import {
  expectCardLabel,
  FAKE_AGENT,
  launchCanopy,
  PACKAGED,
  type Run,
  SHORT_CHANGES,
} from './app';

/**
 * Keys as each platform's users press them (sprint 4.1, where the tests first ran on Linux): ⌘ on macOS; Ctrl, or the
 * plain key the app also takes, elsewhere. Monaco's end of document is ⌘↓ or Ctrl+End; the tree's delete, ⌘⌫ or Delete.
 */
const KEYS =
  process.platform === 'darwin'
    ? { endOfFile: 'Meta+ArrowDown', save: 'Meta+s', trash: 'Meta+Backspace' }
    : { endOfFile: 'Control+End', save: 'Control+s', trash: 'Delete' };

let work = '';
let repo = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-e2e-'));
  repo = join(work, 'demo-repo');
  execFileSync('git', ['init', '-q', repo]);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** Launches the built app with its own app data, a fake `claude` first on PATH, and the folder picker answering `pick`. */
const launch = (
  data = join(work, 'data'),
  pick = repo,
  extraEnv: Record<string, string> = {},
): Promise<Run> =>
  launchCanopy({ data, pick, claudeConfigDir: join(work, 'claude-config'), env: extraEnv });

const asked = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __asked: string[] }).__asked);
const answerNext = (app: ElectronApplication, response: number) =>
  app.evaluate((_e, r) => {
    (globalThis as unknown as { __answers: number[] }).__answers.push(r);
  }, response);

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
/** A session's tooltip, whose second line says where it runs (sprint 2.11: the card shows only a branch off its title's). */
const where = (row: Locator) => row.locator('.session-select');
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);

/**
 * Clicks a menu item by its label, as its shortcut would (sprint 2.1, P7). Synthesized keys reach the page, not the
 * app menu, so the shortcuts themselves are checked by hand.
 */
async function menu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === wanted) return item;
        const inner = item.submenu ? find(item.submenu.items) : undefined;
        if (inner !== undefined) return inner;
      }
      return undefined;
    };
    const item = find(Menu.getApplicationMenu()?.items ?? []);
    if (item === undefined) throw new Error(`no menu item ${wanted}`);
    // Typed as a bare `Function` by Electron; it takes no arguments here.
    (item.click as () => void)();
  }, label);
}

/** Types a line into the selected session's terminal, as the user would. */
async function type(page: Page, key: string, line: string): Promise<void> {
  await terminal(page, key).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

/**
 * A prompt and its turn, waiting until Canopy has the prompt: the row takes it as its label in the same step that
 * saves the session. A session starts *idle*, so waiting for *idle* alone can pass before the prompt arrives, and a
 * quit then leaves nothing saved (T2-3: the reopen test failed so on CI).
 */
async function turn(page: Page, key: string): Promise<void> {
  await type(page, key, 'work');
  // In the card's title: a session in a worktree shows its name, its label below it (sprints 5.11, 5.14).
  await expect(where(session(page, key))).toHaveAttribute('title', /work on the fake task/);
  await type(page, key, 'done');
  await expect(session(page, key)).not.toHaveAttribute('data-light', 'working');
}

test('sessions, lights, switching, stop and quit, and repos and sessions kept across a restart', async () => {
  // Starts resolve 1 s late, so keys can be typed before the window knows the session's id (T2-7).
  const first = await launch(undefined, undefined, { CANOPY_START_DELAY_MS: '1000' });
  const { app, page } = first;

  await page.getByRole('button', { name: 'Add repository…' }).click();
  await expect(page.locator('.repo-name')).toHaveText(['demo-repo']);

  // Two sessions in the same folder: the second asks where to run (sprint 1.4), and, started in the repo's own
  // folder anyway, says it shares it. This repo has no commits, so a new worktree isn't offered.
  await page.getByRole('button', { name: 'New session' }).click();
  // Keys typed straight after starting, before the session's id is known, are held and sent (T2-7, #12).
  await expect(terminal(page, 's1').locator('textarea')).toBeFocused();
  // A packaged build ignores the delay (dev-only), so there the session may have started already; its keys still
  // have to arrive.
  if (PACKAGED === '') await expect(session(page, 's1')).not.toHaveAttribute('data-light', 'idle');
  await page.keyboard.type('where');
  await page.keyboard.press('Enter');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('fake agent ready');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('cwd: ');
  // Shift+Enter sends ESC CR, a new line in Claude's prompt, not a submit (T2-8).
  await page.keyboard.type('first line');
  await page.keyboard.press('Shift+Enter');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText(
    'new line after: first line',
  );
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in demo-repo' });
  await expect(where.getByRole('radio', { name: /New worktree/ })).toBeDisabled();
  await expect(where.getByText('A session is already running there')).toBeVisible();
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(where).toBeHidden();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
  await expect(page.locator('.pane-header .note')).toContainText(
    'Another session is running in this folder',
  );

  // Lights follow the hooks: working → needs you → working → finished (unseen) → idle (seen).
  await session(page, 's1').locator('.session-select').click();
  // The first session, already in the folder, gets the note too once a second joins (T5-34).
  await expect(page.locator('.pane-header .note')).toContainText(
    'Another session is running in this folder',
  );
  await type(page, 's1', 'work');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await expectCardLabel(session(page, 's1'), 'work on the fake task');
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  // The light down the row's edge and on a pill in the header follow it (sprint 2.8, P2, P3).
  await expect(session(page, 's1').locator('.light-edge')).toHaveClass(/light-edge-needs_you/);
  await expect(page.locator('.pane-header .light-pill')).toHaveText('Needs you');
  await type(page, 's1', 'allow');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await type(page, 's1', 'later');
  await session(page, 's2').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'finished');
  // Each light's tooltip says what it means, and the ? lists them all; Esc closes it (sprint 2.6, P5, T2-5).
  await expect(session(page, 's1').locator('.light')).toHaveAttribute(
    'title',
    "Finished: the turn ended and you haven't looked at it yet.",
  );
  await page.getByRole('button', { name: 'What the lights mean' }).click();
  const legend = page.getByRole('region', { name: 'What the lights mean' });
  await expect(legend.locator('li')).toHaveCount(9);
  await expect(legend).toContainText('Needs you — Waiting for your answer');
  await page.keyboard.press('Escape');
  await expect(legend).toBeHidden();
  await session(page, 's1').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');

  // An interrupt fires no hook: the registry going busy → idle ends the turn (ADR 0003).
  await type(page, 's1', 'work');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await type(page, 's1', 'busy');
  // A race-maker (sprint 4.4, P8): main's registry read sees busy before the interrupt's idle.
  await page.waitForTimeout(600);
  await type(page, 's1', 'interrupt');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen', { timeout: 2_000 });

  // Esc on a permission prompt fires no hook: the registry going waiting → idle ends it.
  await type(page, 's1', 'work');
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  // A race-maker (sprint 4.4, P8): main's registry read sees waiting before the Esc's idle.
  await page.waitForTimeout(600);
  await type(page, 's1', 'escape');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen', { timeout: 2_000 });

  // Approving a slow tool fires no hook until it ends; the registry going waiting → busy turns the light working
  // (measured on 2.1.337, sprint 2.4 Log, T1-8).
  await type(page, 's1', 'work');
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  // A race-maker (sprint 4.4, P8): main's registry read sees waiting before the approval's busy.
  await page.waitForTimeout(600);
  await type(page, 's1', 'busy');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working', { timeout: 2_000 });
  await type(page, 's1', 'allow');
  await type(page, 's1', 'done');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');

  // Background work after the turn: its own light; the wake-up prompt isn't the user's, so the label stays.
  await type(page, 's1', 'work');
  await type(page, 's1', 'bg');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  await type(page, 's1', 'bgdone');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');
  await expectCardLabel(session(page, 's1'), 'work on the fake task');

  // Scrollback survives a switch: 300 lines, switch away and back, scroll to the top.
  await type(page, 's1', 'scroll');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('line 300');
  await session(page, 's2').locator('.session-select').click();
  await expect(terminal(page, 's1')).toHaveClass(/hidden/);
  await session(page, 's1').locator('.session-select').click();
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('line 300');
  await terminal(page, 's1').hover();
  // xterm scrolls a few lines per wheel event: scroll up until the first line shows.
  const rows = terminal(page, 's1').locator('.xterm-rows');
  for (let i = 0; i < 200 && !((await rows.textContent()) ?? '').includes('line 001'); i++) {
    await page.mouse.wheel(0, -1_000);
  }
  await expect(rows).toContainText('line 001');

  // Stop asks first; the session ends and says so.
  await answerNext(app, 0);
  await session(page, 's1').getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'exited');
  await expect(page.locator('.pane-header .exited')).toHaveText('stopped');
  expect(await asked(app)).toEqual(['End this session?']);
  await session(page, 's1').getByRole('button', { name: 'Remove' }).click();
  await expect(session(page, 's1')).toHaveCount(0);

  // Quitting while a session is working asks first: Cancel keeps Canopy open, Quit ends it.
  await type(page, 's2', 'work');
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
  await answerNext(app, 1);
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await expect.poll(() => asked(app)).toHaveLength(2);
  expect((await asked(app))[1]).toBe('1 session is still running. Quit and end it?');
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
  await answerNext(app, 0);
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;

  // Sessions with a prompt are remembered (sprint 1.5): the stopped one was removed from the list, so it's
  // forgotten; the one quitting ended is kept as still open, with its folder and label.
  const sessionsFile = JSON.parse(
    readFileSync(join(work, 'data', 'sessions.json'), 'utf8'),
  ) as unknown;
  const savedSession = (open: boolean) => ({
    id: expect.any(String) as unknown,
    agent: 'claude',
    repoPath: realpathSync(repo),
    folder: realpathSync(repo),
    label: 'work on the fake task',
    number: 2, // T5-23: s2, the second session
    branch: expect.any(String) as unknown,
    startedAt: expect.any(Number) as unknown,
    since: expect.any(Number) as unknown,
    open,
  });
  expect(sessionsFile).toEqual({ version: 1, sessions: [savedSession(true)] });

  // The repo is still listed after a restart.
  const saved = JSON.parse(readFileSync(join(work, 'data', 'repos.json'), 'utf8')) as unknown;
  expect(saved).toEqual({
    version: 4,
    repos: [
      {
        path: expect.stringContaining('demo-repo') as unknown,
        name: 'demo-repo',
        worktrees: 'ask',
        found: 'show',
        added: [],
        dismissed: [],
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
    ],
  });
  const second = await launch();
  await expect(second.page.locator('.repo-name')).toHaveText(['demo-repo']);

  // The session left open comes back closed, with its label, and the bar offers it (sprint 1.5, P3).
  const back = second.page.locator('.session');
  await expect(back).toHaveCount(1);
  await expect(back).toHaveAttribute('data-light', 'closed');
  // It keeps its number across the restart (T5-23).
  await expect(back.locator('.session-label')).toHaveText('Session 2');
  await expectCardLabel(back, 'work on the fake task');
  const bar = second.page.getByRole('region', { name: 'Sessions to reopen' });
  await expect(bar).toContainText('1 session was open when Canopy closed.');
  await back.locator('.session-select').click();
  await expect(second.page.locator('.closed-note p')).toHaveText(
    'This session was open when Canopy closed.',
  );
  await expect(second.page.locator('.session-terminal')).toHaveCount(0);

  // Dismiss keeps the row, and the bar stays gone after another restart; Remove forgets the session.
  await bar.getByRole('button', { name: 'Dismiss' }).click();
  await expect(bar).toBeHidden();
  await second.app.close();
  const third = await launch();
  await expect(third.page.locator('.session')).toHaveAttribute('data-light', 'closed');
  await expect(third.page.getByRole('region', { name: 'Sessions to reopen' })).toBeHidden();
  await third.page.locator('.session .session-select').click();
  await expect(third.page.locator('.closed-note p')).toHaveText("This session isn't running.");
  await third.page.locator('.session').getByRole('button', { name: 'Remove' }).click();
  await expect(third.page.locator('.session')).toHaveCount(0);
  await expect
    .poll(() => JSON.parse(readFileSync(join(work, 'data', 'sessions.json'), 'utf8')) as unknown)
    .toEqual({ version: 1, sessions: [] });
  await third.app.close();
});

test('reopen: a saved session resumes under its id, not while open elsewhere, and says when it has no conversation', async () => {
  const data = join(work, 'data-reopen');
  const claudeConfig = join(work, 'claude-config');
  const first = await launch(data);
  await first.page.getByRole('button', { name: 'Add repository…' }).click();
  await first.page.getByRole('button', { name: 'New session' }).click();
  await expect(session(first.page, 's1')).toHaveAttribute('data-light', 'idle');
  await turn(first.page, 's1');
  await expect(session(first.page, 's1')).toHaveAttribute('data-light', 'seen');
  const closed = first.app.waitForEvent('close');
  await first.app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
  const file = JSON.parse(readFileSync(join(data, 'sessions.json'), 'utf8')) as {
    sessions: { id: string }[];
  };
  const id = file.sessions[0]?.id ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);

  const { app, page } = await launch(data);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'closed');

  // The same conversation open in a terminal outside Canopy: Reopen all is refused, and the row stays closed.
  const outside = spawn(join(FAKE_AGENT, 'claude'), ['--resume', id], {
    env: {
      ...process.env,
      CLAUDE_CONFIG_DIR: claudeConfig,
      CANOPY_HOOK_SOCKET: join(work, 'none'),
    },
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  const entry = join(claudeConfig, 'sessions', `${String(outside.pid)}.json`);
  await expect.poll(() => existsSync(entry)).toBe(true);
  await page.getByRole('button', { name: 'Reopen all' }).click();
  await expect(page.locator('.message')).toHaveText(
    '“work on the fake task” is open in another terminal. Close it there first.',
  );
  await expect(page.locator('.session')).toHaveAttribute('data-light', 'closed');
  await expect(page.getByRole('region', { name: 'Sessions to reopen' })).toBeVisible();
  outside.kill('SIGHUP');
  await expect.poll(() => existsSync(entry)).toBe(false);

  // Closed there: it reopens with --resume in its folder, under its own id, and its light follows it again.
  await page.locator('.session .session-select').click();
  await page.locator('.closed-note').getByRole('button', { name: 'Reopen' }).click();
  const key = (await page.locator('.session').getAttribute('data-session-key')) ?? '';
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText(
    `fake agent resumed (session ${id})`,
  );
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText(
    'earlier: work on the fake task',
  );
  await expect(page.getByRole('region', { name: 'Sessions to reopen' })).toBeHidden();
  await expectCardLabel(page.locator('.session'), 'work on the fake task');
  // Its conversation had a turn: seen before its next prompt (sprint 2.14, P3).
  await expect(session(page, key)).toHaveAttribute('data-light', 'seen');
  await type(page, key, 'work');
  await expect(session(page, key)).toHaveAttribute('data-light', 'working');
  await type(page, key, 'done');
  await expect(session(page, key)).toHaveAttribute('data-light', 'seen');
  await expect
    .poll(
      () => (JSON.parse(readFileSync(join(data, 'sessions.json'), 'utf8')) as typeof file).sessions,
    )
    .toEqual([expect.objectContaining({ id, open: true })]);

  // Stopped, it can be reopened from its row; with its conversation gone, Claude says so and exits with code 1.
  await answerNext(app, 0);
  await session(page, key).getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, key)).toHaveAttribute('data-light', 'exited');
  rmSync(join(claudeConfig, 'fake-conversations', id));
  await session(page, key).getByRole('button', { name: 'Reopen' }).click();
  const again = (await page.locator('.session').getAttribute('data-session-key')) ?? '';
  expect(again).not.toBe(key);
  await expect(terminal(page, again).locator('.xterm-rows')).toContainText(
    `No conversation found with session ID: ${id}`,
  );
  await expect(session(page, again)).toHaveAttribute('data-light', 'exited');
  await expect(page.locator('.pane-header .exited')).toHaveText('exited with code 1');
  await app.close();
});

/** git for the test's own setup, with a fixed identity and none of the user's config. */
function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function commitFile(cwd: string, file: string): void {
  writeFileSync(join(cwd, file), file);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', file);
}

test('worktrees: a second session gets its own folder and branch, and nothing is deleted', async () => {
  // A repo cloned from a local "origin" (so origin/HEAD is set), one commit ahead of it, with a worktree already.
  const seed = join(work, 'seed');
  mkdirSync(seed);
  git(seed, 'init', '-q', '-b', 'main');
  commitFile(seed, 'first');
  git(work, 'clone', '-q', '--bare', seed, join(work, 'origin.git'));
  git(work, 'clone', '-q', join(work, 'origin.git'), join(work, 'shop'));
  const shop = realpathSync(join(work, 'shop'));
  const originMain = git(shop, 'rev-parse', 'origin/main');
  commitFile(shop, 'local-only');
  git(shop, 'worktree', 'add', '-q', '-b', 'old', join(work, 'shop-old'));
  // git and the fake agent report real paths; macOS reaches its temporary folder through a link.
  const sibling = (name: string) => join(realpathSync(work), name);

  // Adding the worktree's folder adds its repo, and says so (P5).
  const { app, page } = await launch(join(work, 'data-wt'), join(work, 'shop-old'));
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await expect(page.locator('.repo-name')).toHaveText(['shop']);
  await expect(page.locator('.notice')).toHaveText('Added shop; shop-old is one of its worktrees.');

  // The repo has a worktree, so even the first session asks; its own folder is pre-selected (P1).
  const dialog = page.getByRole('dialog', { name: 'New session in shop' });
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(dialog.getByRole('radio', { name: /repo's own folder/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(where(session(page, 's1'))).toHaveAttribute('title', /\nmain · /);
  await expect(session(page, 's1').locator('.session-branch')).toHaveCount(0);

  // The second defaults to a new worktree from origin/main, not the local main (P2); a taken name is refused.
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(dialog.getByRole('radio', { name: /New worktree/ })).toBeChecked();
  await expect(dialog).toContainText(`from origin/main at ${originMain.slice(0, 7)}`);
  const name = dialog.locator('input[name="worktree-name"]');
  await expect(name).toHaveValue('session-2');
  await name.fill('old');
  await expect(dialog.getByRole('status')).toHaveText('A branch named “old” already exists.');
  await expect(dialog.getByRole('button', { name: 'Start' })).toBeDisabled();
  await name.fill('feat/search');
  await expect(dialog.getByRole('status')).toHaveText('Folder: shop-feat-search');
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
  await type(page, 's2', 'where');
  await expect(terminal(page, 's2').locator('.xterm-rows')).toContainText(
    `cwd: ${sibling('shop-feat-search')}`,
  );
  await expect(where(session(page, 's2'))).toHaveAttribute(
    'title',
    /\nfeat\/search · shop-feat-search · /,
  );
  await expect(session(page, 's2').locator('.session-branch')).toHaveCount(0);
  expect(git(sibling('shop-feat-search'), 'rev-parse', 'HEAD')).toBe(originMain);
  expect(() => git(shop, 'rev-parse', '--abbrev-ref', 'feat/search@{upstream}')).toThrow();

  // Claude switching branches shows at the end of the turn (P7).
  await type(page, 's2', 'newbranch');
  await expect(where(session(page, 's2'))).toHaveAttribute(
    'title',
    /\nfrom-claude · shop-feat-search · /,
  );

  // An existing worktree can be picked (P3).
  await page.getByRole('button', { name: 'New session' }).click();
  await dialog.getByRole('radio', { name: /Existing worktree/ }).check();
  await dialog.getByRole('radio', { name: /shop-old/ }).check();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(session(page, 's3')).toHaveAttribute('data-light', 'idle');
  await type(page, 's3', 'where');
  await expect(terminal(page, 's3').locator('.xterm-rows')).toContainText(
    `cwd: ${sibling('shop-old')}`,
  );

  // Esc closes the dialog and starts nothing.
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.session')).toHaveCount(3);

  // "Always" goes straight into a new worktree; "never" straight into the repo's folder (P4). The choice is made on
  // the repo's page in Settings (sprint 2.4, P3): the sidebar no longer has it.
  await expect(page.locator('.repo select')).toHaveCount(0);
  await secondSession(page, 'shop', 'A new worktree');
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(where(session(page, 's4'))).toHaveAttribute(
    'title',
    /\nsession-2 · shop-session-2 · /,
  );
  await expect(dialog).toBeHidden();
  await secondSession(page, 'shop', "The repo's own folder");
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(where(session(page, 's5'))).toHaveAttribute('title', /\nmain · /);
  await expect(page.locator('.pane-header .note')).toContainText(
    'Another session is running in this folder',
  );
  await expect(dialog).toBeHidden();

  // Ending a session and quitting leave every worktree and branch in place (P8), and the choice is saved.
  await session(page, 's2').locator('.session-select').click();
  await answerNext(app, 0);
  await session(page, 's2').getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'exited');
  await app.close();
  for (const folder of ['shop-feat-search', 'shop-old', 'shop-session-2']) {
    expect(statSync(sibling(folder)).isDirectory(), folder).toBe(true);
  }
  expect(git(shop, 'branch', '--format=%(refname:short)').split('\n').sort()).toEqual([
    'feat/search',
    'from-claude',
    'main',
    'old',
    'session-2',
  ]);
  const saved = JSON.parse(readFileSync(join(work, 'data-wt', 'repos.json'), 'utf8')) as unknown;
  // Each worktree a session started in is in the sidebar (sprint 2.4, P8).
  expect(saved).toEqual({
    version: 4,
    repos: [
      {
        path: shop,
        name: 'shop',
        worktrees: 'never',
        found: 'show',
        added: ['feat-search', 'old', 'session-2'].map((n) => sibling(`shop-${n}`)),
        dismissed: [],
        collapsed: false,
        collapsedGroups: [],
        plan: { kind: 'none' },
      },
    ],
  });
});

/** What the window does when it gains focus: it reads each repo's worktrees again (sprint 2.4, P8). */
async function refocus(page: Page): Promise<void> {
  // Two tasks: in one, React would batch the two changes into none.
  // The e2e project has no DOM types: the page's window is reached as a global.
  for (const type of ['blur', 'focus']) {
    await page.evaluate((name) => {
      (globalThis as unknown as EventTarget).dispatchEvent(new Event(name));
    }, type);
  }
}

test('found worktrees: made outside Canopy, shown greyed, added or dismissed, and never deleted', async () => {
  const found = join(work, 'found');
  mkdirSync(found);
  git(found, 'init', '-q', '-b', 'main');
  commitFile(found, 'first');
  const sibling = (name: string) => join(realpathSync(work), name);
  const row = (page: Page, folder: string) =>
    page.locator(`.worktree[data-worktree="${sibling(folder)}"]`);
  const { app, page } = await launch(join(work, 'data-found'), found);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await expect(page.locator('.repo-name')).toHaveText(['found']);
  await expect(page.locator('.worktree')).toHaveCount(0);

  // Two worktrees made in a terminal show greyed under the repo once the window has focus again.
  git(found, 'worktree', 'add', '-q', '-b', 'fix', sibling('found-fix'));
  git(found, 'worktree', 'add', '-q', '-b', 'spike', sibling('found-spike'));
  await refocus(page);
  await expect(page.locator('.worktree.found .worktree-name')).toHaveText(['fix', 'spike']);

  // Add makes one a row; its + starts a session there with no dialog, nested under it. Dismiss hides the other.
  await page.getByRole('button', { name: 'Add fix' }).click();
  await expect(row(page, 'found-fix')).not.toHaveClass(/found/);
  await page.getByRole('button', { name: 'Dismiss spike' }).click();
  await expect(page.locator('.worktree.found')).toHaveCount(0);
  await expect(row(page, 'found-spike')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start a session in fix' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'found-fix').locator('.session')).toHaveCount(1);
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await type(page, 's1', 'where');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText(
    `cwd: ${sibling('found-fix')}`,
  );
  // Hide shows on hover, and not while the worktree has sessions.
  await row(page, 'found-fix').locator('.worktree-row').hover();
  await expect(row(page, 'found-fix').getByRole('button', { name: 'Hide fix' })).toBeDisabled();

  // The repo's page in Settings lists the dismissed one, with Add; a repo set to add found worktrees adds the next.
  const settings = page.getByRole('region', { name: 'Settings' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await settings
    .getByRole('navigation', { name: 'Settings pages' })
    .getByRole('button', { name: 'found', exact: true })
    .click();
  const hidden = settings.getByRole('list', { name: 'Worktrees not in the sidebar' });
  await expect(hidden).toHaveText(/spike/);
  await hidden.getByRole('button', { name: 'Add spike' }).click();
  await expect(hidden).toBeHidden();
  await page.locator('#repo-found').selectOption('add');
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(row(page, 'found-spike')).toBeVisible();
  git(found, 'worktree', 'add', '-q', '-b', 'third', sibling('found-third'));
  await refocus(page);
  await expect(row(page, 'found-third')).toBeVisible();
  await expect(row(page, 'found-third')).not.toHaveClass(/found/);

  // A worktree removed by hand keeps its row as gone, until it's hidden; Canopy removes nothing.
  rmSync(sibling('found-third'), { recursive: true });
  await refocus(page);
  // Its title says so with ⚠ and a chip, and offers no + (sprint 2.11, P5).
  await expect(row(page, 'found-third').locator('.worktree-name')).toHaveText('⚠ third');
  await expect(row(page, 'found-third').locator('.gone-chip')).toHaveText('folder gone');
  await expect(
    row(page, 'found-third').getByRole('button', { name: 'Start a session in third' }),
  ).toHaveCount(0);
  await row(page, 'found-third').locator('.worktree-row').hover();
  await row(page, 'found-third').getByRole('button', { name: 'Hide third' }).click();
  await expect(row(page, 'found-third')).toHaveCount(0);

  await app.close();
  for (const folder of ['found-fix', 'found-spike']) {
    expect(statSync(sibling(folder)).isDirectory(), folder).toBe(true);
  }
  const saved = JSON.parse(readFileSync(join(work, 'data-found', 'repos.json'), 'utf8')) as {
    repos: { found: string; added: string[]; dismissed: string[] }[];
  };
  expect(saved.repos[0]).toMatchObject({
    found: 'add',
    added: [sibling('found-fix'), sibling('found-spike')],
    dismissed: [sibling('found-third')],
  });
});

test('collapsing: a repo and its groups fold away, show their most urgent light, and stay folded across a restart', async () => {
  const fold = join(work, 'fold');
  mkdirSync(fold);
  git(fold, 'init', '-q', '-b', 'main');
  commitFile(fold, 'first');
  const sibling = (name: string) => join(realpathSync(work), name);
  const data = join(work, 'data-fold');
  const run = await launch(data, fold);
  const { page } = run;
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await turn(page, 's1');

  // A worktree beside it gives the repo's own sessions a row of their own, labelled by branch.
  git(fold, 'worktree', 'add', '-q', '-b', 'side', sibling('fold-side'));
  await refocus(page);
  await page.getByRole('button', { name: 'Add side' }).click();
  await page.getByRole('button', { name: 'Start a session in side' }).click();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
  await turn(page, 's2');
  const own = page.locator(`.worktree.own[data-worktree="${realpathSync(fold)}"]`);
  await expect(own.locator('.worktree-name')).toHaveText('main');

  // s1 asks; collapsing its group hides it, and the group shows *needs you* instead (P13).
  await session(page, 's1').locator('.session-select').click();
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  await page.getByRole('button', { name: 'Collapse main' }).click();
  await expect(session(page, 's1')).toHaveCount(0);
  await expect(own.locator('.worktree-row .light')).toHaveAttribute('data-light', 'needs_you');
  await expect(session(page, 's2')).toBeVisible();
  // Collapsing the repo hides everything under it, and its row shows the most urgent light.
  await page.getByRole('button', { name: 'Collapse fold' }).click();
  await expect(page.locator('.session')).toHaveCount(0);
  await expect(page.locator('.repo-row .light')).toHaveAttribute('data-light', 'needs_you');
  await run.app.close();

  // Both stay collapsed after a restart; Reopen all opens what it reopens.
  const again = await launch(data, fold);
  const expandRepo = again.page.getByRole('button', { name: 'Expand fold' });
  await expect(expandRepo).toHaveAttribute('aria-expanded', 'false');
  await expect(again.page.locator('.session')).toHaveCount(0);
  await expandRepo.click();
  await expect(again.page.getByRole('button', { name: 'Expand main' })).toBeVisible();
  await expect(again.page.locator('.session')).toHaveCount(1);
  await again.page.getByRole('button', { name: 'Reopen all' }).click();
  await expect(again.page.getByRole('button', { name: 'Collapse main' })).toBeVisible();
  await expect(again.page.locator('.session')).toHaveCount(2);
  // Quit once both have started, as a user would: seen, as each conversation had a turn (sprint 2.14).
  await expect(again.page.locator('.session[data-light="seen"]')).toHaveCount(2);
  await again.app.close();
  const saved = JSON.parse(readFileSync(join(data, 'repos.json'), 'utf8')) as {
    repos: { collapsed: boolean; collapsedGroups: string[] }[];
  };
  expect(saved.repos[0]).toMatchObject({ collapsed: false, collapsedGroups: [] });
});

/** Sets a repo's *Second session* choice on its page in Settings (sprint 2.4, P3), then closes Settings. */
async function secondSession(page: Page, repoName: string, choice: string): Promise<void> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Settings pages' })
    .getByRole('button', { name: repoName, exact: true })
    .click();
  await page.getByLabel('Second session').selectOption({ label: choice });
  await expect(page.getByLabel('Second session')).toHaveValue(
    choice === 'A new worktree' ? 'always' : choice === 'Ask each time' ? 'ask' : 'never',
  );
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(page.getByRole('region', { name: 'Settings' })).toBeHidden();
}

/** Quits through Canopy's own path, answering `answer` if it asks, and waits until it's gone. */
async function quit(app: ElectronApplication, answer?: number): Promise<void> {
  if (answer !== undefined) await answerNext(app, answer);
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
}

test('restart: sessions come back in their own folders, a worktree included, and a gone one says so', async () => {
  const cafe = join(work, 'cafe');
  mkdirSync(cafe);
  git(cafe, 'init', '-q', '-b', 'main');
  commitFile(cafe, 'menu');
  const real = (name: string) => join(realpathSync(work), name);
  const data = join(work, 'data-restart');
  const rows = (page: Page) => page.locator('.session');
  const keyOf = async (page: Page, index: number) =>
    (await rows(page).nth(index).getAttribute('data-session-key')) ?? '';

  // Two sessions with a prompt, one in the repo's folder and one in a new worktree; a third with none.
  const first = await launch(data, cafe);
  await first.page.getByRole('button', { name: 'Add repository…' }).click();
  await first.page.getByRole('button', { name: 'New session' }).click();
  await turn(first.page, 's1');
  const dialog = first.page.getByRole('dialog', { name: 'New session in cafe' });
  await first.page.getByRole('button', { name: 'New session' }).click();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(where(session(first.page, 's2'))).toHaveAttribute(
    'title',
    /\nsession-2 · cafe-session-2 · /,
  );
  await turn(first.page, 's2');
  await first.page.getByRole('button', { name: 'New session' }).click();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(session(first.page, 's3')).toHaveAttribute('data-light', 'idle');
  await quit(first.app);

  // After the restart: both come back closed and offered, in start order; the one with no prompt doesn't.
  const second = await launch(data, cafe);
  await expect(rows(second.page)).toHaveCount(2);
  await expect(where(rows(second.page).nth(0))).toHaveAttribute('title', /\nmain · /);
  await expect(where(rows(second.page).nth(1))).toHaveAttribute(
    'title',
    /\nsession-2 · cafe-session-2 · /,
  );
  const bar = second.page.getByRole('region', { name: 'Sessions to reopen' });
  await expect(bar).toContainText('2 sessions were open when Canopy closed.');

  // Reopen all: each resumes its own conversation in its own folder, and its light works.
  await bar.getByRole('button', { name: 'Reopen all' }).click();
  await expect(bar).toBeHidden();
  for (const [index, folder] of [
    [0, real('cafe')],
    [1, real('cafe-session-2')],
  ] as const) {
    const key = await keyOf(second.page, index);
    await session(second.page, key).locator('.session-select').click();
    const screen = terminal(second.page, key).locator('.xterm-rows');
    await expect(screen).toContainText('earlier: work on the fake task');
    await type(second.page, key, 'where');
    await expect(screen).toContainText(`cwd: ${folder}`);
  }
  const busy = await keyOf(second.page, 0);
  await session(second.page, busy).locator('.session-select').click();
  await type(second.page, busy, 'work');
  await expect(session(second.page, busy)).toHaveAttribute('data-light', 'working');
  await quit(second.app, 0);

  // The worktree's folder removed by hand: its session says so and can only be removed; Reopen all skips it.
  rmSync(real('cafe-session-2'), { recursive: true });
  const third = await launch(data, cafe);
  await expect(rows(third.page).nth(1).locator('.session-gone')).toHaveText('folder gone');
  await expect(where(rows(third.page).nth(1))).toHaveAttribute(
    'title',
    /\nfolder gone · session-2 · cafe-session-2/,
  );
  const thirdBar = third.page.getByRole('region', { name: 'Sessions to reopen' });
  await expect(thirdBar).toContainText(
    '2 sessions were open when Canopy closed. 1 can’t be reopened: its folder is gone.',
  );
  await rows(third.page).nth(1).locator('.session-select').click();
  await expect(third.page.locator('.closed-note')).toContainText('Its folder is gone');
  await expect(
    third.page.locator('.closed-note').getByRole('button', { name: 'Reopen' }),
  ).toHaveCount(0);
  await expect(rows(third.page).nth(1).getByRole('button', { name: 'Reopen' })).toHaveCount(0);
  await thirdBar.getByRole('button', { name: 'Reopen all' }).click();
  await expect(
    terminal(third.page, await keyOf(third.page, 0)).locator('.xterm-rows'),
  ).toContainText('fake agent resumed');
  await expect(rows(third.page).nth(1)).toHaveAttribute('data-light', 'closed');
  await expect(thirdBar).toContainText('1 can’t be reopened');
  await rows(third.page).nth(1).getByRole('button', { name: 'Remove' }).click();
  await expect(rows(third.page)).toHaveCount(1);
  await expect(thirdBar).toBeHidden();
  await third.app.close();
  const left = JSON.parse(readFileSync(join(data, 'sessions.json'), 'utf8')) as {
    sessions: { folder: string }[];
  };
  expect(left.sessions.map((s) => s.folder)).toEqual([real('cafe')]);
});

/**
 * Runs in the window (as a string: the test's own types have no DOM). Over 30 frames, the distinct
 * `[page scrolls, terminal area width, height]` seen: one means the layout held still.
 */
const DISTINCT_LAYOUTS_OVER_30_FRAMES = `(async () => {
  const seen = new Set();
  const root = document.documentElement;
  for (let i = 0; i < 30; i++) {
    await new Promise((done) => requestAnimationFrame(done));
    const pane = document.querySelector('.terminals')?.getBoundingClientRect();
    seen.add(JSON.stringify([
      root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
      pane?.width,
      pane?.height,
    ]));
  }
  return [...seen];
})()`;

test('the window holds still at any size, where scrollbars take space', async () => {
  const { app, page } = await launch(join(work, 'data-size'));
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  // 900×600 and 700×420 shook before the fix: a terminal stuck out, the page grew scrollbars, the terminals refitted.
  for (const [width, height] of [
    [1200, 800],
    [1024, 700],
    [900, 600],
    [800, 500],
    [700, 420],
  ] as const) {
    await app.evaluate(
      ({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height);
      },
      { width, height },
    );
    // A window that must pass (sprint 4.4, P8): the resize lands and its layout settles before the frames are counted.
    await page.waitForTimeout(400);
    const frames = await page.evaluate<string[]>(DISTINCT_LAYOUTS_OVER_30_FRAMES);
    expect(frames, `${String(width)}×${String(height)}`).toHaveLength(1);
    expect((JSON.parse(frames[0] ?? '[]') as unknown[])[0], 'the page scrolls').toBe(false);
  }
  await app.close();
});

test("usage: each session's context and cost, the plan's limits, and the user's own status line kept", async () => {
  // A repo whose project settings have their own status line, which Canopy's must still show (ADR 0011).
  const usageRepo = join(work, 'usage-repo');
  execFileSync('git', ['init', '-q', usageRepo]);
  mkdirSync(join(usageRepo, '.claude'));
  writeFileSync(
    join(usageRepo, '.claude', 'settings.json'),
    JSON.stringify({ statusLine: { type: 'command', command: 'cat > /dev/null; echo MY-STATUS' } }),
  );
  const { app, page } = await launch(join(work, 'data-usage'), usageRepo);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  // Before the first reply there's nothing to show (cost 0, context unknown, no limits).
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('status: MY-STATUS');
  await expect(session(page, 's1').getByRole('meter')).toHaveCount(0);
  await expect(page.locator('.plan-usage')).toHaveCount(0);

  // After a reply: the session's line, the same in its header, and the plan's limits at the bottom of the sidebar.
  await type(page, 's1', 'work');
  await type(page, 's1', 'done');
  // Each % is a bar beside its number (blue under 75%). The card keeps the context only; the cost is in the header
  // (sprint 2.11, P10).
  const rowUsage = session(page, 's1').locator('.session-usage');
  await expect(rowUsage.locator('.usage-percent')).toHaveText('10%');
  await expect(rowUsage).not.toContainText('$');
  await expect(rowUsage.getByRole('meter', { name: 'Context used' })).toHaveAttribute(
    'aria-valuenow',
    '10',
  );
  await expect(page.locator('.pane-usage')).toHaveText('ctx10%·$0.16');
  const plan = page.getByLabel('Plan usage');
  await expect(plan.locator('.plan-limit')).toHaveCount(2);
  await expect(plan).toContainText('5-hour · resets');
  await expect(plan).toContainText('week · resets');
  await expect(plan.getByRole('meter', { name: '5-hour limit used' })).toHaveAttribute(
    'aria-valuenow',
    '65',
  );
  await expect(plan.getByRole('meter', { name: 'week limit used' })).toHaveAttribute(
    'aria-valuenow',
    '9',
  );
  await expect(plan.locator('.usage-bar[data-level="ok"]')).toHaveCount(2);
  await app.close();
});

test("session cards: two lines, a compaction tick, and a PR badge that opens main's address (sprint 2.11)", async () => {
  const { app, page } = await launch(join(work, 'data-cards'));
  // The browser, stubbed: what main would open is recorded instead.
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as unknown as { __opened: string[] }).__opened = opened;
    shell.openExternal = (url: string) => {
      opened.push(url);
      return Promise.resolve();
    };
  });
  const opened = () =>
    app.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  const card = session(page, 's1');
  await expect(card).toHaveAttribute('data-light', 'idle');

  // Two lines: the label, then the second line below it (P2).
  await type(page, 's1', 'usage 81 1.27');
  const first = await card.locator('.session-line').boundingBox();
  const second = await card.locator('.session-detail').boundingBox();
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(second?.y ?? 0).toBeGreaterThanOrEqual((first?.y ?? 0) + (first?.height ?? 0) - 1);

  // The context bar's tick, where a 1M model's session compacts (the fake's tokens are T1-12's), and its level read
  // against the tick: 81% is past 80% of the way to it, so yellow (P10). The cost stays in the header.
  const meter = card.getByRole('meter', { name: 'Context used' });
  await expect(meter).toHaveAttribute('aria-valuenow', '81');
  await expect(meter).toHaveAttribute('data-level', 'high');
  await expect(meter.locator('.usage-tick')).toHaveAttribute('style', /left: 91\.\d+%/);
  await expect(card.locator('.session-usage')).toHaveAttribute(
    'title',
    /compacts on its own at about the tick \(92%\)/,
  );
  await expect(card.locator('.session-usage')).not.toContainText('$');
  await expect(page.locator('.pane-usage')).toContainText('$1.27');

  // No PR, no badge; the status line's `pr` brings one, coloured by its review state, its state in its tooltip (P7).
  await expect(card.locator('.pr-badge')).toHaveCount(0);
  await type(page, 's1', 'pr 14 pending');
  const badge = card.getByRole('button', {
    name: 'Pull request #14, review pending: open in the browser',
  });
  await expect(badge).toHaveText('#14');
  await expect(badge).toHaveAttribute('data-review', 'pending');
  await expect(badge).toHaveAttribute('title', /review pending/);
  // A click opens the address main holds for the session, which never reached the window.
  await badge.click();
  await expect.poll(opened).toEqual(['https://github.com/example/app/pull/14']);
  expect(await page.content()).not.toContain('example/app/pull/14');

  // A GitLab merge request reads `!`, and the address follows the latest report.
  await type(page, 's1', 'pr 7 approved mr');
  const mr = card.getByRole('button', { name: 'Merge request !7, approved: open in the browser' });
  await expect(mr).toHaveText('!7');
  await mr.click();
  await expect
    .poll(opened)
    .toEqual([
      'https://github.com/example/app/pull/14',
      'https://gitlab.example.com/team/app/-/merge_requests/7',
    ]);

  // Merged or closed: the badge goes, and the bar stays.
  await type(page, 's1', 'nopr');
  await expect(card.locator('.pr-badge')).toHaveCount(0);
  await expect(meter).toHaveAttribute('aria-valuenow', '81');
  await app.close();
});

test('switching conversation: /clear and /resume inside a session follow its light and usage, and Reopen resumes the latest', async () => {
  const data = join(work, 'data-switch');
  // A conversation from before, for /resume to switch to.
  const older = '99999999-9999-4999-8999-999999999999';
  const conversations = join(work, 'claude-config', 'fake-conversations');
  mkdirSync(conversations, { recursive: true });
  writeFileSync(join(conversations, older), 'an older task\n');

  const first = await launch(data);
  await first.page.getByRole('button', { name: 'Add repository…' }).click();
  await first.page.getByRole('button', { name: 'New session' }).click();
  const row = session(first.page, 's1');
  await expect(row).toHaveAttribute('data-light', 'idle');
  await type(first.page, 's1', 'work');
  await type(first.page, 's1', 'done');
  await expect(row.locator('.usage-percent')).toHaveText('10%');

  // /clear: the session goes on in a new conversation, and its usage starts again.
  await type(first.page, 's1', 'clear');
  // A new conversation with no turn yet: grey (sprint 2.14).
  await expect(row).toHaveAttribute('data-light', 'idle');
  await expect(row.locator('.usage-percent')).toHaveCount(0);
  await type(first.page, 's1', 'work');
  await expect(row).toHaveAttribute('data-light', 'working');
  await type(first.page, 's1', 'done');
  await expect(row).toHaveAttribute('data-light', 'seen');
  await expect(row.locator('.usage-percent')).toHaveText('10%');

  // /resume: the resumed conversation's usage at once, and the light follows it.
  await type(first.page, 's1', `resume ${older}`);
  await expect(row.locator('.usage-percent')).toHaveText('4%');
  // A resumed conversation has turns: seen, not grey as after /clear (T2-29; 2.14 accepted grey here).
  await expect(row).toHaveAttribute('data-light', 'seen');
  await expect(first.page.locator('.pane-usage')).toHaveText('ctx4%·$0.34');
  await type(first.page, 's1', 'work');
  await expect(row).toHaveAttribute('data-light', 'working');
  await type(first.page, 's1', 'done');
  await expect(row).toHaveAttribute('data-light', 'seen');

  // /compact: working while it compacts, then back, in the same conversation (sprint 2.7, P8).
  await type(first.page, 's1', 'compact');
  await expect(row).toHaveAttribute('data-light', 'working', { timeout: 1_000 });
  await expect(row).toHaveAttribute('data-light', 'seen', { timeout: 4_000 });

  // The Usage view (sprint 2.8, P7): the two replies' spend, counted per conversation. /clear started a new one at
  // $0, and /resume took the older one's own total, which Canopy never saw grow, so it adds nothing.
  await first.page.getByRole('button', { name: 'Usage', exact: true }).click();
  const usage = first.page.getByRole('region', { name: 'Usage' });
  await expect(usage.locator('.usage-tile').first()).toHaveText('Spend, 30 days$0.31');
  await expect(usage.getByRole('region', { name: 'Per session' })).toContainText(
    'work on the fake task',
  );
  await expect(usage.getByRole('region', { name: 'Per repo' }).locator('tbody tr')).toHaveCount(1);
  // It covers the pane as Settings does; closing it leaves the session as it was.
  await usage.getByRole('button', { name: 'Close usage' }).click();
  await expect(usage).toHaveCount(0);
  await expect(terminal(first.page, 's1')).toBeVisible();
  await quit(first.app);
  const recorded = JSON.parse(readFileSync(join(data, 'usage.json'), 'utf8')) as {
    sessions: Record<string, { days: Record<string, { costUsd: number; working: number }> }>;
  };
  const days = Object.values(recorded.sessions).flatMap((s) => Object.values(s.days));
  expect(Object.keys(recorded.sessions)).toHaveLength(1);
  expect(days.reduce((sum, d) => sum + d.costUsd, 0)).toBeCloseTo(0.31088, 5);
  expect(days.reduce((sum, d) => sum + d.working, 0)).toBeGreaterThan(0);
  const file = JSON.parse(readFileSync(join(data, 'sessions.json'), 'utf8')) as {
    sessions: { id: string; conversationId?: string }[];
  };
  expect(file.sessions).toEqual([expect.objectContaining({ conversationId: older, open: true })]);

  // After a restart, Reopen resumes the conversation it last held, in the same row.
  const { app, page } = await launch(data);
  await page.getByRole('button', { name: 'Reopen all' }).click();
  const key = (await page.locator('.session').getAttribute('data-session-key')) ?? '';
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText(
    `fake agent resumed (session ${older})`,
  );
  await expect(terminal(page, key).locator('.xterm-rows')).toContainText('earlier: an older task');
  await expectCardLabel(page.locator('.session'), 'work on the fake task');
  await type(page, key, 'work');
  await expect(session(page, key)).toHaveAttribute('data-light', 'working');
  await app.close();
});

test('changes: the session’s uncommitted files, grouped, with a diff, whitespace hidden until asked', async () => {
  const changesRepo = join(work, 'changes-repo');
  mkdirSync(changesRepo);
  git(changesRepo, 'init', '-q', '-b', 'main');
  writeFileSync(join(changesRepo, 'app.ts'), 'const a = 1;\n');
  writeFileSync(join(changesRepo, 'notes.md'), '# Notes\n');
  writeFileSync(join(changesRepo, 'spaced.txt'), 'hello\n');
  git(changesRepo, 'add', '.');
  git(changesRepo, 'commit', '-q', '-m', 'first');

  const { app, page } = await launch(join(work, 'data-changes'), changesRepo);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  // A change, a staged change, a new file, and a change only in trailing whitespace.
  writeFileSync(join(changesRepo, 'app.ts'), 'const a = 1;\nconst added = 2;\n');
  writeFileSync(join(changesRepo, 'notes.md'), '# Notes\nStaged line\n');
  git(changesRepo, 'add', 'notes.md');
  writeFileSync(join(changesRepo, 'new file.txt'), 'fresh\n');
  writeFileSync(join(changesRepo, 'spaced.txt'), 'hello   \n');

  // The tab comes right after Claude and counts the changed files.
  const tabs = page.getByRole('tablist', { name: 'Session tabs' }).getByRole('tab');
  await page.getByRole('tab', { name: /^Changes/ }).click();
  await expect(tabs).toHaveText([/Claude/, 'Changes 4', 'Files', 'Messages']);
  const list = page.getByLabel('Changed files');
  await expect(list.getByRole('region', { name: 'Staged' }).getByRole('button')).toHaveText([
    'notes.mdM',
  ]);
  await expect(list.getByRole('region', { name: 'Changes' }).getByRole('button')).toHaveText([
    'app.tsM',
    'new file.txtU',
    'spaced.txtM',
  ]);

  // Clicking a row shows its diff in Monaco, with the new line.
  await page.getByRole('button', { name: /^app\.ts/ }).click();
  const diff = page.locator('.diff-view[data-loaded="true"]');
  await expect(diff.locator('.editor.modified .view-lines')).toContainText(
    /const\s+added\s+=\s+2;/,
  );
  await expect(diff.locator('.editor.modified .line-insert')).toHaveCount(1);

  // A change only in whitespace shows none until *Show whitespace* is on.
  await page.getByRole('button', { name: /^spaced\.txt/ }).click();
  await expect(diff.locator('.editor.modified .view-lines')).toContainText('hello');
  await expect(diff.locator('.line-insert, .line-delete')).toHaveCount(0);
  await page.getByLabel('Show whitespace').check();
  await expect(diff.locator('.editor.modified .line-insert')).toHaveCount(1);

  // While the tab is shown, the list follows the folder.
  writeFileSync(join(changesRepo, 'later.txt'), 'later\n');
  await expect(tabs.nth(1)).toHaveText('Changes 5');

  expect(problems).toEqual([]);
  await app.close();
});

test('history: the push status on the tab and in the pane, and the graph with a commit’s files and diff', async () => {
  const historyRepo = join(work, 'history-repo');
  const remote = join(work, 'history-remote.git');
  mkdirSync(historyRepo);
  git(historyRepo, 'init', '-q', '-b', 'main');
  commitFile(historyRepo, 'first.txt');
  git(work, 'init', '-q', '--bare', '-b', 'main', remote);
  git(historyRepo, 'remote', 'add', 'origin', remote);
  git(historyRepo, 'push', '-q', '-u', 'origin', 'main');
  git(historyRepo, 'remote', 'set-head', 'origin', 'main');

  // Four git changes, each seen at the window's next changes read: half a second each, not 3 s (T4-31).
  const { app, page } = await launch(join(work, 'data-history'), historyRepo, SHORT_CHANGES);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  const tabs = page.getByRole('tablist', { name: 'Session tabs' }).getByRole('tab');
  await page.getByRole('tab', { name: /^Changes/ }).click();
  const line = page.locator('.branch-line');
  const graph = page.getByLabel('Graph', { exact: true }).locator('.graph-list');

  // In step with its upstream: no mark on the tab, "up to date" in the pane.
  await expect(line).toContainText('main');
  await expect(line).toContainText('→ origin/main');
  await expect(line).toContainText('up to date');
  await expect(tabs.nth(1)).toHaveText('Changes');

  // A new branch with a commit isn't published: one commit no remote has.
  git(historyRepo, 'checkout', '-q', '-b', 'topic');
  commitFile(historyRepo, 'second.txt');
  await expect(line).toContainText('not published · ↑1');
  await expect(tabs.nth(1)).toHaveText('Changes ↑1');

  // Pushed: up to date. Another commit: one to push, and VS Code's Outgoing row above it.
  git(historyRepo, 'push', '-q', '-u', 'origin', 'topic');
  await expect(line).toContainText('→ origin/topic');
  await expect(line).toContainText('up to date');
  await expect(tabs.nth(1)).toHaveText('Changes');
  commitFile(historyRepo, 'third.txt');
  await expect(tabs.nth(1)).toHaveText('Changes ↑1');
  await expect(graph.locator('.graph-row .graph-subject')).toHaveText([
    'Outgoing changes ↑1',
    'third.txt',
    'second.txt',
    'first.txt',
  ]);
  await expect(graph.locator('.graph-label')).toHaveText(['topic', 'origin/topic', 'origin/main']);

  // A commit opens to its files; a file shows its diff against the commit's parent.
  await graph.getByRole('button', { name: /^second\.txt/ }).click();
  await graph
    .getByLabel('Files in second.txt')
    .getByRole('button', { name: /^second\.txt/ })
    .click();
  const diff = page.locator('.diff-view[data-loaded="true"]');
  await expect(diff.locator('.editor.modified')).toContainText('second.txt');
  await expect(page.locator('.diff-sides')).toContainText('↔');

  expect(problems).toEqual([]);
  await app.close();
});

/**
 * A right-click menu's item, picked as the user would: native menus can't be clicked from Playwright, so the next menu
 * that opens clicks `label` itself.
 */
async function pickFromNextMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      const item = this.items.find((i) => i.label === wanted);
      if (item === undefined) throw new Error(`no menu item ${wanted}`);
      (item.click as () => void)();
      options?.callback?.();
    };
  }, label);
}

test('files: a tree of the session’s folder, edits saved with ⌘S, and new, rename and delete', async () => {
  const filesRepo = join(work, 'files-repo');
  mkdirSync(join(filesRepo, 'src'), { recursive: true });
  mkdirSync(join(filesRepo, 'build'));
  git(filesRepo, 'init', '-q', '-b', 'main');
  writeFileSync(join(filesRepo, '.gitignore'), 'build\n');
  writeFileSync(join(filesRepo, 'build', 'out.js'), '');
  writeFileSync(join(filesRepo, 'src', 'app.ts'), 'const a = 1;\n');
  writeFileSync(join(filesRepo, 'notes.md'), '# Notes\n');
  git(filesRepo, 'add', '.');
  git(filesRepo, 'commit', '-q', '-m', 'first');
  const real = realpathSync(filesRepo);

  // The open file's reread on a change on disk, at the window's changes read: half a second, not 3 s (T4-33).
  const { app, page } = await launch(join(work, 'data-files'), filesRepo, SHORT_CHANGES);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  // The tab comes after Changes; the tree lists folders first, the ignored one dimmed, and no .git.
  const tabs = page.getByRole('tablist', { name: 'Session tabs' }).getByRole('tab');
  await expect(tabs).toHaveText([/Claude/, 'Changes', 'Files', 'Messages']);
  await tabs.nth(2).click();
  const tree = page.getByRole('tree', { name: 'Files' });
  // A row's name is the file's, then its Changes letter when it has one.
  const item = (name: string) =>
    tree.getByRole('treeitem', {
      name: new RegExp(`^${name.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')}( [A-Z!])?$`),
    });
  await expect(tree.getByRole('treeitem')).toHaveText(['▸build', '▸src', '.gitignore', 'notes.md']);
  await expect(item('build')).toHaveAttribute('data-ignored', 'true');

  // Open a file, edit it, ⌘S: the dot goes, the disk has it, and Changes counts it.
  await item('src').click();
  await item('app.ts').click();
  const editor = page.locator('.code-view[data-loaded="true"]');
  await expect(editor.locator('.view-lines')).toContainText(/const\s+a\s+=\s+1;/);
  await editor.locator('.view-lines').click();
  await page.keyboard.press(KEYS.endOfFile);
  await page.keyboard.type('const b = 2;');
  await expect(tabs.nth(2).getByLabel('unsaved')).toBeVisible();
  await page.keyboard.press(KEYS.save);
  await expect(tabs.nth(2).getByLabel('unsaved')).toHaveCount(0);
  expect(readFileSync(join(filesRepo, 'src', 'app.ts'), 'utf8')).toBe('const a = 1;\nconst b = 2;');
  await expect(tabs.nth(1)).toHaveText('Changes 1');

  // Changed on disk with no edits: reloaded in place. With edits: a bar, and Reload takes the disk's version. Each
  // is seen within 2 s, at the short interval: the second change comes straight after a read saw the first, so a
  // 3 s interval always misses it (T4-33).
  const reread = { timeout: 2_000 };
  writeFileSync(join(filesRepo, 'src', 'app.ts'), 'const c = 3;\n');
  await expect(editor.locator('.view-lines')).toContainText(/const\s+c\s+=\s+3;/, reread);
  await editor.locator('.view-lines').click();
  await page.keyboard.type('// mine ');
  writeFileSync(join(filesRepo, 'src', 'app.ts'), 'const d = 4;\n');
  const bar = page.locator('.file-bar');
  await expect(bar).toContainText('Changed on disk.', reread);
  await expect(editor.locator('.view-lines')).toContainText('// mine');
  await bar.getByRole('button', { name: 'Reload' }).click();
  await expect(editor.locator('.view-lines')).toContainText(/const\s+d\s+=\s+4;/);
  await expect(tabs.nth(2).getByLabel('unsaved')).toHaveCount(0);

  // New file from the toolbar: created and opened.
  await page.getByRole('button', { name: 'New File' }).click();
  await page.getByLabel('File name').fill('todo.md');
  await page.getByLabel('File name').press('Enter');
  await expect(item('todo.md')).toBeVisible();
  await expect(page.locator('.diff-path')).toHaveText('todo.md');
  expect(existsSync(join(filesRepo, 'todo.md'))).toBe(true);

  // Rename from the right-click menu.
  await pickFromNextMenu(app, 'Rename…');
  await item('notes.md').click({ button: 'right' });
  await page.getByLabel('New name').fill('notes-2.md');
  await page.getByLabel('New name').press('Enter');
  await expect(item('notes-2.md')).toBeVisible();
  expect(existsSync(join(filesRepo, 'notes-2.md'))).toBe(true);
  expect(existsSync(join(filesRepo, 'notes.md'))).toBe(false);

  // Delete: asked in main, then to the Trash (stubbed here); a No leaves it.
  await answerNext(app, 1);
  await item('todo.md').focus();
  await page.keyboard.press(KEYS.trash);
  await expect.poll(() => asked(app)).toContain('Move “todo.md” to the Trash?');
  expect(existsSync(join(filesRepo, 'todo.md'))).toBe(true);
  await answerNext(app, 0);
  await item('todo.md').focus();
  await page.keyboard.press(KEYS.trash);
  await expect(item('todo.md')).toHaveCount(0);
  expect(
    await app.evaluate(() => (globalThis as unknown as { __trashed: string[] }).__trashed),
  ).toEqual([join(real, 'todo.md')]);

  expect(problems).toEqual([]);
  await app.close();
});

test('settings: a view over the pane, saved as changed, refused with a reason, and used by sessions', async () => {
  const data = join(work, 'data-settings');
  const { app, page } = await launch(data);
  await page.getByRole('button', { name: 'Add repository…' }).click();
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await type(page, 's1', 'scroll');
  const rows = terminal(page, 's1').locator('.xterm-rows');
  await expect(rows).toContainText('line 300');
  const settings = page.getByRole('region', { name: 'Settings' });
  const gear = page.getByRole('button', { name: 'Settings', exact: true });
  const pageButton = (name: string) =>
    settings
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name, exact: true });

  // ⌘, (the menu item) opens Settings over the pane; Esc closes it, and the session is as it was: its tab and its
  // terminal's scrollback (P1).
  const tab = (name: string | RegExp) =>
    page.getByRole('tab', { name, exact: typeof name === 'string' });
  await tab('Files').click();
  await menu(app, 'Settings…');
  await expect(settings).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'General' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(tab('Files')).toHaveAttribute('aria-selected', 'true');
  await tab(/Claude/).click();
  await expect(rows).toContainText('line 300');

  // The terminal's font size: refused out of range, with the reason; saved in range, and the open terminal changes
  // at once (P6). Clicking a session closes Settings.
  await gear.click();
  await pageButton('Terminal').click();
  const fontSize = page.locator('#setting-terminal-fontSize');
  await fontSize.fill('99');
  await fontSize.press('Enter');
  await expect(settings.getByRole('alert')).toHaveText('The size must be from 8 to 32.');
  await fontSize.fill('16');
  await fontSize.press('Enter');
  await expect(settings.getByRole('alert')).toHaveCount(0);
  await expect(rows).toHaveCSS('font-size', '16px');
  await session(page, 's1').locator('.session-select').click();
  await expect(settings).toBeHidden();
  await expect(rows).toContainText('line 300');

  // Claude's extra arguments: a flag that skips Canopy's hooks is refused (P7).
  await gear.click();
  await pageButton('Claude').click();
  const args = page.locator('#setting-agents-claude-args');
  await args.fill('--model sonnet --bare');
  await args.press('Enter');
  await expect(settings.getByRole('alert')).toContainText('--bare');
  await args.fill('--model sonnet');
  await args.press('Enter');
  await expect(settings.getByRole('alert')).toHaveCount(0);

  // A custom editor command names the Open in… button (P5).
  await pageButton('General').click();
  await page.locator('#setting-editor-choice').selectOption('custom');
  const command = page.locator('#setting-editor-command');
  await command.fill('/usr/bin/true');
  await command.press('Enter');
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(settings).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open in true' })).toBeEnabled();

  // A new session gets the extra arguments.
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in demo-repo' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's2').locator('.xterm-rows')).toContainText(
    'extra args: --model sonnet',
  );

  await app.close();
  const saved = JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as Record<
    string,
    Record<string, unknown>
  >;
  expect(saved['version']).toBe(1);
  expect(saved['terminal']).toMatchObject({ fontSize: 16 });
  expect(saved['editor']).toEqual({ choice: 'custom', command: '/usr/bin/true' });
  // Sprint 7.1 (P10): the task tools' choice is saved beside them, on by default.
  expect(saved['agents']).toEqual({
    claude: { path: '', args: '--model sonnet', taskTools: 'on' },
  });
});

test('opened from the Finder: sessions and shells get the PATH of the user’s login shell, not launchd’s', async () => {
  // What the Finder or the Dock gives an app: no TERM and launchd's minimal PATH (sprint 4.1, P7). The login shell here
  // adds a folder of its own to PATH, as a user's .zshrc would, and runs what Canopy asks (`-l -i -c <command>`).
  const loginShell = join(work, 'login-shell');
  writeFileSync(
    loginShell,
    '#!/bin/sh\nPATH="/from/login/shell:$PATH"\nexport PATH\nexec /bin/sh -c "$4"\n',
    { mode: 0o755 },
  );
  const launchd = '/usr/bin:/bin:/usr/sbin:/sbin';
  const { app } = await launch(join(work, 'data-finder'), undefined, {
    TERM: '',
    PATH: launchd,
    SHELL: loginShell,
  });
  expect(await app.evaluate(() => process.env['PATH'])).toBe(`/from/login/shell:${launchd}`);
  await app.close();
});

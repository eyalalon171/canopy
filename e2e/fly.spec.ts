/**
 * Fly (sprint 7.1; sprint 7.7, the Fly inbox brief): one page for acting on what waits on the user. Claude's dialogs and
 * the user's ended turns are rows of the inbox, read from the hooks main forwards (7.1's P3, P4), grouped by repo with
 * what blocks first (7.7's P1); the selected one shows large in the detail, with what started its turn (P2, P12) and
 * its Markdown as elements (P3), beside the context rail (P4). *Not yet* folds one into *Later* until its session does
 * anything new (7.1's P5); the ticker has the latest lines that matter (P6); the overview shows when nothing waits
 * (P5); Canopy's session is a drawer (P7); every action has a key (P8); the sidebar folds to a rail of lights (P9). The
 * built app, its own app data and the fake `claude`, which replays the hooks measured on 2.1.346 and 2.1.347.
 */
import { execFileSync } from 'node:child_process';
import {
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

import { expect, test, type Page } from '@playwright/test';

import type { CanopyApi } from '../src/shared/api';
import { launchCanopy } from './app';

/** Sprint 7.2: the window's answer calls, as a spec makes them itself, past the window's own checks. */
type FlyCalls = Pick<CanopyApi, 'flyAnswer' | 'flySendPrompt'>;

/** An element's widths, as a spec's types (no DOM library) see it. */
interface Wide {
  readonly clientWidth: number;
  readonly scrollWidth: number;
}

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

function makeRepo(name: string): string {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  return repo;
}

function repoEntry(path: string, name: string) {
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
  };
}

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
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  // The full sidebar's button; while Fly shows, the rail's (P9).
  const flyButton = page.locator('.sidebar .fly-button');
  const flyCount = page.locator('.sidebar').getByTestId('fly-count');
  const fly = page.getByRole('region', { name: 'Fly' });
  /** A row of the inbox, by its session's name. */
  const row = (name: string) =>
    fly.locator('.fly-row', { has: page.locator('.fly-row-name', { hasText: name }) });
  /** The selected item, large (P2). */
  const detail = fly.getByRole('region', { name: 'Selected' });
  const ticker = fly.locator('.fly-ticker');
  /** Selects a session's row and gives its detail. */
  const pick = async (name: string) => {
    await row(name).click();
    await expect(row(name)).toHaveAttribute('aria-pressed', 'true');
    return detail;
  };
  const closeFly = () => fly.getByRole('button', { name: 'Close Fly' }).click();
  return { session, terminal, type, flyButton, flyCount, fly, row, detail, ticker, pick, closeFly };
}

test.beforeAll(() => {
  workLink = mkdtempSync(join(tmpdir(), 'cnp-fly-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('the inbox puts what blocks first; keys select, fold and open; a message brings a folded item back', async () => {
  const repo = makeRepo('fly-repo');
  const data = dataWith('data-queue', [repoEntry(repo, 'fly-repo')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-queue'),
  });
  const { session, terminal, type, flyButton, flyCount, fly, row, detail, ticker } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await expect(flyCount).toHaveCount(0);

    // The user's turn ends while another session is selected (`later`: Stop 1.5 s on), then a permission prompt.
    await type('s1', 'work');
    await type('s1', 'later');
    await session('s2').click();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await type('s2', 'work');
    await type('s2', 'flyask');
    await expect(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await expect(flyCount).toHaveText('2');

    // P1: under the repo, the prompt that blocks before the older turn that ended; the first row selected (P2).
    await flyButton.click();
    await expect(fly).toBeVisible();
    await expect(fly.locator('.fly-repo-head')).toContainText(['fly-repo']);
    await expect(fly.locator('.fly-row .fly-pill')).toHaveText(['Permission', 'Turn ended']);
    await expect(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
    await expect(row('Session 2').locator('.fly-row-summary')).toContainText('Bash:');
    // The detail: the whole request, its suggestions, and what started its turn (P12).
    await expect(detail.locator('.fly-code')).toContainText('"command": "touch b3.txt"');
    // Sprint 7.2: its suggestions are the answer's buttons, each for this session only.
    await expect(
      detail.getByRole('button', {
        name: "Allow, and don't ask again this session: Bash(touch:*)",
      }),
    ).toBeVisible();
    await expect(
      detail.getByRole('button', { name: 'Allow, and accept edits this session' }),
    ).toBeVisible();
    await expect(detail.getByRole('region', { name: 'What started it' })).toContainText(
      'You askedwork on the fake task',
    );

    // P8: `j` selects the next row; selecting marks nothing seen.
    await page.keyboard.press('j');
    await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail).toContainText('Done: the fake task is finished. Nothing else changed.');
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');

    // `l` is *Not yet*: to *Later*, out of the count; the row before is selected, at the list's end (C3).
    await page.keyboard.press('l');
    await expect(flyCount).toHaveText('1');
    await expect(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you · 1 later');
    await expect(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
    await fly.getByRole('button', { name: /Later/ }).click();
    await row('Session 1').click();
    await expect(detail.getByRole('button', { name: 'Back to the queue' })).toBeVisible();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');

    // `o` opens the selected item's session and closes Fly; answered there, its item leaves.
    await row('Session 2').click();
    await page.keyboard.press('o');
    await expect(fly).toBeHidden();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's2');
    await type('s2', 'allow');
    await expect(session('s2')).toHaveAttribute('data-light', 'working');
    await expect(flyCount).toHaveCount(0);

    // A message to the folded session wakes it: its item is back, with its turn's reply (T7-13).
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: 'please merge' })}`);
    await expect(terminal('s2')).toContainText('status=delivered');
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    await expect(row('Session 1')).toHaveCount(1);
    await expect(detail).toContainText('Done with the message: please merge');
    await expect(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you');
    // The ticker: the message between sessions, and the turn it started marked with its sender (P6).
    await expect(ticker.locator('.fly-line', { hasText: '→ Session 1: please merge' })).toHaveCount(
      1,
    );
    await expect(
      ticker.locator('.fly-line', { hasText: 'a message from Session 2' }).first(),
    ).toContainText('Session 1');
    await expect(ticker).not.toContainText('Session-2'); // T7-8
  } finally {
    await app.close();
  }
});

test('a question, a plan and a cut request show whole in the detail, with what was asked and answered; tasks stay out of the ticker', async () => {
  const repo = makeRepo('fly-dialogs');
  const data = dataWith('data-dialogs', [repoEntry(repo, 'fly-dialogs')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-dialogs'),
  });
  const { terminal, type, flyButton, fly, detail, ticker, closeFly } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-dialogs' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');

    await type('s1', 'prompt pick a colour for the header');
    await type('s1', 'flyquestion');
    await flyButton.click();
    await expect(detail.locator('.fly-pill')).toHaveText('Question');
    await expect(detail).toContainText('Colour');
    await expect(detail).toContainText('Which colour?');
    // Sprint 7.2: the options are the answer's, one list.
    await expect(detail.getByRole('radio')).toHaveCount(2);
    await expect(
      detail.getByRole('radio', { name: 'Red · Choose red', exact: true }),
    ).toBeVisible();
    await expect(
      detail.getByRole('radio', { name: 'Blue · Choose blue', exact: true }),
    ).toBeVisible();
    await expect(detail.locator('.fly-options')).toHaveCount(0);
    const started = detail.getByRole('region', { name: 'What started it' });
    await expect(started.locator('.fly-asked')).toHaveText('pick a colour for the header');
    await closeFly();

    // P12: the user picks Red (AskUserQuestion's PostToolUse, as measured), then a plan in the same turn: its detail
    // says what was asked and answered, across main and the window. A plan's text as elements; its file never shown.
    await type('s1', 'flyanswer');
    await type('s1', 'flyplan');
    await flyButton.click();
    await expect(detail.locator('.fly-pill')).toHaveText('Plan');
    await expect(started.locator('.fly-asked')).toHaveText('pick a colour for the header');
    await expect(started.locator('.fly-answered')).toHaveText([
      'You answered: Which colour? → Red',
    ]);
    await expect(detail.locator('.fly-plan h3')).toHaveText('Plan');
    await expect(detail.locator('.fly-plan p')).toHaveText('Create d.txt containing hi.');
    await expect(detail.locator('.fly-plan')).not.toContainText('#');
    await expect(fly).not.toContainText('never-read');
    await closeFly();
    await type('s1', 'allow');

    // Over 64 KiB: cut, and the detail says so.
    await type('s1', 'flybig');
    await flyButton.click();
    await expect(detail).toContainText('Cut at 64 KiB');
    const shown = await detail.locator('.fly-code').textContent();
    expect(shown?.length).toBeLessThanOrEqual(64 * 1024);
    await closeFly();
    await type('s1', 'allow');

    // 7.1's P10: the task tools are on by default; a task line is bookkeeping, never in the ticker (P6, C4).
    await type('s1', 'flytasks');
    await expect(terminal('s1')).toContainText('task tools: 1');
    await type('s1', 'done');
    await flyButton.click();
    await expect(ticker.locator('.fly-line', { hasText: 'Turn ended' })).toHaveCount(1);
    await expect(ticker).not.toContainText('Task');
  } finally {
    await app.close();
  }
});

test("the task tools' setting reaches the next session, and the user's own value is kept", async () => {
  const repo = makeRepo('fly-tasks');
  const data = dataWith('data-tasks', [repoEntry(repo, 'fly-tasks')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-tasks'),
    env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '0' },
  });
  const { terminal, type } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-tasks' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await type('s1', 'flytasks');
    await expect(terminal('s1')).toContainText('task tools: 0');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Claude', exact: true }).click();
    const choice = page.getByLabel('Task tools');
    await expect(choice).toHaveValue('on');
    await choice.selectOption('when-present');
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in fly-tasks' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await type('s2', 'flytasks');
    await expect(terminal('s2')).toContainText('task tools: 0');
  } finally {
    await app.close();
  }
});

test("Canopy's session is a drawer on c; a Canopy item is answered in the detail; the filter stays across a switch", async () => {
  const repoA = makeRepo('fly-a');
  const repoB = makeRepo('fly-b');
  const data = dataWith('data-drawer', [repoEntry(repoA, 'fly-a'), repoEntry(repoB, 'fly-b')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repoA,
    claudeConfigDir: join(work, 'claude-config-drawer'),
    canopySession: true,
    // Canopy's session's reply, in Markdown, for the drawer (P3).
    env: { CANOPY_FAKE_REPLY: JSON.stringify('## Status\n\nAll **done**: `ok`.').slice(1, -1) },
  });
  const { session, terminal, type, flyButton, flyCount, fly, row, detail, ticker } = helpers(page);
  const canopyCard = page.locator('.canopy-pinned .session');
  try {
    await expect(canopyCard).toHaveCount(1, { timeout: 10_000 });
    const canopy = (await canopyCard.getAttribute('data-session-key')) ?? '';
    await expect(canopyCard).toHaveAttribute('data-light', 'idle', { timeout: 10_000 });
    await type(canopy, 'work');
    await type(canopy, 'done');
    // Looked at as it ended, so it makes no item (7.1's P4).
    await expect(canopyCard).toHaveAttribute('data-light', 'seen');

    await page.getByRole('button', { name: 'New session in fly-a' }).click();
    const a = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(a)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-b' }).click();
    const b = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(b)).toContainText('fake agent ready');

    // A message from another repo waits for the user's Deliver: a Canopy item of the receiver's. Both repos' sessions
    // are *Session 1*, so the receiver is named by its id, as `sessions` lists it.
    await type(a, 'api sessions');
    await expect(terminal(a)).toContainText(/api: you .*? id=[0-9a-f-]{36}/);
    const receiverId =
      /api: you [^\n]*? id=([0-9a-f-]{36})/.exec((await terminal(a).textContent()) ?? '')?.[1] ??
      '';
    await type(b, `api message ${JSON.stringify({ to: receiverId, text: 'cross-repo' })}`);
    await expect(terminal(b)).toContainText('status=held');
    await expect(flyCount).toHaveText('1');

    await flyButton.click();
    await expect(row('Session 1').locator('.fly-pill')).toHaveText('Message');
    await expect(detail.getByRole('region', { name: 'A message waits for you' })).toContainText(
      'cross-repo',
    );
    // T7-7: both are *Session 1*: the detail names its repo and worktree, and the ticker's line its sender's.
    await expect(detail.locator('.fly-detail-where')).toContainText('fly-a › main');
    await expect(
      ticker
        .locator('.fly-line', { hasText: '→ Session 1: cross-repo' })
        .locator('.fly-line-place'),
    ).toHaveText('fly-b › main');

    // P7: the drawer is closed by default; `c` opens it, its reply as elements; Esc closes it, then Fly.
    const drawer = fly.getByRole('complementary', { name: "Canopy's session" });
    await expect(drawer).toHaveCount(0);
    await page.keyboard.press('c');
    await expect(drawer.locator('h3')).toHaveText('Status');
    await expect(drawer.locator('strong')).toHaveText('done');
    await expect(drawer.locator('code')).toHaveText('ok');
    expect((await drawer.textContent()) ?? '').not.toMatch(/##|\*\*|`/);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(fly).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(fly).toBeHidden();
    await flyButton.click();
    await fly.getByRole('button', { name: /Canopy’s session/ }).click();
    await expect(drawer).toBeVisible();

    // The filter narrows the inbox: fly-b has nothing waiting, so its overview shows; it stays across Usage, Plans
    // and a session, as the drawer does.
    await fly.getByLabel('Show the repo').selectOption(repoB);
    await expect(row('Session 1')).toHaveCount(0);
    await expect(
      fly.getByRole('region', { name: 'Overview' }).locator('.fly-repo-head'),
    ).toHaveText([/^fly-b/]);
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await expect(fly).toBeHidden();
    await flyButton.click();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    await expect(fly).toBeHidden();
    await session(b).click();
    await flyButton.click();
    await expect(fly.getByLabel('Show the repo')).toHaveValue(repoB);
    await expect(row('Session 1')).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await fly.getByLabel('Show the repo').selectOption('');

    // Answered in the detail, through 5.25's call: it leaves, and the count with it; the overview shows.
    await row('Session 1').click();
    await detail.getByRole('button', { name: 'Deliver' }).click();
    await expect(row('Session 1')).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);
    await expect(fly.getByRole('region', { name: 'Overview' })).toBeVisible();

    // The drawer's Open goes to Canopy's session.
    await drawer.getByRole('button', { name: 'Open' }).click();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', canopy);
  } finally {
    await app.close();
  }
});

test('a trust prompt has Open only; an ask is confirmed in the detail, whole, and the ticker says so', async () => {
  const repo = makeRepo('fly-ask');
  const data = dataWith('data-ask', [repoEntry(repo, 'fly-ask')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-ask'),
    env: { CANOPY_FAKE_CLAUDE_TRUST: 'ask' },
  });
  const { session, terminal, type, flyButton, flyCount, detail, ticker, closeFly } = helpers(page);
  try {
    // T1-18's folder-trust prompt: a *needs you* no hook describes, of no known kind, with Open only; no turn was
    // seen to open, so nothing says what started it (P12).
    await page.getByRole('button', { name: 'New session in fly-ask' }).click();
    await expect(terminal('s1')).toContainText('Yes, I trust this folder');
    await expect(session('s1')).toHaveAttribute('data-light', 'needs_you');
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    await expect(detail.locator('.fly-pill')).toHaveText('Needs you');
    await expect(detail).toContainText('It waits on you in its terminal.');
    await expect(detail.getByRole('region', { name: 'What started it' })).toHaveCount(0);
    const buttons = detail.locator('.fly-card-actions').getByRole('button');
    await expect(buttons).toHaveCount(2);
    await expect(buttons.nth(0)).toHaveAccessibleName('Open');
    await expect(buttons.nth(1)).toHaveAccessibleName('Not yet');
    await buttons.nth(0).click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(terminal('s1')).toContainText('fake agent ready');
    await expect(flyCount).toHaveCount(0);

    // An ask with an 8 KiB first command, the most a start takes: shown whole, never cut (7.1's P4).
    const tail = ' TAIL-0123456789-END';
    const words = 'read the plan and ';
    const long = `${words.repeat(Math.ceil(8192 / words.length)).slice(0, 8192 - tail.length)}${tail}`;
    const args = join(work, 'fly-start.json');
    writeFileSync(args, JSON.stringify({ where: 'folder', prompt: long }));
    await type('s1', `apifile start_session ${args}`);
    await expect(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    await expect(detail.locator('.fly-pill')).toHaveText('Canopy asks');
    const ask = detail.getByRole('region', { name: 'A session asks you' });
    await expect(ask).toContainText(tail.trim());
    await expect(detail).not.toContainText('Cut at 64 KiB');

    // *Confirm* in the detail: the session starts, and the ticker has the user's answer and the asker's turn.
    await ask.getByRole('button', { name: 'Confirm' }).click();
    await expect(flyCount).toHaveCount(0);
    await expect(page.locator('.session')).toHaveCount(2, { timeout: 15_000 });
    await expect(ticker.locator('.fly-line', { hasText: 'by you' })).toHaveCount(1);
    // T7-8: the confirmed ask's notice wakes the asker; its turn's line names the app. The notice itself is Canopy's
    // to a session, never in the ticker (P6).
    await expect(
      ticker.locator('.fly-line', { hasText: 'a message from the Canopy app' }),
    ).toHaveCount(1);
    await expect(ticker.locator('.fly-line', { hasText: '→ Session 1' })).toHaveCount(0);
    await closeFly();
    await session('s1').click();
    await expect(page.getByRole('region', { name: 'A session asks you' })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('the detail names its repo and worktree and shows a reply as elements, whole; Mark seen on s; the overview tile (T7-7, T7-11, T7-10)', async () => {
  const repoX = makeRepo('fly-x');
  const repoY = makeRepo('fly-y');
  const data = dataWith('data-place', [repoEntry(repoX, 'fly-x'), repoEntry(repoY, 'fly-y')]);
  // A Markdown reply of 40 lines and more (C2), with a heading, bold, code and a list (P3, T7-11).
  const items = Array.from({ length: 40 }, (_, n) => `- item ${String(n + 1)}`);
  const reply = ['## Summary', '', 'The **login form** posts to `/auth/login`.', '', ...items].join(
    '\n',
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repoX,
    claudeConfigDir: join(work, 'claude-config-place'),
    env: { CANOPY_FAKE_REPLY: JSON.stringify(reply).slice(1, -1) },
  });
  const { session, terminal, type, flyButton, flyCount, fly, row, detail, ticker } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-x' }).click();
    const x = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(x)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-y' }).click();
    const y = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(y)).toContainText('fake agent ready');

    // fly-x's *Session 1* ends a turn unseen (`later`: Stop 1.5 s on), while fly-y's *Session 1* is selected.
    await type(x, 'work');
    await type(x, 'later');
    await session(y).click();
    await expect(session(x)).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');

    await flyButton.click();
    const item = detail.locator('.fly-detail-item');
    await expect(item).toHaveAttribute('aria-label', 'Session 1, fly-x › main: Turn ended');
    await expect(row('Session 1').locator('.fly-row-summary')).toHaveText('Summary');
    const line = ticker.locator('.fly-line', { hasText: 'Turn ended' }).first();
    await expect(line.locator('.fly-line-name')).toHaveText('Session 1');
    await expect(line.locator('.fly-line-place')).toHaveText('fly-x › main');

    // P3: the reply as elements, never raw: a heading, bold, code and every item of its list (C2: whole, scrolling).
    const md = detail.locator('.fly-reply');
    await expect(md.locator('h3')).toHaveText('Summary');
    await expect(md.locator('strong')).toHaveText('login form');
    await expect(md.locator('code')).toHaveText('/auth/login');
    await expect(md.locator('li')).toHaveCount(40);
    await expect(md.locator('li').last()).toHaveText('item 40');
    const text = (await md.textContent()) ?? '';
    expect(text).not.toMatch(/##|\*\*|`/);
    await md.locator('li').last().scrollIntoViewIfNeeded();
    await expect(md.locator('li').last()).toBeInViewport();

    // P4: the rail says the session is on no plan item and in no batch, and what it reported.
    const rail = fly.getByRole('complementary', { name: 'Context' });
    await expect(rail).toContainText('On no plan item.');
    await expect(rail).toContainText('In no batch.');

    // *Mark seen* on `s`: the item goes, the light turns Seen as a look would (T7-10); with nothing left, the
    // overview shows, its tile with the reply's last line.
    await expect(detail.getByRole('button', { name: 'Mark seen' })).toBeVisible();
    await page.keyboard.press('s');
    await expect(row('Session 1')).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);
    await expect(session(x)).toHaveAttribute('data-light', 'seen');
    const overview = fly.getByRole('region', { name: 'Overview' });
    const tile = overview.locator(`.fly-tile[data-session-key="${x}"]`);
    await expect(tile.locator('.fly-last-reply')).toHaveText('• item 40');
    // A tile's click opens its session, as *Open* does.
    await tile.locator('.fly-last-reply').click();
    await expect(fly).toBeHidden();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', x);
  } finally {
    await app.close();
  }
});

test("a turn-ended item's Open and Mark seen drop it while a message's turn works (T7-13)", async () => {
  const repo = makeRepo('fly-working');
  const data = dataWith('data-working', [repoEntry(repo, 'fly-working')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-working'),
  });
  const { session, terminal, type, flyButton, flyCount, fly, row, detail } = helpers(page);
  /** Session 1's user turn ends unseen (`later`: Stop 1.5 s on), then a message's turn there works until released. */
  const endedThenWorking = async (release: string) => {
    await type('s1', 'work');
    await type('s1', 'later');
    await session('s2').click();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: `hold ${release}` })}`);
    await expect(session('s1')).toHaveAttribute('data-light', 'working');
  };
  try {
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');

    // *Open* while it works: the item goes at once, though the light has no *seen* to report until it rests.
    const first = join(work, 'release-open');
    await endedThenWorking(first);
    await flyButton.click();
    await detail.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await session('s2').click();
    await expect(flyCount).toHaveCount(0);
    // The message's turn ends unseen: no item comes back, as none waited.
    writeFileSync(first, '');
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveCount(0);

    // *Mark seen* while it works: the item goes, and the session goes on working.
    const second = join(work, 'release-mark');
    await endedThenWorking(second);
    await flyButton.click();
    await detail.getByRole('button', { name: 'Mark seen' }).click();
    await expect(row('Session 1')).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);
    await expect(session('s1')).toHaveAttribute('data-light', 'working');
    writeFileSync(second, '');
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(fly.locator('.fly-row')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('ten sessions and five waiting fit a 1280 px window; v and i switch views; the rail opens a session with the sidebar back (C1, P9)', async () => {
  const repoP = makeRepo('fly-p');
  const repoQ = makeRepo('fly-q');
  const data = dataWith('data-scale', [repoEntry(repoP, 'fly-p'), repoEntry(repoQ, 'fly-q')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repoP,
    claudeConfigDir: join(work, 'claude-config-scale'),
  });
  const { session, terminal, type, flyButton, flyCount, fly } = helpers(page);
  try {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
    });
    const keys: string[] = [];
    for (const name of ['fly-p', 'fly-q'].flatMap((r) => [r, r, r, r, r])) {
      await page.getByRole('button', { name: `New session in ${name}` }).click();
      const key = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
      keys.push(key);
    }
    for (const key of keys) await expect(terminal(key)).toContainText('fake agent ready');
    // Five permission prompts, across both repos.
    for (const key of [keys[0], keys[2], keys[4], keys[6], keys[8]]) {
      await type(key ?? '', 'flyask');
    }
    await expect(flyCount).toHaveText('5');
    // The sidebar's saved width, as it comes back.
    const width = await page.locator('.sidebar').getAttribute('data-width');

    await flyButton.click();
    await expect(fly.locator('.fly-row')).toHaveCount(5);
    // C1: no sideways scroll, in the page or the list; every row reachable.
    const wide = await page.evaluate(() => {
      const doc = (globalThis as unknown as { document: { documentElement: Wide } }).document;
      return { scroll: doc.documentElement.scrollWidth, client: doc.documentElement.clientWidth };
    });
    expect(wide.scroll).toBeLessThanOrEqual(wide.client);
    const list = await fly
      .locator('.fly-inbox')
      .evaluate((el: Wide) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(list.scroll).toBeLessThanOrEqual(list.client);
    for (let i = 0; i < 5; i += 1) {
      const r = fly.locator('.fly-row').nth(i);
      await r.scrollIntoViewIfNeeded();
      await expect(r).toBeInViewport();
    }
    // Grouped by repo, in the sidebar's order.
    await expect(fly.locator('.fly-inbox .fly-repo-head')).toHaveText([/^fly-p/, /^fly-q/]);

    // P5: `v` shows the overview while things wait, with every running session's tile; `i` goes back.
    await page.keyboard.press('v');
    await expect(fly.getByRole('region', { name: 'Overview' }).locator('.fly-tile')).toHaveCount(
      10,
    );
    await page.keyboard.press('i');
    await expect(fly.locator('.fly-row')).toHaveCount(5);

    // P9: the sidebar is a rail of lights while Fly shows; a light opens its session, the full sidebar back.
    const rail = page.getByRole('complementary', { name: 'Sessions' });
    await expect(rail.locator('.rail-light')).toHaveCount(10);
    await expect(page.locator('.sidebar')).toBeHidden();
    await expect(rail.locator('.sidebar-border')).toHaveCount(0);
    await rail.locator(`.rail-light[data-session-key="${keys[3] ?? ''}"]`).click();
    await expect(fly).toBeHidden();
    await expect(rail).toHaveCount(0);
    await expect(page.locator('.sidebar')).toBeVisible();
    await expect(page.locator('.sidebar')).toHaveAttribute('data-width', width ?? '');
    await expect(page.locator('.session.selected')).toHaveAttribute(
      'data-session-key',
      keys[3] ?? '',
    );
    await expect(session(keys[3] ?? '')).toBeVisible();
  } finally {
    await app.close();
  }
});

test.describe("the selection across a reopen, Later while nothing else waits, and the rail's plan limits (T7-15, T7-16, T7-17)", () => {
  test('Fly reopens on the row it closed on; N later shows the inbox with Later open though nothing else waits', async () => {
    const repo = makeRepo('fly-later');
    const data = dataWith('data-later', [repoEntry(repo, 'fly-later')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-later'),
    });
    const { session, terminal, type, flyButton, flyCount, fly, row, detail, closeFly } =
      helpers(page);
    const overview = fly.getByRole('region', { name: 'Overview' });
    const backToQueue = detail.getByRole('button', { name: 'Back to the queue' });
    try {
      await page.getByRole('button', { name: 'New session in fly-later' }).click();
      await expect(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in fly-later' }).click();
      await expect(terminal('s2')).toContainText('fake agent ready');
      // Session 3 is only switched to and back: selecting Session 1 would mark its turn seen.
      await page.getByRole('button', { name: 'New session in fly-later' }).click();
      await expect(terminal('s3')).toContainText('fake agent ready');
      // Session 1's turn ends unseen (`later`: Stop 1.5 s on); Session 2 asks a permission.
      await type('s1', 'work');
      await type('s1', 'later');
      await session('s2').click();
      await expect(session('s1')).toHaveAttribute('data-light', 'finished');
      await type('s2', 'flyask');
      await expect(flyCount).toHaveText('2');

      // T7-15: the second row selected, Fly closed, another session selected and back: it opens on that row again.
      await flyButton.click();
      await expect(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('j');
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await closeFly();
      await expect(fly).toBeHidden();
      await session('s3').click();
      await session('s2').click();
      await flyButton.click();
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await expect(detail).toContainText('Done: the fake task is finished.');

      // Session 1's item to *Later*; Session 2's prompt answered in its terminal: nothing else waits.
      await page.keyboard.press('l');
      await expect(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('o');
      await expect(fly).toBeHidden();
      await type('s2', 'allow');
      await expect(session('s2')).toHaveAttribute('data-light', 'working');
      await expect(flyCount).toHaveCount(0);

      // T7-16: the overview shows by itself; its *1 later* shows the inbox, Later open, its item selected.
      await flyButton.click();
      await expect(overview).toBeVisible();
      await expect(fly.getByTestId('fly-waiting')).toHaveText('0 wait on you · 1 later');
      await fly.locator('.fly-all-clear').getByRole('button', { name: '1 later' }).click();
      await expect(overview).toHaveCount(0);
      await expect(fly.getByRole('button', { name: /Later/ })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await expect(backToQueue).toBeVisible();

      // Closed and reopened with a switch between: as it was (T7-15).
      await closeFly();
      await session('s3').click();
      await session('s2').click();
      await flyButton.click();
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await expect(backToQueue).toBeVisible();

      // `v` goes back to the overview; the header's *1 later*, and `i`, show the inbox again.
      await page.keyboard.press('v');
      await expect(overview).toBeVisible();
      await fly.getByTestId('fly-waiting').getByRole('button', { name: '1 later' }).click();
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('v');
      await expect(overview).toBeVisible();
      await page.keyboard.press('i');
      await expect(row('Session 1')).toHaveAttribute('aria-pressed', 'true');

      // *Back to the queue*: it waits again, in the inbox; marked seen, nothing is left and the overview is back.
      await backToQueue.click();
      await expect(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you');
      await page.keyboard.press('s');
      await expect(flyCount).toHaveCount(0);
      await expect(overview).toBeVisible();
    } finally {
      await app.close();
    }
  });

  test("the rail shows the plan's limits, short, as the sidebar's footer has them, and none before any is reported (T7-17)", async () => {
    const repo = makeRepo('fly-limits');
    const data = dataWith('data-limits', [repoEntry(repo, 'fly-limits')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-limits'),
    });
    const { terminal, type, flyButton, fly, closeFly } = helpers(page);
    const rail = page.getByRole('complementary', { name: 'Sessions' });
    const usage = rail.getByRole('group', { name: 'Plan usage' });
    try {
      await page.getByRole('button', { name: 'New session in fly-limits' }).click();
      await expect(terminal('s1')).toContainText('fake agent ready');
      // No limit reported yet: no bars, in the rail as in the footer.
      await flyButton.click();
      await expect(fly).toBeVisible();
      await expect(rail.locator('.rail-light')).toHaveCount(1);
      await expect(usage).toHaveCount(0);
      await closeFly();
      // A status line with both windows (65% and 9%, as the fake's `usage` reports them).
      await type('s1', 'usage 20 0.1');
      await expect(page.getByLabel('Plan usage').locator('.plan-limit')).toHaveCount(2);
      await flyButton.click();
      await expect(usage.locator('.rail-limit-text')).toHaveText(['5h 65%', 'wk 9%']);
      await expect(usage.getByRole('meter', { name: '5-hour limit used' })).toHaveAttribute(
        'aria-valuenow',
        '65',
      );
      await expect(usage.getByRole('meter', { name: 'week limit used' })).toHaveAttribute(
        'aria-valuenow',
        '9',
      );
      // The full text on hover: what each is, and when it resets.
      await expect(usage.locator('.rail-limit').first()).toHaveAttribute(
        'title',
        /^5-hour limit: 65% used · resets \S/,
      );
      await expect(usage.locator('.rail-limit').nth(1)).toHaveAttribute(
        'title',
        /^week limit: 9% used · resets \S/,
      );
      // Under the rail's icons, inside its 56 px.
      const box = await usage.boundingBox();
      const railBox = await rail.boundingBox();
      expect(box?.width ?? 999).toBeLessThanOrEqual(railBox?.width ?? 0);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(
        ((await rail.locator('.rail-foot .settings-button').last().boundingBox())?.y ?? 0) + 1,
      );
    } finally {
      await app.close();
    }
  });
});

// Sprint 7.2: answering from Fly (ADR 0026). The fake runs Canopy's answering hook beside each dialog and acts on its
// reply in the order P1 measured on 2.1.347, printing what it got (`fly answer: …`).
test.describe('answers from Fly (sprint 7.2)', () => {
  test('a permission rule, a several-select answer with typed text and a plan approval, each from Fly; the light leaves needs you', async () => {
    const repo = makeRepo('fly-answers');
    const data = dataWith('data-answers', [repoEntry(repo, 'fly-answers')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-answers'),
    });
    const { session, terminal, type, flyButton, fly, detail, closeFly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in fly-answers' }).click();
      await expect(terminal('s1')).toContainText('fake agent ready');

      // A permission, its first suggestion picked by its key: one session rule, no settings file (P4).
      await type('s1', 'work');
      await type('s1', 'flyask');
      await expect(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await flyButton.click();
      await expect(detail.locator('[data-fly-request]')).toBeVisible();
      // P12: the hook that waits, in the header.
      await expect(fly.getByTestId('fly-hooks')).toHaveText(
        '1 hook waits for an answer · the oldest under a minute',
      );
      await page.keyboard.press('1');
      await expect(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await expect(fly.getByTestId('fly-hooks')).toHaveCount(0);
      await closeFly();
      await expect(terminal('s1')).toContainText('fly answer: allow addRules:session');

      // A several-select question: two picks by key and a typed answer, sent as one (P5).
      await type('s1', 'flymulti');
      await flyButton.click();
      await expect(detail.getByRole('checkbox', { name: 'Blue' })).toBeVisible();
      await page.keyboard.press('1');
      await page.keyboard.press('3');
      await expect(detail.getByRole('checkbox', { name: 'Red' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await detail.getByRole('textbox', { name: 'Your own answer: Which colours?' }).fill('Teal');
      await detail.getByRole('button', { name: 'Answer' }).click();
      await expect(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await expect(terminal('s1')).toContainText(
        'fly answer: allow - {"Which colours?":"Red, Blue, Teal"}',
      );

      // A plan approved with edits accepted, for this session only (P6).
      await type('s1', 'flyplan');
      await flyButton.click();
      await expect(detail.getByRole('button', { name: 'Approve, and accept edits' })).toBeVisible();
      await page.keyboard.press('e');
      await expect(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await expect(terminal('s1')).toContainText('fly answer: allow acceptEdits:session');
    } finally {
      await app.close();
    }
  });

  test("a deny and a plan's feedback from Fly; the terminal's answer first leaves a click after it refused", async () => {
    const repo = makeRepo('fly-race');
    const data = dataWith('data-race', [repoEntry(repo, 'fly-race')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-race'),
    });
    const { session, terminal, type, flyButton, detail, closeFly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in fly-race' }).click();
      await expect(terminal('s1')).toContainText('fake agent ready');

      // Keep planning, with the feedback typed after `p` (P6).
      await type('s1', 'work');
      await type('s1', 'flyplan');
      await flyButton.click();
      // Keys only once the card shows: a letter typed before it would be another choice's key.
      await expect(detail.getByRole('button', { name: 'Keep planning' })).toBeVisible();
      await page.keyboard.press('p');
      await expect(
        detail.getByRole('textbox', { name: 'What to change in the plan' }),
      ).toBeFocused();
      await page.keyboard.type('Add a test first');
      // The draft stays across Fly closed and opened again.
      await closeFly();
      await flyButton.click();
      await expect(detail.getByRole('textbox', { name: 'What to change in the plan' })).toHaveValue(
        'Add a test first',
      );
      await detail.getByRole('button', { name: 'Keep planning' }).click();
      await expect(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await expect(terminal('s1')).toContainText('fly answer: deny -');

      // A permission denied by its key.
      await type('s1', 'flyask');
      await flyButton.click();
      await expect(detail.getByRole('button', { name: 'Deny' })).toBeVisible();
      await page.keyboard.press('d');
      await expect(session('s1')).not.toHaveAttribute('data-light', 'needs_you', { timeout: 3000 });
      await closeFly();
      await expect(terminal('s1')).toContainText('fly answer: deny -');

      // The race (P8): the card read, then the terminal answers first. The card goes within 2 s, and an answer sent
      // for it after is refused in main, with nothing sent: the window's own click can no longer reach it.
      await type('s1', 'flyask');
      await flyButton.click();
      const answer = detail.locator('[data-fly-request]');
      await expect(answer).toBeVisible();
      const cardId = (await detail.locator('[data-fly-card]').getAttribute('data-fly-card')) ?? '';
      const request = (await answer.getAttribute('data-fly-request')) ?? '';
      await closeFly();
      await type('s1', 'allow');
      await expect(session('s1')).toHaveAttribute('data-light', 'working');
      await flyButton.click();
      await expect(detail.locator(`[data-fly-card="${cardId}"]`)).toHaveCount(0, { timeout: 2000 });
      const late = await page.evaluate(
        ([id, key]) =>
          (globalThis as unknown as { canopy: FlyCalls }).canopy.flyAnswer(id ?? '', key ?? '', {
            kind: 'allow',
          }),
        [cardId, request],
      );
      expect(late).toEqual({
        ok: false,
        reason: 'This card is gone: it was answered or its session moved on.',
      });
      await closeFly();
      await expect(terminal('s1')).not.toContainText('fly answer: allow');
    } finally {
      await app.close();
    }
  });

  test("a turn-ended card's prompt reaches the session once; one over 8 KiB is refused in the window and in main", async () => {
    const repo = makeRepo('fly-prompt');
    const data = dataWith('data-prompt', [repoEntry(repo, 'fly-prompt')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-prompt'),
    });
    const { session, terminal, type, flyButton, fly, detail } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in fly-prompt' }).click();
      await expect(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in fly-prompt' }).click();
      await expect(terminal('s2')).toContainText('fake agent ready');
      // The turn ends while another session is selected, so it waits on the user (`later`: Stop 1.5 s on).
      await type('s1', 'work');
      await type('s1', 'later');
      await session('s2').click();
      await expect(session('s1')).toHaveAttribute('data-light', 'finished');
      await flyButton.click();
      await expect(detail.locator('.fly-pill')).toHaveText('Turn ended');

      // Over 8 KiB: Send is off and says why; main refuses it too (P9).
      const box = detail.getByRole('textbox', { name: 'Prompt to send' });
      await box.fill('x'.repeat(8 * 1024 + 1));
      await expect(detail.getByRole('button', { name: 'Send' })).toBeDisabled();
      await expect(detail).toContainText('over the 8 KiB a card sends');
      const cardId = (await detail.locator('[data-fly-card]').getAttribute('data-fly-card')) ?? '';
      const big = await page.evaluate(
        (id) =>
          (globalThis as unknown as { canopy: FlyCalls }).canopy.flySendPrompt(
            id,
            'x'.repeat(9000),
          ),
        cardId,
      );
      expect(big).toMatchObject({ ok: false });

      // `r` types in the box; Enter sends; the session works within 2 s, the prompt sent once (P7).
      await box.fill('');
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      await page.keyboard.press('r');
      await expect(box).toBeFocused();
      await page.keyboard.type('prompt hello from Fly');
      await page.keyboard.press('Enter');
      await expect(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 2000 });
      await expect(fly.locator('.fly-row .fly-pill')).toHaveCount(0);
      // The fake keeps each prompt it got: the one session's file holds it once.
      const conversations = join(work, 'claude-config-prompt', 'fake-conversations');
      const [file] = readdirSync(conversations);
      const prompts = readFileSync(join(conversations, file ?? ''), 'utf8').split('\n');
      expect(prompts.filter((l) => l === 'hello from Fly')).toHaveLength(1);
    } finally {
      await app.close();
    }
  });
});

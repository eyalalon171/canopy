/**
 * Fly (sprint 7.1; sprint 7.7, the Fly inbox brief): one page for acting on what waits on the user. Claude's dialogs and
 * the user's ended turns are rows of the inbox, read from the hooks main forwards (7.1's P3, P4), grouped by repo with
 * what blocks first (7.7's P1); the selected one shows large in the detail, with what started its turn (P2, P12) and
 * its Markdown as elements (P3), beside the context rail (P4). *Not yet* folds one into *Later* until its session does
 * anything new (7.1's P5); the ticker has the latest lines that matter (P6); the overview of every session shows on
 * `v`, and only the user's keys change the view (P5, T7-35); Canopy's session is a drawer (P7); every action has a
 * key (P8); the sidebar folds to a rail of lights (P9). The built app, its own app data and the fake `claude`, which
 * replays the hooks measured on 2.1.346 and 2.1.347.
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
import { clickSoon, launchCanopy, poll, SHORT_READS, soon, typeLine } from './app';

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
  const type = (key: string, line: string) => typeLine(page, key, line);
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
    await soon(row(name)).toHaveAttribute('aria-pressed', 'true');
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
    await soon(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await soon(terminal('s2')).toContainText('fake agent ready');
    await soon(flyCount).toHaveCount(0);

    // The user's turn ends while another session is selected (`later`: Stop 1.5 s on), then a permission prompt.
    await type('s1', 'work');
    await type('s1', 'later');
    await session('s2').click();
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');
    await type('s2', 'work');
    await type('s2', 'flyask');
    await soon(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await soon(flyCount).toHaveText('2');

    // P1: under the repo, the prompt that blocks before the older turn that ended; the first row selected (P2).
    await flyButton.click();
    await soon(fly).toBeVisible();
    await soon(fly.locator('.fly-repo-head')).toContainText(['fly-repo']);
    await soon(fly.locator('.fly-row .fly-pill')).toHaveText(['Permission', 'Turn ended']);
    await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
    await soon(row('Session 2').locator('.fly-row-summary')).toContainText('Bash:');
    // The detail: the whole request, its suggestions, and what started its turn (P12).
    await soon(detail.locator('.fly-code')).toContainText('"command": "touch b3.txt"');
    // Sprint 7.2: its suggestions are the answer's buttons, each for this session only.
    await soon(
      detail.getByRole('button', {
        name: "Allow, and don't ask again this session: Bash(touch:*)",
      }),
    ).toBeVisible();
    await soon(
      detail.getByRole('button', { name: 'Allow, and accept edits this session' }),
    ).toBeVisible();
    await soon(detail.getByRole('region', { name: 'What started it' })).toContainText(
      'You askedwork on the fake task',
    );

    // P8: `j` selects the next row; selecting marks nothing seen.
    await page.keyboard.press('j');
    await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
    await soon(detail).toContainText('Done: the fake task is finished. Nothing else changed.');
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');

    // `l` is *Not yet*: to *Later*, out of the count; the row before is selected, at the list's end (C3).
    await page.keyboard.press('l');
    await soon(flyCount).toHaveText('1');
    await soon(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you · 1 later');
    await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
    await fly.getByRole('button', { name: /Later/ }).click();
    await row('Session 1').click();
    await soon(detail.getByRole('button', { name: 'Back to the queue' })).toBeVisible();
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');

    // `o` opens the selected item's session and closes Fly; answered there, its item leaves.
    await row('Session 2').click();
    await page.keyboard.press('o');
    await soon(fly).toBeHidden();
    await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's2');
    await type('s2', 'allow');
    await soon(session('s2')).toHaveAttribute('data-light', 'working');
    await soon(flyCount).toHaveCount(0);

    // A message to the folded session wakes it: its item is back, with its turn's reply (T7-13).
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: 'please merge' })}`);
    await soon(terminal('s2')).toContainText('status=delivered');
    await soon(flyCount).toHaveText('1');
    await flyButton.click();
    await soon(row('Session 1')).toHaveCount(1);
    await soon(detail).toContainText('Done with the message: please merge');
    await soon(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you');
    // The ticker: the message between sessions, and the turn it started marked with its sender (P6).
    await soon(ticker.locator('.fly-line', { hasText: '→ Session 1: please merge' })).toHaveCount(
      1,
    );
    await soon(
      ticker.locator('.fly-line', { hasText: 'a message from Session 2' }).first(),
    ).toContainText('Session 1');
    await soon(ticker).not.toContainText('Session-2'); // T7-8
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
    await soon(terminal('s1')).toContainText('fake agent ready');

    await type('s1', 'prompt pick a colour for the header');
    await type('s1', 'flyquestion');
    await flyButton.click();
    // T7-35: opened before its card, Fly may show the overview, and stays there until `i`; picked, the inbox stays.
    await fly.getByRole('button', { name: 'Inbox' }).click();
    await soon(detail.locator('.fly-pill')).toHaveText('Question');
    await soon(detail).toContainText('Colour');
    await soon(detail).toContainText('Which colour?');
    // Sprint 7.2: the options are the answer's, one list.
    await soon(detail.getByRole('radio')).toHaveCount(2);
    await soon(detail.getByRole('radio', { name: 'Red · Choose red', exact: true })).toBeVisible();
    await soon(
      detail.getByRole('radio', { name: 'Blue · Choose blue', exact: true }),
    ).toBeVisible();
    await soon(detail.locator('.fly-options')).toHaveCount(0);
    const started = detail.getByRole('region', { name: 'What started it' });
    await soon(started.locator('.fly-asked')).toHaveText('pick a colour for the header');
    await closeFly();

    // P12: the user picks Red (AskUserQuestion's PostToolUse, as measured), then a plan in the same turn: its detail
    // says what was asked and answered, across main and the window. A plan's text as elements; its file never shown.
    await type('s1', 'flyanswer');
    await type('s1', 'flyplan');
    await flyButton.click();
    await soon(detail.locator('.fly-pill')).toHaveText('Plan');
    await soon(started.locator('.fly-asked')).toHaveText('pick a colour for the header');
    await soon(started.locator('.fly-answered')).toHaveText(['You answered: Which colour? → Red']);
    await soon(detail.locator('.fly-plan h3')).toHaveText('Plan');
    await soon(detail.locator('.fly-plan p')).toHaveText('Create d.txt containing hi.');
    await soon(detail.locator('.fly-plan')).not.toContainText('#');
    await soon(fly).not.toContainText('never-read');
    await closeFly();
    await type('s1', 'allow');

    // Over 64 KiB: cut, and the detail says so.
    await type('s1', 'flybig');
    await flyButton.click();
    await soon(detail).toContainText('Cut at 64 KiB');
    const shown = await detail.locator('.fly-code').textContent();
    expect(shown?.length).toBeLessThanOrEqual(64 * 1024);
    await closeFly();
    await type('s1', 'allow');

    // 7.1's P10: the task tools are on by default; a task line is bookkeeping, never in the ticker (P6, C4).
    await type('s1', 'flytasks');
    await soon(terminal('s1')).toContainText('task tools: 1');
    await type('s1', 'done');
    await flyButton.click();
    await soon(ticker.locator('.fly-line', { hasText: 'Turn ended' })).toHaveCount(1);
    await soon(ticker).not.toContainText('Task');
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
    await soon(terminal('s1')).toContainText('fake agent ready');
    await type('s1', 'flytasks');
    await soon(terminal('s1')).toContainText('task tools: 0');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Claude', exact: true }).click();
    const choice = page.getByLabel('Task tools');
    await soon(choice).toHaveValue('on');
    await choice.selectOption('when-present');
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in fly-tasks' }).click();
    await soon(terminal('s2')).toContainText('fake agent ready');
    await type('s2', 'flytasks');
    await soon(terminal('s2')).toContainText('task tools: 0');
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
    await soon(canopyCard).toHaveCount(1, { timeout: 10_000 });
    const canopy = (await canopyCard.getAttribute('data-session-key')) ?? '';
    await soon(canopyCard).toHaveAttribute('data-light', 'idle', { timeout: 10_000 });
    await type(canopy, 'work');
    await type(canopy, 'done');
    // Looked at as it ended, so it makes no item (7.1's P4).
    await soon(canopyCard).toHaveAttribute('data-light', 'seen');

    await page.getByRole('button', { name: 'New session in fly-a' }).click();
    const a = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await soon(terminal(a)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-b' }).click();
    const b = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await soon(terminal(b)).toContainText('fake agent ready');

    // A message from another repo waits for the user's Deliver: a Canopy item of the receiver's. Both repos' sessions
    // are *Session 1*, so the receiver is named by its id, as `sessions` lists it.
    await type(a, 'api sessions');
    await soon(terminal(a)).toContainText(/api: you .*? id=[0-9a-f-]{36}/);
    const receiverId =
      /api: you [^\n]*? id=([0-9a-f-]{36})/.exec((await terminal(a).textContent()) ?? '')?.[1] ??
      '';
    await type(b, `api message ${JSON.stringify({ to: receiverId, text: 'cross-repo' })}`);
    await soon(terminal(b)).toContainText('status=held');
    await soon(flyCount).toHaveText('1');

    await flyButton.click();
    await soon(row('Session 1').locator('.fly-pill')).toHaveText('Message');
    await soon(detail.getByRole('region', { name: 'A message waits for you' })).toContainText(
      'cross-repo',
    );
    // T7-7: both are *Session 1*: the detail names its repo and worktree, and the ticker's line its sender's.
    await soon(detail.locator('.fly-detail-where')).toContainText('fly-a › main');
    await soon(
      ticker
        .locator('.fly-line', { hasText: '→ Session 1: cross-repo' })
        .locator('.fly-line-place'),
    ).toHaveText('fly-b › main');

    // P7: the drawer is closed by default; `c` opens it, its reply as elements; Esc closes it, then Fly.
    const drawer = fly.getByRole('complementary', { name: "Canopy's session" });
    await soon(drawer).toHaveCount(0);
    await page.keyboard.press('c');
    await soon(drawer.locator('h3')).toHaveText('Status');
    await soon(drawer.locator('strong')).toHaveText('done');
    await soon(drawer.locator('code')).toHaveText('ok');
    expect((await drawer.textContent()) ?? '').not.toMatch(/##|\*\*|`/);
    await page.keyboard.press('Escape');
    await soon(drawer).toHaveCount(0);
    await soon(fly).toBeVisible();
    await page.keyboard.press('Escape');
    await soon(fly).toBeHidden();
    await flyButton.click();
    await fly.getByRole('button', { name: /Canopy’s session/ }).click();
    await soon(drawer).toBeVisible();

    // The filter narrows the inbox: fly-b has nothing waiting, and the inbox stays, saying so (T7-35); `v` shows
    // fly-b's overview. The filter stays across Usage, Plans and a session, as the drawer and the view do.
    await fly.getByLabel('Show the repo').selectOption(repoB);
    await soon(row('Session 1')).toHaveCount(0);
    await soon(fly.locator('.fly-inbox')).toContainText('Nothing waits on you.');
    await fly.getByRole('button', { name: 'Overview' }).click();
    await soon(fly.getByRole('region', { name: 'Overview' }).locator('.fly-repo-head')).toHaveText([
      /^fly-b/,
    ]);
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await soon(fly).toBeHidden();
    await flyButton.click();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    await soon(fly).toBeHidden();
    await session(b).click();
    await flyButton.click();
    await soon(fly.getByLabel('Show the repo')).toHaveValue(repoB);
    await soon(fly.getByRole('region', { name: 'Overview' })).toBeVisible();
    await soon(drawer).toBeVisible();
    await fly.getByLabel('Show the repo').selectOption('');

    // Answered in the detail, through 5.25's call: it leaves, and the count with it; the inbox stays (T7-35).
    await fly.getByRole('button', { name: 'Inbox' }).click();
    await row('Session 1').click();
    await detail.getByRole('button', { name: 'Deliver' }).click();
    await soon(row('Session 1')).toHaveCount(0);
    await soon(flyCount).toHaveCount(0);
    await soon(fly.locator('.fly-inbox')).toContainText('Nothing waits on you.');

    // The drawer's Open goes to Canopy's session.
    await drawer.getByRole('button', { name: 'Open' }).click();
    await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', canopy);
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
    await soon(terminal('s1')).toContainText('Yes, I trust this folder');
    await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
    await soon(flyCount).toHaveText('1');
    await flyButton.click();
    await soon(detail.locator('.fly-pill')).toHaveText('Needs you');
    await soon(detail).toContainText('It waits on you in its terminal.');
    await soon(detail.getByRole('region', { name: 'What started it' })).toHaveCount(0);
    const buttons = detail.locator('.fly-card-actions').getByRole('button');
    await soon(buttons).toHaveCount(2);
    await soon(buttons.nth(0)).toHaveAccessibleName('Open');
    await soon(buttons.nth(1)).toHaveAccessibleName('Not yet');
    await buttons.nth(0).click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await soon(terminal('s1')).toContainText('fake agent ready');
    await soon(flyCount).toHaveCount(0);

    // An ask with an 8 KiB first command, the most a start takes: shown whole, never cut (7.1's P4).
    const tail = ' TAIL-0123456789-END';
    const words = 'read the plan and ';
    const long = `${words.repeat(Math.ceil(8192 / words.length)).slice(0, 8192 - tail.length)}${tail}`;
    const args = join(work, 'fly-start.json');
    writeFileSync(args, JSON.stringify({ where: 'folder', prompt: long }));
    await type('s1', `apifile start_session ${args}`);
    await soon(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
    await soon(flyCount).toHaveText('1');
    await flyButton.click();
    await soon(detail.locator('.fly-pill')).toHaveText('Canopy asks');
    const ask = detail.getByRole('region', { name: 'A session asks you' });
    await soon(ask).toContainText(tail.trim());
    await soon(detail).not.toContainText('Cut at 64 KiB');

    // *Confirm* in the detail: the session starts, and the ticker has the user's answer and the asker's turn.
    await clickSoon(ask.getByRole('button', { name: 'Confirm' }));
    await soon(flyCount).toHaveCount(0);
    await soon(page.locator('.session')).toHaveCount(2, { timeout: 15_000 });
    await soon(ticker.locator('.fly-line', { hasText: 'by you' })).toHaveCount(1);
    // T7-8: the confirmed ask's notice wakes the asker; its turn's line names the app. The notice itself is Canopy's
    // to a session, never in the ticker (P6).
    await soon(
      ticker.locator('.fly-line', { hasText: 'a message from the Canopy app' }),
    ).toHaveCount(1);
    await soon(ticker.locator('.fly-line', { hasText: '→ Session 1' })).toHaveCount(0);
    await closeFly();
    await session('s1').click();
    await soon(page.getByRole('region', { name: 'A session asks you' })).toHaveCount(0);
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
    await soon(terminal(x)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-y' }).click();
    const y = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await soon(terminal(y)).toContainText('fake agent ready');

    // fly-x's *Session 1* ends a turn unseen (`later`: Stop 1.5 s on), while fly-y's *Session 1* is selected.
    await type(x, 'work');
    await type(x, 'later');
    await session(y).click();
    await soon(session(x)).toHaveAttribute('data-light', 'finished');
    await soon(flyCount).toHaveText('1');

    await flyButton.click();
    const item = detail.locator('.fly-detail-item');
    await soon(item).toHaveAttribute('aria-label', 'Session 1, fly-x › main: Turn ended');
    await soon(row('Session 1').locator('.fly-row-summary')).toHaveText('Summary');
    const line = ticker.locator('.fly-line', { hasText: 'Turn ended' }).first();
    await soon(line.locator('.fly-line-name')).toHaveText('Session 1');
    await soon(line.locator('.fly-line-place')).toHaveText('fly-x › main');

    // P3: the reply as elements, never raw: a heading, bold, code and every item of its list (C2: whole, scrolling).
    const md = detail.locator('.fly-reply');
    await soon(md.locator('h3')).toHaveText('Summary');
    await soon(md.locator('strong')).toHaveText('login form');
    await soon(md.locator('code')).toHaveText('/auth/login');
    await soon(md.locator('li')).toHaveCount(40);
    await soon(md.locator('li').last()).toHaveText('item 40');
    const text = (await md.textContent()) ?? '';
    expect(text).not.toMatch(/##|\*\*|`/);
    await md.locator('li').last().scrollIntoViewIfNeeded();
    await soon(md.locator('li').last()).toBeInViewport();

    // P4: the rail says the session is on no plan item and in no batch, and what it reported.
    const rail = fly.getByRole('complementary', { name: 'Context' });
    await soon(rail).toContainText('On no plan item.');
    await soon(rail).toContainText('In no batch.');

    // *Mark seen* on `s`: the item goes, the light turns Seen as a look would (T7-10); with nothing left, the inbox
    // stays (T7-35), and `v` shows the overview, its tile with the reply's last line.
    await soon(detail.getByRole('button', { name: 'Mark seen' })).toBeVisible();
    await page.keyboard.press('s');
    await soon(row('Session 1')).toHaveCount(0);
    await soon(flyCount).toHaveCount(0);
    await soon(session(x)).toHaveAttribute('data-light', 'seen');
    await soon(fly.locator('.fly-inbox')).toContainText('Nothing waits on you.');
    await page.keyboard.press('v');
    const overview = fly.getByRole('region', { name: 'Overview' });
    const tile = overview.locator(`.fly-tile[data-session-key="${x}"]`);
    // T7-25: the one tile is focused, so grown, and shows the reply whole in its pop-out, its last item among it.
    await soon(tile.locator('.fly-popout-reply li').last()).toHaveText('item 40');
    // The overview opens focused on it, its pop-out its own (7.8, T7-25); the pop-out's double click opens the session, as a
    // tile's does and *Open* does.
    await soon(tile).toBeFocused();
    await fly.locator(`.fly-popout[data-session-key="${x}"] .fly-session-head-title`).dblclick();
    await soon(fly).toBeHidden();
    await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', x);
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
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');
    await soon(flyCount).toHaveText('1');
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: `hold ${release}` })}`);
    await soon(session('s1')).toHaveAttribute('data-light', 'working');
  };
  try {
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await soon(terminal('s2')).toContainText('fake agent ready');

    // *Open* while it works: the item goes at once, though the light has no *seen* to report until it rests.
    const first = join(work, 'release-open');
    await endedThenWorking(first);
    await flyButton.click();
    await detail.getByRole('button', { name: 'Open', exact: true }).click();
    await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await session('s2').click();
    await soon(flyCount).toHaveCount(0);
    // The message's turn ends unseen: no item comes back, as none waited.
    writeFileSync(first, '');
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');
    await soon(flyCount).toHaveCount(0);

    // *Mark seen* while it works: the item goes, and the session goes on working.
    const second = join(work, 'release-mark');
    await endedThenWorking(second);
    await flyButton.click();
    await detail.getByRole('button', { name: 'Mark seen' }).click();
    await soon(row('Session 1')).toHaveCount(0);
    await soon(flyCount).toHaveCount(0);
    await soon(session('s1')).toHaveAttribute('data-light', 'working');
    writeFileSync(second, '');
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');
    await soon(fly.locator('.fly-row')).toHaveCount(0);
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
    for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');
    // Five permission prompts, across both repos.
    for (const key of [keys[0], keys[2], keys[4], keys[6], keys[8]]) {
      await type(key ?? '', 'flyask');
    }
    await soon(flyCount).toHaveText('5');
    // The sidebar's saved width, as it comes back.
    const width = await page.locator('.sidebar').getAttribute('data-width');

    await flyButton.click();
    await soon(fly.locator('.fly-row')).toHaveCount(5);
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
      await soon(r).toBeInViewport();
    }
    // Grouped by repo, in the sidebar's order.
    await soon(fly.locator('.fly-inbox .fly-repo-head')).toHaveText([/^fly-p/, /^fly-q/]);

    // P5: `v` shows the overview while things wait, with every running session's tile; `i` goes back.
    await page.keyboard.press('v');
    await soon(fly.getByRole('region', { name: 'Overview' }).locator('.fly-tile')).toHaveCount(10);
    await page.keyboard.press('i');
    await soon(fly.locator('.fly-row')).toHaveCount(5);

    // P9: the sidebar is a rail of lights while Fly shows; a light opens its session, the full sidebar back.
    const rail = page.getByRole('complementary', { name: 'Sessions' });
    await soon(rail.locator('.rail-light')).toHaveCount(10);
    await soon(page.locator('.sidebar')).toBeHidden();
    await soon(rail.locator('.sidebar-border')).toHaveCount(0);
    await rail.locator(`.rail-light[data-session-key="${keys[3] ?? ''}"]`).click();
    await soon(fly).toBeHidden();
    await soon(rail).toHaveCount(0);
    await soon(page.locator('.sidebar')).toBeVisible();
    await soon(page.locator('.sidebar')).toHaveAttribute('data-width', width ?? '');
    await soon(page.locator('.session.selected')).toHaveAttribute(
      'data-session-key',
      keys[3] ?? '',
    );
    await soon(session(keys[3] ?? '')).toBeVisible();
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
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in fly-later' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');
      // Session 3 is only switched to and back: selecting Session 1 would mark its turn seen.
      await page.getByRole('button', { name: 'New session in fly-later' }).click();
      await soon(terminal('s3')).toContainText('fake agent ready');
      // Session 1's turn ends unseen (`later`: Stop 1.5 s on); Session 2 asks a permission.
      await type('s1', 'work');
      await type('s1', 'later');
      await session('s2').click();
      await soon(session('s1')).toHaveAttribute('data-light', 'finished');
      await type('s2', 'flyask');
      await soon(flyCount).toHaveText('2');

      // T7-15: the second row selected, Fly closed, another session selected and back: it opens on that row again.
      await flyButton.click();
      await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('j');
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await closeFly();
      await soon(fly).toBeHidden();
      await session('s3').click();
      await session('s2').click();
      await flyButton.click();
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await soon(detail).toContainText('Done: the fake task is finished.');

      // Session 1's item to *Later*; Session 2's prompt answered in its terminal: nothing else waits.
      await page.keyboard.press('l');
      await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('o');
      await soon(fly).toBeHidden();
      await type('s2', 'allow');
      await soon(session('s2')).toHaveAttribute('data-light', 'working');
      await soon(flyCount).toHaveCount(0);

      // No view picked yet and nothing waits: Fly opens on the overview (T7-35); its *1 later* shows the inbox, Later
      // open, its item selected (T7-16).
      await flyButton.click();
      await soon(overview).toBeVisible();
      await soon(fly.getByTestId('fly-waiting')).toHaveText('0 wait on you · 1 later');
      await fly.locator('.fly-all-clear').getByRole('button', { name: '1 later' }).click();
      await soon(overview).toHaveCount(0);
      await soon(fly.getByRole('button', { name: /Later/ })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await soon(backToQueue).toBeVisible();

      // Closed and reopened with a switch between: as it was (T7-15).
      await closeFly();
      await session('s3').click();
      await session('s2').click();
      await flyButton.click();
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await soon(backToQueue).toBeVisible();

      // `v` goes back to the overview; the header's *1 later*, and `i`, show the inbox again.
      await page.keyboard.press('v');
      await soon(overview).toBeVisible();
      await fly.getByTestId('fly-waiting').getByRole('button', { name: '1 later' }).click();
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('v');
      await soon(overview).toBeVisible();
      await page.keyboard.press('i');
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');

      // *Back to the queue*: it waits again, in the inbox; marked seen, nothing is left, and the inbox stays (T7-35).
      await backToQueue.click();
      await soon(fly.getByTestId('fly-waiting')).toHaveText('1 waits on you');
      await page.keyboard.press('s');
      await soon(flyCount).toHaveCount(0);
      await soon(fly.locator('.fly-inbox')).toContainText('Nothing waits on you.');
      await soon(overview).toHaveCount(0);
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
      await soon(terminal('s1')).toContainText('fake agent ready');
      // No limit reported yet: no bars, in the rail as in the footer.
      await flyButton.click();
      await soon(fly).toBeVisible();
      await soon(rail.locator('.rail-light')).toHaveCount(1);
      await soon(usage).toHaveCount(0);
      await closeFly();
      // A status line with both windows (65% and 9%, as the fake's `usage` reports them).
      await type('s1', 'usage 20 0.1');
      await soon(page.getByLabel('Plan usage').locator('.plan-limit')).toHaveCount(2);
      await flyButton.click();
      await soon(usage.locator('.rail-limit-text')).toHaveText(['5h 65%', 'wk 9%']);
      await soon(usage.getByRole('meter', { name: '5-hour limit used' })).toHaveAttribute(
        'aria-valuenow',
        '65',
      );
      await soon(usage.getByRole('meter', { name: 'week limit used' })).toHaveAttribute(
        'aria-valuenow',
        '9',
      );
      // The full text on hover: what each is, and when it resets.
      await soon(usage.locator('.rail-limit').first()).toHaveAttribute(
        'title',
        /^5-hour limit: 65% used · resets \S/,
      );
      await soon(usage.locator('.rail-limit').nth(1)).toHaveAttribute(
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
      await soon(terminal('s1')).toContainText('fake agent ready');

      // A permission, its first suggestion picked by its key: one session rule, no settings file (P4).
      await type('s1', 'work');
      await type('s1', 'flyask');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await flyButton.click();
      // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until `i`;
      // picked, the inbox stays for the test's later opens.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await soon(detail.locator('[data-fly-request]')).toBeVisible();
      // P12: the hook that waits, in the header.
      await soon(fly.getByTestId('fly-hooks')).toHaveText(
        '1 hook waits for an answer · the oldest under a minute',
      );
      await page.keyboard.press('1');
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await soon(fly.getByTestId('fly-hooks')).toHaveCount(0);
      await closeFly();
      await soon(terminal('s1')).toContainText('fly answer: allow addRules:session');

      // A several-select question: two picks by key and a typed answer, sent as one (P5).
      await type('s1', 'flymulti');
      await flyButton.click();
      await soon(detail.getByRole('checkbox', { name: 'Blue' })).toBeVisible();
      await page.keyboard.press('1');
      await page.keyboard.press('3');
      await soon(detail.getByRole('checkbox', { name: 'Red' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await detail.getByRole('textbox', { name: 'Your own answer: Which colours?' }).fill('Teal');
      await detail.getByRole('button', { name: 'Answer' }).click();
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1')).toContainText(
        'fly answer: allow - {"Which colours?":"Red, Blue, Teal"}',
      );

      // A plan approved with edits accepted, for this session only (P6).
      await type('s1', 'flyplan');
      await flyButton.click();
      await soon(detail.getByRole('button', { name: 'Approve, and accept edits' })).toBeVisible();
      await page.keyboard.press('e');
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1')).toContainText('fly answer: allow acceptEdits:session');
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
    const { session, terminal, type, flyButton, fly, detail, closeFly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in fly-race' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');

      // Keep planning, with the feedback typed after `p` (P6).
      await type('s1', 'work');
      await type('s1', 'flyplan');
      await flyButton.click();
      // T7-35: opened before its card, Fly may show the overview, and stays there until `i`; picked, the inbox stays.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      // Keys only once the card shows: a letter typed before it would be another choice's key.
      await soon(detail.getByRole('button', { name: 'Keep planning' })).toBeVisible();
      await page.keyboard.press('p');
      await soon(detail.getByRole('textbox', { name: 'What to change in the plan' })).toBeFocused();
      await page.keyboard.type('Add a test first');
      // The draft stays across Fly closed and opened again.
      await closeFly();
      await flyButton.click();
      await soon(detail.getByRole('textbox', { name: 'What to change in the plan' })).toHaveValue(
        'Add a test first',
      );
      await detail.getByRole('button', { name: 'Keep planning' }).click();
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1')).toContainText('fly answer: deny -');

      // A permission denied by its key.
      await type('s1', 'flyask');
      await flyButton.click();
      await soon(detail.getByRole('button', { name: 'Deny' })).toBeVisible();
      await page.keyboard.press('d');
      // The fake ends a denied permission's turn 1.4 s on (`ask-deny`); the terminal's line below was already there
      // from the plan's deny, so the turn's end is waited for, or its Stop would end the next ask's turn too.
      await soon(session('s1')).not.toHaveAttribute('data-light', /^(needs_you|working)$/, {
        timeout: 3000,
      });
      await closeFly();
      await soon(terminal('s1')).toContainText('fly answer: deny -');

      // The race (P8): the card read, then the terminal answers first. The card goes within 2 s, and an answer sent
      // for it after is refused in main, with nothing sent: the window's own click can no longer reach it.
      await type('s1', 'flyask');
      await flyButton.click();
      const answer = detail.locator('[data-fly-request]');
      await soon(answer).toBeVisible();
      const cardId = (await detail.locator('[data-fly-card]').getAttribute('data-fly-card')) ?? '';
      const request = (await answer.getAttribute('data-fly-request')) ?? '';
      await closeFly();
      await type('s1', 'allow');
      await soon(session('s1')).toHaveAttribute('data-light', 'working');
      await flyButton.click();
      await soon(detail.locator(`[data-fly-card="${cardId}"]`)).toHaveCount(0, { timeout: 2000 });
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
      await soon(terminal('s1')).not.toContainText('fly answer: allow');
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
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in fly-prompt' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');
      // The turn ends while another session is selected, so it waits on the user (`later`: Stop 1.5 s on).
      await type('s1', 'work');
      await type('s1', 'later');
      await session('s2').click();
      await soon(session('s1')).toHaveAttribute('data-light', 'finished');
      await flyButton.click();
      // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until `i`.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await soon(detail.locator('.fly-pill')).toHaveText('Turn ended');

      // Over 8 KiB: Send is off and says why; main refuses it too (P9).
      const box = detail.getByRole('textbox', { name: 'Prompt to send' });
      await box.fill('x'.repeat(8 * 1024 + 1));
      await soon(detail.getByRole('button', { name: 'Send' })).toBeDisabled();
      await soon(detail).toContainText('over the 8 KiB a card sends');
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
      // Out of the box, so `r` is Fly's key. T4-63: not a click at the window's corner, where the rail's Fly button
      // sits while Fly shows, and its click closed Fly.
      await box.blur();
      await soon(box).not.toBeFocused();
      await page.keyboard.press('r');
      await soon(box).toBeFocused();
      await page.keyboard.type('prompt hello from Fly');
      await page.keyboard.press('Enter');
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 2000 });
      await soon(fly.locator('.fly-row .fly-pill')).toHaveCount(0);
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

test.describe('the focus, the pop-out and the HUD (sprint 7.8)', () => {
  /** A locator's box, as `fly-focus` reads one. */
  interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }
  /** A tile's box, as `fly-focus.ts` reads one (its unit test proves the moves on this layout, C1). */
  interface Box {
    readonly key: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }
  /** Every tile's box, in the overview's order. */
  const boxesOf = (page: Page): Promise<Box[]> =>
    page.locator('.fly-overview .fly-tile').evaluateAll((tiles) =>
      tiles.map((tile) => {
        const el = tile as unknown as {
          getAttribute(name: string): string | null;
          getBoundingClientRect(): { left: number; top: number; width: number; height: number };
        };
        const r = el.getBoundingClientRect();
        return {
          key: el.getAttribute('data-session-key') ?? '',
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
        };
      }),
    );
  /** Every pair of tiles that overlap by more than a pixel (T7-25: none is covered). */
  const overlapping = (boxes: readonly Box[]): string[] =>
    boxes.flatMap((a, n) =>
      boxes
        .slice(n + 1)
        .filter(
          (b) =>
            Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 &&
            Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1,
        )
        .map((b) => `${a.key} over ${b.key}`),
    );
  const inside = (inner: Rect | null, outer: Rect | null): boolean =>
    inner !== null &&
    outer !== null &&
    inner.x >= outer.x - 1 &&
    inner.y >= outer.y - 1 &&
    inner.x + inner.width <= outer.x + outer.width + 1 &&
    inner.y + inner.height <= outer.y + outer.height + 1;

  test('arrows move the focus by position, any of twelve sessions within five presses; the focused tile grows in place over no tile, left at the edge, and its dialog answers by its key (T7-34) (C1, C2 as amended by T7-25, P2, P3)', async () => {
    const names = ['focus-a', 'focus-b', 'focus-c'];
    const repos = names.map((name) => makeRepo(name));
    const data = dataWith(
      'data-focus',
      repos.map((r, n) => repoEntry(r, names[n] ?? '')),
    );
    const { app, page } = await launchCanopy({
      data,
      pick: repos[0] ?? '',
      claudeConfigDir: join(work, 'claude-config-focus'),
    });
    const { session, terminal, type, flyButton, flyCount, fly } = helpers(page);
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      const keys: string[] = [];
      for (const name of names.flatMap((r) => [r, r, r, r])) {
        await page.getByRole('button', { name: `New session in ${name}` }).click();
        keys.push((await page.locator('.session.selected').getAttribute('data-session-key')) ?? '');
      }
      for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');
      const asking = keys[5] ?? '';
      await type(asking, 'flyask');
      await soon(session(asking)).toHaveAttribute('data-light', 'needs_you');
      // T4-63: its card in Fly's queue before Fly opens, as the light can turn first (T7-35): opened on nothing
      // waiting, Fly shows the overview, which `v` keeps, focused on the first tile.
      await soon(flyCount).toHaveText('1');

      await flyButton.click();
      await page.keyboard.press('v');
      const overview = fly.getByRole('region', { name: 'Overview' });
      const tile = (key: string) => overview.locator(`.fly-tile[data-session-key="${key}"]`);
      const popout = overview.locator('.fly-popout');
      await soon(overview.locator('.fly-tile')).toHaveCount(12);
      // P4: the overview opens on the session whose item the inbox selected; P2: a real focus, named by its session.
      await soon(tile(asking)).toBeFocused();
      await soon(tile(asking)).toHaveAttribute('aria-label', 'Session 2');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowLeft');
      await soon(tile(keys[0] ?? '')).toBeFocused();
      await soon(tile(keys[0] ?? '')).toHaveAttribute('aria-current', 'true');
      await soon(tile(keys[0] ?? '')).toHaveAttribute('aria-label', 'Session 1');

      // C1 (amended): a repo a row, four tiles each, at 1280 px: a 4 × 3 grid, whose farthest pair is five presses
      // apart (`reach` in fly-focus.test.ts, on this layout). T7-25: the arrows go by that plain grid, though the
      // focused tile grows over four of its cells.
      const plain = await boxesOf(page);
      const w = plain.find((b) => b.key !== keys[0])?.w ?? 0;
      expect(w).toBeGreaterThan(0);
      expect(plain.filter((b) => b.w === w)).toHaveLength(11);
      // The farthest pair by real keys: three right and two down, across the repo groups.
      for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown'])
        await page.keyboard.press(k);
      const last = keys[11] ?? '';
      await soon(tile(last)).toBeFocused();
      // Past the last tile it stays.
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowDown');
      await soon(tile(last)).toBeFocused();

      // T7-25: at the right edge it grows left, all of it in view, and covers no tile.
      await soon(popout).toHaveAttribute('data-session-key', last);
      await soon(tile(last)).toHaveClass(/grown/);
      const overviewBox = await overview.boundingBox();
      const lastBox = await tile(last).boundingBox();
      expect(inside(lastBox, overviewBox)).toBe(true);
      expect(lastBox?.width).toBeCloseTo(2 * w + 8, 0);
      expect(overlapping(await boxesOf(page))).toEqual([]);

      // C2 as amended (T7-25): a run of presses grows each focused tile in place and never covers another; only the
      // tiles after it move.
      for (const k of [
        'ArrowUp',
        'ArrowLeft',
        'ArrowLeft',
        'ArrowUp',
        'ArrowRight',
        'ArrowDown',
        'ArrowLeft',
        'ArrowUp',
        'ArrowLeft',
        'ArrowLeft',
      ]) {
        await page.keyboard.press(k);
        await soon(popout).toBeVisible();
        const boxes = await boxesOf(page);
        expect(overlapping(boxes)).toEqual([]);
        for (const b of boxes)
          expect(b.x + b.w).toBeLessThanOrEqual((overviewBox?.x ?? 0) + (overviewBox?.width ?? 0));
      }
      // Back at the top left: it grows from the first tile's place, twice a tile wide.
      await soon(tile(keys[0] ?? '')).toBeFocused();
      const first = plain[0];
      const box = await popout.boundingBox();
      expect(box?.x).toBeCloseTo(first?.x ?? 0, 0);
      expect(box?.y).toBeCloseTo(first?.y ?? 0, 0);
      expect(box?.width).toBeCloseTo(2 * w + 8, 0);

      // A click focuses a tile; it opens nothing.
      await tile(keys[2] ?? '')
        .locator('.fly-branch')
        .click();
      await soon(tile(keys[2] ?? '')).toBeFocused();
      await soon(fly).toBeVisible();

      // Decision 8 as amended (T7-34, T4-50's walk): the pop-out shows the waiting dialog with its buttons, and its key
      // answers, as the keycap on its button says.
      await tile(asking).locator('.fly-branch').click();
      await soon(popout).toHaveAttribute('data-session-key', asking);
      const allow = popout.getByRole('button', { name: 'Allow', exact: true });
      await soon(allow.locator('.fly-key')).toHaveText('a');
      await page.keyboard.press('a');
      await soon(session(asking)).not.toHaveAttribute('data-light', 'needs_you');
      await soon(fly.getByTestId('fly-waiting')).toHaveText(/^0 wait/);
    } finally {
      await app.close();
    }
  });

  test('the HUD centre scrolls a waiting dialog into view, says when text runs past its edges, and Shift+↑ and Shift+↓ scroll it (T7-34, T7-36)', async () => {
    const repo = makeRepo('hud-scroll');
    const data = dataWith('data-hud-scroll', [repoEntry(repo, 'hud-scroll')]);
    // A reply far taller than the centre, so the dialog under it opens below the fold, as in T4-50's walk.
    const reply = Array.from(
      { length: 60 },
      (_, n) => `- line ${String(n + 1)} of a long reply`,
    ).join('\\n');
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-hud-scroll'),
      env: { CANOPY_FAKE_REPLY: reply },
    });
    const { session, terminal, type, flyButton, fly, row } = helpers(page);
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      await page.getByRole('button', { name: 'New session in hud-scroll' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      // Three turns: a finished turn keeps a few lines of its reply (as *Activity* does), the HUD its last three.
      for (let n = 0; n < 3; n++) {
        await type('s1', 'work');
        await soon(session('s1')).toHaveAttribute('data-light', 'working');
        await type('s1', 'done');
        await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      }
      await type('s1', 'work');
      await type('s1', 'flyask');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');

      await flyButton.click();
      // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until `i`.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await row('Session 1').click();
      await page.keyboard.press('Enter');
      const centre = fly.getByRole('group', { name: 'HUD' }).locator('.fly-hud-centre');
      const body = centre.locator('.fly-hud-body');
      const allow = centre.getByRole('button', { name: 'Allow', exact: true });
      await soon(centre.locator('.fly-reply')).toHaveCount(3);
      // Opened on a waiting dialog, the centre shows its buttons, and says there is more above.
      await soon(allow).toBeInViewport();
      const inside = async () => {
        const [b, a] = [await body.boundingBox(), await allow.boundingBox()];
        return a !== null && b !== null && a.y >= b.y && a.y + a.height <= b.y + b.height + 1;
      };
      expect(await inside()).toBe(true);
      const above = centre.locator('.fly-hud-more.above');
      const below = centre.locator('.fly-hud-more.below');
      await soon(above).toBeVisible();
      await soon(above).toContainText('More above');
      await soon(above.locator('.fly-key')).toHaveText('⇧↑');
      // e2e has no DOM types: the element as its one field.
      const top = () => body.evaluate((el) => (el as unknown as { scrollTop: number }).scrollTop);
      /** The window's height, which a `setSize` changes a moment after it returns, and its ResizeObservers' run. */
      const resize = async (h: number) => {
        await app.evaluate(({ BrowserWindow }, to) => {
          BrowserWindow.getAllWindows()[0]?.setSize(1280, to);
        }, h);
        await poll(() =>
          page.evaluate(() => (globalThis as unknown as { innerHeight: number }).innerHeight),
        ).toBeLessThan(h - 20);
        // Two frames: a ResizeObserver runs in the frame after the layout that changed a size.
        await page.evaluate(
          () =>
            new Promise((done) => {
              const frame = (
                globalThis as unknown as { requestAnimationFrame: (f: () => void) => void }
              ).requestAnimationFrame;
              frame(() => {
                frame(() => {
                  done(undefined);
                });
              });
            }),
        );
      };
      // T7-56 (the spike's B): the permission card, taller than the body, shows from its top, its answer held at the
      // body's foot; so through a resize (T7-38's re-reveal of a dialog that fits is T7-61's test, below).
      const card = centre.locator('.fly-hud-card');
      /** The card's top at the body's, and it runs past the body's foot. */
      const fromTop = async () => {
        const [b, c] = [await body.boundingBox(), await card.boundingBox()];
        return (
          b !== null && c !== null && Math.abs(c.y - b.y) < 2 && c.y + c.height > b.y + b.height
        );
      };
      await poll(fromTop).toBe(true);
      await resize(600);
      await poll(fromTop).toBe(true);
      await poll(inside).toBe(true);
      const at = await top();
      expect(at).toBeGreaterThan(0);
      // Shift+↑ scrolls up; the line below comes, and the buttons leave; Shift+↓ scrolls back down (T7-36).
      for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp');
      await poll(top).toBeLessThan(at);
      await soon(below).toBeVisible();
      await soon(below).toContainText('More below');
      await soon(below.locator('.fly-key')).toHaveText('⇧↓');
      const up = await top();
      // T7-38: scrolled away from the dialog, the user keeps their place through a resize.
      await resize(520);
      expect(await top()).toBe(up);
      expect(await inside()).toBe(false);
      // The rest at 1280 × 800 again, as it was written for.
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      await poll(() =>
        page.evaluate(() => (globalThis as unknown as { innerHeight: number }).innerHeight),
      ).toBeGreaterThan(700);
      await page.keyboard.press('Shift+ArrowDown');
      await poll(top).toBeGreaterThan(up);
      for (let i = 0; i < 40 && (await below.isVisible()); i++)
        await page.keyboard.press('Shift+ArrowDown');
      await soon(below).toBeHidden();
      expect(await inside()).toBe(true);
      // The foot names them, keycaps as its other keys.
      await soon(fly.locator('.fly-hud-keys')).toContainText('scroll');
      // Its key still answers.
      await page.keyboard.press('a');
      await soon(session('s1')).not.toHaveAttribute('data-light', 'needs_you');
    } finally {
      await app.close();
    }
  });

  test("a drag of the window's edge, a few pixels a frame, keeps the HUD's waiting dialog in view as one resize does (T7-61)", async () => {
    const repo = makeRepo('hud-drag');
    const data = dataWith('data-hud-drag', [repoEntry(repo, 'hud-drag')]);
    const reply = Array.from(
      { length: 60 },
      (_, n) => `- line ${String(n + 1)} of a long reply`,
    ).join('\\n');
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-hud-drag'),
      env: { CANOPY_FAKE_REPLY: reply },
    });
    const { session, terminal, type, flyButton, fly, row } = helpers(page);
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      await page.getByRole('button', { name: 'New session in hud-drag' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      for (let n = 0; n < 2; n++) {
        await type('s1', 'work');
        await soon(session('s1')).toHaveAttribute('data-light', 'working');
        await type('s1', 'done');
        await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      }
      // A plan's dialog, whose answer, unlike a permission's (T7-56) or a question's row (T7-30), isn't held at the
      // body's foot: only the reveal keeps it in view.
      await type('s1', 'work');
      await type('s1', 'flyplan');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await flyButton.click();
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await row('Session 1').click();
      await page.keyboard.press('Enter');
      const centre = fly.getByRole('group', { name: 'HUD' }).locator('.fly-hud-centre');
      const body = centre.locator('.fly-hud-body');
      const approve = centre.getByRole('button', { name: 'Approve', exact: true });
      // Its turns loaded, so no later reveal on their arrival runs after the drag below.
      await soon(centre.locator('.fly-reply')).toHaveCount(2);
      const inside = async () => {
        const [b, a] = [await body.boundingBox(), await approve.boundingBox()];
        return a !== null && b !== null && a.y >= b.y && a.y + a.height <= b.y + b.height + 1;
      };
      await poll(inside).toBe(true);
      // T4-81's walk, step 14: the window's bottom edge dragged up, a step every frame. Each step's layout comes before
      // the scroll event of the reveal the step before made, which then found the answer below the fold again.
      await app.evaluate(async ({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0];
        for (let h = 800; h >= 660; h -= 4) {
          win?.setSize(1280, h);
          await new Promise((done) => setTimeout(done, 16));
        }
      });
      await poll(() =>
        page.evaluate(() => (globalThis as unknown as { innerHeight: number }).innerHeight),
      ).toBeLessThan(640);
      // Two frames: a ResizeObserver runs in the frame after the layout that changed a size.
      await page.evaluate(
        () =>
          new Promise((done) => {
            const frame = (
              globalThis as unknown as { requestAnimationFrame: (f: () => void) => void }
            ).requestAnimationFrame;
            frame(() => {
              frame(() => {
                done(undefined);
              });
            });
          }),
      );
      expect(await inside()).toBe(true);
    } finally {
      await app.close();
    }
  });

  test("Enter opens the HUD, which counts as looking and answers by key; t lends it the session's own terminal; each Esc goes up one level, to the session and tab Fly came from, whose terminal kept its size and scroll; Fly reopens on its view and focus (P4 to P10, C3, C4)", async () => {
    const repoA = makeRepo('hud-a');
    const repoB = makeRepo('hud-b');
    const data = dataWith('data-hud', [repoEntry(repoA, 'hud-a'), repoEntry(repoB, 'hud-b')]);
    const reply = ['## Summary', '', 'The **login form** posts to `/auth/login`.'].join('\n');
    const { app, page } = await launchCanopy({
      data,
      pick: repoA,
      claudeConfigDir: join(work, 'claude-config-hud'),
      env: { CANOPY_FAKE_REPLY: JSON.stringify(reply).slice(1, -1) },
    });
    const { session, terminal, type, flyButton, fly, row } = helpers(page);
    const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
    const tab = (name: string | RegExp) =>
      page.getByRole('tab', { name, exact: typeof name === 'string' });
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      const keys: string[] = [];
      for (const name of ['hud-a', 'hud-a', 'hud-a', 'hud-b', 'hud-b']) {
        await page.getByRole('button', { name: `New session in ${name}` }).click();
        keys.push((await page.locator('.session.selected').getAttribute('data-session-key')) ?? '');
      }
      const [a1 = '', a2 = '', a3 = '', b1 = '', b2 = ''] = keys;
      for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');
      // a1 has scrollback; a2's turn ends unseen; b1 waits on a permission.
      await type(a1, 'scroll');
      await soon(terminal(a1)).toContainText('line 300');
      // b1's turn opens (`work`), then waits on a permission in it, as a real turn does.
      await type(b1, 'work');
      await soon(session(b1)).toHaveAttribute('data-light', 'working');
      await type(b1, 'flyask');
      await soon(session(b1)).toHaveAttribute('data-light', 'needs_you');
      await type(a2, 'work');
      await type(a2, 'later');
      // Fly is opened from a1, scrolled up in its terminal, on its Files tab.
      await session(a1).locator('.session-select').click();
      await pane(a1).hover();
      const viewport = pane(a1).locator('.xterm-viewport');
      const top = () =>
        viewport.evaluate((el) => (el as unknown as { scrollTop: number }).scrollTop);
      // xterm scrolls a few lines a wheel event: up until it has moved (as canopy.spec.ts's scrollback test).
      for (let i = 0; i < 50 && (await top()) === 0; i++) await page.mouse.wheel(0, -1_000);
      const scrolled = await viewport.evaluate(
        (el) => (el as unknown as { scrollTop: number }).scrollTop,
      );
      const screen = pane(a1).locator('.xterm-screen');
      const size = await screen.boundingBox();
      await tab('Files').click();
      await soon(session(a2)).toHaveAttribute('data-light', 'finished');

      await flyButton.click();
      // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until `i`.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      const waiting = fly.getByTestId('fly-waiting');
      await soon(waiting).toHaveText(/^2 wait/);
      // P10: while Fly shows, the workspace under it keeps its terminals' size, though the sidebar folded to a rail.
      await soon(page.locator('.sidebar')).toBeHidden();
      expect((await screen.boundingBox())?.width).toBe(size?.width);

      // P5 from the inbox: Enter on b1's row opens the HUD on b1, its dialog whole, and its key answers (decision 8).
      await row('Session 1').click();
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      const centre = hud.locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('data-session-key', b1);
      await soon(centre).toHaveAttribute('aria-label', 'Session 1, in the centre');
      await soon(hud.locator('.fly-hud-tile')).toHaveCount(4);
      await soon(centre.getByRole('button', { name: 'Allow', exact: true })).toBeVisible();
      // P6: the turn it waits in shows, open, with its prompt.
      await soon(centre.locator('.fly-turn-open .fly-turn-prompt')).toContainText('work');
      await soon(centre.locator('.fly-turn-open')).toContainText('Waits on you.');
      await page.keyboard.press('a');
      await soon(session(b1)).not.toHaveAttribute('data-light', 'needs_you');
      // C3: Esc goes back to where the HUD was opened, the inbox, on the item left.
      await page.keyboard.press('Escape');
      await soon(hud).toHaveCount(0);
      await soon(fly.locator('.fly-inbox')).toBeVisible();
      await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');

      // P4: `v` shows the overview on the selected item's session; P7: the focus and its pop-out look at nothing.
      await page.keyboard.press('v');
      const overview = fly.getByRole('region', { name: 'Overview' });
      const tile = (key: string) => overview.locator(`.fly-tile[data-session-key="${key}"]`);
      await soon(tile(a2)).toBeFocused();
      await soon(overview.locator('.fly-popout')).toHaveAttribute('data-session-key', a2);
      // A window that must pass: a look would turn the light *seen* within it, as the HUD's does below.
      await page.waitForTimeout(800);
      await soon(session(a2)).toHaveAttribute('data-light', 'finished');
      await soon(waiting).toHaveText(/^1 waits/);

      // P5, P6, P7: Enter puts a2 in the centre: its turn readable (the prompt, the reply as elements), and looked at.
      await page.keyboard.press('Enter');
      await soon(centre).toHaveAttribute('data-session-key', a2);
      await soon(session(a2)).toHaveAttribute('data-light', 'seen');
      await soon(waiting).toHaveText(/^0 wait/);
      const turn = centre.locator('.fly-turn').last();
      await soon(turn.locator('.fly-turn-prompt')).toContainText('work');
      await soon(turn.locator('.fly-reply h3')).toHaveText('Summary');
      await soon(turn.locator('.fly-reply strong')).toHaveText('login form');
      // ←/→ the previous or next session, round the ring at the ends (T7-42); ↑/↓ the previous or next repo's first,
      // held at the ends; a ring tile's click.
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', a3);
      await page.keyboard.press('ArrowDown');
      await soon(centre).toHaveAttribute('data-session-key', b1);
      await page.keyboard.press('ArrowDown');
      await soon(centre).toHaveAttribute('data-session-key', b1);
      await page.keyboard.press('ArrowUp');
      await soon(centre).toHaveAttribute('data-session-key', a1);
      await page.keyboard.press('ArrowLeft');
      await soon(centre).toHaveAttribute('data-session-key', b2);
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', a1);
      await hud.locator(`.fly-hud-tile[data-session-key="${b2}"]`).click();
      await soon(centre).toHaveAttribute('data-session-key', b2);

      // P8: `t` lends the centre b2's own terminal, never a second one; it takes the keys, and plain Esc is Claude's.
      const xterms = await page.locator('.xterm').count();
      await page.keyboard.press('t');
      await soon(centre).toHaveClass(/live/);
      await soon(centre.locator('.fly-hud-live .xterm')).toHaveCount(1);
      await soon(pane(b2).locator('.xterm')).toHaveCount(0);
      await soon(page.locator('.xterm')).toHaveCount(xterms);
      await soon(centre.locator('.xterm-rows')).toContainText('fake agent ready');
      await page.keyboard.type('work');
      await page.keyboard.press('Enter');
      await soon(session(b2)).toHaveAttribute('data-light', 'working');
      await page.keyboard.press('Escape');
      await soon(centre).toHaveClass(/live/);
      // C3, the ladder: ⌘. (T7-28) to the readable centre, the terminal back in its pane; Esc to the overview on the same
      // focus, the pop-out over its tile; Esc to the workspace, on the session and tab Fly was opened from.
      // T7-28: ⌘. as a real key arrives, through main's input; Playwright's own key skips main.
      await app.evaluate(({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]?.webContents;
        contents?.sendInputEvent({ type: 'keyDown', keyCode: '.', modifiers: ['meta'] });
        contents?.sendInputEvent({ type: 'keyUp', keyCode: '.', modifiers: ['meta'] });
      });
      await soon(centre).not.toHaveClass(/live/);
      await soon(pane(b2).locator('.xterm')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await soon(hud).toHaveCount(0);
      await soon(tile(b2)).toBeFocused();
      const popout = overview.locator('.fly-popout');
      await soon(popout).toHaveAttribute('data-session-key', b2);
      expect(inside(await tile(b2).boundingBox(), await popout.boundingBox())).toBe(true);
      await page.keyboard.press('Escape');
      await soon(fly).toBeHidden();
      await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', a1);
      await soon(tab('Files')).toHaveAttribute('aria-selected', 'true');
      // P10: its terminal as it was: the same size and scroll.
      await tab(/Claude/).click();
      expect((await screen.boundingBox())?.width).toBe(size?.width);
      expect(
        await viewport.evaluate((el) => (el as unknown as { scrollTop: number }).scrollTop),
      ).toBe(scrolled);

      // C4: Fly reopens on the view and focus it was left in; left from the HUD, never the HUD.
      await flyButton.click();
      await soon(tile(b2)).toBeFocused();
      await page.keyboard.press('Enter');
      await soon(centre).toHaveAttribute('data-session-key', b2);
      await fly.getByRole('button', { name: 'Close Fly' }).click();
      await soon(fly).toBeHidden();
      await flyButton.click();
      await soon(hud).toHaveCount(0);
      await soon(tile(b2)).toBeFocused();
    } finally {
      await app.close();
    }
  });
});

// T7-26: a plain *Approve* names `default` for the session, so a session that reached plan mode through *accept
// edits* asks again before each edit (the task's trial on 2.1.348). The fake prints the mode the reply named.
test.describe('a plain Approve keeps the session asking (T7-26)', () => {
  test('Approve, clicked or by its key, reaches the session as a `setMode` to `default`', async () => {
    const repo = makeRepo('fly-approve');
    const data = dataWith('data-approve', [repoEntry(repo, 'fly-approve')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-approve'),
    });
    const { session, terminal, type, flyButton, fly, detail, closeFly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in fly-approve' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');

      // By its key.
      await type('s1', 'work');
      await type('s1', 'flyplan');
      await flyButton.click();
      // T7-35: opened before its card, Fly may show the overview, and stays there until `i`; picked, the inbox stays.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      // Keys only once the card shows: a letter typed before it would be another choice's key.
      await soon(detail.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
      await page.keyboard.press('a');
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1')).toContainText('fly answer: allow default:session');

      // By a click.
      await type('s1', 'flyplan');
      await flyButton.click();
      await detail.getByRole('button', { name: 'Approve', exact: true }).click();
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1').getByText('fly answer: allow default:session')).toHaveCount(2);
    } finally {
      await app.close();
    }
  });
});

test.describe("a message's sender named as the sidebar names it (T7-27, T7-12)", () => {
  test("the HUD names a message's sender as Canopy logged it, Session 2, not its wrapper's Session-2, in the open turn and the ended one", async () => {
    const repo = makeRepo('sender-repo');
    const data = dataWith('data-sender', [repoEntry(repo, 'sender-repo')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-sender'),
    });
    const { session, terminal, type, flyButton, fly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in sender-repo' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in sender-repo' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');

      // Session 2 messages Session 1, whose turn the message starts and holds working until the spec releases it.
      const release = join(work, 'release-sender');
      const text = `hold ${release}`;
      await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text })}`);
      await soon(terminal('s2')).toContainText('status=delivered');
      await soon(session('s1')).toHaveAttribute('data-light', 'working');

      // Nothing waits, so Fly shows the overview, focused on Session 1; Enter puts it in the HUD's centre.
      await flyButton.click();
      const overview = fly.getByRole('region', { name: 'Overview' });
      await soon(overview.locator('.fly-tile[data-session-key="s1"]')).toBeFocused();
      await page.keyboard.press('Enter');
      const centre = fly.getByRole('group', { name: 'HUD' }).locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('aria-label', 'Session 1, in the centre');
      // The open turn: the sender main read back from its message log (the card's and the detail's too).
      await soon(centre.locator('.fly-turn-open .fly-started-label')).toHaveText('From Session 2');
      // T7-57: and in the head's strip, who started it and the message's text, which the turn carries only once ended.
      await soon(centre.locator('.fly-hud-strip .fly-hud-asked')).toHaveText(
        `From Session 2: ${text}`,
      );

      // The turn ends: its row, from *Activity*, names the sender the window reads back from its copy of the log.
      writeFileSync(release, '');
      await soon(centre.locator('.fly-turn-open')).toHaveCount(0);
      await soon(centre.locator('.fly-turn .fly-started-label').last()).toHaveText(
        'From Session 2',
      );
      await soon(centre).not.toContainText('Session-2');
    } finally {
      await app.close();
    }
  });

  test("a dialog a message's turn raised names its sender, Session 2, in the detail and the HUD, while it waits and once answered (T7-53, T7-31)", async () => {
    const repo = makeRepo('sender-ask-repo');
    const data = dataWith('data-sender-ask', [repoEntry(repo, 'sender-ask-repo')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-sender-ask'),
    });
    const { session, terminal, flyButton, fly, row, detail } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in sender-ask-repo' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in sender-ask-repo' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');

      // Session 2 messages Session 1, whose turn the message starts and asks in: `flyask`'s Bash prompt, answered when
      // the spec writes the file (the fake's `holdask`).
      const release = join(work, 'release-sender-ask');
      const text = `holdask ${release}`;
      await typeLine(page, 's2', `api message ${JSON.stringify({ to: 'Session 1', text })}`);
      await soon(terminal('s2')).toContainText('status=delivered');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');

      // The card: the inbox's Permission row; its detail names who started the turn as main named the sender.
      await flyButton.click();
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await soon(row('Session 1').locator('.fly-pill')).toHaveText('Permission');
      await row('Session 1').click();
      await soon(row('Session 1')).toHaveAttribute('aria-pressed', 'true');
      await soon(detail.locator('.fly-started-label')).toHaveText('From Session 2');
      await soon(detail).toContainText('touch b3.txt');
      await soon(detail).not.toContainText('Session-2');

      // The HUD on it: the open turn, waiting, names the same sender over the dialog.
      await page.keyboard.press('Enter');
      const centre = fly.getByRole('group', { name: 'HUD' }).locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('aria-label', 'Session 1, in the centre');
      await soon(centre.locator('.fly-turn-open .fly-started-label')).toHaveText('From Session 2');
      await soon(centre.locator('.fly-hud-card')).toContainText('touch b3.txt');

      // Answered and ended: the turn's row, from *Activity*, names the sender as the window's copy of the log has it.
      writeFileSync(release, '');
      await soon(session('s1')).not.toHaveAttribute('data-light', /^(needs_you|working)$/);
      await soon(centre.locator('.fly-turn-open')).toHaveCount(0);
      await soon(centre.locator('.fly-turn .fly-started-label').last()).toHaveText(
        'From Session 2',
      );
      await soon(centre).not.toContainText('Session-2');
    } finally {
      await app.close();
    }
  });
});

test.describe("the HUD's leave key (T7-28)", () => {
  test("⌘., or ⌘Esc where it arrives, sent into the window as a real key arrives, through main's input, leaves the lent terminal before the page sees it, as a click on its hint does; plain Esc stays the session's", async () => {
    const repo = makeRepo('leave-key');
    const data = dataWith('data-leave-key', [repoEntry(repo, 'leave-key')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-leave-key'),
    });
    const { terminal, flyButton, fly } = helpers(page);
    const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
    /** A key down and up as Electron sends one in, through `before-input-event` as a real key goes (T7-28). */
    const press = (keyCode: string, modifiers: string[]) =>
      app.evaluate(
        ({ BrowserWindow }, [code, mods]) => {
          const contents = BrowserWindow.getAllWindows()[0]?.webContents;
          const modifiers = mods as ('meta' | 'shift' | 'control' | 'alt')[];
          contents?.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers });
          contents?.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers });
        },
        [keyCode, modifiers] as const,
      );
    try {
      await page.getByRole('button', { name: 'New session in leave-key' }).click();
      const key = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
      await soon(terminal(key)).toContainText('fake agent ready');
      // Every Escape and . key down the page itself sees, from here on.
      await page.evaluate(() => {
        /** The window, as a spec's types (no DOM library) see it. */
        const seen = globalThis as unknown as {
          keys: string[];
          addEventListener(
            type: 'keydown',
            listener: (event: { key: string; metaKey: boolean }) => void,
            capture: boolean,
          ): void;
        };
        seen.keys = [];
        seen.addEventListener(
          'keydown',
          (event) => {
            if (event.key === 'Escape' || event.key === '.')
              seen.keys.push(`${event.metaKey ? '⌘' : ''}${event.key}`);
          },
          true,
        );
      });
      const keys = () => page.evaluate(() => (globalThis as unknown as { keys: string[] }).keys);

      await flyButton.click();
      await page.keyboard.press('v');
      const tile = fly.locator(`.fly-overview .fly-tile[data-session-key="${key}"]`);
      await soon(tile).toBeFocused();
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      const centre = hud.locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('data-session-key', key);
      const lend = async () => {
        await page.keyboard.press('t');
        await soon(centre).toHaveClass(/live/);
        await soon(pane(key).locator('.xterm')).toHaveCount(0);
      };
      const givenBack = async () => {
        await soon(centre).not.toHaveClass(/live/);
        await soon(pane(key).locator('.xterm')).toHaveCount(1);
      };
      await lend();

      // Plain Esc and . reach the page and the session, and the terminal stays lent.
      await press('Escape', []);
      await press('.', []);
      await poll(keys).toEqual(['Escape', '.']);
      await soon(centre).toHaveClass(/live/);
      // ⌘. is main's: the terminal goes back to its pane, and the page never saw the key.
      await press('.', ['meta']);
      await givenBack();
      // ⌘Esc, where it arrives, the same.
      await lend();
      await press('Escape', ['meta']);
      await givenBack();
      expect(await keys()).toEqual(['Escape', '.']);
      // The hint is the mouse's way out, and says the key.
      await lend();
      const leave = hud.getByRole('button', { name: '⌘. back to the readable view' });
      await soon(leave.locator('kbd')).toHaveText('⌘.');
      await leave.click();
      await givenBack();
      // Outside the lent terminal ⌘. does nothing: the HUD stays, and only plain Esc goes up a level.
      await press('.', ['meta']);
      await soon(centre).toHaveAttribute('data-session-key', key);
      await press('Escape', []);
      await soon(tile).toBeFocused();
    } finally {
      await app.close();
    }
  });
});

test.describe("Fly's keys as green keycaps, and why Answer is dimmed (T7-22)", () => {
  test('each key is a green keycap before its text; a card of two questions names the one unanswered', async () => {
    const repo = makeRepo('fly-keys');
    const data = dataWith('data-keys', [repoEntry(repo, 'fly-keys')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-keys'),
    });
    const { session, terminal, type, flyButton, fly, detail, closeFly } = helpers(page);
    /** Whether the button's first node is its keycap, with no text before it. */
    const keyFirst = (button: ReturnType<Page['locator']>) =>
      button.evaluate((b) => {
        // A text node has no className: the keycap must come before any of the button's text.
        const first = (b as unknown as { firstChild: { className?: unknown } | null }).firstChild;
        return first?.className === 'fly-key';
      });
    try {
      await page.getByRole('button', { name: 'New session in fly-keys' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await type('s1', 'work');
      await type('s1', 'flytwo');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await flyButton.click();
      // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until `i`.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      const red = detail.getByRole('radio', { name: 'Red' });
      const small = detail.getByRole('radio', { name: 'Small' });
      const answer = detail.getByRole('button', { name: 'Answer' });
      await soon(small).toBeVisible();

      // The keycap comes first, on an option, on Answer and in the view's switch; green digit, wash and outline.
      for (const button of [red, small, answer, fly.getByRole('button', { name: 'Inbox' })])
        expect(await keyFirst(button)).toBe(true);
      await soon(small.locator('.fly-key')).toHaveText('3');
      const key = red.locator('.fly-key');
      await soon(key).toHaveCSS('color', 'rgb(74, 222, 128)');
      await soon(key).toHaveCSS('background-color', 'rgba(74, 222, 128, 0.14)');
      await soon(key).toHaveCSS('border-top-color', 'rgba(74, 222, 128, 0.55)');
      await soon(key).toHaveCSS('border-bottom-width', '2px');

      // Nothing picked: Answer is dimmed and the line names both questions; one picked, the other; both, none.
      const missing = detail.locator('.fly-answer-missing');
      await soon(answer).toBeDisabled();
      await soon(missing).toHaveText('Still to answer: “Colour” and “Size”');
      await page.keyboard.press('1');
      await soon(red).toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('a');
      await soon(missing).toHaveText('Still to answer: “Size”');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await page.keyboard.press('3');
      await soon(missing).toHaveCount(0);
      await soon(answer).toBeEnabled();
      await page.keyboard.press('a');
      await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
      await closeFly();
      await soon(terminal('s1')).toContainText(
        'fly answer: allow - {"Which colour?":"Red","Which size?":"Small"}',
      );

      // The HUD's hint and its lent terminal's leave button (T7-28): the same green keycaps, before their words.
      await flyButton.click();
      await page.keyboard.press('v');
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      await soon(hud.locator('.fly-hud-centre')).toHaveAttribute('data-session-key', 's1');
      const hint = hud.locator('.fly-hud-keys .fly-key');
      await soon(hint.first()).toHaveText('←');
      await soon(hint.first()).toHaveCSS('color', 'rgb(74, 222, 128)');
      await page.keyboard.press('t');
      const leave = hud.locator('.fly-hud-leave');
      expect(await keyFirst(leave)).toBe(true);
      await soon(leave.locator('.fly-key')).toHaveText('⌘.');
      await soon(leave.locator('.fly-key')).toHaveCSS('color', 'rgb(74, 222, 128)');
      await leave.click();
      await soon(leave).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
});

test.describe("each session's status, time and lead in Fly, the focused tile in place, the HUD's rail mark (T7-23, T7-24, T7-25)", () => {
  /** A tile's box. */
  interface Box {
    readonly key: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }
  const boxesOf = (page: Page): Promise<Box[]> =>
    page.locator('.fly-overview .fly-tile').evaluateAll((tiles) =>
      tiles.map((tile) => {
        const el = tile as unknown as {
          getAttribute(name: string): string | null;
          getBoundingClientRect(): { left: number; top: number; width: number; height: number };
        };
        const r = el.getBoundingClientRect();
        return {
          key: el.getAttribute('data-session-key') ?? '',
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
        };
      }),
    );
  /** Every pair of tiles that overlap by more than a pixel: none is covered (T7-25). */
  const overlapping = (boxes: readonly Box[]): string[] =>
    boxes.flatMap((a, n) =>
      boxes
        .slice(n + 1)
        .filter(
          (b) =>
            Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 &&
            Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1,
        )
        .map((b) => `${a.key} over ${b.key}`),
    );
  /** The next native menu picks the item with this label (a card's menu, as `batch.spec.ts` picks one). */
  const pickFromNextMenu = (app: Awaited<ReturnType<typeof launchCanopy>>['app'], label: string) =>
    app.evaluate(({ Menu }, wanted) => {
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

  test("a tile, the pop-out, the HUD's ring and its strip say each session's status and time and mark the lead; the rail marks the HUD's centre as it moves (T7-23, T7-24)", async () => {
    const repoA = makeRepo('mark-a');
    const repoB = makeRepo('mark-b');
    // An `origin` on disk: a repo with one offers its sessions the lead's mark (batch-view.ts, `cardMenu`).
    const origin = join(work, 'mark-origin.git');
    git(work, 'init', '-q', '--bare', '-b', 'main', origin);
    git(repoA, 'remote', 'add', 'origin', origin);
    git(repoA, 'push', '-q', '-u', 'origin', 'main');
    git(repoA, 'remote', 'set-head', 'origin', 'main');
    const data = dataWith('data-mark', [repoEntry(repoA, 'mark-a'), repoEntry(repoB, 'mark-b')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repoA,
      claudeConfigDir: join(work, 'claude-config-mark'),
      env: SHORT_READS,
    });
    const { session, terminal, type, flyButton, fly } = helpers(page);
    try {
      // The window's clock, which each status line's time counts by, runs on and is moved on below.
      await page.clock.install();
      const keys: string[] = [];
      for (const name of ['mark-a', 'mark-a', 'mark-b']) {
        await page.getByRole('button', { name: `New session in ${name}` }).click();
        keys.push((await page.locator('.session.selected').getAttribute('data-session-key')) ?? '');
      }
      const [a1 = '', a2 = '', b1 = ''] = keys;
      for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');
      // a1 is mark-a's lead, picked from its card as main records it; a2 works.
      await pickFromNextMenu(app, "Make this the repo's lead — its batch's events come here");
      await session(a1).click({ button: 'right' });
      await soon(session(a1).locator('.coordinator-mark')).toBeVisible();
      // Canopy's notice to its new lead is a turn of its own: a1 rests once it ends.
      await soon(session(a1)).toHaveAttribute('data-light', 'finished');
      await type(a2, 'work');
      await soon(session(a2)).toHaveAttribute('data-light', 'working');

      await flyButton.click();
      await page.keyboard.press('v');
      const overview = fly.getByRole('region', { name: 'Overview' });
      const tile = (key: string) => overview.locator(`.fly-tile[data-session-key="${key}"]`);
      // The overview opens on a1, the first, grown: its band says its status, and its marks the lead's.
      await soon(tile(a1)).toHaveClass(/grown/);
      await soon(tile(a1).locator('.fly-band')).toHaveText('● Finishednow');
      await soon(tile(a1).locator('.fly-tile-marks .fly-lead')).toHaveText('📣 lead');
      // A tile: its status and time under its name, its left edge in its light's colour; no lead's mark but the lead's.
      await soon(tile(a2).locator('.fly-status')).toHaveText('Working · now');
      await soon(tile(a2)).toHaveCSS('border-left-color', 'rgb(55, 148, 255)');
      await soon(tile(a2).locator('.fly-lead')).toHaveCount(0);
      await soon(tile(b1).locator('.fly-lead')).toHaveCount(0);
      // Two minutes on, by the window's clock: the time follows.
      await page.clock.fastForward('02:05');
      await soon(tile(a2).locator('.fly-status')).toHaveText('Working · 2 min');

      // The pop-out: a band in the sidebar's pill colour with the status and time; what was asked, from main.
      await tile(a2).locator('.fly-status').click();
      await soon(tile(a2)).toHaveClass(/grown/);
      const band = tile(a2).locator('.fly-band');
      await soon(band).toHaveText('● Working2 min');
      await soon(band).toHaveCSS('background-color', 'rgb(31, 95, 168)');
      await soon(tile(a2).locator('.fly-asked')).toHaveText('You asked work on the fake task');
      // a1 a plain tile again: its status line, and the lead's mark at its foot.
      await soon(tile(a1).locator('.fly-status')).toHaveText('Finished · 2 min');
      await soon(tile(a1).locator('.fly-tile-marks .fly-lead')).toHaveText('📣 lead');
      await tile(a1).locator('.fly-status').click();
      await soon(tile(a1)).toHaveClass(/grown/);

      // The HUD on a1: its strip tinted in its light's colour, with the status and the lead's mark; a2 in the ring
      // with its status and time.
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      const centre = hud.locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('data-session-key', a1);
      // The centre counts as looking (decision 7): its light, and so its status, turns Seen.
      await soon(centre.locator('.fly-hud-strip .fly-status')).toHaveText(/^Seen · /);
      await soon(centre.locator('.fly-hud-strip .fly-lead')).toHaveText('📣 lead');
      const ringA2 = hud.locator(`.fly-hud-tile[data-session-key="${a2}"]`);
      await soon(ringA2.locator('.fly-status')).toHaveText('Working · 2 min');
      await soon(ringA2).toHaveCSS('border-left-color', 'rgb(55, 148, 255)');
      await soon(hud.locator('.fly-hud-strip')).toHaveCount(1);

      // T7-24: the rail marks the centre's session, and the mark moves with ←/→ and ↑/↓; leaving the HUD for the
      // overview leaves it on the focused tile, the centre's session (T7-33).
      const rail = page.getByRole('complementary', { name: 'Sessions' });
      const marked = rail.locator('.rail-light[aria-current="true"]');
      await soon(marked).toHaveCount(1);
      await soon(marked).toHaveAttribute('data-session-key', a1);
      await soon(marked).toHaveClass(/centred/);
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', a2);
      await soon(marked).toHaveAttribute('data-session-key', a2);
      await page.keyboard.press('ArrowDown');
      await soon(marked).toHaveAttribute('data-session-key', b1);
      // The mark itself moves at once, as nothing in Fly animates (decision 9): read once, never waited for.
      const background = (key: string) =>
        rail.locator(`.rail-light[data-session-key="${key}"]`).evaluate(
          (el) =>
            (
              globalThis as unknown as {
                getComputedStyle(e: unknown): { backgroundColor: string };
              }
            ).getComputedStyle(el).backgroundColor,
        );
      expect(await background(b1)).toBe('rgb(61, 63, 71)');
      expect(await background(a2)).toBe('rgba(0, 0, 0, 0)');
      await page.keyboard.press('ArrowUp');
      await soon(marked).toHaveAttribute('data-session-key', a1);
      await soon(marked).toHaveCount(1);
      await page.keyboard.press('Escape');
      await soon(hud).toHaveCount(0);
      await soon(tile(a1)).toHaveClass(/grown/);
      await soon(marked).toHaveAttribute('data-session-key', a1);
      await soon(marked).toHaveCount(1);
    } finally {
      await app.close();
    }
  });

  test("the pop-out says who asked: a message's sender as Canopy logged it, Session 2, with no wrapper, in the open turn and the ended one (T7-23 with T7-27)", async () => {
    const repo = makeRepo('asked-repo');
    const data = dataWith('data-asked', [repoEntry(repo, 'asked-repo')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-asked'),
    });
    const { session, terminal, type, flyButton, fly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in asked-repo' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in asked-repo' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');
      // Session 2 messages Session 1, whose turn the message starts and holds working until the spec releases it.
      const release = join(work, 'release-asked');
      const text = `hold ${release}`;
      await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text })}`);
      await soon(terminal('s2')).toContainText('status=delivered');
      await soon(session('s1')).toHaveAttribute('data-light', 'working');

      // Nothing waits: the overview, focused on Session 1, grown, its open turn's sender as main read it back.
      await flyButton.click();
      const tile = fly.locator('.fly-overview .fly-tile[data-session-key="s1"]');
      await soon(tile).toHaveClass(/grown/);
      await soon(tile.locator('.fly-asked-label')).toHaveText('From Session 2');
      // The turn ends: its row from *Activity* names the sender as the window's copy of the log has it, and its
      // prompt is the message's text, without the log's wrapper.
      writeFileSync(release, '');
      await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      await soon(tile.locator('.fly-asked')).toHaveText(`From Session 2 ${text}`);
      await soon(tile).not.toContainText('Session-2');
    } finally {
      await app.close();
    }
  });

  test('the focused tile grows in place over two columns and two rows and covers no tile, at the right edge too, wide and narrow; the arrows go by the plain grid (T7-25)', async () => {
    const repo = makeRepo('grow');
    const data = dataWith('data-grow', [repoEntry(repo, 'grow')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-grow'),
    });
    const { terminal, flyButton, fly } = helpers(page);
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      const keys: string[] = [];
      for (let n = 0; n < 6; n++) {
        await page.getByRole('button', { name: 'New session in grow' }).click();
        keys.push((await page.locator('.session.selected').getAttribute('data-session-key')) ?? '');
      }
      for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');
      await flyButton.click();
      await page.keyboard.press('v');
      const overview = fly.getByRole('region', { name: 'Overview' });
      const tile = (key: string) => overview.locator(`.fly-tile[data-session-key="${key}"]`);
      const key = (n: number) => keys[n] ?? '';

      /** Focuses a tile by a click on its status line, or its band once it's grown. */
      const focus = (k: string) => tile(k).locator('.fly-status, .fly-band').first().click();
      /** Focuses each tile by a click: it alone grows, over `span` columns, inside the overview, covering none. */
      const everyTile = async (span: number) => {
        for (const k of keys) {
          await focus(k);
          await soon(tile(k)).toHaveClass(/grown/);
          await soon(overview.locator('.fly-tile.grown')).toHaveCount(1);
          const boxes = await boxesOf(page);
          expect(overlapping(boxes)).toEqual([]);
          const area = await overview.evaluate((el) => {
            const e = el as unknown as {
              getBoundingClientRect(): { left: number };
              clientWidth: number;
            };
            return { left: e.getBoundingClientRect().left, width: e.clientWidth };
          });
          for (const b of boxes) {
            expect(b.x).toBeGreaterThanOrEqual(area.left);
            expect(b.x + b.w).toBeLessThanOrEqual(area.left + area.width + 1);
          }
          const w = boxes.find((b) => b.key !== k)?.w ?? 0;
          expect(boxes.find((b) => b.key === k)?.w).toBeCloseTo(span * w + (span - 1) * 8, 0);
        }
      };

      // 1280 px: four columns. The fourth tile grows left, and the third, covered no longer, goes to the next row.
      await everyTile(2);
      await focus(key(3));
      const grown = await tile(key(3)).boundingBox();
      const third = await tile(key(2)).boundingBox();
      expect(third?.y ?? 0).toBeGreaterThan((grown?.y ?? 0) + 1);
      // The arrows go by the plain grid: ← from the fourth is the third, wherever it went; ↓ from the second the sixth.
      await page.keyboard.press('ArrowLeft');
      await soon(tile(key(2))).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowDown');
      await soon(tile(key(5))).toBeFocused();

      // Narrower, three columns: the third tile grows left.
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1000, 800);
      });
      // The grid's columns, as the tiles' distinct left edges.
      await poll(async () => new Set((await boxesOf(page)).map((b) => Math.round(b.x))).size).toBe(
        3,
      );
      await everyTile(2);
      await focus(key(0));
      await page.keyboard.press('ArrowRight');
      await soon(tile(key(1))).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await soon(tile(key(4))).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await soon(tile(key(3))).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await soon(tile(key(2))).toBeFocused();
    } finally {
      await app.close();
    }
  });
});

test.describe("Fly's view changes only on the user's keys; the rail marks the overview's focus (T7-35, T7-33)", () => {
  test('something that starts waiting leaves the overview showing, an emptied inbox stays, Fly reopens on the view picked and the HUD goes back to the view it came from; the rail marks the focused tile as the arrows move', async () => {
    const repo = makeRepo('fly-stays');
    const data = dataWith('data-stays', [repoEntry(repo, 'fly-stays')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-stays'),
    });
    const { terminal, flyButton, fly, row, closeFly } = helpers(page);
    const overview = fly.getByRole('region', { name: 'Overview' });
    const inbox = fly.locator('.fly-inbox');
    const waits = fly.getByTestId('fly-waiting');
    const hud = fly.getByRole('group', { name: 'HUD' });
    const rail = page.getByRole('complementary', { name: 'Sessions' });
    const marked = rail.locator('.rail-light[aria-current="true"]');
    /** Types a line into a session's terminal while Fly covers it, as its own pane would send it. */
    const send = (id: string, line: string) =>
      page.evaluate(
        ([to, data]) => {
          (globalThis as unknown as { canopy: Pick<CanopyApi, 'write'> }).canopy.write(
            to ?? '',
            data ?? '',
          );
        },
        [id, `${line}\r`],
      );
    try {
      for (const key of ['s1', 's2']) {
        await page.getByRole('button', { name: 'New session in fly-stays' }).click();
        await soon(terminal(key)).toContainText('fake agent ready');
      }
      // The fake's first line names its session's id, which the terminal's own pane writes to.
      const ready = (await terminal('s2').textContent()) ?? '';
      const s2 = /fake agent ready \(session ([0-9a-f-]{36})\)/.exec(ready)?.[1] ?? '';
      expect(s2).not.toBe('');

      // Nothing waits and nothing was picked: the overview, its first tile focused and marked on the rail (T7-33).
      await flyButton.click();
      await soon(overview).toBeVisible();
      await soon(marked).toHaveCount(1);
      await soon(marked).toHaveAttribute('data-session-key', 's1');
      await soon(marked).toHaveClass(/centred/);
      await page.keyboard.press('ArrowRight');
      await soon(overview.locator('.fly-tile[data-session-key="s2"]')).toHaveClass(/grown/);
      await soon(marked).toHaveAttribute('data-session-key', 's2');
      await page.keyboard.press('ArrowLeft');
      await soon(marked).toHaveAttribute('data-session-key', 's1');

      // Session 2 asks while the overview shows: the count says so, and the overview stays.
      await send(s2, 'flyask');
      await soon(waits).toHaveText('1 waits on you');
      await soon(overview).toBeVisible();
      await soon(marked).toHaveAttribute('data-session-key', 's1');

      // `i`: the inbox, which the rail marks nothing in; answered, it empties and stays, saying nothing waits.
      await page.keyboard.press('i');
      await soon(row('Session 2')).toHaveAttribute('aria-pressed', 'true');
      await soon(marked).toHaveCount(0);
      await send(s2, 'allow');
      await soon(waits).toHaveText('0 wait on you');
      await soon(inbox).toContainText('Nothing waits on you.');
      await soon(overview).toHaveCount(0);

      // Closed and reopened, Fly shows the view last picked: the inbox, then, after `v`, the overview.
      await closeFly();
      await flyButton.click();
      await soon(inbox).toContainText('Nothing waits on you.');
      await page.keyboard.press('v');
      await soon(overview).toBeVisible();
      await closeFly();
      await flyButton.click();
      await soon(overview).toBeVisible();
      await soon(marked).toHaveAttribute('data-session-key', 's1');

      // The HUD goes back to the view it came from: the overview, then the inbox.
      await page.keyboard.press('Enter');
      await soon(hud).toBeVisible();
      await page.keyboard.press('Escape');
      await soon(hud).toHaveCount(0);
      await soon(overview).toBeVisible();
      await page.keyboard.press('i');
      await soon(inbox).toBeVisible();
      await page.keyboard.press('Enter');
      await soon(hud).toBeVisible();
      await soon(marked).toHaveAttribute('data-session-key', 's1');
      await page.keyboard.press('Escape');
      await soon(hud).toHaveCount(0);
      await soon(inbox).toContainText('Nothing waits on you.');
      await soon(marked).toHaveCount(0);

      // Closed, the rail marks nothing.
      await page.keyboard.press('v');
      await soon(marked).toHaveCount(1);
      await closeFly();
      await soon(fly).toBeHidden();
      await soon(rail).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
});

test.describe('Shift+↑ and Shift+↓ scroll the grown tile and the HUD, and move no focus; a two-question card keeps its answer row in view (T7-36, T7-30)', () => {
  test('the grown tile and the HUD\'s centre scroll by Shift+↑/↓ sent through main, say what runs past their edges, and keep the focus; j and k no longer scroll; plain arrows still move; the answer row and its "Still to answer" stay in the HUD at 1280×800', async () => {
    const repo = makeRepo('shift-scroll');
    const data = dataWith('data-shift-scroll', [repoEntry(repo, 'shift-scroll')]);
    // A reply far taller than the grown tile and the centre, so both scroll, and the dialog opens below their fold.
    const reply = Array.from(
      { length: 60 },
      (_, n) => `- line ${String(n + 1)} of a long reply`,
    ).join('\\n');
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-shift-scroll'),
      env: { CANOPY_FAKE_REPLY: reply },
    });
    const { session, terminal, type, flyButton, fly, row } = helpers(page);
    /**
     * Shift+↑ or Shift+↓ (or another Shift+arrow) as a real key arrives: sent into the window through main's input,
     * as `CLAUDE.md` asks of a new key Canopy depends on (T4-52), not Playwright's key, which skips it.
     */
    const shift = (keyCode: 'Up' | 'Down' | 'Left' | 'Right') =>
      app.evaluate(({ BrowserWindow }, code) => {
        const contents = BrowserWindow.getAllWindows()[0]?.webContents;
        contents?.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: ['shift'] });
        contents?.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: ['shift'] });
      }, keyCode);
    // e2e has no DOM types: the element as its one field.
    const scrollTop = (el: ReturnType<Page['locator']>) =>
      el.evaluate((e) => (e as unknown as { scrollTop: number }).scrollTop);
    /** The page's height, which a `setSize` changes a moment after it returns. */
    const height = () =>
      page.evaluate(() => (globalThis as unknown as { innerHeight: number }).innerHeight);
    /** Whether `inner`'s box lies inside `outer`'s, to a pixel. */
    const within = async (
      inner: ReturnType<Page['locator']>,
      outer: ReturnType<Page['locator']>,
    ): Promise<boolean> => {
      const [i, o] = [await inner.boundingBox(), await outer.boundingBox()];
      return i !== null && o !== null && i.y >= o.y - 1 && i.y + i.height <= o.y + o.height + 1;
    };
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      // Two sessions: the second is where a plain arrow goes, and where a Shift+arrow must not.
      for (const key of ['s1', 's2']) {
        await page.getByRole('button', { name: 'New session in shift-scroll' }).click();
        await soon(terminal(key)).toContainText('fake agent ready');
      }
      // Three turns, as T7-34's test: the HUD keeps their replies, the pop-out the last; then a card of two questions.
      for (let n = 0; n < 3; n++) {
        await type('s1', 'work');
        await soon(session('s1')).toHaveAttribute('data-light', 'working');
        await type('s1', 'done');
        await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      }
      await type('s1', 'work');
      await type('s1', 'flytwo');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');

      // The overview, on s1: its tile grows, its dialog shows, and the reveal has run.
      await flyButton.click();
      // The inbox by its key, as only the user's keys change the view (T7-35), to select s1, which the overview focuses.
      await page.keyboard.press('i');
      await row('Session 1').click();
      await page.keyboard.press('v');
      const tile = fly.locator('.fly-overview .fly-tile.grown');
      await soon(tile).toHaveAttribute('data-session-key', 's1');
      const popout = tile.locator('.fly-popout-body');
      const answer = tile.getByRole('button', { name: 'Answer' });
      await soon(answer).toBeVisible();
      // Its three finished turns loaded, so no later reveal on their arrival runs after the resize below.
      await soon(popout).toHaveAttribute('data-turns', '3');
      // T7-38, T4-63: then the window shrinks, so the grown tile (70% of its height) can't hold the card, and its
      // dialog goes below the fold: it is scrolled into view again. The resize after the reveal and the turns' load,
      // always: T4-63's test resized first, and its reveal passed only when no layout change came after it.
      const tall = await scrollTop(popout);
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 600);
      });
      await poll(height).toBeLessThan(700);
      // The state that lasts: scrolled further than at the taller height, its answer in view.
      await poll(() => scrollTop(popout)).toBeGreaterThan(tall);
      await poll(() => within(answer, popout)).toBe(true);
      const tileAbove = tile.locator('.fly-popout-more.above');
      const tileBelow = tile.locator('.fly-popout-more.below');
      await soon(tileAbove).toBeVisible();
      await soon(tileAbove).toContainText('More above');
      await soon(tileAbove.locator('.fly-key')).toHaveText('⇧↑');
      /** The focus stays on s1's tile, the real focus with it. */
      const focusStays = async () => {
        await soon(tile).toHaveAttribute('data-session-key', 's1');
        expect(
          await tile.evaluate(
            (t) =>
              (t as unknown as { ownerDocument: { activeElement: unknown } }).ownerDocument
                .activeElement === t,
          ),
        ).toBe(true);
      };

      // Shift+→, then Shift+↑, which scrolls the tile up, and the line below comes: once it has scrolled, the key before
      // it was handled too, and the focus is still on s1. Shift+←, then Shift+↓ back down, the same.
      const at = await scrollTop(popout);
      await shift('Right');
      await shift('Up');
      await poll(() => scrollTop(popout)).toBeLessThan(at);
      await focusStays();
      await soon(tileBelow).toBeVisible();
      await soon(tileBelow.locator('.fly-key')).toHaveText('⇧↓');
      const up = await scrollTop(popout);
      await shift('Left');
      await shift('Down');
      await poll(() => scrollTop(popout)).toBeGreaterThan(up);
      await focusStays();
      // A plain arrow still moves the focus, and back.
      await page.keyboard.press('ArrowRight');
      await soon(tile).toHaveAttribute('data-session-key', 's2');
      await page.keyboard.press('ArrowLeft');
      await soon(tile).toHaveAttribute('data-session-key', 's1');

      // The HUD on s1, at 1280 × 800 (T7-30): the answer row and its "Still to answer" line show in the centre.
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      await poll(height).toBeGreaterThan(700);
      await page.keyboard.press('Enter');
      const centre = fly.getByRole('group', { name: 'HUD' }).locator('.fly-hud-centre');
      const body = centre.locator('.fly-hud-body');
      await soon(centre).toHaveAttribute('data-session-key', 's1');
      await soon(centre.locator('.fly-reply')).toHaveCount(3);
      const answerRow = centre.locator('.fly-answer-row');
      const missing = centre.locator('.fly-answer-missing');
      await soon(missing).toHaveText('Still to answer: “Colour” and “Size”');
      await poll(() => within(answerRow, body)).toBe(true);
      expect(await within(missing, body)).toBe(true);
      await soon(centre.locator('.fly-hud-more.above .fly-key')).toHaveText('⇧↑');
      await soon(fly.locator('.fly-hud-keys')).toContainText('⇧↑⇧↓ scroll');

      // Shift+→, then Shift+↑, which scrolls the centre; it stays on s1, and the answer row stays at its foot.
      // Shift+←, then Shift+↓ back, the same.
      const hudAt = await scrollTop(body);
      expect(hudAt).toBeGreaterThan(0);
      await shift('Right');
      await shift('Up');
      await poll(() => scrollTop(body)).toBeLessThan(hudAt);
      await soon(centre).toHaveAttribute('data-session-key', 's1');
      expect(await within(answerRow, body)).toBe(true);
      const hudUp = await scrollTop(body);
      await shift('Left');
      await shift('Down');
      await poll(() => scrollTop(body)).toBeGreaterThan(hudUp);
      await soon(centre).toHaveAttribute('data-session-key', 's1');
      // j and k scroll it no longer (T7-34's keys before T7-36): j, then Shift+↑, ends a step above where it was, and
      // k, then Shift+↓, a step below; from above the foot, so a j that scrolled would show.
      await shift('Up');
      await poll(() => scrollTop(body)).toBeLessThan(hudAt);
      const mid = await scrollTop(body);
      await page.keyboard.press('j');
      await shift('Up');
      await poll(() => scrollTop(body)).toBeLessThan(mid);
      const higher = await scrollTop(body);
      await page.keyboard.press('k');
      await shift('Down');
      await poll(() => scrollTop(body)).toBeGreaterThan(higher);
      // A plain arrow still moves the centre.
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', 's2');
      await page.keyboard.press('ArrowLeft');
      await soon(centre).toHaveAttribute('data-session-key', 's1');

      // Its keys still answer: one question, the line names the other, both, and it goes.
      await page.keyboard.press('1');
      await soon(missing).toHaveText('Still to answer: “Size”');
      await page.keyboard.press('3');
      await page.keyboard.press('a');
      await soon(session('s1')).not.toHaveAttribute('data-light', 'needs_you');
    } finally {
      await app.close();
    }
  });

  test("the grown tile's permission card keeps its title and its Allow and Deny in view at 600, 515 and 450 px tall (T7-65)", async () => {
    const repo = makeRepo('grown-short');
    const data = dataWith('data-grown-short', [repoEntry(repo, 'grown-short')]);
    const reply = Array.from(
      { length: 60 },
      (_, n) => `- line ${String(n + 1)} of a long reply`,
    ).join('\\n');
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-grown-short'),
      env: { CANOPY_FAKE_REPLY: reply },
    });
    const { session, terminal, type, flyButton, fly, row } = helpers(page);
    /** Whether `inner`'s box lies inside `outer`'s, to a pixel. */
    const within = async (
      inner: ReturnType<Page['locator']>,
      outer: ReturnType<Page['locator']>,
    ): Promise<boolean> => {
      const [i, o] = [await inner.boundingBox(), await outer.boundingBox()];
      return i !== null && o !== null && i.y >= o.y - 1 && i.y + i.height <= o.y + o.height + 1;
    };
    try {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.setSize(1280, 800);
      });
      await page.getByRole('button', { name: 'New session in grown-short' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      // Three turns with a long reply, then a permission prompt (Bash) in a fourth, as T4-89's walk, step B3, had it.
      for (let n = 0; n < 3; n++) {
        await type('s1', 'work');
        await soon(session('s1')).toHaveAttribute('data-light', 'working');
        await type('s1', 'done');
        await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      }
      await type('s1', 'work');
      await type('s1', 'flyask');
      await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
      await flyButton.click();
      await page.keyboard.press('i');
      await row('Session 1').click();
      await page.keyboard.press('v');
      const tile = fly.locator('.fly-overview .fly-tile.grown');
      await soon(tile).toHaveAttribute('data-session-key', 's1');
      const popout = tile.locator('.fly-popout-body');
      const title = tile.locator('.fly-popout-dialog .fly-card-title');
      const allow = tile.getByRole('button', { name: 'Allow', exact: true });
      const deny = tile.getByRole('button', { name: 'Deny', exact: true });
      await soon(title).toHaveText('Bash');
      // Its turns loaded, so no later reveal on their arrival runs after the resizes below.
      await soon(popout).toHaveAttribute('data-turns', '3');
      /**
       * Whether `el` shows whole: in the pop-out's body and in the overview's view, which clipped the tile's foot at
       * 450 px, and topmost at its centre, under no pinned answer.
       */
      const shows = async (el: ReturnType<Page['locator']>): Promise<boolean> =>
        (await within(el, popout)) &&
        (await within(el, fly.locator('.fly-overview'))) &&
        (await el.evaluate((e) => {
          const box = (
            e as unknown as {
              getBoundingClientRect: () => { x: number; y: number; width: number; height: number };
            }
          ).getBoundingClientRect();
          const doc = (
            e as unknown as {
              ownerDocument: { elementFromPoint: (x: number, y: number) => unknown };
            }
          ).ownerDocument;
          const top = doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return (e as unknown as { contains: (n: unknown) => boolean }).contains(top);
        }));
      // T4-89's walk, step B3: at 600 px the title was cut, and at 515 and 450 both it and the buttons were gone.
      for (const h of [600, 515, 450]) {
        await app.evaluate(({ BrowserWindow }, to) => {
          BrowserWindow.getAllWindows()[0]?.setSize(1280, to);
        }, h);
        await poll(() =>
          page.evaluate(() => (globalThis as unknown as { innerHeight: number }).innerHeight),
        ).toBeLessThan(h - 20);
        await poll(() => shows(title)).toBe(true);
        await poll(() => shows(allow)).toBe(true);
        expect(await shows(deny)).toBe(true);
      }
      // Its key still answers.
      await page.keyboard.press('a');
      await soon(session('s1')).not.toHaveAttribute('data-light', 'needs_you');
    } finally {
      await app.close();
    }
  });
});

test.describe("the tool a session runs now, in the pop-out's band and the HUD's head (T7-21, #226)", () => {
  test('a call shows from its PreToolUse to its PostToolUse, a path inside the folder relative to it; the tools line takes over once the turn ends', async () => {
    const repo = makeRepo('running-repo');
    const data = dataWith('data-running', [repoEntry(repo, 'running-repo')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-running'),
    });
    const { session, terminal, type, flyButton, fly, closeFly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'New session in running-repo' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      // The turn opens, reads a file in its folder and one outside it, and runs a command: all three running.
      await type('s1', 'work');
      await soon(session('s1')).toHaveAttribute('data-light', 'working');
      await type('s1', `tool Read {"file_path":"${join(repo, 'src', 'a.ts')}"}`);
      await type('s1', 'tool Read {"file_path":"/etc/hosts"}');
      await type('s1', 'tool Bash {"command":"pnpm test --run"}');

      await flyButton.click();
      const popout = fly.locator('.fly-popout[data-session-key="s1"]');
      const band = popout.locator('.fly-band .fly-running');
      // The newest started, and how many more run beside it; each in the band's tooltip, the outside path left out.
      await soon(band).toHaveText('Bashpnpm test --run+2');
      await soon(band.locator('.fly-running-text')).toHaveText('pnpm test --run');
      await soon(band).toHaveAttribute('title', 'Read: src/a.ts\nRead\nBash: pnpm test --run');
      // While the turn is open, no tools line yet.
      await soon(popout.locator('.fly-turn-tools')).toHaveCount(0);

      // The HUD's head says the same, on a line of its strip.
      await page.keyboard.press('Enter');
      const strip = fly.locator('.fly-hud-centre[data-session-key="s1"] .fly-hud-strip');
      await soon(strip.locator('.fly-hud-running .fly-running')).toHaveText(
        'Bashpnpm test --run+2',
      );
      await page.keyboard.press('Escape');
      await closeFly();

      // The command ends: the band names the newest call still running.
      await type('s1', 'tooldone');
      await flyButton.click();
      await soon(band).toHaveText('Read+1');
      await closeFly();

      // The turn ends with a call still running (an Esc sends no hook): nothing runs, and the tools line takes over.
      await type('s1', 'done');
      await soon(session('s1')).not.toHaveAttribute('data-light', 'working');
      await flyButton.click();
      await soon(fly.locator('.fly-turn-tools').first()).toHaveText('Read ×2 · Bash');
      await soon(fly.locator('.fly-running')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
});

test.describe("every mark a session's sidebar card shows, as pills on Fly's tiles and HUD (T7-41, #240)", () => {
  test("a branch's chip and wait, asks you and new messages on the overview's tiles, two and +N on a ring tile, the HUD centre's repo line and foot; the tile's context bar has its width", async () => {
    // Two sessions on task branches in worktrees of a repo with an `origin` on disk, as `batch.spec.ts` makes them.
    const repo = makeRepo('pills');
    const origin = join(work, 'pills-origin.git');
    git(work, 'init', '-q', '--bare', '-b', 'main', origin);
    git(repo, 'remote', 'add', 'origin', origin);
    git(repo, 'push', '-q', '-u', 'origin', 'main');
    git(repo, 'remote', 'set-head', 'origin', 'main');
    const wtA = join(work, 'pills-a');
    const wtB = join(work, 'pills-b');
    git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-1-a', wtA, 'main');
    git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-2-b', wtB, 'main');
    const commitIn = (cwd: string, file: string): string => {
      writeFileSync(join(cwd, file), `${file}\n`);
      git(cwd, 'add', file);
      git(cwd, 'commit', '-q', '-m', file);
      return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
    };
    const data = dataWith('data-pills', [
      { ...repoEntry(repo, 'pills'), worktrees: 'ask', added: [wtA, wtB] },
    ]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-pills'),
      env: SHORT_READS,
    });
    const { session, terminal, type, flyButton, fly } = helpers(page);
    try {
      await page.getByRole('button', { name: 'Start a session in task-t1-1-a' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'Start a session in task-t1-2-b' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');
      // A reply gives s2 its context %.
      await type('s2', 'work');
      await type('s2', 'done');
      await soon(session('s2').locator('.usage-percent')).toHaveText('10%');

      // Both gates: A clear and first, B waiting its turn behind it, as the sidebar shows them.
      const a = commitIn(wtA, 'a.ts');
      git(wtA, 'push', '-q', 'origin', 'task-t1-1-a');
      const b = commitIn(wtB, 'b.ts');
      await type('s1', `api gate ${JSON.stringify({ result: 'passed', commit: a })}`);
      await soon(terminal('s1')).toContainText('state=clear');
      await type('s2', `api gate ${JSON.stringify({ result: 'passed', commit: b })}`);
      await soon(session('s2').locator('.batch-mark')).toHaveText('waits on T1-1 to merge');

      // s2 messages s1, which isn't selected: s1's card has ✉ 1 new. Then s2 asks to start a session: it asks you.
      const s1Name = await session('s1').locator('.session-label').innerText();
      await type('s2', `api message ${JSON.stringify({ to: s1Name, text: 'hello' })}`);
      await soon(terminal('s2')).toContainText('status=delivered');
      await soon(session('s1').locator('.messages-new')).toHaveText('✉ 1 new');
      const args = join(work, 'pills-start.json');
      writeFileSync(args, JSON.stringify({ where: 'folder', prompt: 'look around' }));
      await type('s2', `apifile start_session ${args}`);
      await soon(terminal('s2')).toContainText("api: waiting for the user's OK in Canopy");
      await soon(session('s2').locator('.asks-dot')).toBeVisible();

      // The overview: each tile's foot has its card's marks as pills, in the sidebar's order and words, first.
      await flyButton.click();
      await page.keyboard.press('v');
      const overview = fly.getByRole('region', { name: 'Overview' });
      const tile = (key: string) => overview.locator(`.fly-tile[data-session-key="${key}"]`);
      const pills = (key: string) => tile(key).locator('.fly-tile-marks .fly-mark');
      await soon(pills('s1')).toHaveText(['1 · clear', '✉ 1 new']);
      await soon(pills('s2')).toHaveText(['2 · waits', 'asks you', 'waits on T1-1 to merge']);
      // Outlined pills in their own colours: the wait, a bare line on the card, gets the chip's outline here.
      const wait = pills('s2').nth(2);
      await soon(wait).toHaveCSS('border-top-width', '1px');
      await soon(wait).toHaveCSS('border-top-color', 'rgb(215, 186, 74)');
      await soon(pills('s2').nth(1)).toHaveCSS('color', 'rgb(241, 76, 76)');
      // The pills come before the context bar, in the one row; the bar has its width, not only its tick (#240).
      await soon(tile('s2').locator('.fly-tile-marks > .fly-mark + .fly-tile-context')).toHaveCount(
        1,
      );
      await soon(tile('s2').locator('.fly-tile-context .usage-bar')).toHaveCSS('width', '44px');

      // The HUD on s1: its repo's line above its head, its pills at its foot; s2 in the ring, two pills and +1.
      await tile('s1').click({ position: { x: 4, y: 4 } });
      await soon(tile('s1')).toHaveClass(/grown/);
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      const centre = hud.locator('.fly-hud-centre');
      await soon(centre).toHaveAttribute('data-session-key', 's1');
      const line = centre.locator('.fly-hud-repo');
      await soon(line).toContainText('pills');
      await soon(line.locator('.fly-bars i')).toHaveCount(2);
      await soon(line.locator('.fly-train')).toHaveCount(0);
      // The line comes first, above the tinted head.
      await soon(centre.locator('> :first-child')).toHaveClass(/fly-hud-repo/);
      await soon(centre.locator('.fly-hud-foot .fly-mark')).toHaveText(['1 · clear', '✉ 1 new']);
      const ring = hud.locator('.fly-hud-tile[data-session-key="s2"]');
      await soon(ring.locator('.fly-mark')).toHaveText(['2 · waits', 'asks you']);
      await soon(ring.locator('.fly-mark-more')).toHaveText('+1');
      await soon(ring.locator('.fly-mark-more')).toHaveAttribute('title', 'waits on T1-1 to merge');
      // In the ring, itself a button, no pill is a button.
      await soon(ring.locator('button')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
});

test.describe("the HUD's ring keeps each session in a fixed slot (T7-42)", () => {
  test('each session keeps its slot in the sidebar’s order as the centre moves, each repo opened by a divider, the centre’s slot a socket pointing at it; ←/→ go round the ring', async () => {
    const repoA = makeRepo('ring-a');
    const repoB = makeRepo('ring-b');
    const data = dataWith('data-ring', [repoEntry(repoA, 'ring-a'), repoEntry(repoB, 'ring-b')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repoA,
      claudeConfigDir: join(work, 'claude-config-ring'),
    });
    const { terminal, flyButton, fly } = helpers(page);
    try {
      const keys: string[] = [];
      for (const name of ['ring-a', 'ring-a', 'ring-a', 'ring-b', 'ring-b']) {
        await page.getByRole('button', { name: `New session in ${name}` }).click();
        keys.push((await page.locator('.session.selected').getAttribute('data-session-key')) ?? '');
      }
      const [a1 = '', a2 = '', a3 = '', b1 = '', b2 = ''] = keys;
      for (const key of keys) await soon(terminal(key)).toContainText('fake agent ready');

      await flyButton.click();
      await page.keyboard.press('v');
      await soon(fly.locator(`.fly-tile[data-session-key="${a1}"]`)).toHaveClass(/grown/);
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      const centre = hud.locator('.fly-hud-centre');
      const socket = hud.locator('.fly-hud-socket');
      await soon(centre).toHaveAttribute('data-session-key', a1);

      // Every session's slot, the centred one's included: its grid cell, by its key.
      const slots = () =>
        hud.locator('.fly-hud-tile, .fly-hud-socket').evaluateAll((cells) =>
          Object.fromEntries(
            cells.map((cell) => {
              const el = cell as unknown as {
                getAttribute(name: string): string | null;
                style: { gridRow: string; gridColumn: string };
              };
              return [
                el.getAttribute('data-session-key') ?? '',
                `${el.style.gridRow}/${el.style.gridColumn}`,
              ];
            }),
          ),
        );
      // Clockwise from the top-left: ring-a's divider, a1 to a3, ring-b's divider, b1 and b2.
      const fixed = {
        [a1]: '1/2',
        [a2]: '1/3',
        [a3]: '1/4',
        [b1]: '2/5',
        [b2]: '3/5',
      };
      expect(await slots()).toEqual(fixed);
      const dividers = hud.locator('.fly-hud-divider');
      await soon(dividers).toHaveCount(2);
      await soon(dividers.nth(0)).toHaveAttribute(
        'style',
        /grid-area: 1 \/ 1|grid-row: 1; grid-column: 1/,
      );
      await soon(dividers.nth(0)).toContainText('ring-a');
      await soon(dividers.nth(0)).toContainText('3 sessions');
      await soon(dividers.nth(1)).toHaveAttribute(
        'style',
        /grid-area: 1 \/ 5|grid-row: 1; grid-column: 5/,
      );
      await soon(dividers.nth(1)).toContainText('2 sessions');
      // The centre's slot is a socket, its arrow towards the centre; the ring's tiles are the other four.
      await soon(socket).toHaveAttribute('data-session-key', a1);
      await soon(socket).toHaveClass(/to-bottom/);
      await soon(socket.locator('.fly-hud-socket-arrow')).toHaveText('↓');
      await soon(hud.locator('.fly-hud-tile')).toHaveCount(4);

      // → moves the socket a slot on; nothing else moves.
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', a2);
      await soon(socket).toHaveAttribute('data-session-key', a2);
      expect(await slots()).toEqual(fixed);
      // ↓ goes to the next repo's first, on the right side: its arrow points left.
      await page.keyboard.press('ArrowDown');
      await soon(socket).toHaveAttribute('data-session-key', b1);
      await soon(socket).toHaveClass(/to-left/);
      await soon(socket.locator('.fly-hud-socket-arrow')).toHaveText('←');
      expect(await slots()).toEqual(fixed);
      // Past the last session → goes round to the first, and ← back to the last (maintainer, 2026-12-17).
      await page.keyboard.press('ArrowRight');
      await soon(socket).toHaveAttribute('data-session-key', b2);
      await page.keyboard.press('ArrowRight');
      await soon(centre).toHaveAttribute('data-session-key', a1);
      await page.keyboard.press('ArrowLeft');
      await soon(centre).toHaveAttribute('data-session-key', b2);
      // A click on a far tile centres it, and nothing between moves.
      await hud.locator(`.fly-hud-tile[data-session-key="${a3}"]`).click();
      await soon(socket).toHaveAttribute('data-session-key', a3);
      expect(await slots()).toEqual(fixed);
    } finally {
      await app.close();
    }
  });
});

test.describe("Fly's keys in every view, and its own key in main (T7-58, T7-59)", () => {
  test("each view has its strip of keys, the reply box keeps r's keycap; ⌘⇧F, sent in as a real key arrives, through main's input, opens Fly from a focused terminal and goes back to the session, as Window → Fly does, and the page never sees it", async () => {
    const repo = makeRepo('fly-own-key');
    const data = dataWith('data-own-key', [repoEntry(repo, 'fly-own-key')]);
    const { app, page } = await launchCanopy({
      data,
      pick: repo,
      claudeConfigDir: join(work, 'claude-config-own-key'),
    });
    const { session, terminal, type, fly, detail } = helpers(page);
    const mac = process.platform === 'darwin';
    const label = mac ? '⌘⇧F' : 'Ctrl+Shift+F';
    /** Fly's key down and up as Electron sends one in, through `before-input-event` as a real key goes (T4-52). */
    const flyKey = () =>
      app.evaluate(({ BrowserWindow }, onMac) => {
        const contents = BrowserWindow.getAllWindows()[0]?.webContents;
        const modifiers: ('meta' | 'shift' | 'control')[] = [onMac ? 'meta' : 'control', 'shift'];
        contents?.sendInputEvent({ type: 'keyDown', keyCode: 'F', modifiers });
        contents?.sendInputEvent({ type: 'keyUp', keyCode: 'F', modifiers });
      }, mac);
    try {
      await page.getByRole('button', { name: 'New session in fly-own-key' }).click();
      await soon(terminal('s1')).toContainText('fake agent ready');
      await page.getByRole('button', { name: 'New session in fly-own-key' }).click();
      await soon(terminal('s2')).toContainText('fake agent ready');
      // s1's turn ends while s2 is selected, so its reply box waits in Fly (`later`: Stop 1.5 s on).
      await type('s1', 'work');
      await type('s1', 'later');
      await session('s2').click();
      await soon(session('s1')).toHaveAttribute('data-light', 'finished');
      // Every F key down the page itself sees, from here on.
      await page.evaluate(() => {
        /** The window, as a spec's types (no DOM library) see it. */
        const seen = globalThis as unknown as {
          fKeys: string[];
          addEventListener(
            type: 'keydown',
            listener: (event: { key: string; code: string }) => void,
            capture: boolean,
          ): void;
        };
        seen.fKeys = [];
        seen.addEventListener(
          'keydown',
          (event) => {
            if (event.code === 'KeyF' || event.key.toLowerCase() === 'f')
              seen.fKeys.push(event.key);
          },
          true,
        );
      });
      const fKeys = () => page.evaluate(() => (globalThis as unknown as { fKeys: string[] }).fKeys);

      // T7-59: from s2's focused terminal, the key opens Fly, and the page never saw it.
      await page.locator('.session-terminal[data-session-key="s2"] .xterm-helper-textarea').focus();
      await flyKey();
      await soon(fly).toBeVisible();
      expect(await fKeys()).toEqual([]);

      // T7-58: the inbox's strip; the reply box's `r` keycap stays while it holds text.
      await fly.getByRole('button', { name: 'Inbox' }).click();
      await soon(detail.locator('.fly-pill')).toHaveText('Turn ended');
      const strip = fly.locator('.fly-view-keys');
      await soon(strip).toContainText('jk or ↑↓ select');
      await soon(strip).toContainText('Enter its HUD');
      await soon(strip).toContainText('o open');
      await soon(strip).toContainText('v overview');
      await soon(strip).toContainText(`Esc or ${label} back to the session`);
      // No Canopy's session runs here, so `c` isn't named.
      await soon(strip).not.toContainText('Canopy’s session');
      await soon(strip.locator('.fly-key').first()).toHaveCSS('color', 'rgb(74, 222, 128)');
      const box = detail.getByRole('textbox', { name: 'Prompt to send' });
      const reply = detail.locator('.fly-reply-key .fly-key');
      await soon(reply).toHaveText('r');
      await soon(reply).toBeVisible();
      await box.fill('not sent');
      await soon(reply).toBeVisible();
      await box.fill('');
      await box.blur();
      await page.keyboard.press('r');
      await soon(box).toBeFocused();
      await box.blur();

      // The overview's strip, in the same place.
      await page.keyboard.press('v');
      await soon(fly.locator('.fly-overview')).toBeVisible();
      await soon(strip).toContainText('←→↑↓ session');
      await soon(strip).toContainText('⇧↑⇧↓ scroll');
      await soon(strip).toContainText('i inbox');
      await soon(strip).not.toContainText('select');

      // The HUD's own strip, with `i`, `v` and the key; the views' strip goes while it shows.
      await page.keyboard.press('Enter');
      const hud = fly.getByRole('group', { name: 'HUD' });
      await soon(hud.locator('.fly-hud-centre')).toBeVisible();
      await soon(strip).toHaveCount(0);
      const keys = fly.locator('.fly-hud-keys');
      await soon(keys).toContainText('i inbox · v overview');
      await soon(keys).toContainText(`Esc back · ${label} to the session`);

      // From the HUD, the key goes straight back to the session that was selected, s2, its terminal in its pane.
      await flyKey();
      await soon(fly).toBeHidden();
      await soon(session('s2')).toHaveClass(/selected/);
      await soon(page.locator('.session-terminal[data-session-key="s2"] .xterm')).toBeVisible();
      // One press, one toggle: again, Fly opens; again, it goes.
      await flyKey();
      await soon(fly).toBeVisible();
      await flyKey();
      await soon(fly).toBeHidden();
      expect(await fKeys()).toEqual([]);

      // Window → Fly, the mouse's way: the same command, with the key it shows.
      const clickFly = () =>
        app.evaluate(({ Menu }) => {
          const window = Menu.getApplicationMenu()?.items.find((i) => i.label === 'Window');
          const item = window?.submenu?.items.find((i) => i.label === 'Fly');
          item?.click();
          return item?.accelerator;
        });
      expect(await clickFly()).toBe(mac ? 'Cmd+Shift+F' : 'Ctrl+Shift+F');
      await soon(fly).toBeVisible();
      await clickFly();
      await soon(fly).toBeHidden();
    } finally {
      await app.close();
    }
  });
});

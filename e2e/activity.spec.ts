/**
 * *Activity* (sprint 5.19, P10; ADR 0025): every turn, every session-API call and the window's own actions, kept a
 * file a day in the data folder's `activity/`. A turn shows within 2 s of its Stop with the calls it made under it;
 * every call the server answered is one row; each action the window takes (a session started or ended, a lead marked,
 * an ask confirmed or declined) is one line; a day older than 30 is gone at launch, and a long prompt is kept to 200
 * characters. Each *Fly* card action is a line too, with the key or click that gave it and what main did (T7-20). The
 * built app, its own app data and the fake `claude`.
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
import { join } from 'node:path';

import { expect, test, type ElectronApplication } from '@playwright/test';

import { clickSoon, launchCanopy, poll, soon, typeLine } from './app';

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

/** The next native menu Canopy pops up picks the item with this label, as a click on it would (batch.spec.ts). */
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

/** A day as the store names its file: the local date. */
function dayOf(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A day file's rows, its header left out; none while it isn't written. */
function rowsIn(file: string): Record<string, unknown>[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((row) => 'kind' in row);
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

test('activity: a turn with its calls within 2 s of Stop, one row per call and per window action, 30 days kept', async () => {
  test.setTimeout(60_000);
  const repo = join(work, 'act-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'a.ts'), 'export {};\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  // An `origin` on disk: a repo with one offers its sessions the lead's mark (batch-view.ts, `cardMenu`).
  const origin = join(work, 'origin.git');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const data = join(workLink, 'data');
  mkdirSync(join(data, 'activity'), { recursive: true });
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
  // Two days from before: one 40 days back, past the 30 kept, and yesterday's, with a turn.
  const now = Date.now();
  const old = dayOf(now - 40 * 86_400_000);
  const yesterday = dayOf(now - 86_400_000);
  const header = JSON.stringify({ version: 1 });
  const turnRow = (id: string, at: number, prompt: string) =>
    JSON.stringify({
      kind: 'turn',
      id,
      at,
      repoPath: repo,
      sessionName: 'Earlier session',
      startedAt: at - 5_000,
      endedAt: at,
      prompt,
      tools: [],
      calls: [],
      files: [],
      ending: 'done',
    });
  writeFileSync(
    join(data, 'activity', `${old}.jsonl`),
    `${header}\n${turnRow('old-1', now - 40 * 86_400_000, 'a turn from long ago')}\n`,
  );
  writeFileSync(
    join(data, 'activity', `${yesterday}.jsonl`),
    `${header}\n${turnRow('y-1', now - 86_400_000, 'a turn from yesterday')}\n`,
  );
  const today = join(data, 'activity', `${dayOf(now)}.jsonl`);

  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = (key: string, line: string) => typeLine(page, key, line);
  const activity = page.getByRole('region', { name: 'Activity' });
  const activityButton = page.getByRole('button', { name: 'Activity', exact: true });
  const asks = page.getByRole('region', { name: 'A session asks you' });

  // The day past 30 is gone at launch; yesterday's stays.
  expect(existsSync(join(data, 'activity', `${old}.jsonl`))).toBe(false);
  expect(existsSync(join(data, 'activity', `${yesterday}.jsonl`))).toBe(true);

  // A session in the repo's folder: one *started* line.
  await page.getByRole('button', { name: 'New session in act-repo' }).click();
  await soon(terminal('s1')).toContainText('fake agent ready');

  // A turn: a long prompt, two session-API calls made as its tools, an edit; a third call with no turn around it.
  const long = `fix the tests ${'and more '.repeat(30)}`.trim();
  await type('s1', 'busy');
  await type('s1', `prompt ${long}`);
  await soon(session('s1')).toHaveAttribute('data-light', 'working');
  await type('s1', 'apiturn sessions');
  await soon(terminal('s1')).toContainText('api: you repo=act-repo');
  await type('s1', 'apiturn repos');
  await soon(terminal('s1')).toContainText('api: repo act-repo');
  await type('s1', 'edit a.ts');

  // Opened once, so it listens; the turn ends while it is hidden and shows within 2 s of the Stop. The calls above were
  // made before it listened, so it reads them from the store, which may be appending them just then (T4-39: once the
  // turn showed with no calls; the order is forced in `src/main/activity/store.test.ts`).
  await activityButton.click();
  await soon(activity).toBeVisible();
  await activityButton.click();
  await soon(activity).toBeHidden();
  await type('s1', 'done');
  const stopped = Date.now();
  await activityButton.click();
  const turn = activity.locator('.activity-turn').filter({ hasText: 'fix the tests' });
  await soon(turn).toBeVisible({ timeout: 2_000 });
  expect(Date.now() - stopped).toBeLessThan(2_500);
  await soon(turn).toHaveAttribute('data-ending', 'done');
  await soon(turn.locator('.activity-reply')).toHaveText('Done: the fake task is finished.');
  await soon(turn.locator('.activity-files')).toHaveText('a.ts');
  await soon(turn.locator('.activity-tag')).toHaveText(['Edit ×1']);
  // Its calls under it in the order it made them, each with its outcome.
  await soon(turn.locator('.activity-calls .activity-tool')).toHaveText(['sessions', 'repos']);
  await soon(turn.locator('.activity-calls .activity-outcome')).toHaveText(['→ ok', '→ ok']);
  // Opened, a call shows its arguments and the server's answer.
  await turn.locator('.activity-call[data-call="sessions"]').click();
  await soon(turn.locator('.activity-detail pre').first()).toHaveText('{}');
  await soon(turn.locator('.activity-detail')).toContainText('Result');
  await activityButton.click();

  // A call with no turn, and one the server answers with an error.
  await type('s1', 'api repos');
  await soon(terminal('s1')).toContainText('api: repo act-repo');
  await type('s1', 'api plan {"repo":"nowhere"}');
  await soon(terminal('s1')).toContainText("api error: Canopy doesn't know a repo named nowhere");
  // T7-60: a repo with no plan source is an answer, not an error, as Activity draws it below.
  await type('s1', 'api plan {"repo":"act-repo"}');
  await soon(terminal('s1')).toContainText('act-repo has no plan source on');

  // Window actions: s1 marked the repo's lead from its card.
  await pickFromNextMenu(app, "Make this the repo's lead — its batch's events come here");
  await session('s1').click({ button: 'right' });
  await soon(session('s1').locator('.coordinator-mark')).toBeVisible({ timeout: 20_000 });
  // An ask declined, then one confirmed, which starts s2; s2 ends.
  const ask = JSON.stringify({ where: 'folder', prompt: 'where am I now' });
  await type('s1', `api start_session ${ask}`);
  await soon(asks).toContainText('Start a session');
  await clickSoon(asks.getByRole('button', { name: 'Decline' }));
  await soon(asks).toHaveCount(0);
  await type('s1', `api start_session ${ask}`);
  await soon(asks).toContainText('Start a session');
  await clickSoon(asks.getByRole('button', { name: 'Confirm' }));
  await soon(terminal('s2')).toContainText('fake agent ready', { timeout: 20_000 });
  await type('s2', '/exit');
  await soon(session('s2')).toHaveAttribute('data-light', 'exited');

  // The day's file: every call the server answered is one row, the turn's prompt kept to 200 characters, and one line
  // per window action.
  await poll(() => rowsIn(today).filter((r) => r['kind'] === 'window').length, 5_000).toBe(6);
  const rows = rowsIn(today);
  const calls = rows.filter((r) => r['kind'] === 'call');
  expect(calls.map((c) => [c['tool'], c['outcome']])).toEqual([
    ['sessions', 'ok'],
    ['repos', 'ok'],
    ['repos', 'ok'],
    ['plan', 'error'],
    ['plan', 'ok'],
    ['start_session', 'ok'],
    ['start_session', 'ok'],
  ]);
  const turns = rows.filter((r) => r['kind'] === 'turn');
  const prompt = String(turns[0]?.['prompt']);
  expect(prompt).toHaveLength(200);
  expect(prompt.endsWith('…')).toBe(true);
  expect(turns[0]?.['calls']).toEqual([
    { name: 'sessions', count: 1 },
    { name: 'repos', count: 1 },
  ]);
  const windowTexts = rows
    .filter((r) => r['kind'] === 'window')
    .map((r) => [r['action'], r['text']]);
  expect(windowTexts).toEqual([
    ['started', 'Session started'],
    ['lead', "Session 1 marked this repo's lead"],
    ['decline', 'Decline: Start a session in act-repo’s own folder, asked by Session 1'],
    ['confirm', 'Confirm: Start a session in act-repo’s own folder, asked by Session 1'],
    ['started', 'Session started from a confirmed ask'],
    ['ended', 'Session ended: its process ended'],
  ]);

  // The view: the window's lines in amber, and every call once, under the turn it fell in or on its own: Canopy's
  // notices (the decline's outcome, the lead's mark) wake s1 as message turns, which the fake runs beside the typed
  // `api` lines. Then the kinds filter, and yesterday read on asking.
  await activityButton.click();
  await soon(activity.locator('.activity-window')).toHaveCount(6);
  await soon(activity.locator('.activity-call')).toHaveCount(7);
  // T7-60, newest first: the repo with no plan source is answered, not red; the bad argument's call stays an error.
  const plans = activity.locator('.activity-call[data-call="plan"] .activity-outcome');
  await soon(plans).toHaveText(['→ ok', '→ error']);
  await soon(plans.first()).not.toHaveClass(/\berror\b/);
  // T5-111: a notice's turn names its sender as Canopy does, from the row's `from` and `sender`; the user's names none.
  const byApp = activity
    .locator('.activity-turn-head')
    .filter({ has: page.locator('.activity-by', { hasText: 'from the Canopy app' }) })
    .first();
  await soon(byApp).toBeVisible();
  await soon(byApp.locator('.activity-by')).toHaveAttribute('data-from', 'message');
  await soon(byApp.locator('.activity-prompt')).not.toContainText('Message from @');
  await soon(turn.locator('.activity-by')).toHaveCount(0);
  await activity.getByRole('button', { name: 'Calls' }).click();
  await soon(activity.locator('.activity-call')).toHaveCount(0);
  await activity.getByRole('button', { name: 'Calls' }).click();
  await soon(activity.getByText('a turn from yesterday')).toHaveCount(0);
  await activity.getByRole('button', { name: `Earlier: ${yesterday}` }).click();
  await soon(activity.getByText('a turn from yesterday')).toBeVisible();
  await soon(activity.getByText('a turn from long ago')).toHaveCount(0);
  await activityButton.click();

  // From a session's card, filtered to it: s2 made no turn and no call, only its start and end.
  await pickFromNextMenu(app, 'Activity — its turns and calls');
  await session('s2').click({ button: 'right' });
  await soon(activity).toBeVisible();
  await soon(activity.locator('.activity-turn')).toHaveCount(0);
  await soon(activity.locator('.activity-window')).toHaveText([
    /Session ended: its process ended/,
    /Session started from a confirmed ask/,
  ]);

  expect(problems).toEqual([]);
});

test('activity: each Fly card action is a line, by key or click, with what main did (T7-20)', async () => {
  const repo = join(work, 'fly-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-fly');
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'fly-repo',
          worktrees: 'never',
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
  const today = join(data, 'activity', `${dayOf(Date.now())}.jsonl`);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-fly'),
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const type = (key: string, line: string) => typeLine(page, key, line);
  const flyButton = page.locator('.sidebar .fly-button');
  const fly = page.getByRole('region', { name: 'Fly' });
  const detail = fly.getByRole('region', { name: 'Selected' });
  const closeFly = () => fly.getByRole('button', { name: 'Close Fly' }).click();
  const flyRows = () =>
    rowsIn(today).filter((r) => r['kind'] === 'window' && r['action'] === 'fly');
  try {
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await soon(pane('s1').locator('.xterm-rows')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await soon(pane('s2').locator('.xterm-rows')).toContainText('fake agent ready');

    // A permission opened by a click: the window shows the session, and main does nothing more; the terminal answers.
    await type('s1', 'work');
    await type('s1', 'flyask');
    await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
    await flyButton.click();
    // T7-35: the light can turn before Fly's card comes, and Fly opened before it shows the overview until a pick;
    // the inbox picked holds for this test's later opens.
    await fly.getByRole('button', { name: 'Inbox' }).click();
    await soon(detail.locator('[data-fly-request]')).toBeVisible();
    await detail.getByRole('button', { name: 'Open', exact: true }).click();
    await soon(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await type('s1', 'allow');
    await soon(session('s1')).toHaveAttribute('data-light', 'working');

    // Another allowed by its key: the hook answered. Second, as the fake ends an answered tool 0.2 s after.
    await type('s1', 'flyask');
    await soon(session('s1')).toHaveAttribute('data-light', 'needs_you');
    await flyButton.click();
    // Keys only once the card shows: a letter typed before it would be another choice's key.
    await soon(detail.locator('[data-fly-request]')).toBeVisible();
    await page.keyboard.press('a');
    await soon(session('s1')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
    await closeFly();

    // A turn that ended unseen, put off by its key: the card in *Later*.
    await type('s1', 'later');
    await session('s2').click();
    await soon(session('s1')).toHaveAttribute('data-light', 'finished');
    await flyButton.click();
    await soon(detail.locator('.fly-pill')).toHaveText('Turn ended');
    await page.keyboard.press('l');
    await soon(fly.getByTestId('fly-waiting')).toContainText('1 later');
    await closeFly();

    // One line each in the day's file, in order, about Session 1.
    await poll(() => flyRows().length, 5_000).toBe(3);
    expect(flyRows().map((r) => [r['sessionName'], r['text']])).toEqual([
      ['Session 1', 'Open (by click) on a needs you card: the window showed the session'],
      ['Session 1', 'Allow (by key) on a needs you card: the hook answered'],
      ['Session 1', 'Not yet (by key) on a turn ended card: the card put in Later'],
    ]);

    // The view names them *Fly*, newest first.
    await page.getByRole('button', { name: 'Activity', exact: true }).click();
    const activity = page.getByRole('region', { name: 'Activity' });
    await soon(activity.locator('.activity-window[data-action="fly"]')).toHaveText([
      /Fly · Not yet \(by key\) on a turn ended card: the card put in Later \(Session 1\)/,
      /Fly · Allow \(by key\)/,
      /Fly · Open \(by click\)/,
    ]);
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

test("activity: the user's Deliver and Decline on a held message are Window lines; a message's turn names its sender from the log (T7-44, T5-130)", async () => {
  test.setTimeout(60_000);
  const repo = join(work, 'held-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-held');
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'held-repo',
          worktrees: 'never',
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
  const today = join(data, 'activity', `${dayOf(Date.now())}.jsonl`);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-held'),
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = (key: string, line: string) => typeLine(page, key, line);
  const send = (from: string, to: string, text: string) =>
    type(from, `api message ${JSON.stringify({ to, text })}`);
  const held = page.getByRole('region', { name: 'A message waits for you' });
  const answers = () =>
    rowsIn(today).filter(
      (r) => r['kind'] === 'window' && (r['action'] === 'confirm' || r['action'] === 'decline'),
    );
  try {
    for (const key of ['s1', 's2', 's3']) {
      await page.getByRole('button', { name: 'New session in held-repo' }).click();
      await session(key).click();
      await soon(terminal(key)).toContainText('fake agent ready');
    }
    // A sender named apart from its handle: the message's wrapper carries *loop-sender*, Canopy's log *loop sender*.
    await type('s2', 'api rename_session {"name":"loop sender"}');
    await soon(session('s2').locator('.session-label')).toHaveText('loop sender');

    // Three wakes with no turn from the user, then the loop guard holds the fourth: declined, nothing posted.
    await send('s2', 'Session 1', 'one');
    await soon(terminal('s2')).toContainText('api: message to=Session 1 status=delivered');
    await send('s1', 'loop sender', 'two');
    await soon(terminal('s1')).toContainText('api: message to=loop sender status=delivered');
    await send('s2', 'Session 1', 'three');
    // Its second *delivered*: a fourth sent before the third's delivery would be the second wake's, and go.
    await soon(terminal('s2')).toHaveText(
      /to=Session 1 status=delivered[\s\S]*to=Session 1 status=delivered/,
    );
    await send('s2', 'Session 1', 'four, then\na second line');
    await soon(terminal('s2')).toContainText('status=held');
    await session('s1').click();
    await soon(held).toContainText('four, then');
    await held.getByRole('button', { name: 'Decline' }).click();
    await soon(held).toHaveCount(0);

    // A *Decline* starts no count again: the fifth is held too, and delivered.
    await send('s2', 'Session 1', 'five');
    await session('s1').click();
    await soon(held).toContainText('five');
    await held.getByRole('button', { name: 'Deliver' }).click();
    await soon(terminal('s1')).toContainText('› Message from @loop-sender: five');

    // T5-130: another session named to the same handle after it, so the rows' newest name for *loop-sender* is
    // *loop:sender*; only the message log knows who sent the fifth.
    await type('s3', 'api rename_session {"name":"loop:sender"}');
    await soon(session('s3').locator('.session-label')).toHaveText('loop:sender');

    // T7-44: one Window line each in the day's file, about the sender, naming the pair, why, and the message.
    const why =
      'held by the loop guard: loop sender and Session 1 woke each other 3 times without you';
    await poll(() => answers().length, 5_000).toBe(2);
    expect(answers().map((r) => [r['action'], r['sessionName'], r['text']])).toEqual([
      [
        'decline',
        'loop sender',
        `Decline: loop sender's message to Session 1 (${why}): "four, then"`,
      ],
      ['confirm', 'loop sender', `Deliver: loop sender's message to Session 1 (${why}): "five"`],
    ]);

    // The view shows them, newest first; and the fifth's turn in Session 1 names its sender as the log does (T5-130).
    await page.getByRole('button', { name: 'Activity', exact: true }).click();
    const activity = page.getByRole('region', { name: 'Activity' });
    await soon(
      activity.locator('.activity-window').filter({ hasText: /Window · (Deliver|Decline):/ }),
    ).toHaveText([/Window · Deliver: .*"five"/, /Window · Decline: .*"four, then"/]);
    const fifth = activity.locator('.activity-turn').filter({ hasText: 'five' });
    await soon(fifth.locator('.activity-by')).toHaveText('from loop sender');
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

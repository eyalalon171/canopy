/**
 * Sprint 5.12: ownership warnings; sprint 5.18 (P7, P12): a lead's batch merges as a train. A session in the repo's
 * own folder, on `main`, starts two sprints with one `start_sessions` and becomes the repo's lead; their sprint files
 * list `src/a.ts` and `src/b.ts` (and `src/shared/`) in their `touches`, in a repo with a plan and a bare `origin` on
 * disk. The first worker's `Edit` of `src/b.ts` gets a notice from Canopy naming the second's branch, at once and
 * once, and the lead gets no copy. Each worker reports a check on its pushed head; once both are ready Canopy builds
 * the train and tells the lead alone; the chips show each branch's place and the train's state, and a title row's
 * menu its commit and order. The lead's gate on the train's commit passes, the branches merge on `origin` in order,
 * and the lead hears each merge, then *merged as tested*. The workers hear none of it, and every notice is one line
 * of at most 200 characters. The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication } from '@playwright/test';

import { launchCanopy, SHORT_READS, soon, windowFrom } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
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
  }).trim();
}

/** A commit of one new file in `cwd`; answers its sha. */
function commit(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), `${file}\n`);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', file);
  return git(cwd, 'rev-parse', 'HEAD');
}

/** The labels of the next right-click menu, which closes with nothing chosen. */
async function nextMenuLabels(app: ElectronApplication): Promise<() => Promise<string[]>> {
  await app.evaluate(({ Menu }) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      (globalThis as { menuLabels?: string[] }).menuLabels = this.items.map((i) => i.label);
      options?.callback?.();
    };
  });
  return () => app.evaluate(() => (globalThis as { menuLabels?: string[] }).menuLabels ?? []);
}

const ROADMAP = `# Plan

## Phase overview

| # | Phase | Status |
|---|---|---|
| 1 | App | 🟡 |

## Execution queue

| Sprint | Status | Notes |
|---|---|---|
| [1.1 a](sprints/sprint-1.1-a.md) | 🟡 | The a side |
| [1.2 b](sprints/sprint-1.2-b.md) | 🟡 | The b side |

## Phases

### 1 — App

| Id | Task | Status | Next step |
|---|---|---|---|
| T1-1 | Something small | ⚪ | Later |
`;

/** A sprint file whose front matter lists what it touches. */
const sprintFile = (id: string, slug: string, touches: readonly string[]) =>
  [
    '---',
    `sprint: "${id}"`,
    'status: in-progress',
    `branch: sprint-${id}-${slug}`,
    'touches:',
    ...touches.map((t) => `  - ${t}`),
    '---',
    '',
    `# Sprint ${id}`,
    '',
    '## Plan',
    '',
    '- [ ] P1 something',
    '',
  ].join('\n');

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-coord-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('a lead’s batch: one start, warnings to the editor alone, a train built once both are ready, gated once, merged as tested', async () => {
  test.setTimeout(180_000);
  const repo = join(work, 'app');
  const origin = join(work, 'origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, 'docs/sprints'), { recursive: true });
  writeFileSync(join(repo, 'docs/roadmap.md'), ROADMAP);
  writeFileSync(join(repo, 'docs/sprints/sprint-1.1-a.md'), sprintFile('1.1', 'a', ['src/a.ts']));
  writeFileSync(
    join(repo, 'docs/sprints/sprint-1.2-b.md'),
    sprintFile('1.2', 'b', ['src/b.ts', 'src/shared/']),
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');

  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'app',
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
    claudeConfigDir: join(work, 'claude-config'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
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
  /** How many of Canopy's notices a session's terminal shows that start with `text`. */
  const notices = async (key: string, text: string) =>
    (await terminal(key).innerText()).split(`Message from @the-Canopy-app: ${text}`).length - 1;
  const row = (folder: string) => page.locator(`.worktree[data-worktree="${folder}"]`);
  const chip = (folder: string) => row(folder).locator('.worktree-row .batch-chip');
  const asks = page.getByRole('region', { name: 'A session asks you' });

  // The lead, in the repo's own folder, starts both sprints in one ask.
  await page.getByRole('button', { name: 'New session in app' }).click();
  await soon(terminal('s1')).toContainText('fake agent ready');
  // More than one word: a bare word is refused, as `claude` could run it as a command (sprint 5.21, P6a).
  const entries = ['1.1', '1.2'].map((item) => ({
    item,
    where: 'new_worktree',
    prompt: 'where am I',
  }));
  await type('s1', `api start_sessions ${JSON.stringify({ sessions: entries })}`);
  await soon(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await soon(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
  await soon(terminal('s3')).toContainText('cwd:', { timeout: 20_000 });
  const folderOf = (branch: string): string => {
    const lines = git(repo, 'worktree', 'list', '--porcelain').split('\n');
    const at = lines.indexOf(`branch refs/heads/${branch}`);
    return (lines[at - 2] ?? '').replace(/^worktree /, '');
  };
  const wtA = folderOf('sprint-1.1-a');
  const wtB = folderOf('sprint-1.2-b');
  expect(wtA).not.toBe('');
  expect(wtB).not.toBe('');

  // The asker is the repo's lead: its card says so, on a line of its own.
  await soon(session('s1').locator('.coordinator-mark')).toHaveText("Lead of this repo's batch", {
    timeout: 20_000,
  });
  const labelBox = await session('s1').locator('.session-label').boundingBox();
  const markBox = await session('s1').locator('.coordinator-mark').boundingBox();
  expect(labelBox !== null && markBox !== null && markBox.y >= labelBox.y + labelBox.height).toBe(
    true,
  );
  await soon(session('s2').locator('.coordinator-mark')).toHaveCount(0);
  await expect(async () => {
    await type('s1', 'api batch');
    await soon(terminal('s1')).toContainText(
      'api: batch sprint-1.1-a=working sprint-1.2-b=working',
      { timeout: 1000 },
    );
  }).toPass({ timeout: 20_000 });
  // The warning reads the plan as last read (its touches): the plan tool reads it and keeps it.
  await type('s1', 'api plan {"repo":"app"}');
  await soon(terminal('s1')).toContainText('api: plan repo=app sprints=2');

  // Sprint 5.12 (P2): 1.1's session edits a file 1.2's touches lists. Told at once, and only once; the lead gets no
  // copy (sprint 5.18, P7).
  const editedAt = Date.now();
  await type('s2', 'edit src/b.ts');
  await soon(terminal('s2')).toContainText(
    "Message from @the-Canopy-app: `src/b.ts` is in 1.2's `touches` (branch `sprint-1.2-b`",
    { timeout: 5000 },
  );
  // The brief's criterion: within the session's next tool call. The fake's measured edit takes 10 ms; a real tool
  // call takes longer, so 3 s is the bound here.
  expect(Date.now() - editedAt).toBeLessThan(3000);
  await type('s2', 'edit src/b.ts');
  // Its own file, and a file nobody lists, are no one else's.
  await type('s2', 'edit src/a.ts');
  await type('s2', 'edit src/c.ts');
  const editedLastAt = Date.now();
  // The other way round, inside a folder 1.2 lists, from the lead on main.
  await type('s1', 'edit src/shared/x.ts');
  await soon(terminal('s1')).toContainText(
    "Message from @the-Canopy-app: `src/shared/x.ts` is in 1.2's `touches`",
  );
  // A line after the edits, then a second for their hooks to land: still the one notice, and none to the lead.
  await type('s2', 'where');
  // A window that must pass (sprint 4.4, P8), from the last edit: the edits' hooks land, and no second notice comes.
  await windowFrom(page, editedLastAt, 1000);
  expect(await notices('s2', '`src/')).toBe(1);
  await session('s1').click();
  expect(await notices('s1', '`src/b.ts`')).toBe(0);

  // Each worker reports its close: a check on its pushed head. The train waits for both.
  const a = commit(wtA, 'a.ts');
  git(wtA, 'push', '-q', '-u', 'origin', 'sprint-1.1-a');
  await type('s2', `api gate ${JSON.stringify({ kind: 'check', result: 'passed', commit: a })}`);
  await soon(terminal('s2')).toContainText('api: gate branch=sprint-1.1-a state=ready');
  await soon(chip(wtA)).toHaveText('1 · ready', { timeout: 20_000 });
  const b = commit(wtB, 'b.ts');
  git(wtB, 'push', '-q', '-u', 'origin', 'sprint-1.2-b');
  await type('s3', `api gate ${JSON.stringify({ kind: 'check', result: 'passed', commit: b })}`);
  await soon(terminal('s3')).toContainText('api: gate branch=sprint-1.2-b state=ready');

  // Both ready: the train is built, from git objects, and the lead alone hears it.
  await session('s1').click();
  await soon(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: All 2 ready; train built: `',
    {
      timeout: 30_000,
    },
  );
  const train = git(repo, 'rev-parse', 'refs/canopy/train/main');
  expect(git(repo, 'branch', '--show-current')).toBe('main');
  await soon(chip(wtA)).toHaveText('1 · built');
  await soon(chip(wtB)).toHaveText('2 · built');
  // P12: a title row's menu gives the train's commit and order, and Hold; its order is the train's, so no Put ahead.
  const labels = await nextMenuLabels(app);
  await row(wtB).locator('.worktree-row').click({ button: 'right' });
  await expect.poll(labels).toContain(`Train ${train.slice(0, 12)}: sprint-1.1-a → sprint-1.2-b`);
  expect(await labels()).toContain('Hold — out of the train until released');
  expect((await labels()).some((l) => l.startsWith('Put ahead'))).toBe(false);
  await type('s1', 'api train');
  await soon(terminal('s1')).toContainText(
    `api: train state=built commit=${train.slice(0, 7)} cars=sprint-1.1-a,sprint-1.2-b`,
  );

  // The lead gates the train once, on its commit: both branches are clear, in the train's order.
  await type('s1', `api gate ${JSON.stringify({ result: 'passed', commit: train })}`);
  await soon(terminal('s1')).toContainText('api: gate branch= state=passed');
  await soon(terminal('s1')).toContainText(
    `Message from @the-Canopy-app: Train passed on \`${train.slice(0, 7)}\`: ask the user once to merge`,
  );
  await soon(chip(wtA)).toHaveText('1 · clear');
  await soon(chip(wtB)).toHaveText('2 · clear');

  // The user's one yes: both merge on origin in the train's order, with a fetch after each.
  const gh = join(work, 'gh');
  git(work, 'clone', '-q', origin, gh);
  git(gh, 'merge', '-q', '--no-ff', 'origin/sprint-1.1-a', '-m', 'Merge 1.1');
  git(gh, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  // T5-57: the train is merging, and the lead hears nothing of it until its last branch merged.
  await soon(chip(wtB)).toHaveText('2 · merging', { timeout: 30_000 });
  expect(await notices('s1', '1.1 merged')).toBe(0);
  git(gh, 'fetch', '-q', 'origin');
  git(gh, 'merge', '-q', '--no-ff', 'origin/sprint-1.2-b', '-m', 'Merge 1.2');
  git(gh, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  await soon(terminal('s1')).toContainText(
    "Message from @the-Canopy-app: Train merged as tested: `origin/main`'s tree is the train's",
    { timeout: 30_000 },
  );
  // One notice for the whole train's merge, not one per merge (T5-57).
  expect(await notices('s1', 'Train merged')).toBe(1);
  expect(await notices('s1', '1.2 merged')).toBe(0);
  await soon(chip(wtA)).toHaveText('merged', { timeout: 20_000 });

  // The workers heard none of the train's events: each acts on nothing there.
  for (const key of ['s2', 's3']) {
    await session(key).click();
    expect(await notices(key, 'Train')).toBe(0);
    expect(await notices(key, 'All 2')).toBe(0);
    expect(await notices(key, '1.1 merged')).toBe(0);
  }
  // Every notice of the batch is one line of at most 200 characters, with no session id (P7).
  const log = JSON.parse(readFileSync(join(data, 'messages.json'), 'utf8')) as {
    messages: { from: { sessionId: string }; text: string }[];
  };
  const fromCanopy = log.messages
    .filter((m) => m.from.sessionId === 'canopy')
    .map((m) => m.text)
    .filter((t) => !t.startsWith('The user '));
  expect(fromCanopy.length).toBeGreaterThan(4);
  for (const text of fromCanopy) {
    expect(text.length, text).toBeLessThanOrEqual(200);
    expect(text, text).not.toContain('\n');
    expect(text, text).not.toMatch(/session [0-9a-f]{8}/);
  }

  expect(problems).toEqual([]);
  await app.close();
});

/**
 * Sprint 5.12: ownership warnings and a coordinator for Canopy's notices. Two sessions in worktrees on sprint branches
 * whose sprint files list `src/a.ts` and `src/b.ts` in their `touches`, and a third in the repo's own folder on `main`,
 * in a repo with a plan and a bare `origin` on disk. The first session's `Edit` of `src/b.ts` gets a notice from
 * Canopy naming the second's branch, at once and once. A coordinator picked from a card's right-click menu gets the
 * next *merged* notice in place of the session it concerns; after the coordinator ends, the next notice (*`main`
 * moved*, for a direct commit) goes to that session again. The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication } from '@playwright/test';

import { launchCanopy } from './app';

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

/** A right-click menu's item, picked as the user would (as `e2e/batch.spec.ts` does). */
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

test('batch coordination: an edit in another branch’s touches is warned once, and a coordinator gets the notices until it ends', async () => {
  test.setTimeout(150_000);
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
  const wtA = join(work, 'app-a');
  const wtB = join(work, 'app-b');
  git(repo, 'worktree', 'add', '-q', '-b', 'sprint-1.1-a', wtA, 'main');
  git(repo, 'worktree', 'add', '-q', '-b', 'sprint-1.2-b', wtB, 'main');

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
          worktrees: 'never',
          found: 'show',
          added: [wtA, wtB],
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
    (await terminal(key).innerText()).split(`Message from @Canopy: ${text}`).length - 1;

  // A session in each worktree, and one in the repo's own folder, on main.
  await page.getByRole('button', { name: 'Start a session in sprint-1.1-a' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');
  await page.getByRole('button', { name: 'Start a session in sprint-1.2-b' }).click();
  await expect(terminal('s2')).toContainText('fake agent ready');
  await page.getByRole('button', { name: 'New session in app' }).click();
  await expect(terminal('s3')).toContainText('fake agent ready');
  // Both branches in the batch (checked every 10 s, focused or not).
  await expect(async () => {
    await type('s1', 'api batch');
    await expect(terminal('s1')).toContainText(
      'api: batch sprint-1.1-a=working sprint-1.2-b=working',
      { timeout: 1000 },
    );
  }).toPass({ timeout: 20_000 });
  // The warning reads the plan as last read (its touches), and the batch can form before the first read under load:
  // the full run once edited first. The plan tool reads it and keeps it.
  await type('s1', 'api plan {"repo":"app"}');
  await expect(terminal('s1')).toContainText('api: plan repo=app sprints=2');

  // P2: s1 edits a file 1.2's touches lists. Told at once, naming 1.2's branch and session; and only once.
  const editedAt = Date.now();
  await type('s1', 'edit src/b.ts');
  await expect(terminal('s1')).toContainText(
    "Message from @Canopy: `src/b.ts` is in 1.2's `touches` (branch `sprint-1.2-b`",
    { timeout: 5000 },
  );
  // The brief's criterion: within the session's next tool call. The fake's measured edit takes 10 ms; a real tool
  // call takes longer, so 3 s is the bound here.
  expect(Date.now() - editedAt).toBeLessThan(3000);
  await type('s1', 'edit src/b.ts');
  // Its own file, and a file nobody lists, are no one else's.
  await type('s1', 'edit src/a.ts');
  await type('s1', 'edit src/c.ts');
  // The other way round, inside a folder 1.2 lists, from the session on main.
  await type('s3', 'edit src/shared/x.ts');
  await expect(terminal('s3')).toContainText(
    "Message from @Canopy: `src/shared/x.ts` is in 1.2's `touches`",
  );
  // A line after the edits, then a second for their hooks to land: still the one notice.
  await type('s1', 'where');
  await expect(terminal('s1')).toContainText('cwd:');
  await page.waitForTimeout(1000);
  expect(await notices('s1', '`src/')).toBe(1);
  await expect(session('s2').locator('.messages-new')).toHaveCount(0);

  // P3: s3 is made the coordinator from its card's right-click menu; its card shows the mark, Settings shows it.
  await pickFromNextMenu(app, "Canopy's notices go here");
  await session('s3').click({ button: 'right' });
  await expect(session('s3').locator('.coordinator-mark')).toHaveText("Canopy's notices come here");
  // On a line of its own: the label keeps its room (beside it, the mark cut the name short).
  await expect(session('s3').locator('.session-label')).toHaveText('Session 3');
  const labelBox = await session('s3').locator('.session-label').boundingBox();
  const markBox = await session('s3').locator('.coordinator-mark').boundingBox();
  expect(labelBox !== null && markBox !== null && markBox.y >= labelBox.y + labelBox.height).toBe(
    true,
  );
  await expect(session('s1').locator('.coordinator-mark')).toHaveCount(0);

  // 1.1's gate passes: its *clear* goes to the coordinator, naming 1.1's session, and not to s1.
  const a = commit(wtA, 'a.ts');
  git(wtA, 'push', '-q', '-u', 'origin', 'sprint-1.1-a');
  commit(wtB, 'b.ts');
  await type('s1', `api gate ${JSON.stringify({ result: 'passed', commit: a })}`);
  await expect(terminal('s1')).toContainText('api: gate branch=sprint-1.1-a state=clear');
  await session('s3').click();
  await expect(terminal('s3')).toContainText(
    'Message from @Canopy: For 1.1 (`sprint-1.1-a`) (session',
  );
  await session('s1').click();
  expect(await notices('s1', 'Clear to merge')).toBe(0);

  // 1.1 merges on origin and the repo fetches: 1.2's *merged* notice goes to the coordinator, naming 1.2's session.
  const gh = join(work, 'gh');
  git(work, 'clone', '-q', origin, gh);
  git(gh, 'merge', '-q', '--no-ff', 'origin/sprint-1.1-a', '-m', 'Merge 1.1');
  git(gh, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  await session('s3').click();
  await expect(terminal('s3')).toContainText(
    'Message from @Canopy: For 1.2 (`sprint-1.2-b`) (session',
    { timeout: 30_000 },
  );
  await session('s2').click();
  expect(await notices('s2', '1.1 (`sprint-1.1-a`) merged')).toBe(0);
  expect(await notices('s2', 'For ')).toBe(0);

  // The coordinator ends: the notices go to each session concerned again. A direct commit on main tells 1.2.
  await type('s3', '/exit');
  await expect(session('s3').locator('.coordinator-mark')).toHaveCount(0, { timeout: 20_000 });
  const moved = commit(gh, 'roadmap-edit.md');
  git(gh, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  await session('s2').click();
  await expect(terminal('s2')).toContainText(
    `Message from @Canopy: \`main\` moved to \`${moved.slice(0, 7)}\``,
    { timeout: 30_000 },
  );

  expect(problems).toEqual([]);
  await app.close();
});

/**
 * A batch's merge order (sprint 5.7, ADR 0023): two sessions in worktrees on task branches, in a repo with a bare
 * `origin` on disk. A session reports its gate with the session API's `gate` tool; Canopy puts its branch first and
 * tells it *clear*; the other waits its turn. The title row's chip shows each branch's place and state, and its menu
 * holds and releases one. When the first merges on `origin` and the repo fetches, the other is told *merged* within
 * 60 s, and its card shows that it needs `main`. The built app, its own app data and the fake `claude`.
 *
 * Sprint 5.22: a lead that stays on `main` in the repo's own folder names the `plan-*` branch it cut in a worktree of
 * its own (`train` `own`); that worktree, found and added at once, gets no session; the branch rides last in the train,
 * the lead reporting its check with `branch`, and the tree check covers it. A *running* gate is withdrawn.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync, // 5.24
  mkdirSync,
  mkdtempSync,
  readFileSync, // 5.24
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication } from '@playwright/test';

import { launchCanopy, PAST_TWO_READS_MS, ROOT, SHORT_READS, soon, windowFrom } from './app';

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

/**
 * A right-click menu's item, picked as the user would: native menus can't be clicked from Playwright, so the next menu
 * that opens clicks `label` itself (as `e2e/canopy.spec.ts` does).
 */
async function pickFromNextMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      // T5-112: the menu's labels, for a test that checks what else it offered (`lastMenu`).
      (globalThis as { canopyLastMenu?: string[] }).canopyLastMenu = this.items.map((i) => i.label);
      const item = this.items.find((i) => i.label === wanted);
      if (item === undefined) throw new Error(`no menu item ${wanted}`);
      (item.click as () => void)();
      options?.callback?.();
    };
  }, label);
}

/** The labels of the last menu `pickFromNextMenu` picked from (T5-112). */
async function lastMenu(app: ElectronApplication): Promise<string[] | undefined> {
  return app.evaluate(() => (globalThis as { canopyLastMenu?: string[] }).canopyLastMenu);
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-batch-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('batch: a gate makes a branch clear, a hold stops it, and a merge tells the other within 60 s', async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'app');
  const origin = join(work, 'origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  commit(repo, 'README.md');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  // `origin/HEAD`, as a clone sets it: the default branch Canopy reads.
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const wtA = join(work, 'app-a');
  const wtB = join(work, 'app-b');
  git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-1-a', wtA, 'main');
  git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-2-b', wtB, 'main');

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
          added: [wtA, wtB],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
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
  const row = (folder: string) => page.locator(`.worktree[data-worktree="${folder}"]`);
  const chip = (folder: string) => row(folder).locator('.worktree-row .batch-chip');
  const gate = (key: string, sha: string) =>
    type(key, `api gate ${JSON.stringify({ result: 'passed', commit: sha })}`);
  /** How many of Canopy's *clear* notices a session's terminal shows. */
  const clears = async (key: string) =>
    ((await terminal(key).innerText()).match(/Message from @the-Canopy-app: Clear to merge/g) ?? [])
      .length;

  // A session in each worktree.
  await page.getByRole('button', { name: 'Start a session in task-t1-1-a' }).click();
  await soon(terminal('s1')).toContainText('fake agent ready');
  await page.getByRole('button', { name: 'Start a session in task-t1-2-b' }).click();
  await soon(terminal('s2')).toContainText('fake agent ready');
  // A reply gives B's card its context bar, its % and its age.
  await type('s2', 'work');
  await type('s2', 'done');
  await soon(session('s2').locator('.usage-percent')).toHaveText('10%');
  await soon(session('s2').locator('.session-age')).toBeVisible();

  // Work on both branches; neither has a chip while it's being worked on.
  const a = commit(wtA, 'a.ts');
  git(wtA, 'push', '-q', 'origin', 'task-t1-1-a');
  const b = commit(wtB, 'b.ts');
  await soon(chip(wtA)).toHaveCount(0);

  // A's gate: clear, first in the order, and told so once, as a message from Canopy.
  await gate('s1', a);
  await soon(terminal('s1')).toContainText('api: gate branch=task-t1-1-a state=clear');
  await soon(chip(wtA)).toHaveText('1 · clear');
  await soon(terminal('s1')).toContainText('Message from @the-Canopy-app: Clear to merge');
  // B's gate: ready too, but it waits its turn behind A's; its card says so, its chip beside it.
  await gate('s2', b);
  await soon(chip(wtB)).toHaveText('2 · waits');
  await soon(session('s2').locator('.batch-mark')).toHaveText('waits on T1-1 to merge');
  // T5-17: the mark has a line of its own, so the context bar's % and age stay inside the card.
  const inCard = async (key: string, part: string) => {
    const card = await session(key).boundingBox();
    const box = await session(key).locator(part).boundingBox();
    return card !== null && box !== null && box.x + box.width <= card.x + card.width;
  };
  expect(await inCard('s2', '.usage-percent')).toBe(true);
  expect(await inCard('s2', '.session-age')).toBe(true);
  await soon(chip(wtB)).toBeVisible();
  await soon(session('s2')).toBeVisible();
  expect(await clears('s2')).toBe(0);

  // Hold A from its title row's menu: no clear; B is clear now and told.
  await pickFromNextMenu(app, 'Hold — no clear until released');
  await row(wtA).locator('.worktree-row').click({ button: 'right' });
  await soon(chip(wtA)).toHaveText('held');
  await soon(chip(wtB)).toHaveText('1 · clear');
  await soon(terminal('s2')).toContainText('Message from @the-Canopy-app: Clear to merge');
  // Release lets A through, behind B, which keeps the turn it was told it has; Put ahead makes A first again, and
  // A isn't told clear again: nothing about its branch changed, and it was told once on this head (T5-18).
  await pickFromNextMenu(app, 'Release');
  await row(wtA).locator('.worktree-row').click({ button: 'right' });
  await soon(chip(wtA)).toHaveText('2 · waits');
  await pickFromNextMenu(app, 'Put ahead — clear first once ready');
  await row(wtA).locator('.worktree-row').click({ button: 'right' });
  await soon(chip(wtA)).toHaveText('1 · clear');
  await soon(chip(wtB)).toHaveText('2 · waits');
  await session('s1').click();
  await soon(terminal('s1')).toContainText('Message from @the-Canopy-app: Clear to merge');
  expect(await clears('s1')).toBe(1);

  // A merges on origin, as GitHub's button does, and the repo fetches, as the close steps do after the merge.
  const gh = join(work, 'gh');
  git(work, 'clone', '-q', origin, gh);
  git(gh, 'merge', '-q', '--no-ff', 'origin/task-t1-1-a', '-m', 'Merge T1-1');
  git(gh, 'push', '-q', 'origin', 'main');
  git(repo, 'fetch', '-q', 'origin');
  const fetched = Date.now();
  // The brief's criterion: B is told within 60 s of the fetch, and its card shows it needs main.
  await session('s2').click();
  // Sprint 5.18 (P7): one short line, named by item.
  await soon(terminal('s2')).toContainText(
    'Message from @the-Canopy-app: T1-1 merged into `main`',
    {
      timeout: 60_000,
    },
  );
  expect(Date.now() - fetched).toBeLessThan(60_000);
  await soon(chip(wtA)).toHaveText('merged');
  await soon(chip(wtB)).toHaveText('1 · needs main');
  await soon(session('s2').locator('.batch-mark')).toHaveText('needs main');
  // Long after the put-ahead, A was still told clear only once on its head.
  await session('s1').click();
  expect(await clears('s1')).toBe(1);

  expect(problems).toEqual([]);
  await app.close();
});

// T5-93, widened (maintainer, 2026-12-13): a repo's lead reaches the window when the repo has no batch, so its card keeps
// the lead's mark and its menu offers *No lead*. Crosses main, the window and back (CLAUDE.md, 5.18).
test('a lead whose batch has no branch left keeps its mark, and its card offers No lead (T5-93)', async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'kept');
  const origin = join(work, 'kept-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  commit(repo, 'README.md');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const wtA = join(work, 'kept-a');
  git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-1-a', wtA, 'main');

  const data = join(workLink, 'data-kept');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'kept',
          worktrees: 'ask',
          found: 'show',
          added: [wtA],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-kept'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const chip = page.locator(`.worktree[data-worktree="${wtA}"] .worktree-row .batch-chip`);
  const mark = session('s1').locator('.coordinator-mark');

  // A session on main and one on a task branch: the batch shows once the task's gate puts its chip up.
  await page.getByRole('button', { name: 'New session in kept' }).click();
  const where = page.getByRole('dialog', { name: 'New session in kept' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');
  await page.getByRole('button', { name: 'Start a session in task-t1-1-a' }).click();
  await expect(terminal('s2')).toContainText('fake agent ready');
  const a = commit(wtA, 'a.ts');
  git(wtA, 'push', '-q', 'origin', 'task-t1-1-a');
  await type('s2', `api gate ${JSON.stringify({ result: 'passed', commit: a })}`);
  await expect(chip).toHaveText('1 · clear');

  // The session on main is made the lead from its card; it never joins the batch, so it stays when the batch goes.
  await pickFromNextMenu(app, "Make this the repo's lead — its batch's events come here");
  await session('s1').click({ button: 'right' });
  await expect(mark).toBeVisible({ timeout: 20_000 });

  // The task's session ends, and its worktree and branch go: the batch has no branch left.
  await type('s2', '/exit');
  git(repo, 'worktree', 'remove', wtA);
  git(repo, 'branch', '-D', 'task-t1-1-a');
  const kept = join(data, 'batch.json');
  await expect
    .poll(() => (existsSync(kept) ? readFileSync(kept, 'utf8') : 'task-t1-1-a'), {
      timeout: 30_000,
    })
    .not.toContain('task-t1-1-a');
  await expect(chip).toHaveCount(0);
  // Still the lead's card, with its mark; and its menu offers No lead, which clears it.
  await expect(mark).toBeVisible();
  await pickFromNextMenu(app, 'No lead — branches merge one at a time');
  await session('s1').click({ button: 'right' });
  await expect(mark).toHaveCount(0);
  const log = join(data, 'messages.json');
  await expect
    .poll(() => (existsSync(log) ? readFileSync(log, 'utf8') : ''), { timeout: 10_000 })
    .toContain('is no longer the lead');

  expect(problems).toEqual([]);
  await app.close();
});

test('a lead on main: its plan branch in a worktree with no session rides last in the train, merged as tested (5.22)', async () => {
  test.setTimeout(180_000);
  // The plan parser's fixture roadmap, where T1-6 is open; a bare origin; the repo adds found worktrees at once.
  const repo = join(work, 'led');
  const origin = join(work, 'led-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');

  const data = join(workLink, 'data-led');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'led',
          worktrees: 'ask',
          found: 'add',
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
    claudeConfigDir: join(work, 'claude-config-led'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const folderOf = (branch: string): string => {
    const lines = git(repo, 'worktree', 'list', '--porcelain').split('\n');
    const at = lines.indexOf(`branch refs/heads/${branch}`);
    return (lines[at - 2] ?? '').replace(/^worktree /, '');
  };

  // The lead, in the repo's own folder on main, starts T1-6 in a worktree of its own and becomes the repo's lead.
  await page.getByRole('button', { name: 'New session in led' }).click();
  await soon(terminal('s1')).toContainText('fake agent ready');
  await api('s1', 'start_sessions', {
    // More than one word: 5.21 refuses a bare word as a first command (P6a).
    sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
  });
  // The ask, seen within 100 ms: a click's own wait for its button looks every 500 ms.
  await soon(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
  await page
    .getByRole('region', { name: 'A session asks you' })
    .getByRole('button', { name: 'Confirm' })
    .click();
  await soon(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
  await soon(session('s1').locator('.coordinator-mark')).toHaveText("Lead of this repo's batch", {
    timeout: 20_000,
  });
  const worker = git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/task-t1-6-*');
  const wtWorker = folderOf(worker);
  expect(wtWorker).not.toBe('');

  // It cuts its plan branch in a worktree of its own and names it to Canopy.
  const plan = 'plan-2026-12-13';
  const wtPlan = join(work, 'led-plan');
  git(repo, 'worktree', 'add', '-q', '-b', plan, wtPlan, 'origin/main');
  await api('s1', 'train', { action: 'own', branch: plan });
  await soon(terminal('s1')).toContainText(`"plan": "${plan}"`);
  expect(git(repo, 'branch', '--show-current')).toBe('main');

  // The plan worktree is found and added at once, with a row and no session of its own (P5).
  for (const name of ['blur', 'focus']) {
    await page.evaluate((n) => {
      (globalThis as unknown as EventTarget).dispatchEvent(new Event(n));
    }, name);
  }
  await soon(page.getByRole('button', { name: `Start a session in ${plan}` })).toBeVisible({
    timeout: 15_000,
  });
  const foundAt = Date.now();

  // Both in the train's order, the plan branch last (P2).
  await expect(async () => {
    await type('s1', 'api train');
    await soon(terminal('s1')).toContainText(
      `api: train state=building commit=- cars=${worker},${plan}`,
      { timeout: 1000 },
    );
  }).toPass({ timeout: 20_000 });

  // The worker's check, then the lead's on its plan branch, with `branch`: the train is built.
  const w = commit(wtWorker, 'w.ts');
  git(wtWorker, 'push', '-q', '-u', 'origin', worker);
  await api('s2', 'gate', { kind: 'check', result: 'passed', commit: w });
  await soon(terminal('s2')).toContainText(`api: gate branch=${worker} state=ready`);
  const p = commit(wtPlan, 'rows.md');
  git(wtPlan, 'push', '-q', '-u', 'origin', plan);
  await api('s1', 'gate', { kind: 'check', result: 'passed', commit: p, branch: plan });
  await soon(terminal('s1')).toContainText(`api: gate branch=${plan} state=`);
  await soon(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: All 2 ready; train built: `',
    {
      timeout: 30_000,
    },
  );
  const train = git(repo, 'rev-parse', 'refs/canopy/train/main');
  await type('s1', 'api train');
  await soon(terminal('s1')).toContainText(
    `api: train state=built commit=${train.slice(0, 7)} cars=${worker},${plan}`,
  );

  // A running gate on the train's commit, withdrawn: back to built (P7). Then the gate that passes.
  await api('s1', 'gate', { result: 'running', commit: train });
  await soon(terminal('s1')).toContainText('api: gate branch= state=gating');
  await api('s1', 'gate', { result: 'withdrawn', commit: train });
  await soon(terminal('s1')).toContainText('api: gate branch= state=built');
  await api('s1', 'gate', { result: 'passed', commit: train });
  await soon(terminal('s1')).toContainText('api: gate branch= state=passed');
  // A window that must pass (sprint 4.4, P8), from the find, which the steps since start nothing in: two of main's
  // reads, shortened, and the plan worktree still has no session.
  await windowFrom(page, foundAt, PAST_TWO_READS_MS);
  await soon(page.locator('.session')).toHaveCount(2);

  // The merges in the train's order, the plan branch last, with a fetch after each: merged as tested (P3).
  const gh = join(work, 'led-gh');
  git(work, 'clone', '-q', origin, gh);
  for (const branch of [worker, plan]) {
    git(gh, 'fetch', '-q', 'origin');
    git(gh, 'merge', '-q', '--no-ff', `origin/${branch}`, '-m', `Merge ${branch}`);
    git(gh, 'push', '-q', 'origin', 'main');
    git(repo, 'fetch', '-q', 'origin');
  }
  await soon(terminal('s1')).toContainText(
    "Message from @the-Canopy-app: Train merged as tested: `origin/main`'s tree is the train's",
    { timeout: 30_000 },
  );

  expect(problems).toEqual([]);
  await app.close();
});

// Sprint 5.24 (P1 to P3, P6): the lead's `train` `adopt` is an ask the user confirms, with its boundary and place; on
// Confirm the branch is batched and its worker gets the handover. Crosses main, the window and back (CLAUDE.md, 5.18).
test('a lead adopts a branch started outside its batch, through an ask with its boundary and place (5.24)', async () => {
  test.setTimeout(180_000);
  const repo = join(work, 'adopt');
  const origin = join(work, 'adopt-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');

  const data = join(workLink, 'data-adopt');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'adopt',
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
    claudeConfigDir: join(work, 'claude-config-adopt'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const asks = page.getByRole('region', { name: 'A session asks you' });

  // The lead starts T1-6 by its item, which joins its batch, and is told it leads (P6).
  await page.getByRole('button', { name: 'New session in adopt' }).click();
  await expect(terminal('s1')).toContainText('fake agent ready');
  await api('s1', 'start_sessions', {
    sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
  });
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await expect(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
  await expect(terminal('s1')).toContainText(
    "Message from @the-Canopy-app: You are now this repo's lead",
    {
      timeout: 20_000,
    },
  );
  const first = git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/task-t1-6-*');

  // T1-9 on a branch named by hand: a train of one.
  const other = 'task-t1-9-other';
  await api('s1', 'start_session', { where: 'new_worktree', branch: other, prompt: 'where am I' });
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await expect(terminal('s3')).toContainText('cwd:', { timeout: 20_000 });
  await expect(async () => {
    await type('s1', 'api train');
    await expect(terminal('s1')).toContainText(`api: train state=building commit=- cars=${first}`, {
      timeout: 1000,
    });
  }).toPass({ timeout: 20_000 });

  // The adopt waits as an ask, with the branch, its boundary and its place; nothing changed yet (P1, P2).
  const boundary = 'Own src/x.ts only. Run pnpm e2e e2e/x.spec.ts under the lock.';
  await api('s1', 'train', { action: 'adopt', branch: other, boundary, after: 'T1-6' });
  await expect(terminal('s1')).toContainText(
    "api: waiting for the user's OK in Canopy: Adopt T1-9 into its batch",
  );
  await expect(asks).toContainText('Adopt T1-9 into its batch');
  await expect(asks).toContainText(`Branch ${other}, its session`);
  // Whole, in the first command's box under its own label (sprint 5.25, P4).
  await expect(asks.getByLabel('Boundary', { exact: true })).toHaveText(boundary);
  await expect(asks).toContainText('Place in the train: after T1-6');
  await expect(asks).toContainText('Its worker will commit, push its own branch');
  await expect(terminal('s3')).not.toContainText('Message from @the-Canopy-app');

  // Confirm: batched after T1-6; its worker gets the handover, the lead the outcome (P3).
  await asks.getByRole('button', { name: 'Confirm' }).click();
  await expect(terminal('s3')).toContainText('Message from @the-Canopy-app: The user confirmed: ', {
    timeout: 20_000,
  });
  await expect(terminal('s1')).toContainText(
    'Message from @the-Canopy-app: The user confirmed: T1-9 is adopted into your batch, after T1-6',
    { timeout: 20_000 },
  );
  // The fake shows a message's first line, as Claude Code does; the log keeps it whole.
  const log = join(data, 'messages.json');
  await expect
    .poll(() => (existsSync(log) ? readFileSync(log, 'utf8') : ''))
    .toContain(JSON.stringify(boundary).slice(1, -1));
  expect(readFileSync(log, 'utf8')).toContain('Commit no roadmap row or Changelog line');
  await type('s1', 'api train');
  await expect(terminal('s1')).toContainText(
    `api: train state=building commit=- cars=${first},${other}`,
  );

  expect(problems).toEqual([]);
  await app.close();
});

test('a running card offers the lead in a repo with an origin and no batch (T5-28), and its stopped card No lead (T5-112)', async () => {
  test.setTimeout(60_000);
  const repo = join(work, 'unled');
  const origin = join(work, 'unled-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  commit(repo, 'README.md');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');

  const data = join(workLink, 'data-unled');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'unled',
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
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-unled'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const terminal = page.locator('.session-terminal[data-session-key="s1"] .xterm-rows');

  // One session on main, no sprint or task branch: no batch, and still the card's menu makes it the lead.
  await page.getByRole('button', { name: 'New session in unled' }).click();
  await expect(terminal).toContainText('fake agent ready');
  await pickFromNextMenu(app, "Make this the repo's lead — its batch's events come here");
  await page.locator('.session[data-session-key="s1"]').click({ button: 'right' });
  await expect(terminal).toContainText(
    "Message from @the-Canopy-app: You are now this repo's lead",
    {
      timeout: 20_000,
    },
  );

  // T5-100: the lead picked in the window reaches the session API with no branch in its batch, in `batch` and
  // `sessions` both: Canopy's own session read an empty batch as a repo with no lead.
  await page.locator('.session-terminal[data-session-key="s1"]').click(); // the menu took the focus
  await page.keyboard.type('api batch');
  await page.keyboard.press('Enter');
  await expect(terminal).toContainText(/api: batch lead=\S+/);
  await page.keyboard.type('api sessions');
  await page.keyboard.press('Enter');
  await expect(terminal).toContainText(/api: you repo=unled branch=main .* lead/);

  // T5-112: the lead stops; its card keeps the mark, and its menu offers No lead and nothing else of the lead's,
  // which clears it, the old lead's notice queued for it (T5-108). A prompt first, which saves the session, as a real
  // lead has had: Canopy forgets a session that ends with none, and has no one to queue for.
  const card = page.locator('.session[data-session-key="s1"]');
  const mark = card.locator('.coordinator-mark');
  await page.keyboard.type('prompt lead the batch');
  await page.keyboard.press('Enter');
  await expect(card).toHaveAttribute('data-light', 'working');
  await page.keyboard.type('/exit');
  await page.keyboard.press('Enter');
  // T4-59: the card shows exited from the fake's SessionEnd, before its process's exit reaches main; the notice is
  // queued either way, as main's messages count no session whose light is exited (`runningSessions`, unit-tested).
  await expect(card).toHaveAttribute('data-light', 'exited');
  await expect(mark).toBeVisible();
  await pickFromNextMenu(app, 'No lead — branches merge one at a time');
  await card.click({ button: 'right' });
  await expect(mark).toHaveCount(0);
  expect(await lastMenu(app)).toEqual([
    'No lead — branches merge one at a time',
    'Activity — its turns and calls',
  ]);
  const log = join(data, 'messages.json');
  await expect
    .poll(() => (existsSync(log) ? readFileSync(log, 'utf8') : ''), { timeout: 10_000 })
    .toMatch(/"text": "The user picked No lead[^"]*",\s*"status": "queued"/);

  expect(problems).toEqual([]);
  await app.close();
});

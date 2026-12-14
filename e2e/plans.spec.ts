/**
 * Plans end to end (sprint 5.1): a repo that keeps this repo's own plan (the parser's fixture, copied at the sprint's
 * opening) and an open task branch that changed a row. Canopy offers the plan source when the repo is added, shows
 * the plan with the branch's row over the default branch's, follows an edit in the repo's folder within 2 s, and shows
 * nothing once the source is off. The built app, its own app data, the window hidden, dialogs stubbed (`app.ts`).
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { FAKE_AGENT, launchCanopy, ROOT, soon, windowFrom } from './app';

let work = '';
/** The same folder by the link macOS reaches it through: app data goes here, so the hook socket's path stays short. */
let workLink = '';
let repo = '';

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

const ROADMAP = () => join(repo, 'docs/roadmap.md');

/** Rewrites one task's row in the repo's roadmap. */
function editTask(id: string, edit: (row: string) => string): void {
  const text = readFileSync(ROADMAP(), 'utf8');
  const next = text.replace(new RegExp(`^\\| ${id} \\|.*$`, 'm'), (row) => edit(row));
  if (next === text) throw new Error(`no row for ${id}`);
  writeFileSync(ROADMAP(), next);
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-plans-'));
  work = realpathSync(workLink);
  repo = join(work, 'plan-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  // An open task branch, not checked out anywhere: it starts T2-16.
  git(repo, 'switch', '-q', '-c', 'task-t2-16-wrap-files');
  editTask('T2-16', (row) => row.replace('| ⚪ |', '| 🟡 |'));
  git(repo, 'commit', '-q', '-am', 'T2-16 started');
  git(repo, 'switch', '-q', 'main');
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const plansButton = (page: Page) => page.getByRole('button', { name: 'Plans', exact: true });
const plans = (page: Page) => page.getByRole('region', { name: 'Plans' });
const task = (page: Page, id: string) => plans(page).locator(`tr[data-task="${id}"]`);

test('a repo’s plan across its open branches, live edits, and the source turned off', async () => {
  const { app, page } = await launchCanopy({
    data: join(work, 'data'),
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
  });
  try {
    // Added: its roadmap has the format's headings, so Canopy offers the source, and reads nothing yet.
    await page.getByRole('button', { name: 'Add repository…' }).click();
    await expect(page.getByText("plan-repo keeps a plan in Canopy's format")).toBeVisible();
    // Sprint 5.9: every repo has a tab; this one has no plan yet, and its roadmap is offered there too.
    await plansButton(page).click();
    await expect(plans(page).getByRole('tab', { name: 'plan-repo' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(plans(page).getByRole('heading', { name: 'No plan yet' })).toBeVisible();
    await expect(plans(page).getByRole('button', { name: 'Turn on Plan source' })).toBeVisible();
    await expect(plans(page).getByRole('button', { name: 'Start a plan' })).toHaveCount(0);

    // Turned on from the repo's page in Settings.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'plan-repo' }).click();
    await settings.getByRole('button', { name: 'Turn it on' }).click();
    await expect(settings.getByLabel('Plan source')).toHaveValue('canopy');
    await expect(settings.getByLabel('Roadmap')).toHaveValue('docs/roadmap.md');

    // The plan, as main has it, with the task branch's row over it, tagged.
    await plansButton(page).click();
    await expect(plans(page).getByRole('tab', { name: 'plan-repo' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(plans(page).getByRole('alert', { name: 'Problems' })).toHaveCount(0);
    await expect(plans(page).getByRole('region', { name: 'Phases' })).toContainText('5 · Plans');
    await expect(plans(page).locator('tr[data-sprint="5.1"]')).toContainText('plans-view');
    await expect(task(page, 'T2-16')).toHaveClass(/plans-changed/);
    await expect(task(page, 'T2-16')).toContainText('~ task-t2-16-wrap-files');
    await expect(task(page, 'T2-16').locator('.plans-status')).toHaveText('🟡');
    await expect(task(page, 'T2-9')).not.toHaveClass(/plans-overlay/);

    // An edit in the repo's folder, uncommitted, shows within 2 s.
    editTask('T2-9', (row) => row.replace('Finding them is unit-tested only', 'Edited live'));
    await expect(task(page, 'T2-9')).toContainText('Edited live', { timeout: 2000 });

    // Done and dropped tasks fold under a toggle (T5-7): hidden at first, shown in the roadmap's order once opened.
    const tasks = plans(page).getByRole('region', { name: 'Tasks' });
    const fold = tasks.getByRole('button', { name: '18 done or dropped ▸' });
    await expect(task(page, 'T1-1')).toHaveCount(0);
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await fold.click();
    const unfold = tasks.getByRole('button', { name: '18 done or dropped ▾' });
    await expect(unfold).toHaveAttribute('aria-expanded', 'true');
    await expect(task(page, 'T1-1').locator('.plans-status')).toHaveText('🟢');
    await expect(task(page, 'T1-1').locator('.plans-start-button')).toHaveCount(0);
    await expect(tasks.locator('tr[data-task]').first()).toHaveAttribute('data-task', 'T1-1');

    // The view keeps its place across Usage and back.
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await expect(plans(page)).toBeHidden();
    await plansButton(page).click();
    await expect(task(page, 'T2-9')).toContainText('Edited live');
    await expect(task(page, 'T1-1')).toBeVisible();

    // Folded again, the done ones go.
    await unfold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await expect(task(page, 'T1-1')).toHaveCount(0);
    await expect(task(page, 'T2-9')).toBeVisible();

    // Turned off: the repo's tab has no plan again, and offers its roadmap.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('region', { name: 'Settings' })
      .getByRole('button', { name: 'plan-repo' })
      .click();
    await page
      .getByRole('region', { name: 'Settings' })
      .getByLabel('Plan source')
      .selectOption('none');
    await plansButton(page).click();
    await expect(plans(page).getByRole('heading', { name: 'No plan yet' })).toBeVisible();
    await expect(plans(page).getByRole('region', { name: 'Phases' })).toHaveCount(0);
    await expect(plans(page).getByRole('tab')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

/**
 * *Plans* opened before the saved repos load (T5-4): main answers the view's first read with no plan, and the next
 * live check reads the repo once it's listed and sends its plan (sprint 5.12), with the window hidden and *Plans* never
 * reopened. Before 5.12 nothing read it again, and the start test below timed out on its first row about one run in
 * ten. The load runs git once per repo (`resolveRepo`): a `git` first on PATH holds that one call back, so the race
 * happens every run, and the empty tab list shows it did.
 */
test('a plan opened before the saved repos load: an empty first answer, then the plan from the live check', async () => {
  const slowGit = join(work, 'slow-git');
  mkdirSync(slowGit);
  const realGit = execFileSync('/bin/sh', ['-c', 'command -v git']).toString().trim();
  writeFileSync(
    join(slowGit, 'git'),
    `#!/bin/sh\ncase " $* " in *" --git-dir --git-common-dir "*) sleep 5 ;; esac\nexec '${realGit}' "$@"\n`,
    { mode: 0o755 },
  );
  const data = join(workLink, 'slow-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'plan-repo',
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
    // The slow `git` ahead of the fake `claude`.
    bin: `${slowGit}${delimiter}${FAKE_AGENT}`,
    claudeConfigDir: join(work, 'slow-claude-config'),
    // Started as from a terminal, so main keeps this PATH with the slow `git` first. Without TERM (CI's runners set
    // none), main takes the login shell's PATH, whose `path_helper` puts the real `git` ahead, and the race never
    // happens (T4-29).
    env: { TERM: 'xterm-256color' },
  });
  try {
    await plansButton(page).click();
    // The race happened: no repo listed yet, so main's answer to the view's first read had no plan.
    await expect(plans(page).getByText('Add a repo to see its plan here.')).toBeVisible();
    await expect(plans(page).getByRole('tab', { name: 'plan-repo' })).toBeVisible({
      timeout: 10_000,
    });
    // Within a live check of the load (1 s), not after a focus or a reopening.
    await expect(plans(page).locator('tr[data-sprint="1.3"]')).toBeVisible();
  } finally {
    await app.close();
  }
});

/**
 * Start from the plan (sprint 5.2):a sprint's *Start* makes a worktree on its branch name and types its prompt
 * without sending it, in two clicks and under 10 s (the plans brief's step-2 criterion); the repo's setup script runs
 * in a *Setup* tab beside it, out of the way, which closes once the script passes (sprint 5.17); a task starts from the right-click menu in the repo's folder; a row with a session shows
 * *Show session*; a task whose branch exists gets a worktree that checks it out. The plan source and setup script are
 * on from the start, in the repos file the run begins with. Sprint 5.5: a new worktree's folder is named from the
 * item's id (`<repo>-1.3`, `<repo>-t2-16`), and a task's prompt is `/canopy:task start <id>` with the plugin on,
 * `/task start <id>` where the session's folder has a `task` command, and its id and plan file otherwise.
 */
test('starting sessions from the plan: a worktree on the item’s branch, its prompt typed, the setup script', async () => {
  const startRepo = join(work, 'start-repo');
  git(work, 'init', '-q', '-b', 'main', startRepo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(startRepo, 'docs'), { recursive: true });
  mkdirSync(join(startRepo, '.canopy'));
  // It leaves a note beside the repo: its tab closes once it passes (sprint 5.17, P5).
  const setupText =
    '#!/bin/sh\necho "setup in $(basename "$PWD") from $(basename "$CANOPY_REPO_PATH")" | tee "$CANOPY_REPO_PATH/../setup-ran-$(basename "$PWD")"\n';
  writeFileSync(join(startRepo, '.canopy/setup.sh'), setupText, { mode: 0o755 });
  git(startRepo, 'add', '-A');
  git(startRepo, 'commit', '-q', '-m', 'plan');
  // T2-16 has a branch already, checked out nowhere, which has a `task` command of its own (sprint 5.5).
  git(startRepo, 'checkout', '-q', '-b', 'task-t2-16-wrap-files');
  mkdirSync(join(startRepo, '.claude/commands'), { recursive: true });
  writeFileSync(join(startRepo, '.claude/commands/task.md'), 'A repo’s own /task.\n');
  git(startRepo, 'add', '-A');
  git(startRepo, 'commit', '-q', '-m', 'task command');
  git(startRepo, 'checkout', '-q', 'main');
  // T2-14's branch is still held by a worktree whose folder was deleted, never pruned (sprint 5.5).
  git(
    startRepo,
    'worktree',
    'add',
    '-q',
    '-b',
    'task-t2-14-web-links',
    join(work, 'start-repo-gone'),
  );
  rmSync(join(work, 'start-repo-gone'), { recursive: true });
  // Under the real path, `<data>/run/hooks-<pid>.sock` passes the 104 bytes a Unix socket's path may take.
  const data = join(workLink, 'start-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: startRepo,
          name: 'start-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
          setupScript: '.canopy/setup.sh',
          setupTrusted: setupText, // T5-63: the version turned on, which runs with no ask
          // 5.3's workflow plugin on: a sprint's command is typed with its prefix.
          workflow: true,
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: startRepo,
    claudeConfigDir: join(work, 'start-claude-config'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const sprint = (id: string) => plans(page).locator(`tr[data-sprint="${id}"]`);
  try {
    // Two clicks: Plans, then Start on a sprint on hold. Its default place is a new worktree on its branch name, in a
    // folder named from its id, as `/worktree` names it (sprint 5.5).
    const clicked = Date.now();
    await plansButton(page).click();
    await sprint('1.3').hover();
    await sprint('1.3').getByRole('button', { name: 'Start 1.3' }).click();
    await soon(plans(page)).toBeHidden();
    await soon(session('s1')).toHaveClass(/selected/);
    await soon(terminal('s1')).toContainText('> /canopy:sprint-start 1.3', { timeout: 10_000 });
    const typedAt = Date.now();
    expect(Date.now() - clicked).toBeLessThan(10_000);
    const folder = join(work, 'start-repo-1.3');
    expect(execFileSync('git', ['-C', folder, 'branch', '--show-current']).toString().trim()).toBe(
      'sprint-1.3-notify',
    );

    // The setup script ran in the new worktree, out of the way: the panel never opened for it, and its tab closed once
    // it passed (sprint 5.17, P5), taking the card's mark with it (P6).
    const ran = join(work, 'setup-ran-start-repo-1.3');
    await expect.poll(() => existsSync(ran)).toBe(true);
    expect(readFileSync(ran, 'utf8')).toBe('setup in start-repo-1.3 from start-repo\n');
    const panel = page.locator('.shell-panel');
    await soon(panel.getByRole('tab', { name: /^Setup/ })).toHaveCount(0);
    await soon(panel).toHaveClass(/hidden/);
    await soon(session('s1').locator('.setup-mark')).toHaveCount(0);

    // A task, from the right-click menu, in the repo's own folder: the plugin's step typed, and no setup there.
    await plansButton(page).click();
    await task(page, 'T2-17').click({ button: 'right' });
    const menu = page.getByRole('dialog', { name: /^Start T2-17: / });
    await soon(menu.getByRole('button', { name: /In start-repo's own folder/ })).toBeVisible();
    await soon(menu.getByLabel('Branch and worktree name')).toHaveValue(
      'task-t2-17-drop-a-file-onto-claude',
    );
    await soon(menu.getByText(/^start-repo-t2-17, a new branch from main/)).toBeVisible();
    await menu.getByRole('button', { name: /In start-repo's own folder/ }).click();
    await soon(session('s2')).toHaveClass(/selected/);
    await soon(terminal('s2')).toContainText('> /canopy:task start T2-17', { timeout: 10_000 });
    await soon(panel.getByRole('tab')).toHaveCount(0);

    // The sprint's row now shows its session, and goes to it.
    await plansButton(page).click();
    await soon(sprint('1.3').getByRole('button', { name: 'Start 1.3' })).toHaveCount(0);
    await sprint('1.3').getByRole('button', { name: 'Show session' }).click();
    await soon(plans(page)).toBeHidden();
    await soon(session('s1')).toHaveClass(/selected/);
    // A window that must pass (sprint 4.4, P8), from the prompt typed, read with its terminal shown again: typed, never
    // sent; the fake would draw a new prompt after a line.
    await windowFrom(page, typedAt, 500);
    await soon(terminal('s1')).not.toContainText(/sprint-start 1\.3\s*>/);

    // The setup script and the workflow plugin turned off on the repo's page: the next new worktree opens no *Setup*
    // tab, and a task's prompt follows the session's folder.
    const settings = page.getByRole('region', { name: 'Settings' });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await settings
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'start-repo', exact: true })
      .click();
    // Checked or not as main saved it, so it turns off once the repos file has no script (`uncheck()` reads it at
    // once, before the save comes back).
    await page.locator('#repo-setup').click();
    await soon(page.locator('#repo-setup')).not.toBeChecked();
    await settings.getByRole('checkbox', { name: 'Workflow plugin' }).click();
    await soon(settings.getByRole('checkbox', { name: 'Workflow plugin' })).not.toBeChecked();
    await page.getByRole('button', { name: 'Close Settings' }).click();

    // A task whose branch exists: its new worktree checks the branch out rather than cutting it again, in a folder
    // named from its id; the branch has a `task` command of its own, so the bare step is typed.
    await plansButton(page).click();
    await task(page, 'T2-16').hover();
    await task(page, 'T2-16').getByRole('button', { name: 'Start T2-16' }).click();
    await soon(session('s3')).toHaveClass(/selected/);
    await soon(terminal('s3')).toContainText('> /task start T2-16', { timeout: 10_000 });
    await soon(panel.getByRole('tab')).toHaveCount(0);
    const taskFolder = join(work, 'start-repo-t2-16');
    expect(
      execFileSync('git', ['-C', taskFolder, 'branch', '--show-current']).toString().trim(),
    ).toBe('task-t2-16-wrap-files');

    // A task in a repo with neither the plugin nor a `task` command: its id and the plan's file, never cut.
    await plansButton(page).click();
    await task(page, 'T2-15').hover();
    await task(page, 'T2-15').getByRole('button', { name: 'Start T2-15' }).click();
    await soon(session('s4')).toHaveClass(/selected/);
    await soon(terminal('s4')).toContainText('> Work on T2-15 (its row in docs/roadmap.md)', {
      timeout: 10_000,
    });
    const newTask = join(work, 'start-repo-t2-15');
    expect(execFileSync('git', ['-C', newTask, 'branch', '--show-current']).toString().trim()).toBe(
      'task-t2-15-rethink-the-tab-for-shells',
    );

    // A branch held by a deleted worktree folder: the menu says so before a click and won't check it out, and a name
    // typed over it is a new branch from the base, in a folder of that name (sprint 5.5).
    await plansButton(page).click();
    await task(page, 'T2-14').click({ button: 'right' });
    const held = page.getByRole('dialog', { name: /^Start T2-14: / });
    await soon(
      held.getByText(
        'task-t2-14-web-links is still checked out in start-repo-gone, a folder that’s gone: git worktree prune clears it.',
      ),
    ).toBeVisible();
    await soon(held.getByRole('button', { name: 'Create and start' })).toBeDisabled();
    await held.getByLabel('Branch and worktree name').fill('my-own-name');
    await soon(held.getByText(/^start-repo-my-own-name, a new branch from main/)).toBeVisible();
    await soon(held.getByRole('button', { name: 'Create and start' })).toBeEnabled();
    await page.keyboard.press('Escape');
    await soon(held).toBeHidden();
  } finally {
    await app.close();
  }
});

/**
 * Sprints with further levels (sprint 5.15, #65): `2.4.1` and `2.4.1.1`, queued before the `2.4` they extend, and a
 * `2.4.2` an open branch adds, read with no problems and sit under `2.4`, done and dimmed while they're open. A `show`
 * link to the deepest opens its row, and *Start* on `2.4.1` makes its branch and types its command.
 */
test('sprints with further levels: under the sprint they extend, a show link to one, Start on one', async () => {
  const deepRepo = join(work, 'deep-repo');
  git(work, 'init', '-q', '-b', 'main', deepRepo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(deepRepo, 'docs'), { recursive: true });
  const roadmap = join(deepRepo, 'docs/roadmap.md');
  const insertBefore = (row: string, lines: string[]) => {
    const text = readFileSync(roadmap, 'utf8');
    if (!text.includes(row)) throw new Error(`no row ${row}`);
    writeFileSync(roadmap, text.replace(row, [...lines, row].join('\n')));
  };
  // Queued before 2.4 itself, and 1.3: grouped, they move under 2.4.
  insertBefore('| 7 | 1.3 notify |', [
    '| 7 | 2.4.1 follow up | 🟡 | Import settings from a file |',
    '| 7 | 2.4.1.1 deeper | ⚪ | |',
  ]);
  git(deepRepo, 'add', '-A');
  git(deepRepo, 'commit', '-q', '-m', 'plan');
  // An open branch, checked out nowhere, adds 2.4.2.
  git(deepRepo, 'switch', '-q', '-c', 'sprint-2.4.2-extra');
  insertBefore('| 7 | 1.3 notify |', ['| 7 | 2.4.2 extra | ⚪ | |']);
  git(deepRepo, 'commit', '-q', '-am', '2.4.2 planned');
  git(deepRepo, 'switch', '-q', 'main');
  const data = join(workLink, 'deep-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: deepRepo,
          name: 'deep-repo',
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
    pick: deepRepo,
    claudeConfigDir: join(work, 'deep-claude-config'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const sprint = (id: string) => plans(page).locator(`tr[data-sprint="${id}"]`);
  const sprints = plans(page).getByRole('region', { name: 'Sprints', exact: true });
  try {
    await plansButton(page).click();
    await expect(sprint('2.4.1.1')).toBeVisible();
    // Read, not refused: the plan is loaded, and no row is a problem.
    await expect(plans(page).getByRole('alert', { name: 'Problems' })).toHaveCount(0);
    // Under 2.4, which keeps its queue place; 2.4 is done, so it shows dimmed while they're open.
    const rows = sprints.locator('tr[data-sprint]');
    const order: string[] = [];
    for (let i = 0; i < (await rows.count()); i++)
      order.push((await rows.nth(i).getAttribute('data-sprint')) ?? '');
    const at = order.indexOf('2.4');
    expect(order.slice(at, at + 4)).toEqual(['2.4', '2.4.1', '2.4.1.1', '2.4.2']);
    expect(order.indexOf('1.3')).toBeLessThan(at);
    await expect(sprint('2.4')).toHaveClass(/plans-context/);
    await expect(sprint('2.4.1')).toHaveAttribute('data-depth', '1');
    await expect(sprint('2.4.1.1')).toHaveAttribute('data-depth', '2');
    await expect(sprint('2.4.1.1').locator('.plans-tree')).toHaveText('└');
    // The branch's row, under 2.4 too, tagged with the branch.
    await expect(sprint('2.4.2')).toHaveAttribute('data-depth', '1');
    await expect(sprint('2.4.2')).toHaveClass(/plans-added/);
    await expect(sprint('2.4.2')).toContainText('+ sprint-2.4.2-extra');
    // A done sprint with nothing open under it still folds away.
    await expect(sprint('2.3')).toHaveCount(0);
    await plans(page).getByRole('button', { name: 'Close plans' }).click();

    // A show link to the deepest opens its row (5.11's `show`, with a deeper id).
    await page.getByRole('button', { name: 'New session in deep-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.type('api show {"note":"Next up","plan":"2.4.1.1"}');
    await page.keyboard.press('Enter');
    await expect(terminal('s1')).toContainText('in your Messages tab in Canopy');
    await page.getByRole('tab', { name: /Messages/ }).click();
    await page
      .getByRole('region', { name: /^Messages of / })
      .locator('.message-row', { hasText: 'Next up' })
      .getByRole('button', { name: 'Open 2.4.1.1 in Plans' })
      .click();
    await expect(plans(page)).toBeVisible();
    await expect(sprint('2.4.1.1')).toHaveClass(/plans-focus/);

    // Start on 2.4.1: a worktree on its branch, in a folder named from its id, its command typed.
    await sprint('2.4.1').hover();
    await sprint('2.4.1').getByRole('button', { name: 'Start 2.4.1' }).click();
    await expect(plans(page)).toBeHidden();
    await expect(session('s2')).toHaveClass(/selected/);
    await expect(terminal('s2')).toContainText('> /sprint-start 2.4.1', { timeout: 10_000 });
    const folder = join(work, 'deep-repo-2.4.1');
    expect(execFileSync('git', ['-C', folder, 'branch', '--show-current']).toString().trim()).toBe(
      'sprint-2.4.1-follow-up',
    );
  } finally {
    await app.close();
  }
});

/**
 * A busy *Start* (T5-5): from the click until the session shows, the row says *Starting…* with a spinner, its *Start*
 * and every other row's are disabled, and a right-click opens nothing; a failure shows on the row, or in the menu when
 * the place was chosen there. The start is held where it is slow, in `git worktree add`: the repo's `post-checkout`
 * hook waits for the test's verdict, and its exit status becomes git's (a measured trial, git 2.54).
 */
test('a busy Start: Starting… on the row until the session shows, and a failure on the row', async () => {
  const busyRepo = join(work, 'busy-repo');
  git(work, 'init', '-q', '-b', 'main', busyRepo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(busyRepo, 'docs'), { recursive: true });
  git(busyRepo, 'add', '-A');
  git(busyRepo, 'commit', '-q', '-m', 'plan');
  // The hook, in the repo's own config so no global `core.hooksPath` passes it by: it says it's holding, waits for the
  // verdict, and exits with it.
  const hooks = join(work, 'busy-hooks');
  const held = join(work, 'busy-held');
  const verdict = join(work, 'busy-verdict');
  mkdirSync(hooks);
  writeFileSync(
    join(hooks, 'post-checkout'),
    `#!/bin/sh\ntouch '${held}'\nwhile [ ! -f '${verdict}' ]; do sleep 0.05; done\ncode=$(cat '${verdict}')\nrm -f '${held}' '${verdict}'\nexit "$code"\n`,
    { mode: 0o755 },
  );
  git(busyRepo, 'config', 'core.hooksPath', hooks);
  /** Waits until git is held in the hook, so what the test sees next is the busy state during the slow part. */
  const holding = () => expect.poll(() => existsSync(held), { timeout: 10_000 }).toBe(true);
  const release = (code: 0 | 1) => {
    writeFileSync(verdict, String(code));
  };
  const data = join(workLink, 'busy-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: busyRepo,
          name: 'busy-repo',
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
    pick: busyRepo,
    claudeConfigDir: join(work, 'busy-claude-config'),
  });
  const sprint = (id: string) => plans(page).locator(`tr[data-sprint="${id}"]`);
  try {
    // Start on a sprint: its row turns busy while its worktree is made, and stays so until the session shows.
    await plansButton(page).click();
    await sprint('1.3').hover();
    await sprint('1.3').getByRole('button', { name: 'Start 1.3' }).click();
    await holding();
    const busy = sprint('1.3').getByRole('button', { name: 'Starting 1.3' });
    await expect(busy).toBeVisible();
    await expect(busy).toBeDisabled();
    await expect(busy).toHaveText('Starting…');
    await expect(busy.locator('.plans-spinner')).toBeVisible();
    await expect(sprint('1.3')).toHaveAttribute('aria-busy', 'true');
    // Shown without the pointer on the row.
    await plans(page).getByRole('heading', { name: 'Plans', exact: true }).hover();
    await expect(busy).toHaveCSS('opacity', '1');
    // Every other Start waits, and a right-click opens no menu.
    await expect(sprint('5.1').getByRole('button', { name: 'Start 5.1' })).toBeDisabled();
    await expect(task(page, 'T2-17').getByRole('button', { name: 'Start T2-17' })).toBeDisabled();
    await task(page, 'T2-17').click({ button: 'right' });
    await expect(page.getByRole('dialog', { name: /^Start T2-17: / })).toHaveCount(0);
    await expect(plans(page)).toBeVisible();
    // Released: the session shows and the view closes.
    release(0);
    await expect(plans(page)).toBeHidden();
    await expect(page.locator('.session[data-session-key="s1"]')).toHaveClass(/selected/);

    // A Start that fails: the row says why, and its Start is back.
    await plansButton(page).click();
    await sprint('5.1').hover();
    await sprint('5.1').getByRole('button', { name: 'Start 5.1' }).click();
    await holding();
    await expect(sprint('5.1').getByRole('button', { name: 'Starting 5.1' })).toBeDisabled();
    release(1);
    await expect(sprint('5.1').getByRole('alert')).toContainText("Couldn't create the worktree");
    await expect(sprint('5.1')).not.toHaveAttribute('aria-busy');
    await expect(sprint('5.1').getByRole('button', { name: 'Start 5.1' })).toBeEnabled();
    await expect(plans(page)).toBeVisible();

    // A place chosen in the right-click menu: the menu says Starting… and waits, and a failure shows there.
    await task(page, 'T2-17').click({ button: 'right' });
    const menu = page.getByRole('dialog', { name: /^Start T2-17: / });
    await menu.getByRole('button', { name: 'Create and start' }).click();
    await holding();
    await expect(menu.getByRole('status')).toHaveText('Starting…');
    await expect(menu.getByRole('button', { name: 'Create and start' })).toBeDisabled();
    await expect(menu.getByRole('button', { name: /own folder/ })).toBeDisabled();
    await expect(task(page, 'T2-17')).toHaveAttribute('aria-busy', 'true');
    release(1);
    await expect(menu.getByRole('alert')).toContainText("Couldn't create the worktree");
    await expect(menu.getByRole('status')).toHaveCount(0);
    await expect(menu.getByRole('button', { name: /own folder/ })).toBeEnabled();
    // The menu has it, so the row doesn't say it twice.
    await expect(task(page, 'T2-17').getByRole('alert')).toHaveCount(0);
  } finally {
    // Never leave git held in the hook.
    if (existsSync(held)) release(1);
    await app.close();
  }
});

/**
 * T5-82: *Start* on an item whose new branch a bare `origin` already has, as last fetched, opens the menu with the
 * check a session's start makes (sprint 5.24, P10). A merged copy has its tick: ticked, the window's request carries
 * the copy's commit to main, which deletes it with its lease and starts on the plan's name. An unmerged copy has no
 * tick, and the session starts on the next free name.
 */
test('Start on a branch name origin has: the menu says so, a merged copy’s tick deletes it, else the next free name (T5-82)', async () => {
  const originRepo = join(work, 'origin-repo');
  const origin = join(work, 'origin-repo.git');
  git(work, 'init', '-q', '-b', 'main', originRepo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(originRepo, 'docs'), { recursive: true });
  git(originRepo, 'add', '-A');
  git(originRepo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(originRepo, 'remote', 'add', 'origin', origin);
  git(originRepo, 'push', '-q', '-u', 'origin', 'main');
  // T2-17's branch, merged, which an earlier cleanup deleted here but not on origin; T2-16's with a commit main lacks.
  const merged = 'task-t2-17-drop-a-file-onto-claude';
  const unmerged = 'task-t2-16-wrap-long-lines-in-files';
  git(originRepo, 'push', '-q', 'origin', `main:refs/heads/${merged}`);
  git(originRepo, 'switch', '-q', '-c', 'late');
  writeFileSync(join(originRepo, 'late.md'), 'late\n');
  git(originRepo, 'add', 'late.md');
  git(originRepo, 'commit', '-q', '-m', 'late');
  git(originRepo, 'push', '-q', 'origin', `late:refs/heads/${unmerged}`);
  git(originRepo, 'switch', '-q', 'main');
  git(originRepo, 'branch', '-q', '-D', 'late');
  git(originRepo, 'fetch', '-q', 'origin');
  const read = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  const mergedAt = read(originRepo, 'rev-parse', '--short=7', `origin/${merged}`);
  const unmergedAt = read(originRepo, 'rev-parse', '--short=7', `origin/${unmerged}`);
  const onOrigin = (branch: string) => read(origin, 'branch', '--list', branch) !== '';
  const data = join(workLink, 'origin-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: originRepo,
          name: 'origin-repo',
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
    pick: originRepo,
    claudeConfigDir: join(work, 'origin-claude-config'),
  });
  try {
    // Start on T2-17 opens the menu, where tasks would otherwise start in a new worktree at once.
    await plansButton(page).click();
    await task(page, 'T2-17').hover();
    await task(page, 'T2-17').getByRole('button', { name: 'Start T2-17' }).click();
    const menu = page.getByRole('dialog', { name: /^Start T2-17: / });
    await expect(menu.getByLabel('Branch and worktree name')).toHaveValue(merged);
    await expect(menu).toContainText(
      `origin has ${merged} already, merged (at ${mergedAt}): ticked below, that copy is deleted and the session starts on ${merged}; unticked, on ${merged}-2.`,
    );
    const tick = menu.getByRole('checkbox', {
      name: `Also delete its copy on origin with git push --delete (merged, at ${mergedAt})`,
    });
    await expect(tick).not.toBeChecked();
    // A name typed over it is a new branch origin hasn't got: no line, no tick.
    await menu.getByLabel('Branch and worktree name').fill('other-name');
    await expect(menu.locator('.plan-start-origin')).toHaveCount(0);
    await menu.getByLabel('Branch and worktree name').fill(merged);
    await tick.check();
    await menu.getByRole('button', { name: 'Create and start' }).click();
    await expect(plans(page)).toBeHidden();
    // Main deleted origin's copy, leased on the commit the menu showed, and started on the plan's own name.
    expect(onOrigin(merged)).toBe(false);
    expect(read(join(work, 'origin-repo-t2-17'), 'branch', '--show-current')).toBe(merged);

    // T2-16: origin's copy has commits main lacks, so no tick, and the session starts on the next free name.
    await plansButton(page).click();
    await task(page, 'T2-16').hover();
    await task(page, 'T2-16').getByRole('button', { name: 'Start T2-16' }).click();
    const second = page.getByRole('dialog', { name: /^Start T2-16: / });
    await expect(second).toContainText(
      `origin has ${unmerged} already, with commits not merged (at ${unmergedAt}): the session starts on ${unmerged}-2.`,
    );
    await expect(second.getByRole('checkbox')).toHaveCount(0);
    await second.getByRole('button', { name: 'Create and start' }).click();
    await expect(plans(page)).toBeHidden();
    expect(onOrigin(unmerged)).toBe(true);
    expect(read(join(work, 'origin-repo-t2-16'), 'branch', '--show-current')).toBe(`${unmerged}-2`);
  } finally {
    await app.close();
  }
});

/**
 * Start a plan (sprint 5.9): a repo with no plan has a tab with *Start a plan*. With its *Workflow plugin* off, the
 * click offers to turn it on first; then a session starts in the repo's own folder with `/canopy:plan-init` typed and
 * not sent. A roadmap written there (as the skill writes it, uncommitted) turns the tab into the offer to turn its
 * *Plan source* on within 2 s, and one click shows the plan.
 */
test('start a plan: a repo with none gets Start a plan, the plugin offered, the skill typed, then its plan', async () => {
  const initRepo = join(work, 'init-repo');
  git(work, 'init', '-q', '-b', 'main', initRepo);
  writeFileSync(join(initRepo, 'README.md'), '# init-repo\n');
  git(initRepo, 'add', '-A');
  git(initRepo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'init-data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: initRepo,
          name: 'init-repo',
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
    pick: initRepo,
    claudeConfigDir: join(work, 'init-claude-config'),
  });
  const terminal = page.locator('.session-terminal[data-session-key="s1"] .xterm-rows');
  try {
    await plansButton(page).click();
    await expect(plans(page).getByRole('tab', { name: 'init-repo' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(plans(page).getByRole('heading', { name: 'No plan yet' })).toBeVisible();
    // No *Issues* section without a plan source (the issues brief, amended in 5.8).
    await expect(plans(page).getByRole('region', { name: 'Issues' })).toHaveCount(0);

    // The plugin is off: the click offers to turn it on, and nothing starts until then.
    await plans(page).getByRole('button', { name: 'Start a plan' }).click();
    const ask = plans(page).getByRole('group', { name: 'Turn on the workflow plugin' });
    await expect(ask).toContainText('which is off for init-repo');
    await expect(page.locator('.session')).toHaveCount(0);
    await ask.getByRole('button', { name: 'Turn on and start' }).click();

    // A session in the repo's own folder, the skill typed with its prefix, never sent.
    await expect(plans(page)).toBeHidden();
    await expect(page.locator('.session[data-session-key="s1"]')).toHaveClass(/selected/);
    await expect(terminal).toContainText('> /canopy:plan-init', { timeout: 10_000 });
    // A window that must pass (sprint 4.4, P8): typed, never sent; the fake would draw a new prompt after a line.
    await page.waitForTimeout(500);
    await expect(terminal).not.toContainText(/plan-init\s*>/);
    const saved = JSON.parse(readFileSync(join(data, 'repos.json'), 'utf8')) as {
      repos: { workflow?: boolean }[];
    };
    expect(saved.repos[0]?.workflow).toBe(true);

    // The skill's roadmap, uncommitted: the tab offers the source within 2 s, and one click shows the plan.
    await plansButton(page).click();
    await expect(plans(page).getByRole('button', { name: 'Start a plan' })).toBeVisible();
    cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(initRepo, 'docs'), { recursive: true });
    const turnOn = plans(page).getByRole('button', { name: 'Turn on Plan source' });
    await expect(turnOn).toBeVisible({ timeout: 2000 });
    await turnOn.click();
    await expect(plans(page).getByRole('region', { name: 'Phases' })).toContainText('5 · Plans');
    await expect(plans(page).getByRole('heading', { name: 'No plan yet' })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

// Sprint 5.13: a repo with two roadmaps. The fixture's plan first, and an operations plan whose ids (1.2, T1-1)
// repeat the first's, kept apart by its key.
const OPS_ROADMAP = `# Operations plan

## Phase overview

| # | Phase | Status |
|---|---|---|
| 1 | Backups | 🟡 |

## Execution queue

| Sprint | Status | Notes |
|---|---|---|
| [1.2 restore-drill](sprints/sprint-1.2-restore-drill.md) | 🟡 | A monthly restore drill |

## Phases

### 1 — Backups

| Id | Task | Status | Next step |
|---|---|---|---|
| T1-1 | Alert when a backup is late | ⚪ | Pick the threshold |
`;

test('two plans in a repo: both offered in Settings, a tab each in Plans, a keyed branch over its own, Start on a keyed row, the session API', async () => {
  const two = join(work, 'two-plans');
  git(work, 'init', '-q', '-b', 'main', two);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(two, 'docs'), { recursive: true });
  mkdirSync(join(two, 'ops/sprints'), { recursive: true });
  writeFileSync(join(two, 'ops/roadmap.md'), OPS_ROADMAP);
  writeFileSync(
    join(two, 'ops/sprints/sprint-1.2-restore-drill.md'),
    '---\nsprint: "1.2"\n---\n## Plan\n- [x] one\n- [ ] two\n## Log\n- 2026-12-10 — opened\n',
  );
  git(two, 'add', '-A');
  git(two, 'commit', '-q', '-m', 'two plans');
  // The ops plan's T1-1, started on its keyed branch.
  git(two, 'switch', '-q', '-c', 'task-ops-t1-1-alert');
  writeFileSync(join(two, 'ops/roadmap.md'), OPS_ROADMAP.replace('| ⚪ | Pick', '| 🟡 | Pick'));
  git(two, 'commit', '-q', '-am', 'ops T1-1 started');
  git(two, 'switch', '-q', 'main');

  const { app, page } = await launchCanopy({
    data: join(workLink, 'data-two'),
    pick: two,
    claudeConfigDir: join(work, 'claude-config'),
  });
  try {
    await page.getByRole('button', { name: 'Add repository…' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'two-plans' }).click();
    // Both roadmaps are offered while the source is off; the first is turned on.
    const offers = settings.getByRole('note');
    await soon(offers).toHaveCount(2);
    await offers
      .filter({ hasText: 'docs/roadmap.md' })
      .getByRole('button', { name: 'Turn it on' })
      .click();
    await soon(settings.getByLabel('Roadmap', { exact: true })).toHaveValue('docs/roadmap.md');
    // The other is offered with a key from its folder's name, and added.
    await soon(settings.getByLabel('Key for ops/roadmap.md')).toHaveValue('ops');
    await offers
      .filter({ hasText: 'ops/roadmap.md' })
      .getByRole('button', { name: 'Add it' })
      .click();
    await soon(settings.getByText('key ops')).toBeVisible();
    await soon(settings.getByRole('note')).toHaveCount(0);

    await plansButton(page).click();
    const tabs = plans(page).getByRole('tablist', { name: 'Plans of two-plans' });
    await soon(tabs.getByRole('tab')).toHaveText(['docs/roadmap.md', 'ops/roadmap.md ops']);
    await soon(tabs.getByRole('tab', { name: 'docs/roadmap.md' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await soon(plans(page).locator('tr[data-sprint="5.1"]')).toContainText('plans-view');
    // The keyed branch changed the ops plan's T1-1, not the first plan's.
    await soon(plans(page).getByText('task-ops-t1-1-alert')).toHaveCount(0);

    await tabs.getByRole('tab', { name: 'ops/roadmap.md ops' }).click();
    await soon(plans(page).locator('tr[data-sprint="1.2"]')).toContainText('restore-drill');
    await soon(plans(page).locator('tr[data-sprint="5.1"]')).toHaveCount(0);
    await soon(plans(page).getByRole('region', { name: 'Phases' })).toContainText('1 · Backups');
    await soon(task(page, 'T1-1')).toHaveClass(/plans-changed/);
    await soon(task(page, 'T1-1')).toContainText('~ task-ops-t1-1-alert');
    await soon(task(page, 'T1-1').locator('.plans-status')).toHaveText('🟡');

    // The choice is kept across leaving the view and coming back.
    await page.getByRole('button', { name: 'Close plans' }).click();
    await plansButton(page).click();
    await soon(tabs.getByRole('tab', { name: 'ops/roadmap.md ops' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // P4: Start on the ops plan's 1.2 makes its keyed branch, in a folder named from its keyed id, and types the keyed
    // id; the first plan's own 1.2 gets no branch.
    const opsSprint = plans(page).locator('tr[data-sprint="1.2"]');
    await opsSprint.hover();
    await opsSprint.getByRole('button', { name: 'Start 1.2' }).click();
    await soon(plans(page)).toBeHidden();
    const terminal = page.locator('.session-terminal[data-session-key="s1"] .xterm-rows');
    await soon(terminal).toContainText('> /sprint-start ops-1.2', { timeout: 10_000 });
    const folder = join(work, 'two-plans-ops-1.2');
    expect(execFileSync('git', ['-C', folder, 'branch', '--show-current']).toString().trim()).toBe(
      'sprint-ops-1.2-restore-drill',
    );
    expect(execFileSync('git', ['-C', two, 'branch', '--list', 'sprint-1.2*']).toString()).toBe('');
    // Its row shows the session; the first plan's 1.2 shows none.
    await plansButton(page).click();
    await soon(opsSprint.getByRole('button', { name: 'Show session' })).toBeVisible();
    await tabs.getByRole('tab', { name: 'docs/roadmap.md' }).click();
    await soon(plans(page).locator('tr[data-sprint="1.2"]')).toHaveCount(0); // done, folded away
    await soon(plans(page).getByRole('button', { name: 'Show session' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close plans' }).click();

    // P5: the session API, from another session of the repo. The started one is named and its item keyed; repos lists
    // the other plan; plan reads it by its key; show links its row, which opens on the ops tab.
    await page.getByRole('button', { name: 'New session in two-plans' }).click();
    // The repo has a worktree now, so the dialog asks where; its own folder is the default.
    const where = page.getByRole('dialog', { name: 'New session in two-plans' });
    await soon(where.getByRole('radio', { name: /repo's own folder/ })).toBeChecked();
    await where.getByRole('button', { name: 'Start' }).click();
    const other = page.locator('.session-terminal[data-session-key="s2"] .xterm-rows');
    await soon(other).toContainText('fake agent ready');
    const type = async (line: string) => {
      await page.locator('.session-terminal[data-session-key="s2"]').click();
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    };
    await type('api sessions');
    await soon(other).toContainText('name=two-plans-ops-1.2 item=ops-1.2');
    await type('api repos');
    await soon(other).toContainText('api: repo two-plans plan=canopy more=ops');
    await type('api plan {"repo":"two-plans","key":"ops"}');
    await soon(other).toContainText(
      'api: plan repo=two-plans sprints=1 base=main path=ops/roadmap.md key=ops',
    );
    await type('api show {"note":"The drill","plan":"ops-1.2"}');
    await soon(other).toContainText('in your Messages tab in Canopy');
    await page.getByRole('tab', { name: /Messages/ }).click();
    await page
      .getByRole('region', { name: /^Messages of / })
      .getByRole('button', { name: 'Open ops-1.2 in Plans' })
      .click();
    await soon(tabs.getByRole('tab', { name: 'ops/roadmap.md ops' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await soon(opsSprint).toHaveClass(/plans-focus/);
  } finally {
    await app.close();
  }
});

/**
 * Plans end to end (sprint 5.1): a repo that keeps this repo's own plan (the parser's fixture, copied at the sprint's
 * opening) and an open task branch that changed a row. Canopy offers the plan source when the repo is added, shows
 * the plan with the branch's row over the default branch's, follows an edit in the repo's folder within 2 s, and shows
 * nothing once the source is off. The built app, its own app data, the window hidden, dialogs stubbed (`app.ts`).
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { launchCanopy, ROOT } from './app';

let work = '';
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
  work = mkdtempSync(join(tmpdir(), 'cnp-plans-'));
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
    await plansButton(page).click();
    await expect(plans(page).getByText('No repo has a plan source yet.')).toBeVisible();

    // Turned on from the repo's page in Settings.
    await plans(page).getByRole('button', { name: 'Open Settings' }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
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

    // The view keeps its place across Usage and back.
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await expect(plans(page)).toBeHidden();
    await plansButton(page).click();
    await expect(task(page, 'T2-9')).toContainText('Edited live');

    // Turned off: the repo isn't listed.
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
    await expect(plans(page).getByText('No repo has a plan source yet.')).toBeVisible();
    await expect(plans(page).getByRole('tab')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

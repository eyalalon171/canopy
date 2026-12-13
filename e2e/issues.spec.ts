/**
 * Issues in Plans end to end (sprint 5.8): a repo whose `origin` is on GitHub, its plan source on and *Issues* off.
 * *Plans* offers to turn *Issues* on and reads nothing before; once on, it lists the open issues from the fake `gh`
 * (`e2e/fake-agent/gh`, replaying what the P1 trial measured), a title with HTML and Markdown as its literal text, a
 * filter, and a click that opens the issue's page; logged out, the section shows `gh auth login` and no dialog;
 * offline, the last list stays with its time. P6: an issue the plan names (the fixture's T2-7 *Source* and sprint 2.4's
 * `issues:` both name #12) shows "→ <id>", and their rows show it open, then closed one refresh after it closes. P7:
 * *Add to plan* with the plugin on types `/canopy:task add #<n>` into a session in the repo's folder, not sent. A test
 * of its own, apart from `plans.spec.ts`'s live-edit check (T5-8).
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT } from './app';

let work = '';
/** The same folder by the link macOS reaches it through: app data goes here, so the hook socket's path stays short. */
let workLink = '';
let repo = '';
let fakeGh = '';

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

const TITLE = '<b>Bold</b> **stars** [a link](https://example.com) <img src=x onerror=alert(1)>';

/** The fake `gh`'s list, in the shape `gh issue list --json …` printed in the P1 trial. */
const LIST = [
  {
    assignees: [{ login: 'someone' }],
    createdAt: '2026-12-01T10:00:00Z',
    labels: [{ name: 'bug', color: 'd73a4a', description: '' }],
    number: 42,
    title: 'Crash when a repo has no origin',
    url: 'https://github.com/example/issues-repo/issues/42',
  },
  {
    assignees: [],
    createdAt: '2026-11-20T10:00:00Z',
    labels: [],
    number: 17,
    title: TITLE,
    url: 'https://github.com/example/issues-repo/issues/17',
  },
  {
    assignees: [],
    createdAt: '2026-11-02T10:00:00Z',
    labels: [],
    number: 12,
    title: 'Keys typed before a session starts are dropped',
    url: 'https://github.com/example/issues-repo/issues/12',
  },
];

function mode(value: 'ok' | 'logged-out' | 'offline'): void {
  writeFileSync(join(fakeGh, 'mode'), value);
}

function ghCalls(): string[] {
  try {
    return readFileSync(join(fakeGh, 'calls'), 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

test.beforeAll(() => {
  workLink = mkdtempSync(join(tmpdir(), 'cnp-iss-'));
  work = realpathSync(workLink);
  repo = join(work, 'issues-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(repo, 'remote', 'add', 'origin', 'git@github.com:example/issues-repo.git');
  fakeGh = join(work, 'fake-gh');
  mkdirSync(fakeGh);
  writeFileSync(join(fakeGh, 'list.json'), JSON.stringify(LIST));
  mode('ok');
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const plansButton = (page: Page) => page.getByRole('button', { name: 'Plans', exact: true });
const issues = (page: Page) =>
  page.getByRole('region', { name: 'Plans' }).getByRole('region', { name: 'Issues' });

/** Records what the window would open in the browser, instead of opening it. */
async function stubBrowser(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as unknown as { __opened: string[] }).__opened = opened;
    shell.openExternal = (url: string) => {
      opened.push(url);
      return Promise.resolve();
    };
  });
}

const opened = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened);
const asked = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __asked: string[] }).__asked);

test('a repo’s open issues in Plans: offered, listed as text, filtered, opened, logged out and offline', async () => {
  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'issues-repo',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
          // 5.3's workflow plugin on: *Add to plan* types the plugin's step (P7).
          workflow: true,
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
    env: {
      CANOPY_FAKE_GH: fakeGh,
      // Started as from a terminal, so main keeps this PATH with the fake `gh` first. Without TERM (CI's runners set
      // none) main takes the login shell's PATH (sprint 4.1, P7), whose system folders come first, and a runner's
      // own `gh` there answered instead (sprint 5.8 close, PR #40's first run).
      TERM: 'xterm-256color',
    },
  });
  try {
    await stubBrowser(app);

    // Off: Plans offers it for a repo on GitHub, and nothing is read.
    await plansButton(page).click();
    await expect(issues(page)).toContainText('origin is on github.com');
    expect(ghCalls()).toEqual([]);

    // On: every open issue, one line each, read through gh with the repo named by its origin.
    await issues(page).getByRole('button', { name: 'Turn on Issues' }).click();
    const rows = issues(page).locator('tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(issues(page)).toContainText('3 open on github.com');
    await expect(rows.nth(0)).toContainText('#42');
    await expect(rows.nth(0)).toContainText('Crash when a repo has no origin');
    await expect(rows.nth(0)).toContainText('bug');
    await expect(rows.nth(0)).toContainText('someone');
    expect(ghCalls()[0]).toBe(
      'issue list -R https://github.com/example/issues-repo --state open --limit 1000 --json number,title,labels,assignees,createdAt,url',
    );

    // A stranger's title is its literal text: no element made from it.
    const title = rows.nth(1).getByRole('button', { name: TITLE });
    await expect(title).toHaveText(TITLE);
    expect(await rows.nth(1).locator('b, img, a').count()).toBe(0);

    // The filter.
    await issues(page).getByLabel('Filter issues').fill('crash');
    await expect(rows).toHaveCount(1);
    await expect(issues(page)).toContainText('1 of 3');
    await issues(page).getByLabel('Filter issues').fill('');

    // A click opens the issue's page in the browser.
    await rows.nth(0).getByRole('button', { name: 'Crash when a repo has no origin' }).click();
    await expect
      .poll(() => opened(app))
      .toEqual(['https://github.com/example/issues-repo/issues/42']);

    // P6: the plan names #12 (T2-7's Source, sprint 2.4's issues:), and only there: both show it, and the issue shows
    // them. Both items are done, so folded.
    const plan = page.getByRole('region', { name: 'Plans' });
    await expect(rows.nth(2)).toContainText('→ 2.4');
    await expect(rows.nth(2)).toContainText('→ T2-7');
    await expect(rows.nth(0)).not.toContainText('→');
    await plan
      .getByRole('region', { name: 'Sprints' })
      .getByRole('button', { name: /done/ })
      .click();
    await plan
      .getByRole('region', { name: 'Tasks' })
      .getByRole('button', { name: /done or dropped/ })
      .click();
    const t27 = plan.locator('tr[data-task="T2-7"]');
    const s24 = plan.locator('tr[data-sprint="2.4"]');
    await expect(t27.locator('.issues-ref')).toHaveText('#12 open');
    await expect(s24.locator('.issues-ref')).toHaveText('#12 open');
    await expect(plan.locator('tr[data-task="T2-4"] .issues-ref')).toHaveCount(0);

    // Closed on the host: one refresh later, the rows say so, read once with `gh issue view`.
    writeFileSync(join(fakeGh, 'list.json'), JSON.stringify(LIST.filter((i) => i.number !== 12)));
    writeFileSync(
      join(fakeGh, 'view-12.json'),
      JSON.stringify({
        number: 12,
        state: 'CLOSED',
        url: 'https://github.com/example/issues-repo/issues/12',
      }),
    );
    await issues(page).getByRole('button', { name: 'Refresh issues' }).click();
    await expect(t27.locator('.issues-ref')).toHaveText('#12 closed');
    await expect(s24.locator('.issues-ref')).toHaveText('#12 closed');
    await expect(rows).toHaveCount(2);
    expect(ghCalls().filter((c) => c.startsWith('issue view'))).toEqual([
      'issue view 12 -R https://github.com/example/issues-repo --json number,state,url',
    ]);
    await t27.locator('.issues-ref').click();
    await expect
      .poll(() => opened(app))
      .toContain('https://github.com/example/issues-repo/issues/12');

    // Logged out: the section says so, with the command that fixes it, and no dialog. The list stays.
    mode('logged-out');
    await issues(page).getByRole('button', { name: 'Refresh issues' }).click();
    await expect(issues(page).getByRole('status')).toContainText(
      /gh isn’t logged in to github\.com\. Run gh auth login in a terminal, then refresh\. Showing the list as of .+\./,
    );
    await expect(issues(page).getByRole('status').locator('code')).toHaveText('gh auth login');
    await expect(rows).toHaveCount(2);
    expect(await asked(app)).toEqual([]);

    // Offline: the last list stays, marked with its time.
    mode('offline');
    await issues(page).getByRole('button', { name: 'Refresh issues' }).click();
    await expect(issues(page).getByRole('status')).toContainText(
      /Can’t reach github\.com\. Showing the list as of .+\./,
    );
    await expect(rows).toHaveCount(2);

    // Back online.
    mode('ok');
    await issues(page).getByRole('button', { name: 'Refresh issues' }).click();
    await expect(issues(page).getByRole('status')).toHaveCount(0);

    // P7: an issue the plan names has no Add to plan; one it doesn't starts a session in the repo's folder with the
    // plugin's add step typed, not sent.
    mode('ok');
    writeFileSync(join(fakeGh, 'list.json'), JSON.stringify(LIST));
    await issues(page).getByRole('button', { name: 'Refresh issues' }).click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(2).getByRole('button', { name: /to plan/ })).toHaveCount(0);
    // Shown on hover only, as Start is.
    const add = rows.nth(0).getByRole('button', { name: 'Add #42 to plan' });
    await page.mouse.move(0, 0);
    await expect(add).toBeHidden();
    await rows.nth(0).hover();
    await expect(add).toBeVisible();
    await add.click();
    await expect(page.getByRole('region', { name: 'Plans' })).toBeHidden();
    const terminal = page.locator('.session-terminal[data-session-key="s1"] .xterm-rows');
    await expect(terminal).toContainText('> /canopy:task add #42', { timeout: 10_000 });
    // A window that must pass (sprint 4.4, P8): typed, never sent; the fake would draw a new prompt after a line.
    await page.waitForTimeout(500);
    await expect(terminal).not.toContainText(/task add #42\s*>/);
  } finally {
    await app.close();
  }
});

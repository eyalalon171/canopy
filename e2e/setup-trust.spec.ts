/**
 * The setup script's trust beyond one *Setup* tab (sprint 5.26): *Trust this version* in one tab also runs every other
 * tab of that repo waiting on the same text (P1, T5-84), and the repo's settings page shows a script changed since the
 * user trusted it, with the change and *Trust this version*, which runs nothing there and answers the waiting tabs
 * (P2, P3, T5-79). The built app, its own app data and the fake `claude`.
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

import { expect, test, type Page } from '@playwright/test';

import { launchCanopy } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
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

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-trust-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** A script that leaves a mark in the repo's folder for each worktree it ran in, so a run is seen on disk. */
const version = (n: number) =>
  `#!/bin/sh\n# version ${String(n)}\ntouch "$CANOPY_REPO_PATH/ran-$(basename "$PWD")"\necho "setup v${String(n)}"\n`;

/** A repo with `.canopy/setup.sh` turned on at version 1, and Canopy's data for it; gives what the test needs. */
function repoWithSetup(name: string) {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, '.canopy'));
  const script = join(repo, '.canopy/setup.sh');
  writeFileSync(script, version(1), { mode: 0o755 });
  writeFileSync(join(repo, '.gitignore'), 'ran-*\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, `d-${name.slice(0, 2)}`); // short: the hook socket lives under it
  mkdirSync(data);
  const reposFile = join(data, 'repos.json');
  writeFileSync(
    reposFile,
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name,
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'none' },
          setupScript: '.canopy/setup.sh',
          setupTrusted: version(1),
        },
      ],
    }),
  );
  const trusted = () =>
    (JSON.parse(readFileSync(reposFile, 'utf8')) as { repos: { setupTrusted?: string }[] }).repos[0]
      ?.setupTrusted;
  const ran = (folder: string) => existsSync(join(repo, `ran-${folder}`));
  return { repo, script, data, trusted, ran };
}

/** The page's helpers for sessions, their terminals and asks. */
function helpers(page: Page) {
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const asks = page.getByRole('region', { name: 'A session asks you' });
  /** Starts sessions in new worktrees on `branches` from s1's one `start_sessions` ask, confirmed. */
  const start = async (...branches: string[]) => {
    const sessions = branches.map((branch) => ({
      where: 'new_worktree',
      branch,
      prompt: `prompt ${branch}`,
    }));
    await type('s1', `api start_sessions ${JSON.stringify({ sessions })}`);
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(asks).toHaveCount(0);
  };
  return { session, terminal, start };
}

test('one Trust this version runs every Setup tab waiting on the same text (P1)', async () => {
  const { repo, script, data, trusted, ran } = repoWithSetup('trust-repo');
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-p1'),
  });
  const { session, terminal, start } = helpers(page);
  // Each waiting tab has its ask; the shown one is the selected session's.
  const setupAsk = page
    .getByRole('region', { name: 'The setup script changed' })
    .filter({ visible: true });

  try {
    await page.getByRole('button', { name: 'New session in trust-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');

    // A pulled change, then a batch of two: both worktrees' setup asks, and neither runs.
    writeFileSync(script, version(2));
    await start('task-t1-1-a', 'task-t1-2-b');
    await expect(session('s2').locator('.setup-mark.asks')).toHaveText('setup changed');
    await expect(session('s3').locator('.setup-mark.asks')).toHaveText('setup changed');
    expect(ran('trust-repo-t1-1') || ran('trust-repo-t1-2')).toBe(false);

    // Trust in one runs both: the other's mark goes within 2 s, with no answer of its own, and each first command
    // follows once its setup passed.
    await session('s2').locator('.setup-mark.asks').click();
    await expect(setupAsk.locator('.diff-view')).toContainText('version 2');
    await setupAsk.getByRole('button', { name: 'Trust this version' }).click();
    await expect(session('s3').locator('.setup-mark.asks')).toHaveCount(0, { timeout: 2000 });
    await expect(terminal('s2')).toContainText('prompt argument: prompt task-t1-1-a', {
      timeout: 15_000,
    });
    await expect(terminal('s3')).toContainText('prompt argument: prompt task-t1-2-b', {
      timeout: 15_000,
    });
    expect(ran('trust-repo-t1-1')).toBe(true);
    expect(ran('trust-repo-t1-2')).toBe(true);
    expect(trusted()).toBe(version(2));
  } finally {
    await app.close();
  }
});

test('the repo’s settings show the change and trust it, running nothing there (P2, P3)', async () => {
  const { repo, script, data, trusted, ran } = repoWithSetup('settings-repo');
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-p2'),
  });
  const { session, terminal, start } = helpers(page);
  const settings = page.getByRole('region', { name: 'Settings' });
  const status = settings.getByTestId('setup-trust-status');
  const change = settings.getByRole('region', { name: "The setup script's change" });
  const openRepoSettings = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'settings-repo', exact: true })
      .click();
  };
  const closeSettings = async () => {
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await expect(settings).toBeHidden();
  };

  try {
    await page.getByRole('button', { name: 'New session in settings-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');

    // Unchanged: trusted, and nothing else.
    await openRepoSettings();
    await expect(status).toHaveText('Trusted');
    await expect(change).toHaveCount(0);
    await closeSettings();

    // A pulled change; a worktree started now waits on it.
    writeFileSync(script, version(2));
    await start('task-t1-1-waits');
    await expect(session('s2').locator('.setup-mark.asks')).toHaveText('setup changed');

    // The settings page shows it, with the change from the trusted version.
    await openRepoSettings();
    await expect(status).toHaveText('Changed since you trusted it');
    await expect(change.locator('.diff-view')).toHaveAttribute('data-loaded', 'true');
    await expect(change.locator('.diff-view')).toContainText('version 2');

    // Changed again since the page read it: refused, and the new change shows.
    writeFileSync(script, version(3));
    await change.getByRole('button', { name: 'Trust this version' }).click();
    await expect(settings.getByRole('alert')).toHaveText(
      'It changed again; here is the new change.',
    );
    await expect(change.locator('.diff-view')).toContainText('version 3');
    expect(trusted()).toBe(version(1));

    // The waiting tab showed version 2, so trusting version 3 leaves it waiting; it runs nothing here.
    await change.getByRole('button', { name: 'Trust this version' }).click();
    await expect(status).toHaveText('Trusted');
    await expect(change).toHaveCount(0);
    expect(trusted()).toBe(version(3));
    // A window that must pass (sprint 4.4, P8): the trust runs nothing in the waiting tab.
    await page.waitForTimeout(500);
    expect(ran('settings-repo-t1-1')).toBe(false);
    await closeSettings();
    await expect(session('s2').locator('.setup-mark.asks')).toHaveText('setup changed');

    // The next worktree's setup runs with no ask.
    await start('task-t1-2-runs');
    await expect(terminal('s3')).toContainText('prompt argument: prompt task-t1-2-runs', {
      timeout: 15_000,
    });
    await expect(session('s3').locator('.setup-mark.asks')).toHaveCount(0);
    expect(ran('settings-repo-t1-2')).toBe(true);

    // A trust from the settings answers the tabs waiting on its text: back to version 2, which s2 showed.
    writeFileSync(script, version(2));
    await openRepoSettings();
    await expect(status).toHaveText('Changed since you trusted it');
    await change.getByRole('button', { name: 'Trust this version' }).click();
    await expect(status).toHaveText('Trusted');
    await expect(settings).toContainText('One waiting Setup tab runs it now.');
    await closeSettings();
    await expect(session('s2').locator('.setup-mark.asks')).toHaveCount(0, { timeout: 2000 });
    await expect(terminal('s2')).toContainText('prompt argument: prompt task-t1-1-waits', {
      timeout: 15_000,
    });
    expect(ran('settings-repo-t1-1')).toBe(true);
  } finally {
    await app.close();
  }
});

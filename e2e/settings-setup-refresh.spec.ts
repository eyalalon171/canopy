/**
 * The repo's settings page reads its setup script's trust again while it is open (T5-90): when the window regains
 * focus, where the file may have changed on disk, and when a trust given in a *Setup* tab answered another waiting tab.
 * Before, it read the trust only when it opened. The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import type { CanopyApi } from '../src/shared/api';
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
  workLink = mkdtempSync(join(tmpdir(), 'cnp-refresh-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const version = (n: number) => `#!/bin/sh\n# version ${String(n)}\necho "setup v${String(n)}"\n`;

/** A repo with `.canopy/setup.sh` turned on and trusted at version 1, and Canopy's data for it. */
function repoWithSetup(name: string) {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  mkdirSync(join(repo, '.canopy'));
  const script = join(repo, '.canopy/setup.sh');
  writeFileSync(script, version(1), { mode: 0o755 });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, `d-${name.slice(0, 2)}`); // short: the hook socket lives under it
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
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
  return { repo, script, data };
}

/** The repo's settings page, opened as its own button does, and its trust's status and change. */
function settingsOf(page: Page, name: string) {
  const settings = page.getByRole('region', { name: 'Settings' });
  return {
    settings,
    status: settings.getByTestId('setup-trust-status'),
    change: settings.getByRole('region', { name: "The setup script's change" }),
    open: async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page
        .getByRole('navigation', { name: 'Settings pages' })
        .getByRole('button', { name, exact: true })
        .click();
    },
  };
}

test('the open settings page reads the script again when the window regains focus', async () => {
  const { repo, script, data } = repoWithSetup('focus-repo');
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-focus'),
  });
  const { status, change, open } = settingsOf(page, 'focus-repo');

  try {
    await open();
    await expect(status).toHaveText('Trusted');

    // Edited on disk while the page shows (an editor, a pull); the window then comes back. A hidden window gets no
    // focus from the system, so the test sends the event the window gets.
    writeFileSync(script, version(2));
    await page.evaluate(() =>
      (globalThis as unknown as EventTarget).dispatchEvent(new Event('focus')),
    );
    await expect(status).toHaveText('Changed since you trusted it');
    await expect(change.locator('.diff-view')).toContainText('version 2');

    // Back to the trusted text: trusted again, and the change goes.
    writeFileSync(script, version(1));
    await page.evaluate(() =>
      (globalThis as unknown as EventTarget).dispatchEvent(new Event('focus')),
    );
    await expect(status).toHaveText('Trusted');
    await expect(change).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a trust in a Setup tab that answers another tab reaches the open settings page', async () => {
  const { repo, script, data } = repoWithSetup('answer-repo');
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-answer'),
  });
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const { settings, status, open } = settingsOf(page, 'answer-repo');

  try {
    await page.getByRole('button', { name: 'New session in answer-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');

    // A pulled change, then two worktrees from one confirmed ask: both setup tabs wait on version 2.
    writeFileSync(script, version(2));
    const sessions = ['task-t1-1-a', 'task-t1-2-b'].map((branch) => ({
      where: 'new_worktree',
      branch,
      prompt: `prompt ${branch}`,
    }));
    await session('s1').click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.type(`api start_sessions ${JSON.stringify({ sessions })}`);
    await page.keyboard.press('Enter');
    const asks = page.getByRole('region', { name: 'A session asks you' });
    await asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(asks).toHaveCount(0);
    await expect(session('s2').locator('.setup-mark.asks')).toHaveText('setup changed');
    await expect(session('s3').locator('.setup-mark.asks')).toHaveText('setup changed');

    // The first worktree's session id, as the session API gives it.
    await session('s1').click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.type('api sessions');
    await page.keyboard.press('Enter');
    const listed = /branch=task-t1-1-a .*?id=([0-9a-f-]{36})/;
    await expect(terminal('s1')).toContainText(listed);
    const id = listed.exec((await terminal('s1').textContent()) ?? '')?.[1] ?? '';
    expect(id).not.toBe('');

    await open();
    await expect(status).toHaveText('Changed since you trusted it');

    // The first worktree's Setup tab trusts version 2, by the call its own *Trust this version* makes: the settings
    // page covers the tabs, so this stands in for a tab no longer behind it. Main answers the second tab, and the page
    // hears it with no focus of its own.
    await page.evaluate(
      (sessionId) =>
        (globalThis as unknown as { canopy: CanopyApi }).canopy.answerSetup({
          sessionId,
          answer: 'trust',
          cols: 80,
          rows: 24,
        }),
      id,
    );
    await expect(status).toHaveText('Trusted');
    await expect(settings.getByRole('region', { name: "The setup script's change" })).toHaveCount(
      0,
    );
  } finally {
    await app.close();
  }
});

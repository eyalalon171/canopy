/**
 * A failed startup says why and quits (T1-13), rather than running on with no window and nothing logged. The built
 * app is started hidden with an app data folder too long for its hook socket (sprint 5.2's failure): it has to exit
 * with an error, naming the step. Started directly rather than through Playwright, which waits for a window that never
 * comes; hidden, so Canopy writes to stderr only and no error box opens on the screen.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { FAKE_AGENT, launchCanopy, PACKAGED, ROOT } from './app';

let work = '';

test.beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'cnp-start-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

interface Exit {
  readonly code: number | null;
  readonly stderr: string;
}

/** Starts the built app with `env` added, and resolves when it exits; rejects if it is still running after `ms`. */
function runUntilExit(env: Record<string, string>, ms: number): Promise<Exit> {
  const inherited: Record<string, string> = {};
  // As `launchCanopy`: never a running Canopy's dev server, nor Claude Code's own variables.
  for (const [key, value] of Object.entries(process.env)) {
    if (
      value !== undefined &&
      key !== 'CLAUDECODE' &&
      !key.startsWith('CLAUDE_CODE_') &&
      key !== 'ELECTRON_RENDERER_URL' &&
      key !== 'ELECTRON_RUN_AS_NODE'
    )
      inherited[key] = value;
  }
  const electron = createRequire(import.meta.url)('electron') as string;
  const child =
    PACKAGED === ''
      ? spawn(electron, ['.'], { cwd: ROOT, env: { ...inherited, ...env } })
      : spawn(PACKAGED, [], { env: { ...inherited, ...env } });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Canopy was still running after ${String(ms)} ms. stderr:\n${stderr}`));
    }, ms);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

test('startup: an app data folder too long for the hook socket says why and quits', async () => {
  // Past the 103 bytes a Unix socket's path may take, once `run/hooks-<pid>.sock` is added.
  const data = join(work, 'a'.repeat(100));
  mkdirSync(data);
  const { code, stderr } = await runUntilExit(
    { CANOPY_USER_DATA_DIR: data, CANOPY_HIDE_WINDOW: '1', SHELL: '/bin/sh' },
    30_000,
  );
  expect(code).toBe(1);
  expect(stderr).toContain("Canopy couldn't start.");
  expect(stderr).toContain(
    'While opening the hook socket: hook socket path is too long for a Unix socket',
  );
});

/**
 * First-run checks (sprint 4.3, P3, P4): with no repo listed, the empty pane says whether `claude` is installed and
 * signed in, and whether git and `gh` are there. The fake `claude` answers `--version` and `auth status --json` as
 * Claude Code 2.1.346 did (P1).
 */
test('first run: an empty data folder shows the checks passing, and goes once a repo is added', async () => {
  const repo = join(work, 'first-repo');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const { app, page } = await launchCanopy({
    data: join(work, 'data-ok'),
    pick: repo,
    claudeConfigDir: join(work, 'claude-config'),
  });
  try {
    const pane = page.getByRole('region', { name: 'Before you start' });
    const row = (id: string) => pane.locator(`.first-run-check[data-check="${id}"]`);
    for (const id of ['agent', 'signIn', 'git', 'gh']) await expect(row(id)).toHaveClass(/\bok\b/);
    await expect(row('agent')).toContainText('2.1.337 (Claude Code)');
    await expect(row('signIn')).toContainText('Signed in.');
    await expect(row('gh')).toContainText('(optional)');
    await expect(pane).toContainText('All set.');
    // A way to the guide (P2); not clicked, as it opens the machine's browser.
    await expect(pane.getByRole('button', { name: 'User guide' })).toBeVisible();
    await expect(pane.getByRole('button', { name: /^Copy/ })).toHaveCount(0);

    // A repo listed: the checks give way to what's next (P2's hint), and don't run again on their own.
    await page.getByRole('button', { name: 'Add repository…' }).click();
    await expect(page.locator('.repo-name')).toHaveText(['first-repo']);
    await expect(pane).toHaveCount(0);
    await expect(page.locator('.pane-empty .empty')).toHaveText(
      'Click + beside a repository to start a Claude session in it.',
    );
  } finally {
    await app.close();
  }
});

test('first run: without claude on the PATH, says so with its fix, and Check again clears it', async () => {
  // A PATH with only the system's folders and an empty one of ours, and no login shell to find more in.
  const bin = join(work, 'bin');
  mkdirSync(bin);
  const { app, page } = await launchCanopy({
    data: join(work, 'data-missing'),
    pick: work,
    claudeConfigDir: join(work, 'claude-config'),
    bin,
    env: { PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, SHELL: '/usr/bin/false' },
  });
  try {
    // The clipboard is the machine's own: a copy is recorded instead.
    await app.evaluate(({ clipboard }) => {
      const g = globalThis as unknown as { __copied: string[] };
      g.__copied = [];
      clipboard.writeText = (text: string) => {
        g.__copied.push(text);
        return Promise.resolve();
      };
    });
    const pane = page.getByRole('region', { name: 'Before you start' });
    const row = (id: string) => pane.locator(`.first-run-check[data-check="${id}"]`);
    await expect(row('agent')).toHaveClass(/\bfailed\b/);
    await expect(row('agent')).toContainText("claude wasn't found on your PATH.");
    await expect(row('agent').locator('code')).toHaveText(
      'curl -fsSL https://claude.ai/install.sh | bash',
    );
    await expect(row('signIn')).toHaveClass(/\bunknown\b/);
    await expect(pane).not.toContainText('All set.');

    await row('agent').getByRole('button', { name: /^Copy/ }).click();
    await expect(row('agent').getByRole('button', { name: /^Copy/ })).toHaveText('Copied');
    expect(
      await app.evaluate(() => (globalThis as unknown as { __copied: string[] }).__copied),
    ).toEqual(['curl -fsSL https://claude.ai/install.sh | bash']);

    // Installed now: *Check again* finds it, and it's signed in.
    symlinkSync(join(FAKE_AGENT, 'claude'), join(bin, 'claude'));
    await pane.getByRole('button', { name: 'Check again' }).click();
    await expect(row('agent')).toHaveClass(/\bok\b/);
    await expect(row('signIn')).toHaveClass(/\bok\b/);
    await expect(row('agent').getByRole('button', { name: /^Copy/ })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

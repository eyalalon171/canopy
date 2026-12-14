/**
 * Project settings (sprint 7.5): a repo's *Permission mode*, which every session Canopy starts in it gets as
 * `--permission-mode` (P1, P2), and its *Spend figure a day*, whose passing *Activity* logs once (P5, P6). Set in the
 * window and read in main, so tested across both (`CLAUDE.md` → *A value that crosses*). The built app, its own app
 * data and the fake `claude`, which shows any flag it doesn't know as `extra args:`.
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

import { expect, test } from '@playwright/test';

import { launchCanopy } from './app';

let workLink = '';
let work = '';

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-ps-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** The local day `at` falls in, as *Activity* names its files. */
function dayOf(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The spend rows *Activity* kept today. */
function spendRows(data: string): Record<string, unknown>[] {
  const file = join(data, 'activity', `${dayOf(Date.now())}.jsonl`);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((r) => r['kind'] === 'window' && r['action'] === 'spend');
}

test('a repo’s permission mode reaches its sessions, and its spend figure passed is logged once (P1, P2, P5, P6)', async () => {
  test.setTimeout(60_000);
  const repo = join(work, 'ps-repo');
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  const data = join(workLink, 'data');
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'ps-repo',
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
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const openRepoSettings = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'ps-repo' })
      .click();
  };
  const mode = page.getByLabel('Permission mode');
  const figure = page.getByLabel('Spend figure a day');

  try {
    // P1, P5: set on the repo's page; a refused figure says why and saves nothing.
    await openRepoSettings();
    await expect(mode).toHaveValue('default');
    await mode.selectOption('acceptEdits');
    await figure.fill('1.234');
    await figure.press('Enter');
    await expect(page.getByRole('alert')).toContainText('at most two decimals');
    await figure.fill('$0.25');
    await figure.press('Enter');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(figure).toHaveValue('0.25');
    const saved = JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as {
      projects: unknown;
    };
    expect(saved.projects).toEqual({
      permissionModes: { [repo]: 'acceptEdits' },
      spendFigures: { [repo]: 0.25 },
    });
    await page.getByRole('button', { name: 'Close Settings' }).click();

    // P2: a session started in the repo gets the flag.
    await page.getByRole('button', { name: 'New session in ps-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await expect(terminal('s1')).toContainText('extra args: --permission-mode acceptEdits');

    // P6: today's spend passes the figure: one row in Activity, and nothing else changes.
    await type('s1', 'prompt hello');
    await type('s1', 'usage 10 0.5');
    await page.getByRole('button', { name: 'Activity', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Activity' })).toContainText(
      "Spend · Spend today $0.50 passed this project's figure, $0.25",
    );
    await expect.poll(() => spendRows(data).length, { timeout: 5_000 }).toBe(1);
    expect(spendRows(data)[0]?.['repoPath']).toBe(repo);
    // A later report the same day adds no row: the card's % shows it was taken in first.
    await page.getByRole('button', { name: 'Activity', exact: true }).click();
    await type('s1', 'usage 12 0.8');
    await expect(session('s1').locator('.usage-percent')).toHaveText('12%');
    expect(spendRows(data)).toHaveLength(1);

    // P1, P2: back to Your default, a new session gets no flag.
    await openRepoSettings();
    await mode.selectOption('default');
    await expect(mode).toHaveValue('default');
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in ps-repo' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await expect(terminal('s2')).not.toContainText('extra args');
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

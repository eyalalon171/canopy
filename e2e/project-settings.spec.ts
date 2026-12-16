/**
 * Project settings (sprint 7.5): a repo's *Permission mode*, which every session Canopy starts in it gets as
 * `--permission-mode` (P1, P2), and its *Spend figure a day*, whose passing *Activity* logs once (P5, P6) and the
 * sidebar and *Fly* mark while it holds (T7-4); an edit typed while a save is on the way is kept (T7-9). Set in the
 * window and read in main, so tested across both (`CLAUDE.md` → *A value that crosses*). The built app, its own app
 * data and the fake `claude`, which shows any flag it doesn't know as `extra args:`. A repo's *Ask with options*
 * (T5-116), whose line the fake shows as `appended:` by its first words and its count of lines.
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

import { expect, test, type ElectronApplication } from '@playwright/test';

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

/**
 * T7-9: holds main's answer to the window's next spend figure save until `release`, so a test can type while it is on
 * the way. It wraps the handler main registered (Electron keeps them in `ipcMain`'s own map) and puts it back after.
 */
async function holdFigureSave(app: ElectronApplication) {
  await app.evaluate(({ ipcMain }, channel) => {
    type Handler = (...args: unknown[]) => unknown;
    const own = ipcMain as unknown as { _invokeHandlers: Map<string, Handler> };
    const real = own._invokeHandlers.get(channel);
    if (real === undefined) throw new Error(`no handler for ${channel}`);
    const g = globalThis as { __figureRelease?: () => void; __figureDone?: boolean };
    const gate = new Promise<void>((resolve) => {
      g.__figureRelease = resolve;
    });
    g.__figureDone = false;
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (...args: unknown[]) => {
      await gate;
      try {
        return await real(...args);
      } finally {
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel, real);
        g.__figureDone = true;
      }
    });
  }, 'projects:set-spend-figure');
  return {
    release: async () => {
      await app.evaluate(() => {
        (globalThis as { __figureRelease?: () => void }).__figureRelease?.();
      });
      await expect
        .poll(() => app.evaluate(() => (globalThis as { __figureDone?: boolean }).__figureDone))
        .toBe(true);
    },
  };
}

test('a repo’s permission mode reaches its sessions, and its spend figure passed is logged once and marked (P1, P2, P5, P6, T7-4, T7-9)', async () => {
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
      askInText: {}, // T5-116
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
      'Spend · ps-repo spent $0.50 today, past its figure of $0.25',
    );
    await expect.poll(() => spendRows(data).length, { timeout: 5_000 }).toBe(1);
    expect(spendRows(data)[0]?.['repoPath']).toBe(repo);
    // A later report the same day adds no row: the card's % shows it was taken in first.
    await page.getByRole('button', { name: 'Activity', exact: true }).click();
    await type('s1', 'usage 12 0.8');
    await expect(session('s1').locator('.usage-percent')).toHaveText('12%');
    expect(spendRows(data)).toHaveLength(1);

    // T7-4: past its figure, the repo is marked in the sidebar and in Fly, with today's spend as main last worked it
    // out; from main's own check, so across main and the window.
    const past = 'ps-repo spent $0.80 today, past its figure of $0.25';
    const repoRow = page.locator(`.repo[data-repo="${repo}"] .repo-row`);
    await expect(repoRow.getByRole('img', { name: past })).toHaveText('$');
    await page.getByRole('button', { name: /^Fly:/ }).click();
    const fly = page.getByRole('region', { name: 'Fly' });
    await expect(fly.locator('.fly-repo-head').getByRole('img', { name: past })).toBeVisible();
    await fly.getByRole('button', { name: 'Close Fly' }).click();

    // T7-9: an edit typed while the figure's save is on the way stays a draft once the save ends, so Esc undoes it
    // and Settings stays open.
    await openRepoSettings();
    const held = await holdFigureSave(app);
    await figure.fill('1');
    await figure.press('Enter');
    await figure.pressSequentially('0');
    await expect(figure).toHaveValue('10');
    await held.release();
    // The save's answer reaches the window ahead of a later call's (one channel, in order), and a window that must
    // pass for React to draw what it set.
    // (The e2e project has no DOM types, so `window.canopy` is reached as a global.)
    await page.evaluate(() =>
      (globalThis as unknown as { canopy: { spendMarks(): Promise<unknown> } }).canopy.spendMarks(),
    );
    await page.waitForTimeout(200);
    await expect(figure).toHaveValue('10');
    await figure.press('Escape');
    await expect(figure).toHaveValue('1');
    await expect(figure).toBeVisible();
    expect(
      (
        JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as {
          projects: { spendFigures: Record<string, number> };
        }
      ).projects.spendFigures,
    ).toEqual({ [repo]: 1 });
    await page.getByRole('button', { name: 'Close Settings' }).click();
    // T7-4: a figure raised past today's spend takes the mark away.
    await expect(repoRow.getByRole('img', { name: /spent/ })).toHaveCount(0);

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

test('a repo’s Ask with options gives its sessions the ask line, with the user’s own appended prompt after it, until turned off (T5-116)', async () => {
  test.setTimeout(30_000);
  const repo = join(work, 'ask-repo');
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  const data = join(workLink, 'data-ask');
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'ask-repo',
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
  // The user's own extra arguments carry an appended prompt of their own: `claude` keeps only the last such flag, so
  // the adapter passes it after the line, in the one flag.
  writeFileSync(
    join(data, 'settings.json'),
    JSON.stringify({
      version: 1,
      agents: { claude: { path: '', args: '--append-system-prompt=Brief.', taskTools: 'on' } },
    }),
  );

  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-ask'),
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const openRepoSettings = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'ask-repo' })
      .click();
  };
  const ask = page.getByLabel('Ask with options');
  const askInText = () =>
    (
      JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as {
        projects?: { askInText?: unknown };
      }
    ).projects?.askInText;

  try {
    // On by default: a session gets the line, the user's own prompt after it, and no extra argument for it.
    await page.getByRole('button', { name: 'New session in ask-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await expect(terminal('s1')).toContainText(
      /appended: Canopy shows your questions to the user\s+\(3 lines\)/,
    );
    await expect(terminal('s1')).not.toContainText('extra args');

    // Off on the repo's page: saved in Canopy's settings, and the next session gets the user's arguments as they are.
    await openRepoSettings();
    await expect(ask).toBeChecked();
    // A click, then the state: the box shows what main saved, once the settings come back.
    await ask.click();
    await expect(ask).not.toBeChecked();
    await expect.poll(askInText).toEqual({ [repo]: true });
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in ask-repo' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await expect(terminal('s2')).toContainText('extra args: --append-system-prompt=Brief.');
    await expect(terminal('s2')).not.toContainText('appended:');

    // On again: the entry goes.
    await openRepoSettings();
    await ask.click();
    await expect(ask).toBeChecked();
    await expect.poll(askInText).toEqual({});
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

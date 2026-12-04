/**
 * Canopy end to end (sprint 1.2, P10): the built app, its own temporary app data, and a fake `claude`
 * (`e2e/fake-agent/claude`) first on PATH that sends real hook payloads through the real `nc` forwarder.
 * Native dialogs are stubbed in the main process before anything is clicked.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const FAKE_AGENT = join(ROOT, 'e2e', 'fake-agent');

interface Run {
  readonly app: ElectronApplication;
  readonly page: Page;
}

let work = '';
let repo = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-e2e-'));
  repo = join(work, 'demo-repo');
  execFileSync('git', ['init', '-q', repo]);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

async function launch(): Promise<Run> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'CLAUDECODE' && !key.startsWith('CLAUDE_CODE_'))
      env[key] = value;
  }
  const app = await electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: {
      ...env,
      PATH: `${FAKE_AGENT}${delimiter}${env['PATH'] ?? ''}`,
      CANOPY_USER_DATA_DIR: join(work, 'data'),
      CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
    },
  });
  // Stub every native dialog before any click; record what they asked. Answers come from `__answers`.
  await app.evaluate(({ dialog }, folder) => {
    const g = globalThis as unknown as { __asked: string[]; __answers: number[] };
    g.__asked = [];
    g.__answers = [];
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    dialog.showMessageBox = (...args: unknown[]) => {
      const options = args.find((a) => typeof a === 'object' && a !== null && 'message' in a) as
        { message: string } | undefined;
      g.__asked.push(options?.message ?? '');
      return Promise.resolve({ response: g.__answers.shift() ?? 0, checkboxChecked: false });
    };
  }, repo);
  const page = await app.firstWindow();
  return { app, page };
}

const asked = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { __asked: string[] }).__asked);
const answerNext = (app: ElectronApplication, response: number) =>
  app.evaluate((_e, r) => {
    (globalThis as unknown as { __answers: number[] }).__answers.push(r);
  }, response);

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);

/** Types a line into the selected session's terminal, as the user would. */
async function type(page: Page, key: string, line: string): Promise<void> {
  await terminal(page, key).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

test('sessions, lights, switching, stop and quit, and repos kept across a restart', async () => {
  const first = await launch();
  const { app, page } = first;

  await page.getByRole('button', { name: 'Add repository…' }).click();
  await expect(page.locator('.repo-name')).toHaveText(['demo-repo']);

  // Two sessions in the same folder: the second asks where to run (sprint 1.4), and, started in the repo's own
  // folder anyway, says it shares it. This repo has no commits, so a new worktree isn't offered.
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('fake agent ready');
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in demo-repo' });
  await expect(where.getByRole('radio', { name: /New worktree/ })).toBeDisabled();
  await expect(where.getByText('A session is already running there')).toBeVisible();
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(where).toBeHidden();
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
  await expect(page.locator('.pane-header .note')).toContainText(
    'Another session is running in this folder',
  );

  // Lights follow the hooks: working → needs you → working → finished (unseen) → idle (seen).
  await session(page, 's1').locator('.session-select').click();
  await type(page, 's1', 'work');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await expect(session(page, 's1').locator('.session-label')).toHaveText('work on the fake task');
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  await type(page, 's1', 'allow');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await type(page, 's1', 'later');
  await session(page, 's2').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'finished');
  await session(page, 's1').locator('.session-select').click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');

  // An interrupt fires no hook: the registry going busy → idle ends the turn (ADR 0003).
  await type(page, 's1', 'work');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'working');
  await type(page, 's1', 'busy');
  await page.waitForTimeout(600);
  await type(page, 's1', 'interrupt');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle', { timeout: 2_000 });

  // Esc on a permission prompt fires no hook: the registry going waiting → idle ends it.
  await type(page, 's1', 'work');
  await type(page, 's1', 'ask');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');
  await page.waitForTimeout(600);
  await type(page, 's1', 'escape');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle', { timeout: 2_000 });

  // Background work after the turn: its own light; the wake-up prompt isn't the user's, so the label stays.
  await type(page, 's1', 'work');
  await type(page, 's1', 'bg');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'background');
  await type(page, 's1', 'bgdone');
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
  await expect(session(page, 's1').locator('.session-label')).toHaveText('work on the fake task');

  // Scrollback survives a switch: 300 lines, switch away and back, scroll to the top.
  await type(page, 's1', 'scroll');
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('line 300');
  await session(page, 's2').locator('.session-select').click();
  await expect(terminal(page, 's1')).toHaveClass(/hidden/);
  await session(page, 's1').locator('.session-select').click();
  await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText('line 300');
  await terminal(page, 's1').hover();
  // xterm scrolls a few lines per wheel event: scroll up until the first line shows.
  const rows = terminal(page, 's1').locator('.xterm-rows');
  for (let i = 0; i < 200 && !((await rows.textContent()) ?? '').includes('line 001'); i++) {
    await page.mouse.wheel(0, -1_000);
  }
  await expect(rows).toContainText('line 001');

  // Stop asks first; the session ends and says so.
  await answerNext(app, 0);
  await session(page, 's1').getByRole('button', { name: 'Stop' }).click();
  await expect(session(page, 's1')).toHaveAttribute('data-light', 'exited');
  await expect(page.locator('.pane-header .exited')).toHaveText('stopped');
  expect(await asked(app)).toEqual(['End this session?']);
  await session(page, 's1').getByRole('button', { name: 'Remove' }).click();
  await expect(session(page, 's1')).toHaveCount(0);

  // Quitting while a session is working asks first: Cancel keeps Canopy open, Quit ends it.
  await type(page, 's2', 'work');
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
  await answerNext(app, 1);
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await expect.poll(() => asked(app)).toHaveLength(2);
  expect((await asked(app))[1]).toBe('1 session is still running. Quit and end it?');
  await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
  await answerNext(app, 0);
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;

  // The repo is still listed after a restart; nothing else was saved.
  const saved = JSON.parse(readFileSync(join(work, 'data', 'repos.json'), 'utf8')) as unknown;
  expect(saved).toEqual({
    version: 2,
    repos: [
      {
        path: expect.stringContaining('demo-repo') as unknown,
        name: 'demo-repo',
        worktrees: 'ask',
      },
    ],
  });
  const second = await launch();
  await expect(second.page.locator('.repo-name')).toHaveText(['demo-repo']);
  await expect(second.page.locator('.session')).toHaveCount(0);
  await second.app.close();
});

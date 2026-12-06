/**
 * The README's screenshots (sprint 4.2, P3): a demo scene in the hidden built app, with its own temporary app data
 * and the e2e fake `claude`. The selected session's Claude tab replays a screen captured from the real `claude`
 * (`e2e/fake-agent/screens/`); everything else is the real window. Demo repos and commits only, so no image shows
 * anything of the machine that made it.
 *
 *   pnpm build && pnpm exec playwright test -c tools/screenshots
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT } from '../../e2e/app';

const IMAGES = join(ROOT, 'docs', 'images');
/** The window's content size. The captured Claude screen was drawn at this size; another would wrap it wrongly. */
const SIZE = { width: 1280, height: 800 };

let work = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  work = mkdtempSync(join(tmpdir(), 'cnp-shots-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

const HOUR = 3600;

/** git as a demo author, with commit times `hoursAgo` before now. */
function git(cwd: string, args: readonly string[], hoursAgo = 0): string {
  const when = `${String(Math.floor(Date.now() / 1000) - hoursAgo * HOUR)} +0000`;
  return execFileSync(
    'git',
    ['-c', 'user.name=Demo', '-c', 'user.email=demo@example.com', ...args],
    {
      cwd,
      env: { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when },
    },
  ).toString();
}

function write(repo: string, path: string, text: string): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
}

function commit(repo: string, message: string, hoursAgo: number): void {
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', message], hoursAgo);
}

/** A small CLI with some history, pushed to a local `origin` but for its last commit. */
function weatherCli(): string {
  const repo = join(work, 'weather-cli');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  write(
    repo,
    'package.json',
    JSON.stringify(
      { name: 'weather-cli', version: '0.3.0', type: 'module', bin: { weather: 'src/cli.ts' } },
      null,
      2,
    ) + '\n',
  );
  write(repo, 'README.md', '# weather-cli\n\nToday’s weather for a city, in the terminal.\n');
  write(repo, 'src/cli.ts', CLI);
  write(repo, 'src/forecast.ts', FORECAST);
  commit(repo, 'first forecast', 30);
  write(repo, '.gitignore', 'node_modules\n');
  commit(repo, 'ignore node_modules', 26);
  write(
    repo,
    'README.md',
    '# weather-cli\n\nToday’s weather for a city, in the terminal.\n\n    weather Lisbon\n',
  );
  commit(repo, 'usage in the README', 5);
  const origin = join(work, 'origin', 'weather-cli.git');
  git(work, ['init', '-q', '--bare', origin]);
  git(repo, ['remote', 'add', 'origin', origin]);
  git(repo, ['push', '-q', '-u', 'origin', 'main']);
  write(repo, 'src/forecast.ts', FORECAST.replace('api.example.com', 'weather.example.com'));
  commit(repo, 'move to the new API host', 2);
  return repo;
}

/** A second repo, so the sidebar shows two. */
function notesApp(): string {
  const repo = join(work, 'notes-app');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  write(repo, 'package.json', '{ "name": "notes-app", "private": true }\n');
  write(
    repo,
    'src/search.ts',
    'export const search = (notes: string[], q: string) => notes.filter((n) => n.includes(q));\n',
  );
  write(repo, 'src/tags.ts', 'export const tags = (note: string) => note.match(/#\\w+/g) ?? [];\n');
  commit(repo, 'notes, search and tags', 48);
  return repo;
}

const CLI = `#!/usr/bin/env node
import { forecast } from './forecast.ts';

const city = process.argv[2];
if (city === undefined) {
  console.error('usage: weather <city>');
  process.exit(1);
}

const today = await forecast(city);
console.log(\`\${city}: \${today.temperature.toFixed(1)}°C, \${today.summary}\`);
`;

const FORECAST = `export interface Day {
  readonly temperature: number; // °C
  readonly summary: string;
}

export async function forecast(city: string): Promise<Day> {
  const url = \`https://api.example.com/today?city=\${encodeURIComponent(city)}\`;
  const response = await fetch(url);
  return (await response.json()) as Day;
}
`;

/** What the worktree's session has changed so far: a three-day forecast. */
const FORECAST_DAYS = `export interface Day {
  readonly temperature: number; // °C
  readonly low: number; // °C
  readonly summary: string;
}

export async function forecast(city: string, days = 1): Promise<Day[]> {
  const url = \`https://weather.example.com/forecast?city=\${encodeURIComponent(city)}&days=\${String(days)}\`;
  const response = await fetch(url);
  const body = (await response.json()) as { days: Day[] };
  return body.days.slice(0, days);
}
`;

const TABLE = `import type { Day } from './forecast.ts';

/** One line per day: the date, the high and low, and the summary. */
export function table(days: readonly Day[], from: Date): string {
  return days
    .map((day, i) => {
      const date = new Date(from.getTime() + i * 86_400_000).toDateString().slice(0, 10);
      return \`\${date}  \${day.temperature.toFixed(0)}° / \${day.low.toFixed(0)}°  \${day.summary}\`;
    })
    .join('\\n');
}
`;

const session = (page: Page, key: string) => page.locator(`.session[data-session-key="${key}"]`);
const terminal = (page: Page, key: string) =>
  page.locator(`.session-terminal[data-session-key="${key}"]`);

/** Types a line into a session's terminal, which selects it. */
async function type(page: Page, key: string, line: string): Promise<void> {
  await terminal(page, key).click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

/** The folder picker answers with `folder` from now on. */
async function pick(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [f] });
  }, folder);
}

async function shot(page: Page, name: string): Promise<void> {
  // The mouse on the sidebar's empty space, below the sessions: a hovered pane shows its scrollbar.
  await page.mouse.move(110, 620);
  // Let fonts, Monaco and the last redraws settle, and a scrollbar shown by the last scroll fade.
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(IMAGES, `${name}.png`) });
}

test('screenshots', async () => {
  const weather = weatherCli();
  const notes = notesApp();
  mkdirSync(IMAGES, { recursive: true });

  const { app, page } = await launchCanopy({
    data: join(work, 'data'),
    pick: weather,
    claudeConfigDir: join(work, 'claude-config'),
    // Floating scrollbars, as most Macs show them.
    classicScrollbars: false,
  });
  try {
    await app.evaluate(({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    }, SIZE);

    // weather-cli: the session in the repo's own folder waits on a permission prompt (the captured screen).
    await page.getByRole('button', { name: 'Add repository…' }).click();
    await page.getByRole('button', { name: 'New session' }).click();
    await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
    await type(page, 's1', 'prompt Add a --units flag to src/cli.ts');
    await type(page, 's1', 'usage 11 0.04');
    await type(page, 's1', 'ask');
    await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');

    // A second session, in a new worktree, working on a three-day forecast.
    await page.getByRole('button', { name: 'New session' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New session in weather-cli' });
    await dialog.locator('input[name="worktree-name"]').fill('forecast');
    await dialog.getByRole('button', { name: 'Start' }).click();
    await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
    await type(page, 's2', 'usage 23 0.41');
    await type(page, 's2', 'prompt Show a three-day forecast with highs and lows');
    await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
    const tree = join(work, 'weather-cli-forecast');
    write(tree, 'src/forecast.ts', FORECAST_DAYS);
    write(tree, 'src/table.ts', TABLE);

    // notes-app: one finished and not yet seen, one in the background, one seen (idle).
    await pick(app, notes);
    await page.getByRole('button', { name: 'Add repository…' }).click();
    const notesRepo = page.locator('.repo').filter({ hasText: 'notes-app' });
    await notesRepo
      .getByRole('button', { name: /New session/ })
      .first()
      .click();
    await expect(session(page, 's3')).toHaveAttribute('data-light', 'idle');
    await type(page, 's3', 'prompt Fix the search box on narrow screens');
    await type(page, 's3', 'usage 38 1.27');
    await type(page, 's3', 'later');
    await notesRepo
      .getByRole('button', { name: /New session/ })
      .first()
      .click();
    const notesDialog = page.getByRole('dialog', { name: 'New session in notes-app' });
    await notesDialog.locator('input[name="worktree-name"]').fill('e2e-run');
    await notesDialog.getByRole('button', { name: 'Start' }).click();
    await expect(session(page, 's4')).toHaveAttribute('data-light', 'idle');
    await type(page, 's4', 'prompt Run the end-to-end tests and report back');
    await type(page, 's4', 'usage 7 0.12');
    await type(page, 's4', 'bg');
    await expect(session(page, 's4')).toHaveAttribute('data-light', 'background');
    await expect(session(page, 's3')).toHaveAttribute('data-light', 'finished');
    await notesRepo
      .getByRole('button', { name: /New session/ })
      .first()
      .click();
    await notesDialog.locator('input[name="worktree-name"]').fill('tag-tests');
    await notesDialog.getByRole('button', { name: 'Start' }).click();
    await expect(session(page, 's5')).toHaveAttribute('data-light', 'idle');
    await type(page, 's5', 'prompt Write tests for renaming a tag');
    await expect(session(page, 's5')).toHaveAttribute('data-light', 'working');
    await type(page, 's5', 'done');
    // Ended while on screen: seen, so idle.
    await expect(session(page, 's5')).toHaveAttribute('data-light', 'idle');
    // After `done`, whose own status line it replaces.
    await type(page, 's5', 'usage 15 0.33');
    await expect(session(page, 's5')).toContainText('15%');

    // The window, with the waiting session's Claude tab.
    await session(page, 's1').locator('.session-select').click();
    await type(page, 's1', 'screen edit-permission');
    await expect(terminal(page, 's1').locator('.xterm-rows')).toContainText(
      'Do you want to overwrite cli.ts?',
    );
    await shot(page, 'window');

    // The lights explained.
    await page.getByRole('button', { name: 'What the lights mean' }).click();
    await expect(page.getByRole('region', { name: 'What the lights mean' })).toBeVisible();
    await shot(page, 'lights');
    await page.keyboard.press('Escape');

    // Changes: the worktree's session, its diff, and the branch's history.
    await session(page, 's2').locator('.session-select').click();
    await page.getByRole('tab', { name: /^Changes/ }).click();
    await page.getByRole('button', { name: /^forecast\.ts/ }).click();
    await expect(page.locator('.diff-view[data-loaded="true"]')).toBeVisible();
    await shot(page, 'changes');

    // Files: the same folder as a tree, a file open.
    await page.getByRole('tab', { name: 'Files', exact: true }).click();
    const files = page.getByRole('tree', { name: 'Files' });
    await files.getByRole('treeitem', { name: /^src/ }).first().click();
    await files.getByRole('treeitem', { name: /^table\.ts/ }).click();
    await shot(page, 'files');

    // Settings.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
    await shot(page, 'settings');
  } finally {
    await app.close();
  }
});

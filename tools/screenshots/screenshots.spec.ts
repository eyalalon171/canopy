/**
 * The README's screenshots (sprint 4.2, P3): a demo scene in the hidden built app, with its own temporary app data
 * and the e2e fake `claude`. The selected session's Claude tab replays a screen captured from the real `claude`
 * (`e2e/fake-agent/screens/`); everything else is the real window. Demo repos and commits only, so no image shows
 * anything of the machine that made it.
 *
 *   pnpm screenshots
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT } from '../../e2e/app';

const IMAGES = join(ROOT, 'docs', 'images');
/** The window's content size. The captured Claude screen was drawn at this size; another would wrap it wrongly. */
const SIZE = { width: 1280, height: 800 };

/** The temporary folder as made, for app data: a short path, under the link. */
let workLink = '';
/** The same folder by its real path, for repos. */
let work = '';

test.beforeAll(() => {
  // Short base path: the hook socket lives in the app data folder, and Unix socket paths are limited to ~104 bytes.
  // Repos go under the real path: macOS's temporary folder is reached through a link, and git reports real paths, so
  // a worktree a session asks for is matched to its repo only under the real one.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-shots-'));
  work = realpathSync(workLink);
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
  // A worktree whose folder will be gone (sprint 2.11, P5): added in the scene, then deleted.
  git(repo, ['worktree', 'add', '-q', '-b', 'old-spike', join(work, 'notes-app-old-spike')]);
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

/** The keys of the sessions the sidebar shows. */
async function sessionKeys(page: Page): Promise<string[]> {
  const cards = await page.locator('.session').all();
  return Promise.all(cards.map(async (c) => (await c.getAttribute('data-session-key')) ?? ''));
}

/** The key of the one session that appears beside those `before`. */
async function newKey(page: Page, before: readonly string[]): Promise<string> {
  let key = '';
  await expect(async () => {
    const added = (await sessionKeys(page)).filter((k) => !before.includes(k));
    expect(added).toHaveLength(1);
    key = added[0] ?? '';
  }).toPass();
  return key;
}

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

const MINUTE_MS = 60_000;

/**
 * A month of made-up history for the Usage view (sprint 2.8, P9), in the scene's own `usage.json` (ADR 0017): demo
 * sessions in the two demo repos, on the days before today. Today's numbers come from the scene's live sessions.
 */
function demoUsage(data: string, weather: string, notes: string): void {
  let seed = 11;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const past = [
    { repo: notes, label: 'Sync notes across devices', from: 29, to: 25 },
    { repo: weather, label: 'Add hourly rain chances', from: 26, to: 22 },
    { repo: weather, label: 'Cache the forecast API responses', from: 21, to: 18 },
    { repo: notes, label: 'Speed up search on long notes', from: 17, to: 13 },
    { repo: weather, label: 'Fix the time zone in the table', from: 12, to: 12 },
    { repo: notes, label: 'Rename tags everywhere', from: 11, to: 6 },
    { repo: weather, label: 'Colour the temperatures', from: 7, to: 3 },
    { repo: notes, label: 'Dark mode for the editor', from: 4, to: 1 },
  ];
  const sessions: Record<string, unknown> = {};
  past.forEach((p, i) => {
    const days: Record<string, unknown> = {};
    for (let ago = p.from; ago >= p.to; ago -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - ago);
      const weekend = date.getDay() === 0 || date.getDay() === 6;
      const f = weekend ? 0.3 : 1;
      const working = Math.round(f * (40 + random() * 110)) * MINUTE_MS;
      const day = `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      days[day] = {
        costUsd: Math.round((working / 3_600_000) * (0.9 + random() * 0.8) * 100) / 100,
        working,
        needs_you: Math.round(f * (2 + random() * 20)) * MINUTE_MS,
        background: Math.round(f * random() * 25) * MINUTE_MS,
        idle: Math.round(f * (30 + random() * 120)) * MINUTE_MS,
      };
    }
    sessions[`demo-${String(i)}`] = { repoPath: p.repo, label: p.label, days };
  });
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'usage.json'),
    JSON.stringify({ version: 1, sessions, conversations: {} }),
  );
}

async function shot(page: Page, name: string): Promise<void> {
  // The mouse on the sidebar's empty space, below the sessions: a hovered pane shows its scrollbar.
  await page.mouse.move(110, 620);
  // Let fonts, Monaco and the last redraws settle, and a scrollbar shown by the last scroll fade.
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(IMAGES, `${name}.png`) });
}

test('screenshots of the window', async () => {
  const weather = weatherCli();
  const notes = notesApp();
  mkdirSync(IMAGES, { recursive: true });
  demoUsage(join(workLink, 'data'), weather, notes);

  const { app, page } = await launchCanopy({
    scale: 2,
    data: join(workLink, 'data'),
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
    // With its tool's input and suggestions, as Fly shows them (sprint 7.7).
    await type(page, 's1', 'flyask');
    await expect(session(page, 's1')).toHaveAttribute('data-light', 'needs_you');

    // A second session, in a new worktree, working on a three-day forecast.
    await page.getByRole('button', { name: 'New session' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New session in weather-cli' });
    await dialog.locator('input[name="worktree-name"]').fill('forecast');
    await dialog.getByRole('button', { name: 'Start' }).click();
    await expect(session(page, 's2')).toHaveAttribute('data-light', 'idle');
    await type(page, 's2', 'usage 23 0.41');
    // Its branch has an open pull request, waiting on review (sprint 2.11, P7).
    await type(page, 's2', 'pr 14 pending');
    await type(page, 's2', 'prompt Show a three-day forecast with highs and lows');
    // Claude Code's registry says busy too, as in a real turn, so the light stays on *working*.
    await type(page, 's2', 'busy');
    await expect(session(page, 's2')).toHaveAttribute('data-light', 'working');
    const tree = join(work, 'weather-cli-forecast');
    write(tree, 'src/forecast.ts', FORECAST_DAYS);
    write(tree, 'src/table.ts', TABLE);

    // notes-app: one finished and not yet seen, one in the background, one seen.
    await pick(app, notes);
    await page.getByRole('button', { name: 'Add repository…' }).click();
    const notesRepo = page.locator('.repo').filter({ hasText: 'notes-app' });
    const newNotesSession = page.getByRole('button', { name: 'New session in notes-app' });
    // The old spike's worktree, added and then removed outside Canopy: the next listing marks it gone (P5). Canopy
    // may start a session in a worktree added to the sidebar, within 10 s, refused here as its folder is gone; the
    // wait lets that pass, and the next *New session* clears the refusal from the sidebar.
    await notesRepo.getByRole('button', { name: 'Add old-spike' }).click();
    rmSync(join(work, 'notes-app-old-spike'), { recursive: true, force: true });
    await expect(notesRepo.getByText('folder gone')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(11_000);
    // A session Canopy started in the added worktree, refused, may have taken a key: each new one's is read from the
    // sidebar.
    const notesDialog = page.getByRole('dialog', { name: 'New session in notes-app' });
    let before = await sessionKeys(page);
    await newNotesSession.click();
    // Asked only while a worktree of the repo is listed; the gone one may not count.
    await expect(async () => {
      const asked = await notesDialog.isVisible();
      const started = (await sessionKeys(page)).length > before.length;
      expect(asked || started).toBe(true);
    }).toPass();
    if (await notesDialog.isVisible()) {
      await notesDialog.getByLabel("The repo's own folder").check();
      await notesDialog.getByRole('button', { name: 'Start' }).click();
    }
    const search = await newKey(page, before);
    await expect(session(page, search)).toHaveAttribute('data-light', 'idle');
    await type(page, search, 'prompt Fix the search box on narrow screens');
    // Close to where it compacts: the bar turns yellow short of its tick (sprint 2.11, P10).
    await type(page, search, 'usage 81 1.27');
    await type(page, search, 'later');
    before = await sessionKeys(page);
    await newNotesSession.click();
    await notesDialog.locator('input[name="worktree-name"]').fill('e2e-run');
    await notesDialog.getByRole('button', { name: 'Start' }).click();
    const e2e = await newKey(page, before);
    await expect(session(page, e2e)).toHaveAttribute('data-light', 'idle');
    await type(page, e2e, 'prompt Run the end-to-end tests and report back');
    await type(page, e2e, 'usage 7 0.12');
    await type(page, e2e, 'bg');
    await expect(session(page, e2e)).toHaveAttribute('data-light', 'background');
    await expect(session(page, search)).toHaveAttribute('data-light', 'finished');
    before = await sessionKeys(page);
    await newNotesSession.click();
    await notesDialog.locator('input[name="worktree-name"]').fill('tag-tests');
    await notesDialog.getByRole('button', { name: 'Start' }).click();
    const tags = await newKey(page, before);
    await expect(session(page, tags)).toHaveAttribute('data-light', 'idle');
    await type(page, tags, 'prompt Write tests for renaming a tag');
    await expect(session(page, tags)).toHaveAttribute('data-light', 'working');
    await type(page, tags, 'done');
    // Ended while on screen: seen, a green ring (sprint 2.14).
    await expect(session(page, tags)).toHaveAttribute('data-light', 'seen');
    // After `done`, whose own status line it replaces.
    await type(page, tags, 'usage 15 0.33');
    await expect(session(page, tags)).toContainText('15%');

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

    // Files: the same folder as a tree, two files open as tabs (sprint 2.10), the second shown.
    await page.getByRole('tab', { name: 'Files', exact: true }).click();
    const files = page.getByRole('tree', { name: 'Files' });
    await files.getByRole('treeitem', { name: /^src/ }).first().click();
    await files.getByRole('treeitem', { name: /^forecast\.ts/ }).click();
    await files.getByRole('treeitem', { name: /^table\.ts/ }).click();
    await expect(page.getByRole('tablist', { name: 'Open files' }).getByRole('tab')).toHaveCount(2);
    await shot(page, 'files');

    // Fly (sprint 7.7): the inbox, the waiting prompt large with what started it, its rail and the ticker.
    await page.getByRole('button', { name: /^Fly:/ }).click();
    const fly = page.getByRole('region', { name: 'Fly' });
    // weather-cli's prompt, and notes-app's two ended turns: the search fix's and the one left in the background.
    await expect(fly.locator('.fly-row')).toHaveCount(3);
    await expect(fly.getByRole('region', { name: 'What started it' })).toBeVisible();
    await shot(page, 'fly');
    // The HUD (sprint 7.8): `Enter` puts the selected item's session in the middle, its dialog answered by keys there.
    await page.keyboard.press('Enter');
    await expect(fly.getByRole('group', { name: 'HUD' })).toBeVisible();
    await shot(page, 'fly-hud');
    await page.keyboard.press('Escape');
    await fly.getByRole('button', { name: 'Close Fly' }).click();

    // Usage: a month of the demo's history, and today's sessions (sprint 2.8, P9).
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Usage' }).locator('.usage-tile')).toHaveCount(4);
    await shot(page, 'usage');

    // Settings.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
    await shot(page, 'settings');
  } finally {
    await app.close();
  }
});

/** A demo plan in Canopy's format (docs/plan-format.md): one phase done, one under way, one ahead. */
const ROADMAP = `# weather-cli roadmap

## Phase overview

| # | Phase | Status | Done when |
|---|---|---|---|
| 1 | Today | 🟢 | \`weather <city>\` prints today's weather |
| 2 | Forecasts | 🟡 | Several days, by the hour, with alerts |
| 3 | Offline | ⚪ | The last forecast shows with no network |

## Execution queue

| Sprint | Status | Notes |
|---|---|---|
| [2.2 hourly](sprints/phase-2/sprint-2.2-hourly.md) | ⚪ | Rain chances by the hour |
| [2.3 alerts](sprints/phase-2/sprint-2.3-alerts.md) | ⚪ | Severe weather alerts |
| [3.1 cache](sprints/phase-3/sprint-3.1-cache.md) | ⚪ | Keep the last forecast |

## Phases

### 1 — Today

| Sprint | Status | Focus |
|---|---|---|
| 1.1 cli | 🟢 | The CLI and the API client |
| 1.2 units | 🟢 | Celsius and Fahrenheit |

### 2 — Forecasts

| Sprint | Status | Focus |
|---|---|---|
| 2.1 days | 🟢 | A three-day forecast with highs and lows |
| [2.2 hourly](sprints/phase-2/sprint-2.2-hourly.md) | ⚪ | Rain chances by the hour |
| [2.3 alerts](sprints/phase-2/sprint-2.3-alerts.md) | ⚪ | Severe weather alerts |

| Id | Task | Status | Next step |
|---|---|---|---|
| T2-1 | Colour the temperatures in the table | 🟢 | Done |
| T2-2 | The table's dates in the city's time zone | ⚪ | Read the zone from the API's answer |
| T2-3 | Retry once when the API times out | ⚪ | A test with a slow server first |
| T2-4 | \`--json\` for scripts | ⚪ | After 2.2, which changes the shape |

### 3 — Offline

| Sprint | Status | Focus |
|---|---|---|
| [3.1 cache](sprints/phase-3/sprint-3.1-cache.md) | ⚪ | Keep the last forecast |

## Deferred

| Item | Trigger |
|---|---|
| A map of the city's weather | Asked for twice |

## Changelog

### 2026-12-10 — 2.1 done

- 2.1 🟢 a three-day forecast with highs and lows
`;

/** A planned sprint's file: its branch, and a plan of checkboxes. */
const sprintFile = (id: string, slug: string, title: string, steps: readonly string[]) =>
  [
    '---',
    `sprint: "${id}"`,
    'status: planned',
    `branch: sprint-${id}-${slug}`,
    '---',
    '',
    `# Sprint ${id} — ${title}`,
    '',
    '## Plan',
    '',
    ...steps.map((s) => `- [ ] ${s}`),
    '',
  ].join('\n');

/** weather-cli with a plan, pushed to a local `origin` whose HEAD is `main`. */
function plannedWeatherCli(): string {
  const repo = join(work, 'plan', 'weather-cli');
  mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-q', '-b', 'main']);
  write(repo, 'README.md', '# weather-cli\n\nToday’s weather for a city, in the terminal.\n');
  write(repo, 'src/cli.ts', CLI);
  write(repo, 'src/forecast.ts', FORECAST_DAYS);
  write(repo, 'src/table.ts', TABLE);
  write(repo, 'docs/roadmap.md', ROADMAP);
  write(
    repo,
    'docs/sprints/phase-2/sprint-2.2-hourly.md',
    sprintFile('2.2', 'hourly', 'Hourly', ['P1 the hourly API', 'P2 a row per hour', 'P3 docs']),
  );
  write(
    repo,
    'docs/sprints/phase-2/sprint-2.3-alerts.md',
    sprintFile('2.3', 'alerts', 'Alerts', ['P1 read alerts', 'P2 show them first']),
  );
  write(
    repo,
    'docs/sprints/phase-3/sprint-3.1-cache.md',
    sprintFile('3.1', 'cache', 'Cache', ['P1 save the last answer', 'P2 show it offline']),
  );
  commit(repo, 'a three-day forecast, and the plan', 20);
  const origin = join(work, 'plan', 'origin', 'weather-cli.git');
  git(work, ['init', '-q', '--bare', '-b', 'main', origin]);
  git(repo, ['remote', 'add', 'origin', origin]);
  git(repo, ['push', '-q', '-u', 'origin', 'main']);
  git(repo, ['remote', 'set-head', 'origin', 'main']);
  return repo;
}

test('screenshots of a lead’s batch', async () => {
  const repo = plannedWeatherCli();
  const data = join(workLink, 'plan-data');
  mkdirSync(data);
  // The repo as Settings leaves it with *Plan source* and *Workflow plugin* on.
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'weather-cli',
          worktrees: 'ask',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
          workflow: true,
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    scale: 2,
    data,
    pick: repo,
    claudeConfigDir: join(work, 'plan-claude-config'),
    classicScrollbars: false,
  });
  const plansButton = page.getByRole('button', { name: 'Plans', exact: true });
  const plans = page.getByRole('region', { name: 'Plans' });
  const asks = page.getByRole('region', { name: 'A session asks you' });
  try {
    await app.evaluate(({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    }, SIZE);

    // The lead, in the repo's own folder, asks to start two sprints and a task, each in a worktree of its own.
    await page.getByRole('button', { name: 'New session in weather-cli' }).click();
    await expect(session(page, 's1')).toHaveAttribute('data-light', 'idle');
    await type(page, 's1', 'prompt /canopy:batch 2.2 2.3 T2-3');
    await type(page, 's1', 'usage 18 0.52');
    const entries = [
      { item: '2.2', where: 'new_worktree', prompt: '/canopy:sprint-start 2.2' },
      { item: '2.3', where: 'new_worktree', prompt: '/canopy:sprint-start 2.3' },
      { item: 'T2-3', where: 'new_worktree', prompt: '/canopy:task start T2-3' },
    ];
    await type(page, 's1', `api start_sessions ${JSON.stringify({ sessions: entries })}`);
    await expect(asks.getByRole('button', { name: /^Confirm/ })).toBeVisible();

    await asks.getByRole('button', { name: /^Confirm/ }).click();
    for (const key of ['s2', 's3', 's4']) {
      await expect(session(page, key)).toBeVisible({ timeout: 20_000 });
    }
    await expect(session(page, 's1').locator('.coordinator-mark')).toHaveText(
      "Lead of this repo's batch",
      { timeout: 20_000 },
    );

    // The workers at work, each named for its item; the lead's turn over.
    const workers = [
      ['s2', 'prompt /canopy:sprint-start 2.2', 'usage 34 0.88'],
      ['s3', 'prompt /canopy:sprint-start 2.3', 'usage 21 0.47'],
      ['s4', 'prompt /canopy:task start T2-3', 'usage 12 0.19'],
    ] as const;
    for (const [key, prompt, usage] of workers) {
      // Its card first: only the selected session's terminal shows.
      await session(page, key).locator('.session-select').click();
      await type(page, key, prompt);
      // Claude Code's registry says busy too, as in a real turn, so the light stays on *working*.
      await type(page, key, 'busy');
      await type(page, key, usage);
      await expect(session(page, key)).toHaveAttribute('data-light', 'working');
    }
    await session(page, 's1').locator('.session-select').click();
    await type(page, 's1', 'done');
    await expect(session(page, 's1')).toHaveAttribute('data-light', 'seen');

    // Plans, with each item's session marked on its row, and the lead's card in the sidebar.
    await plansButton.click();
    await expect(plans.locator('tr[data-sprint="2.2"]')).toBeVisible();
    await shot(page, 'plans');
  } finally {
    await app.close();
  }
});

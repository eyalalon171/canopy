/**
 * A batch's mode (sprint 7.6): the start ask that makes a batch carries *Semi-auto for this batch* in an amber band,
 * pre-set from the repo's mode, else the default (P2, P3). Ticked, the batch is semi-auto in `batch.json`, its repo row
 * shows the chip, and its lead's asks about its own batch run with no *Confirm*: shown *done* where its asks dock and
 * logged in the repo's *Messages* (P4). Another session's ask still waits. *Manual for this batch* and *All to manual*
 * make the next ask wait (P5). One that ran while another session is selected points from the sidebar's top (T7-3).
 * The built app, its own app data and the fake `claude`; the tick crosses from the window
 * to main and back (CLAUDE.md, sprint 5.18 retro). Sprint 7.4: the tick is now the band's menu of three modes; its
 * full-auto is `full-auto.spec.ts`'s.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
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

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT, SHORT_READS } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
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
  }).trim();
}

/** The next right-click menu clicks `label` itself: native menus can't be clicked from Playwright (as batch.spec). */
async function pickFromNextMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, wanted) => {
    const proto = Menu.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'popup');
    proto.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      if (own === undefined) Reflect.deleteProperty(proto, 'popup');
      else Object.defineProperty(proto, 'popup', own);
      const item = this.items.find((i) => i.label === wanted);
      if (item === undefined) throw new Error(`no menu item ${wanted}`);
      (item.click as () => void)();
      options?.callback?.();
    };
  }, label);
}

/** T5-104, T5-105: the window's lines in today's *Activity* file, by the local day as main names it. */
function windowLines(data: string): string[] {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const file = join(
    data,
    'activity',
    `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}.jsonl`,
  );
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((row) => row['kind'] === 'window')
    .map((row) => String(row['text']));
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-modes-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** The plan parser's fixture roadmap (T1-6 and T1-9 open), a bare `origin`, and Canopy on its own app data. */
async function setUp(name: string) {
  const repo = join(work, name);
  const origin = join(work, `${name}-origin.git`);
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const data = join(workLink, `data-${name}`);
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
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, `claude-config-${name}`),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  return { repo, data, app, page, problems, ...drive(page) };
}

function drive(page: Page) {
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  // Sprint 7.4: the start ask's mode is a menu (P2's look D), in place of 7.6's tick.
  const tick = page.getByRole('combobox', { name: "This batch's mode" });
  const chip = page.getByRole('button', { name: /’s batch is semi-auto$/ });
  const allManual = page.getByRole('region', { name: 'Batches in auto' });
  const done = page.getByRole('region', { name: 'Done in semi-auto' });
  return { session, terminal, type, api, asks, tick, chip, allManual, done };
}

/** The `api sessions` line's name of the session on a branch named for `item`. */
async function nameOf(page: Page, key: string, item: string): Promise<string> {
  const text = (await page
    .locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`)
    .textContent()) as string;
  const found = new RegExp(`branch=task-${item.toLowerCase()}-\\S* \\S+ name=(\\S+)`).exec(text);
  if (found?.[1] === undefined) throw new Error(`no session on ${item} in: ${text}`);
  return found[1];
}

test('a semi-auto batch: one Confirm to start, its lead’s ends and cleanup with none, another’s ask waits (P3–P5)', async () => {
  test.setTimeout(180_000);
  const {
    repo,
    data,
    app,
    page,
    problems,
    terminal,
    type,
    api,
    asks,
    tick,
    chip,
    allManual,
    done,
  } = await setUp('semi');

  try {
    // The lead starts two plan items: one ask, with the tick in its band, off by default (Manual, P2).
    await page.getByRole('button', { name: 'New session in semi' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await api('s1', 'start_sessions', {
      sessions: [
        { item: 'T1-6', where: 'new_worktree', prompt: 'where am I' },
        { item: 'T1-9', where: 'new_worktree', prompt: 'where am I' },
      ],
    });
    await expect(asks).toHaveCount(1);
    const band = asks.locator('.mode-band');
    await expect(band).toContainText(
      'removes its merged worktrees and deletes their merged branches',
    );
    await expect(band).toContainText('any other session’s ask still wait');
    await expect(tick).toHaveValue('manual');
    await tick.selectOption('semi-auto');
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await expect(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
    await expect(terminal('s3')).toContainText('cwd:', { timeout: 20_000 });
    // The fake shows a message's first line; the log keeps the outcome's last, the mode's.
    const log = join(data, 'messages.json');
    const logged = () => (existsSync(log) ? readFileSync(log, 'utf8') : '');
    await expect
      .poll(logged, { timeout: 20_000 })
      .toContain("Your batch is semi-auto, by the user's choice");

    // The tick crossed to main: kept in batch.json, and back on the repo row and the sidebar's top.
    const kept = join(data, 'batch.json');
    await expect
      .poll(() => (existsSync(kept) ? readFileSync(kept, 'utf8') : ''), { timeout: 20_000 })
      .toMatch(/"mode": ?"semi-auto"/);
    await expect(chip).toBeVisible();
    await expect(allManual).toContainText('1 batch in auto');

    // Another session's ask still waits, whatever the batch's mode.
    await type('s1', 'api sessions');
    await expect(terminal('s1')).toContainText('name=', { timeout: 10_000 });
    const six = await nameOf(page, 's1', 'T1-6');
    const nine = await nameOf(page, 's1', 'T1-9');
    await api('s3', 'end_session', { session: six });
    await expect(terminal('s3')).toContainText("api: waiting for the user's OK in Canopy");
    await page.locator('.session[data-session-key="s3"]').click();
    await expect(asks).toHaveCount(1);
    await asks.getByRole('button', { name: 'Decline' }).click();
    await expect(asks).toHaveCount(0);

    // The lead's end of its worker runs with no Confirm, says so, and shows done under the lead (P4).
    await api('s1', 'end_sessions', { sessions: [nine] });
    await expect(terminal('s1')).toContainText('with no Confirm: End 1 session');
    await expect(terminal('s1')).toContainText(
      'Message from @the-Canopy-app: Ran with no Confirm',
      {
        timeout: 20_000,
      },
    );
    await expect(asks).toHaveCount(0);
    await expect(done).toContainText('End 1 session');
    await expect.poll(logged).toContain('Semi-auto, no Confirm:');

    // Its cleanup too: the ended worker's worktree, its branch deleted (P4's criterion, ADR 0005's safe case).
    const nineBranch = git(
      repo,
      'for-each-ref',
      '--format=%(refname:short)',
      'refs/heads/task-t1-9-*',
    );
    await api('s1', 'remove_worktrees', { branches: [nineBranch] });
    await expect(terminal('s1')).toContainText('with no Confirm: Remove 1 worktree');
    await expect
      .poll(() => git(repo, 'branch', '--list', nineBranch), { timeout: 20_000 })
      .toBe('');
    await expect(asks).toHaveCount(0);

    // *Activity* says how each came about (T5-104, T5-105): the lead by its own start ask, not the card's "marked",
    // and the worker's end by the semi-auto lead's ask, not "a confirmed ask", which never happened.
    await expect
      .poll(() => windowLines(data), { timeout: 10_000 })
      .toContain("Session ended: a semi-auto lead's ask");
    const lines = windowLines(data);
    expect(lines).toContain("Session 1 became this repo's lead by its own start ask");
    expect(lines.filter((l) => l.includes("marked this repo's lead"))).toEqual([]);
    expect(lines).not.toContain('Session ended: a confirmed ask');

    // Manual for this batch: the next ask waits at once (P5).
    await pickFromNextMenu(app, 'Manual for this batch');
    await chip.click();
    await expect(chip).toHaveCount(0, { timeout: 2000 });
    await expect(allManual).toHaveCount(0);
    await api('s1', 'end_session', { session: six });
    await expect(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy: End");
    await expect(terminal('s1')).toContainText(
      'Message from @the-Canopy-app: The user set your batch to manual',
    );
    await expect(asks).toHaveCount(1);
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the default pre-sets the tick, and All to manual sets everything to manual within 2 s (P2, P5)', async () => {
  test.setTimeout(180_000);
  const { app, page, problems, terminal, type, api, asks, tick, chip, allManual, done } =
    await setUp('auto');

  try {
    // Settings → General: a batch's mode starts as Semi-auto.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const startsAs = page.getByLabel("A batch's mode starts as");
    await startsAs.selectOption('semi-auto');
    await page.getByRole('button', { name: 'Close Settings' }).click();

    await page.getByRole('button', { name: 'New session in auto' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await api('s1', 'start_sessions', {
      sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
    });
    await expect(tick).toHaveValue('semi-auto');
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await expect(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
    await expect(chip).toBeVisible({ timeout: 20_000 });
    await expect(chip).toHaveText('semi-auto');
    await expect(allManual).toContainText('1 batch in auto');

    // Sprint 1.7's compact look, below 180 px: the chip one letter, All to manual the button alone; both still work.
    const border = page.getByRole('separator', { name: 'Sidebar width' });
    await border.focus();
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowLeft');
    await expect(page.locator('aside.sidebar')).toHaveClass(/compact/);
    await expect(chip).toHaveText('A');
    await expect(allManual).not.toContainText('1 batch in auto');
    await expect(allManual.getByRole('button', { name: 'All to manual' })).toHaveText('All manual');

    // All to manual: the batch, and the default.
    await allManual.getByRole('button', { name: 'All to manual' }).click();
    await expect(allManual).toHaveCount(0, { timeout: 2000 });
    await expect(chip).toHaveCount(0);
    await type('s1', 'api sessions');
    await expect(terminal('s1')).toContainText('name=', { timeout: 10_000 });
    await api('s1', 'end_session', { session: await nameOf(page, 's1', 'T1-6') });
    // It waits, and nothing ran with no Confirm.
    await expect(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy: End");
    await expect(asks).toHaveCount(1);
    await expect(done).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByLabel("A batch's mode starts as")).toHaveValue('manual');
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

// Sprint 7.1 (P8): T7-3's pointer line is now the *✓ N* on Fly's button, and the line itself the feed's.
test('a done line that ran out of view is a ✓ on Fly’s button, read in Fly’s feed (T7-3, 7.1)', async () => {
  test.setTimeout(180_000);
  const { app, page, problems, terminal, type, session, asks, tick, done } = await setUp('away');
  const doneChip = page.getByTestId('fly-done');
  const fly = page.getByRole('region', { name: 'Fly' });

  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel("A batch's mode starts as").selectOption('semi-auto');
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in away' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await type(
      's1',
      `api start_sessions ${JSON.stringify({ sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }] })}`,
    );
    await expect(tick).toHaveValue('semi-auto');
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await expect(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
    await type('s1', 'api sessions');
    await expect(terminal('s1')).toContainText('name=', { timeout: 10_000 });
    const six = await nameOf(page, 's1', 'T1-6');

    // The lead's end runs 1.5 s later, once the worker is selected: its dock is out of view, so Fly's button says so.
    await type('s1', `apilater end_sessions ${JSON.stringify({ sessions: [six] })}`);
    await session('s2').click();
    await expect(doneChip).toHaveText('✓ 1', { timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Fly:/ })).toHaveAccessibleName(
      /1 done in semi-auto/,
    );
    await expect(done).toHaveCount(0);

    // Fly's ticker has the line, marked as the lead's (sprint 7.7, P6); read there, the ✓ goes.
    await page.getByRole('button', { name: /^Fly:/ }).click();
    const line = fly.locator('.fly-ticker .fly-line', { hasText: 'End 1 session' });
    await expect(line).toHaveCount(1);
    await expect(line).toContainText('by the lead');
    await expect(doneChip).toHaveCount(0);

    // Back on a session (its light on the sidebar's rail, sprint 7.7's P9), it doesn't come back while its minute lasts.
    await page.locator('.rail-light[data-session-key="s2"]').click();
    await expect(fly).toBeHidden();
    await expect(doneChip).toHaveCount(0);
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

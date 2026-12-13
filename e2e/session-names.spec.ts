/**
 * Sessions named after their work (sprint 5.14). A worktree Canopy finds, made with `git worktree add`, gets a row
 * and no session of its own, whether the repo adds found worktrees at once or the user clicks *Add* (sprint 5.22, P5);
 * a session started from its row is named after its task or branch. A session whose first input is a subagent's
 * hand-back keeps *Session N*, and takes the label of the prompt typed after. The built app, its own app data and the
 * fake `claude`.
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

import { expect, test, type Page } from '@playwright/test';

import { expectCardLabel, launchCanopy, PAST_TWO_READS_MS, ROOT, SHORT_READS } from './app';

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
  workLink = mkdtempSync(join(tmpdir(), 'cnp-names-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** Has the window read the repos' worktrees again, as it does when it gets focus (as canopy.spec's `refocus`). */
async function refocus(page: Page): Promise<void> {
  for (const type of ['blur', 'focus']) {
    await page.evaluate((name) => {
      (globalThis as unknown as EventTarget).dispatchEvent(new Event(name));
    }, type);
  }
}

test('a worktree added at once gets a row and no session; one started from its row is named after its task (5.22, P5)', async () => {
  // A repo with the plan parser's fixture roadmap (T1-6 is open in it) and a `task` command of its own, so the
  // command typed for a task is `/task start <id>` (sprint 5.5); one worktree made before Canopy starts.
  const repo = join(work, 'names');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  mkdirSync(join(repo, '.claude', 'commands'), { recursive: true });
  writeFileSync(join(repo, '.claude', 'commands', 'task.md'), 'A task.\n');
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const before = join(work, 'names-before');
  git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-3-before', before);

  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'names',
          worktrees: 'never',
          found: 'add',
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
    claudeConfigDir: join(work, 'claude-config'),
    env: SHORT_READS,
  });
  try {
    const cards = page.locator('.session');
    const terminalOf = async (card: ReturnType<typeof cards.nth>) => {
      const key = (await card.getAttribute('data-session-key')) ?? '';
      return page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
    };

    // A session of the user's own, in the repo's folder, selected.
    await page.getByRole('button', { name: 'New session in names' }).click();
    const own = page.locator('.session[data-session-key="s1"]');
    await expect(own).toHaveClass(/selected/);

    // The worktree there at launch is added at once, but gets no session.
    await expect(page.getByText('task-t1-3-before').first()).toBeVisible({ timeout: 15_000 });

    // A read before it, so the next one sees it as new (5.14's sessions came only from a second read).
    await refocus(page);
    // A race-maker (sprint 4.4, P8): the window's read after the focus ends before the worktree is made.
    await page.waitForTimeout(1_000);
    // A worktree made now, on T1-6's branch: added at once at the window's next read, with no session.
    const t16 = join(work, 'names-t1-6');
    git(repo, 'worktree', 'add', '-q', '-b', 'task-t1-6-esc-early', t16);
    await refocus(page);
    await expect(page.getByText('task-t1-6-esc-early').first()).toBeVisible({ timeout: 15_000 });
    // A window that must pass (sprint 4.4, P8): two of main's reads, shortened, in either of which 5.14's would have
    // started one.
    await page.waitForTimeout(PAST_TWO_READS_MS);
    await expect(cards).toHaveCount(1);
    await expect(own).toHaveClass(/selected/);

    // The user starts one from its row: named after its task (5.14, P2).
    await page.getByRole('button', { name: 'Start a session in task-t1-6-esc-early' }).click();
    const named = cards.filter({ hasText: 'names-T1-6' });
    await expect(named).toHaveCount(1, { timeout: 10_000 });
    await expect(cards).toHaveCount(2);
    const terminal = await terminalOf(named);
    await expect(terminal).toContainText('name: names-T1-6');
    await expect(named.locator('.session-label')).toHaveText('names-T1-6');

    // Settings has no *Start a session in a new worktree* any more (P6).
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'names', exact: true })
      .click();
    await expect(settings.getByLabel('Worktrees made outside Canopy')).toBeVisible();
    await expect(
      settings.getByRole('checkbox', { name: 'Start a session in a new worktree' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Close Settings' }).click();
  } finally {
    await app.close();
  }
});

test("a session's first input from a subagent's hand-back keeps Session N; the user's prompt labels it", async () => {
  const repo = join(work, 'labels');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-labels');
  mkdirSync(data);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-labels'),
  });
  try {
    const session = page.locator('.session[data-session-key="s1"]');
    const terminal = page.locator('.session-terminal[data-session-key="s1"] .xterm-rows');
    const type = async (line: string) => {
      await page.locator('.session-terminal[data-session-key="s1"]').click();
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    };
    await page.getByRole('button', { name: 'Add repository…' }).click();
    await page.getByRole('button', { name: 'New session in labels' }).click();
    await expect(terminal).toContainText('fake agent ready');

    // A subagent's report wakes it as a prompt (auto mode, sprint 5.14 P1): a turn, and no label.
    await type('handback');
    await expect(session).toHaveAttribute('data-light', 'working');
    await expect(session).not.toHaveAttribute('data-light', 'working');
    await expect(session.locator('.session-label')).toHaveText('Session 1');
    await expect(session.locator('.session-select')).not.toHaveAttribute('title', /agent-message/);

    // The user's own first prompt labels it, on the card's tooltip; the card keeps Session 1 (T5-23).
    await type('prompt fix the scroll');
    await expectCardLabel(session, 'fix the scroll');
    await expect(session.locator('.session-label')).toHaveText('Session 1');
  } finally {
    await app.close();
  }
});

test("a found worktree's Add gives it a row and no session; one started there is named after its branch (5.22, P5)", async () => {
  const repo = join(work, 'found');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-found');
  mkdirSync(data);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-found'),
    env: SHORT_READS,
  });
  try {
    await page.getByRole('button', { name: 'Add repository…' }).click();
    // A worktree made in a terminal shows greyed once the window has focus again.
    git(repo, 'worktree', 'add', '-q', '-b', 'fix/scroll', join(work, 'found-fix'));
    await refocus(page);
    await page.getByRole('button', { name: 'Add fix/scroll' }).click();
    // The user's Add: a row, and no session.
    const start = page.getByRole('button', { name: 'Start a session in fix/scroll' });
    await expect(start).toBeVisible();
    // A window that must pass (sprint 4.4, P8): two of main's reads, shortened; still no session.
    await page.waitForTimeout(PAST_TWO_READS_MS);
    await expect(page.locator('.session')).toHaveCount(0);
    // A session started from the row: selected, named `<repo>-<branch>` with `/` made `-`, and nothing typed.
    await start.click();
    const card = page.locator('.session', { hasText: 'found-fix-scroll' });
    await expect(card).toHaveCount(1, { timeout: 10_000 });
    await expect(card).toHaveClass(/selected/);
    const key = (await card.getAttribute('data-session-key')) ?? '';
    const terminal = page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
    await expect(terminal).toContainText('name: found-fix-scroll');
    await expect(terminal).toContainText('fake agent ready');
    await expect(page.locator('.session')).toHaveCount(1);
    // T5-19: a second session in the same worktree gets a name no running session in the repo has.
    await page.getByRole('button', { name: 'Start a session in fix/scroll' }).click();
    const second = page.locator('.session', { hasText: 'found-fix-scroll-2' });
    await expect(second).toHaveCount(1, { timeout: 10_000 });
    const secondKey = (await second.getAttribute('data-session-key')) ?? '';
    await expect(
      page.locator(`.session-terminal[data-session-key="${secondKey}"] .xterm-rows`),
    ).toContainText('name: found-fix-scroll-2');
    await expect(page.locator('.session')).toHaveCount(2);
  } finally {
    await app.close();
  }
});

test('a reopened session whose name a running one took meanwhile is given a free one, saved for its next reopen (T5-19)', async () => {
  const repo = join(work, 'again');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  git(repo, 'worktree', 'add', '-q', '-b', 'fix/scroll', join(work, 'again-fix'));
  const data = join(workLink, 'data-again');
  mkdirSync(data);
  const claudeConfigDir = join(work, 'claude-config-again');
  const first = await launchCanopy({ data, pick: repo, claudeConfigDir });
  try {
    await first.page.getByRole('button', { name: 'Add repository…' }).click();
    await first.page.getByRole('button', { name: 'Add fix/scroll' }).click();
    // Sprint 5.22 (P5): the row's start, as *Add* gives a found worktree no session.
    await first.page.getByRole('button', { name: 'Start a session in fix/scroll' }).click();
    const card = first.page.locator('.session', { hasText: 'again-fix-scroll' });
    await expect(card).toHaveCount(1, { timeout: 10_000 });
    const savedId = (await card.getAttribute('data-session-key')) ?? '';
    // A conversation to reopen: it's saved once it has had a prompt.
    const terminal = first.page.locator(`.session-terminal[data-session-key="${savedId}"]`);
    await expect(terminal.locator('.xterm-rows')).toContainText('fake agent ready');
    for (const line of ['work', 'done']) {
      await terminal.click();
      await first.page.keyboard.type(line);
      await first.page.keyboard.press('Enter');
    }
    await expect(card).toHaveAttribute('data-light', 'seen');
  } finally {
    await first.app.close();
  }

  const { app, page } = await launchCanopy({ data, pick: repo, claudeConfigDir });
  try {
    const closed = page.locator('.session[data-light="closed"]');
    await expect(closed).toHaveCount(1);
    // Meanwhile another session in the worktree takes the name, free while the first is closed.
    await page.getByRole('button', { name: 'Start a session in fix/scroll' }).click();
    const other = page.locator('.session:not([data-light="closed"])');
    await expect(other).toHaveCount(1, { timeout: 10_000 });
    const otherKey = (await other.getAttribute('data-session-key')) ?? '';
    await expect(
      page.locator(`.session-terminal[data-session-key="${otherKey}"] .xterm-rows`),
    ).toContainText('name: again-fix-scroll');
    // The first reopens under its own id with the next free name, `-n`, the sidebar and sessions.json alike.
    await closed.locator('.session-select').click();
    await page.locator('.closed-note').getByRole('button', { name: 'Reopen' }).click();
    const reopened = page.locator('.session', { hasText: 'again-fix-scroll-2' });
    await expect(reopened).toHaveCount(1, { timeout: 10_000 });
    const key = (await reopened.getAttribute('data-session-key')) ?? '';
    const rows = page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
    await expect(rows).toContainText('fake agent resumed');
    await expect(rows).toContainText('name: again-fix-scroll-2');
    await expect
      .poll(() => {
        const file = JSON.parse(readFileSync(join(data, 'sessions.json'), 'utf8')) as {
          sessions: { id: string; name?: string }[];
        };
        return file.sessions.find((s) => s.name?.startsWith('again-fix-scroll') === true)?.name;
      })
      .toBe('again-fix-scroll-2');
  } finally {
    await app.close();
  }
});

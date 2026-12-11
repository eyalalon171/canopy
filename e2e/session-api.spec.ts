/**
 * The session API (sprint 5.4): every session Canopy starts gets its MCP server with `--mcp-config`, and a session
 * started from a plan item is named `<repo>-<id>` with `-n`, a name kept when it reopens. The fake `claude` starts the
 * server from the config Canopy passed, through the bridge it names, and calls its tools (`mcp-call.ts`): *sessions*
 * gives its own entry, marked, and the other session's with its repo, branch, name and light; *plan* gives the repo's
 * plan; *repos* the repos Canopy knows. The light is the window's: *finished* until the user looks, then *seen* (T2-30).
 * The built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT } from './app';

let workLink = '';
let work = '';

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): void {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  execFileSync('git', args, {
    cwd,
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
  });
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-api-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

async function quit(app: ElectronApplication): Promise<void> {
  const closed = app.waitForEvent('close');
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await closed;
}

test('the session API: each session reads the others through the server Canopy passed; plan sessions are named', async () => {
  const repo = join(work, 'api-repo');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  const data = join(workLink, 'data');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'api-repo',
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
  const launch = () =>
    launchCanopy({ data, pick: repo, claudeConfigDir: join(work, 'claude-config') });

  const first = await launch();
  const { page } = first;
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (p: Page, key: string) =>
    p.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (p: Page, key: string, line: string) => {
    // Its row first: only the selected session's terminal shows.
    await p.locator(`.session[data-session-key="${key}"]`).click();
    await p.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await p.keyboard.type(line);
    await p.keyboard.press('Enter');
  };
  const plans = page.getByRole('region', { name: 'Plans' });

  // A sprint started from the plan, in a new worktree on its branch: named after its item.
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await plans.locator('tr[data-sprint="1.3"]').hover();
  await plans.locator('tr[data-sprint="1.3"]').getByRole('button', { name: 'Start 1.3' }).click();
  await expect(session('s1')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's1')).toContainText('name: api-repo-1.3');
  await expect(terminal(page, 's1')).toContainText('mcp: canopy');
  // Its typed prompt is sent as an unknown line, so the fake draws a fresh prompt; then a turn that keeps going. Enter
  // waits for the prompt Canopy types once Claude is ready, and `work` for the fake's next `> `: on CI's slower Mac,
  // Enter once came before the prompt, and the line the fake read was never `work`.
  await expect(terminal(page, 's1')).toContainText('> /sprint-start 1.3', { timeout: 10_000 });
  await page.locator('.session-terminal[data-session-key="s1"]').click();
  await page.keyboard.press('Enter');
  await expect(terminal(page, 's1')).toContainText(/sprint-start 1\.3\s*>/);
  await type(page, 's1', 'work');
  await expect(session('s1')).toHaveAttribute('data-light', 'working');

  // A session the user starts by hand, in the repo's folder: the API, and no name of Canopy's.
  await page.getByRole('button', { name: 'New session' }).click();
  const where = page.getByRole('dialog', { name: 'New session in api-repo' });
  await where.getByRole('radio', { name: /repo's own folder/ }).check();
  await where.getByRole('button', { name: 'Start' }).click();
  await expect(session('s2')).toHaveAttribute('data-light', 'idle');
  await expect(terminal(page, 's2')).toContainText('mcp: canopy');
  await expect(terminal(page, 's2')).not.toContainText('name:');

  // It asks Canopy which sessions run: itself, marked, and the sprint's, with its branch, name, item and light.
  await type(page, 's2', 'api sessions');
  await expect(terminal(page, 's2')).toContainText(
    'api: other repo=api-repo branch=sprint-1.3-notify light=working name=api-repo-1.3 item=1.3',
  );
  await expect(terminal(page, 's2')).toContainText(
    'api: you repo=api-repo branch=main light=idle name=Session 2 item=-',
  );
  // The sprint's session sees the same, marked the other way.
  await type(page, 's1', 'api sessions');
  await expect(terminal(page, 's1')).toContainText(
    'api: you repo=api-repo branch=sprint-1.3-notify',
  );
  await expect(terminal(page, 's1')).toContainText('api: other repo=api-repo branch=main');

  // The repos it knows, and a repo's plan by name.
  await type(page, 's2', 'api repos');
  await expect(terminal(page, 's2')).toContainText('api: repo api-repo plan=canopy');
  await type(page, 's2', 'api plan {"repo":"api-repo"}');
  await expect(terminal(page, 's2')).toContainText(/api: plan repo=api-repo sprints=\d+ base=main/);
  await type(page, 's2', 'api plan {"repo":"nowhere"}');
  await expect(terminal(page, 's2')).toContainText(
    "api error: Canopy doesn't know a repo named nowhere",
  );

  // T2-30: the sprint's turn ends while the user looks at the other session. The API says *finished*, as the window
  // does, and *seen* once the user looks at it.
  await type(page, 's1', 'later');
  await session('s2').locator('.session-select').click();
  await expect(session('s1')).toHaveAttribute('data-light', 'finished');
  await type(page, 's2', 'api sessions');
  await expect(terminal(page, 's2')).toContainText(
    'api: other repo=api-repo branch=sprint-1.3-notify light=finished',
  );
  await session('s1').locator('.session-select').click();
  await expect(session('s1')).toHaveAttribute('data-light', 'seen');
  await type(page, 's2', 'api sessions');
  await expect(terminal(page, 's2')).toContainText(
    'api: other repo=api-repo branch=sprint-1.3-notify light=seen',
  );

  // A /clear and a /resume leave main's state `idle` alike; the API tells them apart as the window does (T2-29): a new
  // conversation is *idle*, a resumed one with turns *seen*. A conversation from before, for /resume to switch to.
  const older = '99999999-9999-4999-8999-999999999999';
  const conversations = join(work, 'claude-config', 'fake-conversations');
  mkdirSync(conversations, { recursive: true });
  writeFileSync(join(conversations, older), 'an older task\n');
  await type(page, 's1', 'clear');
  await expect(session('s1')).toHaveAttribute('data-light', 'idle');
  await type(page, 's2', 'api sessions');
  await expect(terminal(page, 's2')).toContainText(
    'api: other repo=api-repo branch=sprint-1.3-notify light=idle',
  );
  await type(page, 's1', `resume ${older}`);
  await expect(terminal(page, 's1')).toContainText('earlier: an older task');
  await expect(session('s1')).toHaveAttribute('data-light', 'seen');
  // The terminal keeps the earlier answers: the newest `api: other` line is the one to read.
  const lastLight = async () =>
    ((await terminal(page, 's2').textContent()) ?? '')
      .match(/api: other [^\n]*?light=(\S+)/g)
      ?.at(-1);
  await type(page, 's2', 'api sessions');
  await expect.poll(lastLight).toMatch(/light=seen$/);

  // After a restart the sprint's session reopens with its name.
  await quit(first.app);
  const second = await launch();
  await second.page.getByRole('button', { name: 'Reopen all' }).click();
  const reopened = second.page.locator('.session-terminal .xterm-rows', {
    hasText: 'name: api-repo-1.3',
  });
  await expect(reopened).toContainText('fake agent resumed');
  await expect(reopened).toContainText('mcp: canopy');
  await quit(second.app);
});

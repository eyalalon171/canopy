/**
 * A full-auto batch (sprint 7.4, P3 and P7): the lead's start ask's mode menu set to *Full-auto*, kept as the batch's
 * mode; the train's *passed* notice tells the lead to call `merge`; `merge` is refused before the train passed, then
 * merges its car through the user's `gh` (the fake, `e2e/fake-agent/gh`, replaying P1 (a)'s measured calls): a draft
 * marked ready first, a merge commit at the built head, `git fetch origin` after, and Canopy's tree check says
 * *merged as tested*. The repo's `origin` reads as GitHub's (`git@github.com:example/full-auto.git`, as `issues.spec`'s)
 * and is served from a bare repo on disk by an ssh stand-in the test writes, so Canopy's own fetch reaches it. The
 * built app, its own app data and the fake `claude`.
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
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

import { expect, test } from '@playwright/test';

import { launchCanopy, ROOT, SHORT_READS, soon } from './app';

let workLink = '';
let work = '';
/** The environment git and Canopy reach `origin` with: `git@github.com:` served from `work`. */
let sshEnv: Record<string, string> = {};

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
      ...sshEnv,
      GIT_CONFIG_GLOBAL: config,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

test.beforeAll(() => {
  workLink = mkdtempSync(join(tmpdir(), 'cnp-full-'));
  work = realpathSync(workLink);
  // git runs `$GIT_SSH_COMMAND [options] git@github.com "git-upload-pack 'example/full-auto.git'"`: the stand-in runs
  // its last argument, the command, in `work`, where `example/full-auto.git` is the bare origin. Nothing leaves the
  // machine.
  const ssh = join(work, 'fake-ssh');
  writeFileSync(
    ssh,
    '#!/bin/sh\nfor last; do :; done\ncd "$FAKE_SSH_ROOT" && exec sh -c "git ${last#git-}"\n',
  );
  chmodSync(ssh, 0o755);
  sshEnv = { GIT_SSH_COMMAND: ssh, FAKE_SSH_ROOT: work };
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('a full-auto batch: chosen on the start ask, its lead merges the passed train with `merge`, through gh (7.4)', async () => {
  test.setTimeout(180_000);
  // The plan parser's fixture roadmap, where T1-6 is open; `origin` on "GitHub"; *Issues* on, so Canopy may run gh.
  const repo = join(work, 'full');
  const origin = join(work, 'example', 'full-auto.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  mkdirSync(join(work, 'example'));
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', 'git@github.com:example/full-auto.git');
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const fakeGh = join(work, 'fake-gh');
  mkdirSync(fakeGh);
  writeFileSync(join(fakeGh, 'mode'), 'ok');
  writeFileSync(join(fakeGh, 'origin'), origin);
  writeFileSync(join(fakeGh, 'prs'), '');
  const calls = () =>
    existsSync(join(fakeGh, 'calls'))
      ? readFileSync(join(fakeGh, 'calls'), 'utf8').split('\n').filter(Boolean)
      : [];

  const data = join(workLink, 'data-full');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'full',
          worktrees: 'ask',
          found: 'add',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
          issues: true,
        },
      ],
    }),
  );
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-full'),
    env: {
      ...SHORT_READS,
      ...sshEnv,
      CANOPY_FAKE_GH: fakeGh,
      // As `issues.spec`: started as from a terminal, so main keeps this PATH, with the fake `gh` first.
      TERM: 'xterm-256color',
    },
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
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const asks = page.getByRole('region', { name: 'A session asks you' });

  try {
    // The lead starts T1-6; its ask's menu set to Full-auto, which the band shows (P2's look D).
    await page.getByRole('button', { name: 'New session in full' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');
    await api('s1', 'start_sessions', {
      sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
    });
    await soon(asks).toHaveCount(1);
    const menu = page.getByRole('combobox', { name: "This batch's mode" });
    await menu.selectOption('full-auto');
    await expect(asks.locator('.mode-band')).toHaveAttribute('data-mode', 'full-auto');
    await expect(asks.locator('.mode-band')).toContainText(
      'merges the passed train, in order, with merge commits',
    );
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await soon(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });
    await expect
      .poll(
        () => {
          const kept = join(data, 'batch.json');
          return existsSync(kept) ? readFileSync(kept, 'utf8') : '';
        },
        { timeout: 20_000 },
      )
      .toMatch(/"mode": ?"full-auto"/);
    const worker = git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/task-t1-6-*');
    const lines = git(repo, 'worktree', 'list', '--porcelain').split('\n');
    const wt = (lines[lines.indexOf(`branch refs/heads/${worker}`) - 2] ?? '').replace(
      /^worktree /,
      '',
    );

    // The worker's work, pushed, with a draft pull request; its check: the train of one is built.
    writeFileSync(join(wt, 'w.ts'), 'w\n');
    git(wt, 'add', 'w.ts');
    git(wt, 'commit', '-q', '-m', 'w');
    const head = git(wt, 'rev-parse', 'HEAD');
    git(wt, 'push', '-q', '-u', 'origin', worker);
    writeFileSync(join(fakeGh, 'prs'), `7 ${worker}\n`);
    writeFileSync(join(fakeGh, 'draft-7'), '');
    await api('s2', 'gate', { kind: 'check', result: 'passed', commit: head });
    await soon(terminal('s2')).toContainText(`api: gate branch=${worker} state=ready`);
    await soon(terminal('s1')).toContainText('train built: `', { timeout: 30_000 });
    const train = git(repo, 'rev-parse', 'refs/canopy/train/main');

    // Refused before the train passed; then the lead's gate, and the passed notice says `merge`.
    await api('s1', 'merge', {});
    await soon(terminal('s1')).toContainText("api error: The train hasn't passed");
    await api('s1', 'gate', { result: 'passed', commit: train });
    await soon(terminal('s1')).toContainText('api: gate branch= state=passed');
    await soon(terminal('s1')).toContainText('call `merge` with no question', { timeout: 20_000 });
    expect(calls()).toEqual([]); // no gh call before the merge

    // The lead's merge: the draft marked ready, merged with a merge commit at the built head, then read merged.
    await api('s1', 'merge', {});
    await soon(terminal('s1')).toContainText(`api: merge cars=${worker}`);
    await soon(terminal('s1')).toContainText(
      "Message from @the-Canopy-app: Train merged as tested: `origin/main`'s tree is the train's",
      { timeout: 30_000 },
    );
    const url = 'https://github.com/example/full-auto';
    expect(calls()).toEqual([
      `pr list -R ${url} --head ${worker} --state open --json number,headRefOid,isDraft,mergeable -L 5`,
      `pr ready 7 -R ${url}`,
      `pr list -R ${url} --head ${worker} --state open --json number,headRefOid,isDraft,mergeable -L 5`,
      `pr merge 7 -R ${url} --merge --match-head-commit ${head}`,
      `pr view 7 -R ${url} --json state`,
    ]);
    expect(git(origin, 'log', '-1', '--format=%s', 'main')).toBe(
      `Merge pull request #7 from ${worker}`,
    );
    // Canopy's own fetch after the merge, not the test's.
    expect(git(repo, 'rev-parse', 'origin/main')).toBe(git(origin, 'rev-parse', 'main'));
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

// Sprint 7.4 (P5, P6): a worker's permission prompt inside the lead's limit reaches the lead as a notice; its
// `propose` shows on the card in the window, the user answers there, and the answer counts once in `shadow.json`. A
// value that crosses (CLAUDE.md): made through the API, shown in the window, answered from it, counted in main.
test('a full-auto worker’s dialog: the lead’s proposal on the card, the user’s answer counted once (7.4)', async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'shadow');
  const origin = join(work, 'shadow-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const data = join(workLink, 'data-shadow');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'shadow',
          worktrees: 'ask',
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
    claudeConfigDir: join(work, 'claude-config-shadow'),
    // T4-64: the allow's PostToolUse 1 s after its reply, not 0.2 s, a race-maker: without the fake's wait for it, the
    // `flyquestion` typed on `fly answer: allow` below sends its hooks first, and the late PostToolUse ends its wait.
    env: { ...SHORT_READS, CANOPY_FAKE_ALLOW_TAIL: '1' },
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const terminal = (key: string) => pane(key).locator('.xterm-rows');
  const type = async (key: string, line: string) => {
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const fly = page.getByRole('region', { name: 'Fly' });
  const detail = fly.getByRole('region', { name: 'Selected' });
  const counted = () => {
    const file = join(data, 'shadow.json');
    return existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as { repos: Record<string, unknown[]> })
      : undefined;
  };

  try {
    // A full-auto batch of one worker.
    await page.getByRole('button', { name: 'New session in shadow' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');
    await api('s1', 'start_sessions', {
      sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
    });
    await soon(asks).toHaveCount(1);
    await page.getByRole('combobox', { name: "This batch's mode" }).selectOption('full-auto');
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await soon(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });

    // The worker's permission prompt (a `touch` in its own worktree): inside the limit, sent to the lead.
    await type('s2', 'work');
    await type('s2', 'flyask');
    await soon(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await soon(terminal('s1')).toContainText('waits on a permission prompt for Bash, inside your', {
      timeout: 20_000,
    });
    await page.locator('.sidebar .fly-button').click();
    await fly.getByRole('button', { name: 'Inbox' }).click();
    await fly
      .locator('.fly-row', { has: page.locator('.fly-row-name', { hasText: /Session 2|T1-6/ }) })
      .first()
      .click();
    await soon(detail.locator('.fly-lead-line.waiting')).toHaveText('◌ with Session 1');

    // The lead's proposal, through the session API: on the card, a ring and a badge on Allow, and its reason.
    await fly.getByRole('button', { name: 'Close Fly' }).click();
    await api('s1', 'propose', {
      request: 'r1',
      choice: { kind: 'allow' },
      reason: 'creates an empty file in its own worktree',
    });
    await soon(terminal('s1')).toContainText('Shown on the card');
    await soon(session('s2')).toHaveAttribute('data-light', 'needs_you'); // nothing answered
    await page.locator('.sidebar .fly-button').click();
    const allow = detail.getByRole('button', { name: 'Allow lead', exact: true });
    await soon(allow).toHaveClass(/fly-lead-proposed/);
    await expect(allow.locator('.fly-lead-badge')).toHaveText('lead');
    await expect(detail.locator('.fly-lead-line.proposed')).toHaveText(
      'Session 1: creates an empty file in its own worktree',
    );
    expect(counted()).toBeUndefined();

    // The user's answer, from the window: sent to the session, and counted once, matched.
    await allow.click();
    await soon(session('s2')).toHaveAttribute('data-light', 'working', { timeout: 3000 });
    await expect
      .poll(() => counted()?.repos[repo])
      .toEqual([
        expect.objectContaining({
          kind: 'permission',
          tool: 'Bash',
          proposed: 'allow',
          answered: 'allow',
          outcome: 'matched',
        }),
      ]);
    await fly.getByRole('button', { name: 'Close Fly' }).click();
    await soon(terminal('s2')).toContainText('fly answer: allow');
    // The rail shows the selected card's repo's count: a question's card next, with 1 of 50 matched.
    // T4-64: the question waits once the allow's PostToolUse is sent, its row clicked: 7.4's run met that PostToolUse
    // after the question's hooks, which ended the question's wait, and the row went from under the click.
    await type('s2', 'flyquestion');
    await soon(terminal('s2')).toContainText('fly answer sent');
    await soon(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await page.locator('.sidebar .fly-button').click();
    await soon(fly.locator('.fly-row')).toHaveCount(1, { timeout: 5000 });
    await fly.locator('.fly-row').click();
    await expect(fly.locator('.fly-row.selected')).toHaveCount(1);
    await soon(detail).toContainText('Which colour?');
    await soon(fly.getByLabel('Shadow count')).toContainText('Shadow: 100.0%1/50');
    await expect(fly.getByLabel('Shadow count')).toHaveAttribute(
      'title',
      /^shadow, shadow: 1 of 1 proposals matched \(100\.0%\), 0 outside, since \d{4}-\d\d-\d\d\. .*not yet \(2 of 4\)\.$/,
    );
    expect(JSON.stringify(counted())).not.toContain('touch');
    await expect(session('s2')).toHaveAttribute('data-light', 'needs_you'); // T4-64: still waiting on the question
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

// Sprint 7.4 (P3, P4, P5): a worker's push is outside the lead's limit: no notice to the lead, and its card says so and
// is the user's. Then *All to manual*: within 2 s, `propose` and `merge` are refused. (The brief's criterion.)
test('a full-auto worker’s push is the user’s alone, and All to manual refuses propose and merge (7.4)', async () => {
  const repo = join(work, 'outside');
  const origin = join(work, 'outside-origin.git');
  git(work, 'init', '-q', '-b', 'main', repo);
  cpSync(join(ROOT, 'src/main/plans/fixture/docs'), join(repo, 'docs'), { recursive: true });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'plan');
  git(work, 'init', '-q', '--bare', '-b', 'main', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(repo, 'remote', 'set-head', 'origin', 'main');
  const data = join(workLink, 'data-outside');
  mkdirSync(data);
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name: 'outside',
          worktrees: 'ask',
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
    claudeConfigDir: join(work, 'claude-config-outside'),
    env: SHORT_READS,
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const terminal = (key: string) => pane(key).locator('.xterm-rows');
  const type = async (key: string, line: string) => {
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const asks = page.getByRole('region', { name: 'A session asks you' });
  const fly = page.getByRole('region', { name: 'Fly' });
  const detail = fly.getByRole('region', { name: 'Selected' });
  const toLead = () => {
    const file = join(data, 'messages.json');
    if (!existsSync(file)) return [];
    const { messages } = JSON.parse(readFileSync(file, 'utf8')) as {
      messages: { to: { name: string }; text: string }[];
    };
    return messages.filter((m) => m.to.name === 'Session 1' && m.text.includes('waits on'));
  };

  try {
    await page.getByRole('button', { name: 'New session in outside' }).click();
    await soon(terminal('s1')).toContainText('fake agent ready');
    await api('s1', 'start_sessions', {
      sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
    });
    await soon(asks).toHaveCount(1);
    await page.getByRole('combobox', { name: "This batch's mode" }).selectOption('full-auto');
    await asks.getByRole('button', { name: /^Confirm/ }).click();
    await soon(terminal('s2')).toContainText('cwd:', { timeout: 20_000 });

    // The push: on the card as outside, the lead told nothing.
    await type('s2', 'work');
    await type('s2', 'flypush');
    await soon(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await page.locator('.sidebar .fly-button').click();
    await fly.getByRole('button', { name: 'Inbox' }).click();
    await soon(fly.locator('.fly-row')).toHaveCount(1, { timeout: 5000 });
    await fly.locator('.fly-row').click();
    await soon(detail.locator('.fly-lead-line.outside')).toContainText('Outside the lead’s limit:');
    await expect(detail.locator('.fly-lead-line.outside')).toContainText('Not sent to the lead.');
    await expect(detail.locator('.fly-lead-proposed')).toHaveCount(0);
    // A window that must pass: a notice would be sent at once, with the card.
    await page.waitForTimeout(1000);
    expect(toLead()).toEqual([]);
    await fly.getByRole('button', { name: 'Close Fly' }).click();

    // A proposal on it is refused (the lead was never sent it).
    await api('s1', 'propose', { request: 'r1', choice: { kind: 'allow' }, reason: 'a push' });
    await soon(terminal('s1')).toContainText('api error:');

    // All to manual: within 2 s, `propose` and `merge` are refused as not full-auto.
    await page
      .getByRole('region', { name: 'Batches in auto' })
      .getByRole('button', { name: 'All to manual' })
      .click();
    const at = Date.now();
    await api('s1', 'merge', {});
    await soon(terminal('s1')).toContainText("api error: This batch isn't full-auto");
    await api('s1', 'propose', { request: 'r1', pass: true });
    await soon(terminal('s1')).toContainText(
      'api error: Only the running lead of a full-auto batch proposes answers.',
    );
    expect(Date.now() - at).toBeLessThan(2000 + 3000); // 2 s, and the two typed calls' own time
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

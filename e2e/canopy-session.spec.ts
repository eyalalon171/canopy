/**
 * Canopy's own session (sprint 7.3): a Claude Code session Canopy starts with the window, in a folder of its own in
 * its data, on a card pinned above every repo (P2). It resumes its conversation after a restart, has no *Stop*, and
 * offers *Restart* once it ended. It starts a repo's lead and never is one (P4): its `start_session` of
 * `/canopy:batch` in a repo's folder waits for the user's *Confirm*, the session started there becomes the lead by its
 * own `start_sessions`, and a plan item Canopy's session starts joins no batch. Two sessions that keep waking each
 * other get their next message held by the loop guard until a turn from the user (P5), a lead and its own batch's
 * worker only after 10 wakes (T5-131). The app's notices are signed *the Canopy app* (P6). It gets the ask line unless
 * Settings turns it off, and its card's *New conversation* starts it fresh, the next launch resuming the new one
 * (T5-120). The built app, its own app data and the fake `claude`, which replays only measured sequences.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type ElectronApplication, type Page } from '@playwright/test';

import { launchCanopy, ROOT, SHORT_READS, typeLine } from './app';

let workLink = '';
let work = '';

/** T7-51: the Window rows *Activity* wrote in a data folder, as [action, text], oldest first. */
function windowLines(data: string): string[][] {
  const dir = join(data, 'activity');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .flatMap((name) => readFileSync(join(dir, name), 'utf8').split('\n'))
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((row) => row['kind'] === 'window')
    .map((row) => [String(row['action']), String(row['text'])]);
}

/** git with no user or system config, so the user's hooks or settings can't change a run. */
function git(cwd: string, ...args: string[]): string {
  const config = join(work, 'gitconfig');
  writeFileSync(config, '');
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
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

/** A repo with the plans fixture, a bare `origin` (so it has a batch), and *Workflow plugin* on. */
function planRepo(name: string): string {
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
  return repo;
}

function reposFile(data: string, repo: string, name: string, workflow: boolean): void {
  mkdirSync(data, { recursive: true });
  writeFileSync(
    join(data, 'repos.json'),
    JSON.stringify({
      version: 4,
      repos: [
        {
          path: repo,
          name,
          worktrees: 'never',
          found: 'show',
          added: [],
          dismissed: [],
          collapsed: false,
          collapsedGroups: [],
          plan: { kind: 'canopy', path: 'docs/roadmap.md' },
          ...(workflow ? { workflow: true } : {}),
        },
      ],
    }),
  );
}

interface LoggedMessage {
  readonly from: { readonly sessionId: string; readonly name: string };
  readonly to: { readonly name: string };
  readonly text: string;
  readonly status: string;
  readonly note?: string;
}

function messageLog(data: string): LoggedMessage[] {
  const file = join(data, 'messages.json');
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, 'utf8')) as { messages: LoggedMessage[] }).messages;
}

/**
 * A right-click menu's item, picked as the user would: native menus can't be clicked from Playwright, so the next menu
 * that opens clicks `label` itself (as `e2e/batch.spec.ts` does).
 */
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

function driver(page: Page) {
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const terminal = (key: string) =>
    page.locator(`.session-terminal[data-session-key="${key}"] .xterm-rows`);
  const type = async (key: string, line: string) => {
    // Its row first: only the selected session's terminal shows.
    await session(key).click();
    await page.locator(`.session-terminal[data-session-key="${key}"]`).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const api = (key: string, tool: string, args: unknown) =>
    type(key, `api ${tool} ${JSON.stringify(args)}`);
  const canopyCard = page.locator('.canopy-pinned .session');
  /** Canopy's card's key, once it's there. */
  const canopyKey = async () => {
    await expect(canopyCard).toHaveCount(1);
    return (await canopyCard.getAttribute('data-session-key')) ?? '';
  };
  const asks = page.getByRole('region', { name: 'A session asks you' });
  return { session, terminal, type, api, canopyCard, canopyKey, asks };
}

test.beforeAll(() => {
  // The real path: macOS's temporary folder is reached through a link, and git reports real paths. App data goes
  // under the link, so the sockets' paths stay short.
  workLink = mkdtempSync(join(tmpdir(), 'cnp-cs-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test("Canopy's session: pinned, running within 10 s, resumed after a relaunch, restarted once ended (P2)", async () => {
  test.setTimeout(180_000);
  const repo = join(work, 'plain');
  git(work, 'init', '-q', '-b', 'main', repo);
  const data = join(workLink, 'data-pinned');
  reposFile(data, repo, 'plain', false);
  const claudeConfigDir = join(work, 'claude-config-pinned');

  const first = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  let conversation: string;
  try {
    const d = driver(first.page);
    // Above every repo, named Canopy, with its light, and running within 10 s of the window.
    await expect(d.canopyCard).toBeVisible({ timeout: 10_000 });
    const key = await d.canopyKey();
    await expect(d.canopyCard.locator('.session-label')).toHaveText('Canopy');
    await expect(first.page.locator('.repo .session')).toHaveCount(0);
    await expect(d.canopyCard).toHaveAttribute('data-light', 'idle', { timeout: 10_000 });
    await expect(d.canopyCard.getByRole('button', { name: 'Stop' })).toHaveCount(0);
    // Its own folder in the data folder, with the session API and no workflow plugin.
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText('fake agent ready');
    await expect(d.terminal(key)).toContainText('name: Canopy');
    await expect(d.terminal(key)).toContainText('mcp: canopy');
    await expect(d.terminal(key)).not.toContainText('plugins:');
    await d.type(key, 'where');
    await expect(d.terminal(key)).toContainText(
      `cwd: ${join(realpathSync(data), 'canopy-session')}`,
    );
    conversation =
      /fake agent ready \(session ([0-9a-f-]+)\)/.exec(await d.terminal(key).innerText())?.[1] ??
      '';
    expect(conversation).not.toBe('');
    // A prompt makes its conversation one `--resume` finds.
    await d.type(key, 'prompt hello from the user');
    await d.type(key, 'done');
    await expect(d.canopyCard).toHaveAttribute('data-light', 'seen');
  } finally {
    await first.app.close();
  }

  const second = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  try {
    const d = driver(second.page);
    await expect(d.canopyCard).toBeVisible({ timeout: 10_000 });
    const key = await d.canopyKey();
    // The same conversation, resumed with no click, and no offer to reopen it.
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText(`fake agent resumed (session ${conversation})`);
    await expect(d.terminal(key)).toContainText('earlier: hello from the user');
    await expect(second.page.getByRole('region', { name: 'Sessions to reopen' })).toHaveCount(0);

    // Ended, its card offers Restart, which resumes it again.
    await d.type(key, '/exit');
    await expect(d.canopyCard).toHaveAttribute('data-light', 'exited');
    await d.canopyCard.getByRole('button', { name: 'Restart' }).click();
    const again = await d.canopyKey();
    expect(again).not.toBe(key);
    await expect(d.canopyCard).toHaveClass(/selected/);
    await expect(d.terminal(again)).toContainText(`fake agent resumed (session ${conversation})`);
    await expect(d.canopyCard.getByRole('button', { name: 'Restart' })).toHaveCount(0);
    // Sprint 1.7's compact look, kept for the next launch.
    await second.page.evaluate(`localStorage.setItem('canopy.sidebarWidth', '160')`);
  } finally {
    await second.app.close();
  }

  // The compact look (sprint 1.7): pinned the same, and Restart in the card's right-click menu, not on the card.
  const third = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  try {
    const d = driver(third.page);
    await expect(third.page.locator('.sidebar')).toHaveClass(/compact/);
    await expect(d.canopyCard).toBeVisible({ timeout: 10_000 });
    const key = await d.canopyKey();
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText(`fake agent resumed (session ${conversation})`);
    await d.type(key, '/exit');
    await expect(d.canopyCard).toHaveAttribute('data-light', 'exited');
    await expect(d.canopyCard.getByRole('button', { name: 'Restart' })).toHaveCount(0);
    // The light reads *exited* from SessionEnd, a moment before the process's exit reaches the window; the menu
    // offers Restart only after that (`isRunning`), so the step waits for what the exit itself shows.
    await expect(third.page.getByText('exited with code 0')).toBeVisible();
    await pickFromNextMenu(third.app, "Restart — resume Canopy's conversation");
    await d.canopyCard.click({ button: 'right' });
    await expect(d.canopyCard).not.toHaveAttribute('data-session-key', key);
    await expect(d.canopyCard).toHaveAttribute('data-light', 'idle', { timeout: 10_000 });
  } finally {
    await third.app.close();
  }
});

test("Canopy's session: the ask line, off in Settings; New conversation starts it fresh, and the next launch resumes the new one (T5-120)", async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'fresh');
  git(work, 'init', '-q', '-b', 'main', repo);
  const data = join(workLink, 'data-fresh');
  reposFile(data, repo, 'fresh', false);
  const claudeConfigDir = join(work, 'claude-config-fresh');
  const conversationOf = async (terminal: ReturnType<ReturnType<typeof driver>['terminal']>) =>
    /fake agent ready \(session ([0-9a-f-]+)\)/.exec(await terminal.innerText())?.[1] ?? '';

  const first = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  let fresh: string;
  try {
    const { page, app } = first;
    const d = driver(page);
    await expect(d.canopyCard).toBeVisible({ timeout: 10_000 });
    const key = await d.canopyKey();
    await d.session(key).click();
    // On by default: the adapter's ask line, as a repo's sessions get it (T5-116), in its own flag.
    await expect(d.terminal(key)).toContainText(
      /appended: Canopy shows your questions to the user\s+\(1 lines\)/,
    );
    const old = await conversationOf(d.terminal(key));
    expect(old).not.toBe('');
    await d.type(key, 'prompt hello from the user');
    await d.type(key, 'done');
    await expect(d.canopyCard).toHaveAttribute('data-light', 'seen');

    // Off on Settings' Claude page: saved in Canopy's settings, for its next start.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Settings pages' })
      .getByRole('button', { name: 'Claude', exact: true })
      .click();
    const ask = page.getByLabel('Ask with options');
    await expect(ask).toBeChecked();
    await ask.click();
    await expect(ask).not.toBeChecked();
    await expect
      .poll(
        () =>
          (
            JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')) as {
              canopySession?: { askWithOptions?: unknown };
            }
          ).canopySession?.askWithOptions,
      )
      .toBe(false);
    await page.getByRole('button', { name: 'Close Settings' }).click();

    // New conversation, on the running card: asked first, then a new card in a new conversation, with no ask line.
    await d.session(key).click();
    await d.canopyCard.getByRole('button', { name: 'New conversation' }).click();
    await expect(d.canopyCard).not.toHaveAttribute('data-session-key', key);
    const next = await d.canopyKey();
    await expect(d.canopyCard).toHaveClass(/selected/);
    await expect(d.terminal(next)).toContainText('fake agent ready');
    fresh = await conversationOf(d.terminal(next));
    expect(fresh).not.toBe('');
    expect(fresh).not.toBe(old);
    await expect(d.terminal(next)).not.toContainText('appended:');
    expect(
      await app.evaluate(() => (globalThis as unknown as { __asked: string[] }).__asked),
    ).toContain('Start a new conversation with Canopy?');
    await expect(page.locator('.canopy-pinned .session')).toHaveCount(1);
    await d.type(next, 'prompt a new start');
    await d.type(next, 'done');
    await expect(d.canopyCard).toHaveAttribute('data-light', 'seen');
    // T7-51: its start, the New conversation's end and the new start are each a Window row in *Activity*.
    await expect
      .poll(() => windowLines(data))
      .toEqual([
        ['started', 'Session started'],
        ['ended', "Session ended: the user's New conversation"],
        ['started', 'Session started'],
      ]);
  } finally {
    await first.app.close();
  }

  // The next launch resumes the new conversation, not the old one.
  const second = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  try {
    const d = driver(second.page);
    await expect(d.canopyCard).toBeVisible({ timeout: 10_000 });
    const key = await d.canopyKey();
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText(`fake agent resumed (session ${fresh})`);
    await expect(d.terminal(key)).toContainText('earlier: a new start');
  } finally {
    await second.app.close();
  }
});

test("Canopy's session starts a repo's lead and never is one; the app's notices are signed (P4, P6)", async () => {
  test.setTimeout(180_000);
  const repo = planRepo('app');
  const data = join(workLink, 'data-lead');
  reposFile(data, repo, 'app', true);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-lead'),
    canopySession: true,
    env: SHORT_READS, // T5-131: the batch's check, which says the worker's branch is in the lead's batch
  });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  try {
    const d = driver(page);
    const canopy = await d.canopyKey();
    await expect(d.terminal(canopy)).toContainText('fake agent ready');

    // Its start of `/canopy:batch` in the repo's own folder waits for the user's Confirm, docked under its card.
    await d.api(canopy, 'start_session', {
      repo: 'app',
      where: 'folder',
      prompt: '/canopy:batch T1-6',
    });
    await expect(d.terminal(canopy)).toContainText('api: waiting for');
    await expect(d.asks).toContainText('Start a session in app’s own folder');
    await expect(page.locator('.repo .session')).toHaveCount(0);
    await d.asks.getByRole('button', { name: 'Confirm' }).click();

    // The session started there runs the batch's command and becomes the lead by its own start_sessions.
    const leadCard = page.locator('.repo .session').first();
    await expect(leadCard).toBeVisible({ timeout: 15_000 });
    const lead = (await leadCard.getAttribute('data-session-key')) ?? '';
    await expect(d.terminal(lead)).toContainText('prompt argument: /canopy:batch T1-6', {
      timeout: 15_000,
    });
    await d.api(lead, 'start_sessions', {
      sessions: [{ item: 'T1-6', where: 'new_worktree', prompt: 'where am I' }],
    });
    await d.asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(d.terminal(lead)).toContainText(
      "Message from @the-Canopy-app: You are now this repo's lead",
      { timeout: 20_000 },
    );
    // P6: signed by the app on the log, with no one to answer.
    await expect(() => {
      const notice = messageLog(data).find((m) =>
        m.text.startsWith("You are now this repo's lead"),
      );
      expect(notice?.from).toEqual(
        expect.objectContaining({ sessionId: 'canopy', name: 'the Canopy app' }),
      );
    }).toPass({ timeout: 10_000 });

    // T5-131: the lead and its own batch's worker wake each other 10 times before the loop guard holds them, read from
    // the batch service once its check has the worker's branch. Both ways count together (the unit tests send each
    // way), so the lead sends all eleven, with no switch between them.
    await d.type(lead, 'api sessions');
    await expect(d.terminal(lead)).toContainText('branch=task-t1-6-', { timeout: 10_000 });
    const rows = (await d.terminal(lead).textContent()) ?? '';
    const workerId = /branch=task-t1-6-\S* .*? id=(\S+)/.exec(rows)?.[1] ?? '';
    expect(workerId).not.toBe('');
    await d.api(lead, 'batch', {});
    await expect(d.terminal(lead)).toContainText(/api: batch .*task-t1-6-/, { timeout: 10_000 });
    for (let n = 1; n <= 11; n++) {
      await typeLine(
        page,
        lead,
        `api message ${JSON.stringify({ to: workerId, text: `round ${String(n)}` })}`,
      );
      await expect(() => {
        expect(messageLog(data).find((m) => m.text === `round ${String(n)}`)?.status).toBe(
          n <= 10 ? 'delivered' : 'held',
        );
      }).toPass({ timeout: 10_000, intervals: [50] });
    }
    expect(messageLog(data).find((m) => m.text === 'round 11')?.note).toMatch(
      /^held by the loop guard: .+ and .+ woke each other 10 times without you$/,
    );

    // Asked again while that lead runs, it's refused, naming the lead, and nothing waits in the window (T5-100).
    await d.api(canopy, 'start_session', {
      repo: 'app',
      where: 'folder',
      prompt: '/canopy:batch T1-9',
    });
    await expect(d.terminal(canopy)).toContainText('api error: Nothing was asked: ');
    await expect(d.terminal(canopy)).toContainText("leads app's batch and runs now");
    await expect(d.asks).toHaveCount(0);

    // T5-134 (#222): a `/canopy:` name none of the plugin's skills has is refused as it's asked, naming the nearest,
    // from the skills main read in the build's plugin/.
    await d.api(canopy, 'start_session', {
      repo: 'app',
      where: 'folder',
      prompt: '/canopy:plan init',
    });
    await expect(d.terminal(canopy)).toContainText(
      "api error: `/canopy:plan` is none of Canopy's workflow skills",
    );
    await expect(d.terminal(canopy)).toContainText('Did you mean `/canopy:plan-init`?');
    await expect(d.asks).toHaveCount(0);

    // A plan item Canopy's own session starts joins no batch, and its outcome says why.
    await d.api(canopy, 'start_sessions', {
      sessions: [{ repo: 'app', item: 'T1-9', where: 'new_worktree', prompt: 'where am I' }],
    });
    await d.asks.getByRole('button', { name: 'Confirm' }).click();
    await expect(() => {
      const outcome = messageLog(data).find(
        (m) => m.to.name === 'Canopy' && m.text.includes('T1-9'),
      );
      expect(outcome?.text).toContain(
        "it joined no batch: Canopy's own session asked for it, and it starts a repo's lead but never is one",
      );
      expect(outcome?.from.name).toBe('the Canopy app');
    }).toPass({ timeout: 20_000 });
    await expect(d.terminal(canopy)).toContainText(
      'Message from @the-Canopy-app: The user confirmed',
    );
    // Canopy's session was never told it leads.
    await expect(d.terminal(canopy)).not.toContainText("You are now this repo's lead");
    expect(problems).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the loop guard holds a message between two sessions that woke each other 3 times, until a turn from the user (P5)', async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'loop');
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  const data = join(workLink, 'data-loop');
  reposFile(data, repo, 'loop', false);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-loop'),
  });
  try {
    const d = driver(page);
    for (const key of ['s1', 's2']) {
      await page.getByRole('button', { name: 'New session in loop' }).click();
      await expect(d.terminal(key)).toContainText('fake agent ready');
    }
    const send = (from: string, to: string, text: string) => d.api(from, 'message', { to, text });
    // Three wakes, by turns, with no turn from the user.
    await send('s1', 'Session 2', 'one');
    await expect(d.terminal('s1')).toContainText('api: message to=Session 2 status=delivered');
    await send('s2', 'Session 1', 'two');
    await expect(d.terminal('s2')).toContainText('api: message to=Session 1 status=delivered');
    await send('s1', 'Session 2', 'three');
    await expect(d.terminal('s1')).toContainText('status=delivered', { timeout: 10_000 });
    // The fourth is held, saying why, and reaches no one.
    await send('s2', 'Session 1', 'four');
    await expect(d.terminal('s2')).toContainText('api: message to=Session 1 status=held');
    await expect(() => {
      expect(messageLog(data).find((m) => m.text === 'four')).toMatchObject({
        status: 'held',
        note: 'held by the loop guard: Session 2 and Session 1 woke each other 3 times without you',
      });
    }).toPass({ timeout: 10_000 });
    await expect(d.terminal('s1')).not.toContainText('four');
    // Docked under its receiver, saying why, with Deliver.
    await d.session('s1').click();
    const held = page.getByRole('region', { name: 'A message waits for you' });
    await expect(held).toContainText('Two sessions keep waking each other');
    await expect(held).toContainText(
      'It is held by the loop guard: Session 2 and Session 1 woke each other 3 times without you',
    );
    await expect(held.getByRole('button', { name: 'Deliver' })).toBeVisible();

    // A turn from the user in either starts the count again.
    await d.type('s1', 'prompt the user steps in');
    await d.type('s1', 'done');
    await send('s2', 'Session 1', 'five');
    await expect(() => {
      expect(messageLog(data).find((m) => m.text === 'five')?.status).toBe('delivered');
    }).toPass({ timeout: 10_000 });
    expect(messageLog(data).find((m) => m.text === 'four')?.status).toBe('held');
  } finally {
    await app.close();
  }
});

// T7-2: Canopy's own session's folder is no repo, so its tabs leave out *Changes*, and *Files* while it's empty.
test("Canopy's session: no Changes tab, and Files only once its folder holds something (T7-2)", async () => {
  const repo = join(work, 'plain-tabs');
  git(work, 'init', '-q', '-b', 'main', repo);
  const data = join(workLink, 'data-tabs');
  reposFile(data, repo, 'plain-tabs', false);
  const claudeConfigDir = join(work, 'claude-config-tabs');

  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir,
    canopySession: true,
  });
  try {
    const d = driver(page);
    const key = await d.canopyKey();
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText('fake agent ready');
    const tabs = page.getByRole('tablist', { name: 'Session tabs' }).getByRole('tab');
    await expect(tabs).toHaveText(['Claude', 'Messages']);

    // Its Claude writes a file there; the turn's end reads the folder again.
    writeFileSync(join(data, 'canopy-session', 'notes.md'), 'a note\n');
    await d.type(key, 'prompt write a note');
    await d.type(key, 'done');
    await expect(tabs).toHaveText(['Claude', 'Files', 'Messages']);
    await tabs.filter({ hasText: 'Files' }).click();
    await expect(page.locator('.tree-name', { hasText: 'notes.md' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test("Canopy's session: its card shows its context %, new and resumed (#153, sprint 7.5 P9)", async () => {
  test.setTimeout(120_000);
  const repo = join(work, 'plain-context');
  git(work, 'init', '-q', '-b', 'main', repo);
  const data = join(workLink, 'data-context');
  reposFile(data, repo, 'plain-context', false);
  const claudeConfigDir = join(work, 'claude-config-context');
  const percent = (d: ReturnType<typeof driver>) => d.canopyCard.locator('.usage-percent');

  const first = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  try {
    const d = driver(first.page);
    const key = await d.canopyKey();
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText('fake agent ready');
    await d.type(key, 'prompt hello from the user');
    await d.type(key, 'usage 42 0.5');
    await expect(percent(d)).toHaveText('42%');
  } finally {
    await first.app.close();
  }

  // Resumed at the next launch: the resumed conversation's status line carries its context.
  const second = await launchCanopy({ data, pick: repo, claudeConfigDir, canopySession: true });
  try {
    const d = driver(second.page);
    const key = await d.canopyKey();
    await d.session(key).click();
    await expect(d.terminal(key)).toContainText('fake agent resumed');
    await d.type(key, 'usage 17 0.6');
    await expect(percent(d)).toHaveText('17%');
  } finally {
    await second.app.close();
  }
});

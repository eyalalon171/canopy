/**
 * Fly (sprint 7.1): one page of everything that waits on the user. Claude's dialogs and the user's ended turns are
 * cards, read from the hooks main forwards (P3, P4); *Not yet* folds one into *Later* until its session does anything
 * new (P5); the feed has every session's turns, tasks, messages and answers (P6); the count on Fly's button is the
 * queue's (P8). Canopy's own session sits in the drawer, and the page keeps its filter across a switch. The built app,
 * its own app data and the fake `claude`, which replays the hooks P2's trial measured on 2.1.346.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { launchCanopy } from './app';

/** The window's own `getComputedStyle`, as a spec's types (no DOM library) see it. */
interface Styled {
  getComputedStyle(element: unknown): { readonly lineHeight: string };
}

/** A clamped element's heights, as a spec's types see it. */
interface Clamped {
  readonly clientHeight: number;
  readonly scrollHeight: number;
}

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

function makeRepo(name: string): string {
  const repo = join(work, name);
  git(work, 'init', '-q', '-b', 'main', repo);
  writeFileSync(join(repo, 'README.md'), 'test\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'first');
  return repo;
}

function repoEntry(path: string, name: string) {
  return {
    path,
    name,
    worktrees: 'never',
    found: 'show',
    added: [],
    dismissed: [],
    collapsed: false,
    collapsedGroups: [],
    plan: { kind: 'none' },
  };
}

function dataWith(name: string, repos: readonly object[]): string {
  const data = join(workLink, name);
  mkdirSync(data);
  writeFileSync(join(data, 'repos.json'), JSON.stringify({ version: 4, repos }));
  return data;
}

function helpers(page: Page) {
  const session = (key: string) => page.locator(`.session[data-session-key="${key}"]`);
  const pane = (key: string) => page.locator(`.session-terminal[data-session-key="${key}"]`);
  const terminal = (key: string) => pane(key).locator('.xterm-rows');
  const type = async (key: string, line: string) => {
    await session(key).click();
    await pane(key).click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const flyButton = page.getByRole('button', { name: /^Fly:/ });
  const flyCount = page.getByTestId('fly-count');
  const fly = page.getByRole('region', { name: 'Fly' });
  /** A card of the queue, by the session name on its first line. */
  const card = (name: string) =>
    fly.locator('.fly-card', { has: page.locator('.fly-card-meta b', { hasText: name }) });
  const closeFly = () => fly.getByRole('button', { name: 'Close Fly' }).click();
  return { session, terminal, type, flyButton, flyCount, fly, card, closeFly };
}

test.beforeAll(() => {
  workLink = mkdtempSync(join(tmpdir(), 'cnp-fly-'));
  work = realpathSync(workLink);
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

test('Fly cards an ended turn and a permission prompt, folds one in Later, and a message brings it back', async () => {
  const repo = makeRepo('fly-repo');
  const data = dataWith('data-queue', [repoEntry(repo, 'fly-repo')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-queue'),
  });
  const { session, terminal, type, flyButton, flyCount, fly, card } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-repo' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await expect(flyCount).toHaveCount(0);

    // The user's turn ends while another session is selected (`later`: Stop 1.5 s on): a card, counted.
    await type('s1', 'work');
    await type('s1', 'later');
    await session('s2').click();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');
    // A permission prompt in a turn, with its suggestions (P2's payload): counted too.
    await type('s2', 'work');
    await type('s2', 'flyask');
    await expect(session('s2')).toHaveAttribute('data-light', 'needs_you');
    await expect(flyCount).toHaveText('2');

    // The page: each card shows the whole request, and the reply in full; Fly takes no focus.
    await flyButton.click();
    await expect(fly).toBeVisible();
    const ended = card('Session 1');
    await expect(ended).toContainText('turn ended');
    await expect(ended).toContainText('Done: the fake task is finished. Nothing else changed.');
    const asked = card('Session 2');
    await expect(asked).toContainText('permission');
    await expect(asked.locator('.fly-code')).toContainText('"command": "touch b3.txt"');
    await expect(asked).toContainText('Allow Bash(touch:*) (session)');
    await expect(asked).toContainText('Switch this session to acceptEdits (session)');
    await expect(fly.getByRole('region', { name: 'Sessions' })).toContainText(
      'Done: the fake task is finished.',
    );
    await expect(page.locator('.fly-view:focus, .fly-view :focus')).toHaveCount(0);

    // *Not yet*: to *Later*, out of the count, the session's light as it was (P5).
    await ended.getByRole('button', { name: 'Not yet' }).click();
    await expect(flyCount).toHaveText('1');
    await expect(fly.locator('.fly-sub')).toHaveText('1 waits on you · 1 later');
    await fly.getByRole('button', { name: /Later/ }).click();
    await expect(ended.getByRole('button', { name: 'Back to the queue' })).toBeVisible();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');

    // *Open* goes to the session's terminal and closes Fly; answered there, its card leaves with its light.
    await asked.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's2');
    await expect(fly).toBeHidden();
    await type('s2', 'allow');
    await expect(session('s2')).toHaveAttribute('data-light', 'working');
    await expect(flyCount).toHaveCount(0);

    // A message to the folded session wakes it: its card is back, and its turn, a message's, makes no card of its own
    // but puts its reply on the user's card, as the session's light is that turn's (T7-13).
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: 'please merge' })}`);
    await expect(terminal('s2')).toContainText('status=delivered');
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    await expect(card('Session 1')).toHaveCount(1);
    await expect(card('Session 1')).toContainText('Done with the message: please merge');
    await expect(card('Session 1')).not.toContainText('Done: the fake task is finished.');
    await expect(fly.locator('.fly-sub')).toHaveText('1 waits on you');
    // The feed: the message, and the turn it started marked with its sender.
    const feed = fly.getByRole('region', { name: 'Feed' });
    await expect(feed.locator('.fly-line', { hasText: '→ Session 1: please merge' })).toHaveCount(
      1,
    );
    await expect(
      feed.locator('.fly-line', { hasText: 'a message from Session 2' }).first(),
    ).toContainText('Session 1');
    // T7-8: the sender as Canopy names it, not its wrapper's plain characters.
    await expect(feed).not.toContainText('Session-2');
  } finally {
    await app.close();
  }
});

test('a question, a plan and a cut request show whole on their cards; tasks reach the feed', async () => {
  const repo = makeRepo('fly-dialogs');
  const data = dataWith('data-dialogs', [repoEntry(repo, 'fly-dialogs')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-dialogs'),
  });
  const { terminal, type, flyButton, fly, card, closeFly } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-dialogs' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');

    await type('s1', 'flyquestion');
    await flyButton.click();
    const question = card('Session 1');
    await expect(question).toContainText('question');
    await expect(question).toContainText('Colour');
    await expect(question).toContainText('Which colour?');
    await expect(question.locator('.fly-options li')).toHaveText([
      '○ Red · Choose red',
      '○ Blue · Choose blue',
    ]);
    await closeFly();
    await type('s1', 'allow');

    // A plan's text from its payload; the file it names is never shown (ADR 0003).
    await type('s1', 'flyplan');
    await flyButton.click();
    await expect(card('Session 1')).toContainText('plan approval');
    await expect(card('Session 1').locator('.fly-plan')).toHaveText(
      '# Plan\n\nCreate d.txt containing hi.',
    );
    await expect(fly).not.toContainText('never-read');
    await closeFly();
    await type('s1', 'allow');

    // Over 64 KiB: cut, and the card says so.
    await type('s1', 'flybig');
    await flyButton.click();
    await expect(card('Session 1')).toContainText('Cut at 64 KiB');
    const shown = await card('Session 1').locator('.fly-code').textContent();
    expect(shown?.length).toBeLessThanOrEqual(64 * 1024);
    await closeFly();
    await type('s1', 'allow');

    // P10: the task tools are on for Canopy's sessions by default; each task is a feed line.
    await type('s1', 'flytasks');
    await expect(terminal('s1')).toContainText('task tools: 1');
    await flyButton.click();
    const feed = fly.getByRole('region', { name: 'Feed' });
    await expect(feed.locator('.fly-line-text').first()).toHaveText('Task done: Say hi');
    await expect(feed.locator('.fly-line', { hasText: 'Task: Say hi' })).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test("the task tools' setting reaches the next session, and the user's own value is kept", async () => {
  const repo = makeRepo('fly-tasks');
  const data = dataWith('data-tasks', [repoEntry(repo, 'fly-tasks')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-tasks'),
    env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '0' },
  });
  const { terminal, type } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-tasks' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await type('s1', 'flytasks');
    await expect(terminal('s1')).toContainText('task tools: 0');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Claude', exact: true }).click();
    const choice = page.getByLabel('Task tools');
    await expect(choice).toHaveValue('on');
    await choice.selectOption('when-present');
    await page.getByRole('button', { name: 'Close Settings' }).click();
    await page.getByRole('button', { name: 'New session in fly-tasks' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');
    await type('s2', 'flytasks');
    await expect(terminal('s2')).toContainText('task tools: 0');
  } finally {
    await app.close();
  }
});

test("Canopy's session sits in the drawer; a Canopy item is answered on its card; the filter stays across a switch", async () => {
  const repoA = makeRepo('fly-a');
  const repoB = makeRepo('fly-b');
  const data = dataWith('data-drawer', [repoEntry(repoA, 'fly-a'), repoEntry(repoB, 'fly-b')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repoA,
    claudeConfigDir: join(work, 'claude-config-drawer'),
    canopySession: true,
  });
  const { session, terminal, type, flyButton, flyCount, fly, card } = helpers(page);
  const canopyCard = page.locator('.canopy-pinned .session');
  try {
    await expect(canopyCard).toHaveCount(1, { timeout: 10_000 });
    const canopy = (await canopyCard.getAttribute('data-session-key')) ?? '';
    await expect(canopyCard).toHaveAttribute('data-light', 'idle', { timeout: 10_000 });
    await type(canopy, 'work');
    await type(canopy, 'done');
    // Looked at as it ended, so it makes no card (P4).
    await expect(canopyCard).toHaveAttribute('data-light', 'seen');

    await page.getByRole('button', { name: 'New session in fly-a' }).click();
    const a = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(a)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-b' }).click();
    const b = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(b)).toContainText('fake agent ready');

    // A message from another repo waits for the user's Deliver: a Canopy item, on the receiver's card. Both repos'
    // sessions are *Session 1*, so the receiver is named by its id, as `sessions` lists it.
    await type(a, 'api sessions');
    await expect(terminal(a)).toContainText(/api: you .*? id=[0-9a-f-]{36}/);
    const receiverId =
      /api: you [^\n]*? id=([0-9a-f-]{36})/.exec((await terminal(a).textContent()) ?? '')?.[1] ??
      '';
    const receiver = 'Session 1';
    await type(b, `api message ${JSON.stringify({ to: receiverId, text: 'cross-repo' })}`);
    await expect(terminal(b)).toContainText('status=held');
    await expect(flyCount).toHaveText('1');

    await flyButton.click();
    const drawer = fly.getByRole('region', { name: "Canopy's session" });
    await expect(drawer).toContainText('Done: the fake task is finished.');
    const held = card(receiver);
    await expect(held.getByRole('region', { name: 'A message waits for you' })).toContainText(
      'cross-repo',
    );
    // T7-7: both are *Session 1*: the card names its repo and worktree, and the feed's line its sender's.
    await expect(held.locator('.fly-card-place')).toHaveText('fly-a › main');
    await expect(
      fly
        .getByRole('region', { name: 'Feed' })
        .locator('.fly-line', { hasText: '→ Session 1: cross-repo' })
        .locator('.fly-line-place'),
    ).toHaveText('fly-b › main');

    // The drawer folds to its title line, and opens again (P8, layout C).
    await drawer.getByRole('button', { name: 'Hide' }).click();
    await expect(drawer.locator('.fly-drawer-body')).toHaveCount(0);
    await expect(drawer).toContainText('Canopy’s session');
    await expect(drawer.getByRole('button', { name: 'Show' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    // The filter and the fold: fly-b's view shows no card of fly-a's, and both stay across Usage, Plans and a session.
    await fly.getByLabel('Show the repo').selectOption(repoB);
    await expect(held).toHaveCount(0);
    await page.getByRole('button', { name: 'Usage', exact: true }).click();
    await expect(fly).toBeHidden();
    await flyButton.click();
    await page.getByRole('button', { name: 'Plans', exact: true }).click();
    await expect(fly).toBeHidden();
    await session(b).click();
    await flyButton.click();
    await expect(fly.getByLabel('Show the repo')).toHaveValue(repoB);
    await expect(held).toHaveCount(0);
    await expect(drawer.locator('.fly-drawer-body')).toHaveCount(0);
    await drawer.getByRole('button', { name: 'Show' }).click();
    await expect(drawer).toContainText('Done: the fake task is finished.');
    await fly.getByLabel('Show the repo').selectOption('');

    // Answered on its card, through 5.25's call: it leaves, and the count with it.
    await held.getByRole('button', { name: 'Deliver' }).click();
    await expect(held).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);

    // The drawer's Open goes to Canopy's session.
    await drawer.getByRole('button', { name: 'Open' }).click();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', canopy);
  } finally {
    await app.close();
  }
});

test('a trust prompt is a card with Open only; an ask is confirmed on its card, whole, and the feed says so', async () => {
  const repo = makeRepo('fly-ask');
  const data = dataWith('data-ask', [repoEntry(repo, 'fly-ask')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-ask'),
    env: { CANOPY_FAKE_CLAUDE_TRUST: 'ask' },
  });
  const { session, terminal, type, flyButton, flyCount, fly, card, closeFly } = helpers(page);
  try {
    // T1-18's folder-trust prompt: a *needs you* no hook describes, so a card of no known kind, with Open only.
    await page.getByRole('button', { name: 'New session in fly-ask' }).click();
    await expect(terminal('s1')).toContainText('Yes, I trust this folder');
    await expect(session('s1')).toHaveAttribute('data-light', 'needs_you');
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    const trust = card('Session 1');
    await expect(trust).toContainText('needs you');
    await expect(trust).toContainText('It waits on you in its terminal.');
    await expect(trust.getByRole('button')).toHaveText(['Open', 'Not yet']);
    await trust.getByRole('button', { name: 'Open', exact: true }).click();
    await page.locator('.session-terminal[data-session-key="s1"]').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(terminal('s1')).toContainText('fake agent ready');
    await expect(flyCount).toHaveCount(0);

    // An ask with an 8 KiB first command, the most a start takes: shown whole on its card, never cut (P4).
    const tail = ' TAIL-0123456789-END';
    const words = 'read the plan and ';
    const long = `${words.repeat(Math.ceil(8192 / words.length)).slice(0, 8192 - tail.length)}${tail}`;
    const args = join(work, 'fly-start.json');
    writeFileSync(args, JSON.stringify({ where: 'folder', prompt: long }));
    await type('s1', `apifile start_session ${args}`);
    await expect(terminal('s1')).toContainText("api: waiting for the user's OK in Canopy");
    await expect(flyCount).toHaveText('1');
    await flyButton.click();
    const ask = card('Session 1').getByRole('region', { name: 'A session asks you' });
    await expect(ask).toContainText(tail.trim());
    await expect(card('Session 1')).not.toContainText('Cut at 64 KiB');

    // *Confirm* on the card: the session starts, the dock under the asker drops it, and the feed has the line.
    await ask.getByRole('button', { name: 'Confirm' }).click();
    await expect(flyCount).toHaveCount(0);
    await expect(page.locator('.session')).toHaveCount(2, { timeout: 15_000 });
    await expect(
      fly.getByRole('region', { name: 'Feed' }).locator('.fly-line', { hasText: 'by you' }),
    ).toHaveCount(1);
    // T7-8: the confirmed ask's notice wakes the asker; its turn's line names the app as every line does.
    await expect(
      fly
        .getByRole('region', { name: 'Feed' })
        .locator('.fly-line', { hasText: 'a message from the Canopy app' }),
    ).toHaveCount(1);
    await closeFly();
    await session('s1').click();
    await expect(page.getByRole('region', { name: 'A session asks you' })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('each card and line names its repo and worktree; a last reply is plain, whole lines; Mark seen (T7-7, T7-8, T7-10)', async () => {
  const repoX = makeRepo('fly-x');
  const repoY = makeRepo('fly-y');
  const data = dataWith('data-place', [repoEntry(repoX, 'fly-x'), repoEntry(repoY, 'fly-y')]);
  // A Markdown reply of seven lines once its marks and blank lines go: the *Sessions* column shows three.
  const reply = [
    '## Summary',
    '',
    'The **login form** posts to `/auth/login`.',
    '',
    ...['one', 'two', 'three', 'four', 'five'].map((n) => `- item ${n}`),
  ].join('\n');
  const { app, page } = await launchCanopy({
    data,
    pick: repoX,
    claudeConfigDir: join(work, 'claude-config-place'),
    env: { CANOPY_FAKE_REPLY: JSON.stringify(reply).slice(1, -1) },
  });
  const { session, terminal, type, flyButton, flyCount, fly, closeFly } = helpers(page);
  try {
    await page.getByRole('button', { name: 'New session in fly-x' }).click();
    const x = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(x)).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-y' }).click();
    const y = (await page.locator('.session.selected').getAttribute('data-session-key')) ?? '';
    await expect(terminal(y)).toContainText('fake agent ready');

    // fly-x's *Session 1* ends a turn unseen (`later`: Stop 1.5 s on), while fly-y's *Session 1* is selected.
    await type(x, 'work');
    await type(x, 'later');
    await session(y).click();
    await expect(session(x)).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');

    await flyButton.click();
    const ended = fly.locator('.fly-card', { hasText: 'turn ended' });
    await expect(ended.locator('.fly-card-place')).toHaveText('fly-x › main');
    await expect(ended).toHaveAttribute('aria-label', 'Session 1, fly-x › main: turn ended');
    const line = fly
      .getByRole('region', { name: 'Feed' })
      .locator('.fly-line', { hasText: 'Turn ended' })
      .first();
    await expect(line.locator('.fly-line-name')).toHaveText('Session 1');
    await expect(line.locator('.fly-line-place')).toHaveText('fly-x › main');

    // The last reply: its words, and three whole lines of them (T7-8).
    const last = fly.getByRole('region', { name: 'Sessions' }).locator('.fly-last-reply');
    await expect(last).toHaveText(
      [
        'Summary',
        'The login form posts to /auth/login.',
        ...['one', 'two', 'three', 'four', 'five'].map((n) => `• item ${n}`),
      ].join('\n'),
    );
    const box = await last.evaluate((el: Clamped) => ({
      shown: el.clientHeight,
      whole: el.scrollHeight,
      line: parseFloat((globalThis as unknown as Styled).getComputedStyle(el).lineHeight),
    }));
    expect(box.whole).toBeGreaterThan(box.shown);
    expect(Math.abs(box.shown - 3 * box.line)).toBeLessThan(1);

    // *Mark seen* is on a *turn ended* card only: the card goes, the light turns Seen as a look would (T7-10).
    await expect(ended.getByRole('button')).toHaveText(['Open', 'Mark seen', 'Not yet']);
    await ended.getByRole('button', { name: 'Mark seen' }).click();
    await expect(ended).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);
    await expect(session(x)).toHaveAttribute('data-light', 'seen');
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', y);

    // A later turn's end, unseen, brings a new card.
    await closeFly();
    await type(x, 'work');
    await type(x, 'later');
    await session(y).click();
    await expect(session(x)).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');
  } finally {
    await app.close();
  }
});

test("a turn-ended card's Open and Mark seen drop it while a message's turn works (T7-13)", async () => {
  const repo = makeRepo('fly-working');
  const data = dataWith('data-working', [repoEntry(repo, 'fly-working')]);
  const { app, page } = await launchCanopy({
    data,
    pick: repo,
    claudeConfigDir: join(work, 'claude-config-working'),
  });
  const { session, terminal, type, flyButton, flyCount, fly, card } = helpers(page);
  /** Session 1's user turn ends unseen (`later`: Stop 1.5 s on), then a message's turn there works until released. */
  const endedThenWorking = async (release: string) => {
    await type('s1', 'work');
    await type('s1', 'later');
    await session('s2').click();
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveText('1');
    await type('s2', `api message ${JSON.stringify({ to: 'Session 1', text: `hold ${release}` })}`);
    await expect(session('s1')).toHaveAttribute('data-light', 'working');
  };
  try {
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await expect(terminal('s1')).toContainText('fake agent ready');
    await page.getByRole('button', { name: 'New session in fly-working' }).click();
    await expect(terminal('s2')).toContainText('fake agent ready');

    // *Open* while it works: the card goes at once, though the light has no *seen* to report until it rests.
    const first = join(work, 'release-open');
    await endedThenWorking(first);
    await flyButton.click();
    await card('Session 1').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.locator('.session.selected')).toHaveAttribute('data-session-key', 's1');
    await session('s2').click();
    await expect(flyCount).toHaveCount(0);
    // The message's turn ends unseen: no card comes back, as none waited.
    writeFileSync(first, '');
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(flyCount).toHaveCount(0);

    // *Mark seen* while it works: the card goes, and the session goes on working.
    const second = join(work, 'release-mark');
    await endedThenWorking(second);
    await flyButton.click();
    await card('Session 1').getByRole('button', { name: 'Mark seen' }).click();
    await expect(card('Session 1')).toHaveCount(0);
    await expect(flyCount).toHaveCount(0);
    await expect(session('s1')).toHaveAttribute('data-light', 'working');
    writeFileSync(second, '');
    await expect(session('s1')).toHaveAttribute('data-light', 'finished');
    await expect(fly.locator('.fly-card')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

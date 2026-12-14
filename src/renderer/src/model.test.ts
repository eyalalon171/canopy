import { describe, expect, it } from 'vitest';

import {
  ageText,
  canOpenShell,
  canReopen,
  cardDetail,
  CHANGES_TAB,
  CLAUDE_TAB,
  FILES_TAB,
  NO_PANEL,
  PANEL_HEIGHT,
  panelShell,
  shellLabel,
  shellName,
  setupMark,
  setupMarkTitle,
  goneAtClose,
  agoText,
  initialModel,
  labelLine,
  freshestLimit,
  limitParts,
  labelFromPrompt,
  lightOf,
  openAtClose,
  reduce,
  runningIn,
  sessionDetail,
  sharesFolder,
  shownTabs,
  sessionLabel,
  stamp,
  usageLevel,
  usageParts,
  whereText,
  type Action,
  type Model,
} from './model';
import type { ListedSession } from '../../shared/api';

const REPO = {
  path: '/r/app',
  name: 'app',
  worktrees: 'ask',
  found: 'show',
  collapsed: false,
  collapsedGroups: [],
  plan: { kind: 'none' },
} as const;
const OTHER = {
  path: '/r/lib',
  name: 'lib',
  worktrees: 'ask',
  found: 'show',
  collapsed: false,
  collapsedGroups: [],
  plan: { kind: 'none' },
} as const;

function apply(model: Model, ...actions: Action[]): Model {
  return actions.reduce(reduce, model);
}

/** A model with one started session `s1` (id `id1`) in REPO, selected, window focused. */
function oneSession(): Model {
  return apply(
    initialModel,
    { type: 'repoAdded', repo: REPO },
    { type: 'sessionRequested', repoPath: REPO.path },
    { type: 'sessionStarted', key: 's1', id: 'id1' },
  );
}

/** Each session's *another session in this folder* note, in order (T5-34). */
const shares = (model: Model) => model.sessions.map((s) => sharesFolder(model, s));

const lightOfKey = (model: Model, key: string) => {
  const entry = model.sessions.find((s) => s.key === key);
  if (entry === undefined) throw new Error(`no session ${key}`);
  return lightOf(entry);
};

describe('lights', () => {
  it('goes starting → idle → working → needs you → working → finished', () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
    );
    expect(lightOfKey(model, 's1')).toBe('starting');
    model = apply(model, { type: 'sessionStarted', key: 's1', id: 'id1' });
    expect(lightOfKey(model, 's1')).toBe('idle');
    // Another session is selected, so the end of the turn is unseen.
    model = apply(model, { type: 'sessionRequested', repoPath: REPO.path });
    const seen = [];
    for (const state of ['working', 'needs_you', 'working', 'turn_ended'] as const) {
      model = apply(model, { type: 'state', id: 'id1', state });
      seen.push(lightOfKey(model, 's1'));
    }
    expect(seen).toEqual(['working', 'needs_you', 'working', 'finished']);
  });

  it('finished turns seen once the user looks: selected while the window has focus', () => {
    let model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'focus', focused: false }, { type: 'select', key: 's1' });
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'focus', focused: true });
    expect(lightOfKey(model, 's1')).toBe('seen');
  });

  it('shows background work, then finished once it ends unseen', () => {
    let model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'state', id: 'id1', state: 'background' },
    );
    expect(lightOfKey(model, 's1')).toBe('background');
    model = apply(model, { type: 'state', id: 'id1', state: 'turn_ended' });
    expect(lightOfKey(model, 's1')).toBe('finished');
  });

  it("Fly's Mark seen turns a finished turn seen, as a look does, and a later turn's end finishes again (T7-10)", () => {
    let model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    const before = apply(model, { type: 'markSeen', id: 'nobody' });
    expect(before).toBe(model);
    model = apply(model, { type: 'markSeen', id: 'id1' });
    expect(lightOfKey(model, 's1')).toBe('seen');
    expect(apply(model, { type: 'markSeen', id: 'id1' })).toBe(model);
    model = apply(
      model,
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
  });

  it('a turn that ends while the user is looking goes straight to seen', () => {
    const model = apply(oneSession(), { type: 'state', id: 'id1', state: 'turn_ended' });
    expect(lightOfKey(model, 's1')).toBe('seen');
  });

  it('after a turn: finished until seen, seen after, idle again after /clear (sprint 2.14, P3)', () => {
    let model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'select', key: 's1' });
    expect(lightOfKey(model, 's1')).toBe('seen');
    // Another turn while the user looks elsewhere is bright again.
    model = apply(
      model,
      { type: 'select', key: 's2' },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'select', key: 's1' });
    // A manual `/compact` is working, then ended by the registry; its `SessionStart` sends nothing (sprint 2.7).
    model = apply(
      model,
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
    // `/clear`: main's `SessionStart` turns the state `idle`, and reports a new conversation, with no turn yet (T2-29).
    model = apply(
      model,
      { type: 'state', id: 'id1', state: 'idle' },
      { type: 'conversationStart', id: 'id1', start: 'new' },
    );
    expect(lightOfKey(model, 's1')).toBe('idle');
    model = apply(
      model,
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
  });

  it('keeps the turn through background work and a wait, not through a new conversation', () => {
    let model = apply(
      oneSession(),
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
      { type: 'state', id: 'id1', state: 'background' },
      { type: 'state', id: 'id1', state: 'needs_you' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
    // Main's `idle` alone says nothing of the conversation (T2-29); its start does.
    model = apply(model, { type: 'state', id: 'id1', state: 'idle' });
    expect(model.sessions[0]?.hasTurn).toBe(true);
    model = apply(model, { type: 'conversationStart', id: 'id1', start: 'new' });
    expect(model.sessions[0]?.hasTurn).toBe(false);
  });

  // T2-29: the gaps 2.14 accepted, closed by the conversation start main reports.
  it('/resume of a conversation with turns stays seen, from a session with turns or one without (T2-29)', () => {
    let model = apply(
      oneSession(),
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
    model = apply(
      model,
      { type: 'state', id: 'id1', state: 'idle' },
      { type: 'conversationStart', id: 'id1', start: 'resumed' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
    // A `/clear`, then a `/resume` before any prompt: main's state stays `idle`, so only the starts come.
    model = apply(model, { type: 'conversationStart', id: 'id1', start: 'new' });
    expect(lightOfKey(model, 's1')).toBe('idle');
    model = apply(model, { type: 'conversationStart', id: 'id1', start: 'resumed' });
    expect(lightOfKey(model, 's1')).toBe('seen');
    // Its next turn is finished, then seen, as any other.
    model = apply(
      model,
      { type: 'focus', focused: false },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
  });

  it('a turn that ends while the window is in the background is finished', () => {
    const model = apply(
      oneSession(),
      { type: 'focus', focused: false },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
  });

  it('exited wins over any state, and stays', () => {
    const model = apply(
      oneSession(),
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: 1 } },
      { type: 'state', id: 'id1', state: 'working' },
    );
    expect(lightOfKey(model, 's1')).toBe('exited');
  });

  it('applies a state that arrived before the session had its id', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'prompt', id: 'id1', text: 'early prompt' },
      { type: 'sessionStarted', key: 's1', id: 'id1' },
    );
    expect(lightOfKey(model, 's1')).toBe('working');
    expect(model.sessions[0]?.label).toBe('early prompt');
    expect(model.early).toEqual({});
  });
});

describe('sessions', () => {
  it('numbers sessions per repo and notes a second one in the same folder', () => {
    const model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionRequested', repoPath: OTHER.path },
    );
    expect(model.sessions.map((s) => [s.key, s.number])).toEqual([
      ['s1', 1],
      ['s2', 2],
      ['s3', 1],
    ]);
    expect(shares(model)).toEqual([true, true, false]);
    expect(model.selected).toBe('s3');
  });

  it('a session started after the other one exited does not share the folder', () => {
    const model = apply(
      oneSession(),
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: undefined } },
      { type: 'sessionRequested', repoPath: REPO.path },
    );
    expect(shares(model)).toEqual([false, false]);
  });

  it('works the note out from the sessions running now (T5-34)', () => {
    const alone = oneSession();
    expect(shares(alone)).toEqual([false]);
    // A second joins: the first, already in the folder, gets the note too.
    const joined = apply(
      alone,
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's2', id: 'id2' },
    );
    expect(shares(joined)).toEqual([true, true]);
    // The other ends: the note clears on the one still running, and never shows on the one that ended.
    const ended = apply(joined, {
      type: 'exited',
      exit: { sessionId: 'id1', exitCode: 0, signal: undefined },
    });
    expect(shares(ended)).toEqual([false, false]);
  });

  it('labels a session with its first prompt only', () => {
    const model = apply(
      oneSession(),
      { type: 'prompt', id: 'id1', text: 'fix the login bug' },
      { type: 'prompt', id: 'id1', text: 'and now the tests' },
    );
    expect(model.sessions[0]?.label).toBe('fix the login bug');
  });

  it('removes only exited sessions, and selects a neighbour', () => {
    let model = apply(oneSession(), { type: 'sessionRequested', repoPath: REPO.path });
    model = apply(model, { type: 'select', key: 's1' }, { type: 'remove', key: 's1' });
    expect(model.sessions).toHaveLength(2);
    model = apply(
      model,
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: undefined } },
      { type: 'remove', key: 's1' },
    );
    expect(model.sessions.map((s) => s.key)).toEqual(['s2']);
    expect(model.selected).toBe('s2');
  });

  it('remembers a stop the user confirmed, and forgets one they cancelled', () => {
    let model = apply(oneSession(), { type: 'stopping', key: 's1', stopping: true });
    expect(model.sessions[0]?.stopped).toBe(true);
    model = apply(model, { type: 'stopping', key: 's1', stopping: false });
    expect(model.sessions[0]?.stopped).toBe(false);
  });

  it('drops a session that failed to start', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionFailed', key: 's1' },
    );
    expect(model.sessions).toEqual([]);
    expect(model.selected).toBeUndefined();
  });

  it('removes a repo with its exited sessions, but not while one runs there', () => {
    let model = apply(
      oneSession(),
      { type: 'repoAdded', repo: OTHER },
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'sessionStarted', key: 's2', id: 'id2' },
      { type: 'repoRemoved', path: REPO.path },
    );
    expect(model.repos.map((r) => r.name)).toEqual(['app', 'lib']);
    model = apply(
      model,
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: undefined } },
      { type: 'select', key: 's1' },
      { type: 'repoRemoved', path: REPO.path },
    );
    expect(model.repos.map((r) => r.name)).toEqual(['lib']);
    expect(model.sessions.map((s) => s.key)).toEqual(['s2']);
    expect(model.selected).toBe('s2');
  });

  it('shows the saved repos on load', () => {
    const model = apply(initialModel, { type: 'reposLoaded', repos: [REPO, OTHER] });
    expect(model.repos).toEqual([REPO, OTHER]);
  });

  it('adds each repo once', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'repoAdded', repo: REPO },
    );
    expect(model.repos).toEqual([REPO]);
  });
});

describe('folders and worktrees', () => {
  const WT = '/r/app-fix';

  it('runs a session in the repo folder by default, or in the folder asked for', () => {
    const model = apply(oneSession(), {
      type: 'sessionRequested',
      repoPath: REPO.path,
      folder: WT,
    });
    expect(model.sessions.map((s) => [s.key, s.repoPath, s.folder])).toEqual([
      ['s1', REPO.path, REPO.path],
      ['s2', REPO.path, WT],
    ]);
  });

  it('notes a shared folder only when another session runs in that same folder', () => {
    const model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: REPO.path, folder: WT },
      { type: 'sessionRequested', repoPath: REPO.path, folder: WT },
    );
    expect(shares(model)).toEqual([false, true, true]);
    expect(runningIn(model, WT).map((s) => s.key)).toEqual(['s2', 's3']);
    const more = apply(model, { type: 'sessionRequested', repoPath: REPO.path });
    expect(shares(more)).toEqual([true, true, true, true]);
  });

  it('numbers sessions per repo across its folders', () => {
    const model = apply(oneSession(), {
      type: 'sessionRequested',
      repoPath: REPO.path,
      folder: WT,
    });
    expect(model.sessions.map((s) => s.number)).toEqual([1, 2]);
  });

  it('keeps the branch from the start and from later notices, and knows detached from unknown', () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path, folder: WT },
    );
    const entry = () => model.sessions[0] ?? fail();
    expect(whereText(entry())).toBe('app-fix');
    model = apply(model, { type: 'sessionStarted', key: 's1', id: 'id1', branch: 'fix' });
    expect(whereText(entry())).toBe('fix · app-fix');
    model = apply(model, { type: 'branch', id: 'id1', branch: undefined });
    expect(whereText(entry())).toBe('detached · app-fix');
    model = apply(model, { type: 'branch', id: 'id1', branch: 'other' });
    expect(whereText(entry())).toBe('other · app-fix');
    // Started without a branch given (unknown): neither a branch nor "detached".
    expect(whereText(oneSession().sessions[0] ?? fail())).toBe('');
  });

  it("changes a repo's worktree choice", () => {
    const model = apply(oneSession(), {
      type: 'repoChanged',
      repo: { ...REPO, worktrees: 'always' },
    });
    expect(model.repos[0]?.worktrees).toBe('always');
  });
});

describe('age of the light', () => {
  const at = (model: Model, action: Action, now: number) =>
    stamp(model, reduce(model, action), now);

  it('stamps a new session, then only when its light changes', () => {
    let model = at(
      apply(initialModel, { type: 'repoAdded', repo: REPO }),
      {
        type: 'sessionRequested',
        repoPath: REPO.path,
      },
      1000,
    );
    expect(model.sessions[0]?.since).toBe(1000);
    model = at(model, { type: 'sessionStarted', key: 's1', id: 'id1' }, 2000);
    expect(model.sessions[0]?.since).toBe(2000); // starting → idle
    model = at(model, { type: 'prompt', id: 'id1', text: 'hello' }, 3000);
    expect(model.sessions[0]?.since).toBe(2000); // the label changed, not the light
    model = at(model, { type: 'state', id: 'id1', state: 'working' }, 4000);
    model = at(model, { type: 'state', id: 'id1', state: 'working' }, 5000);
    expect(model.sessions[0]?.since).toBe(4000);
  });

  it('leaves other sessions alone', () => {
    let model = at(oneSession(), { type: 'sessionRequested', repoPath: OTHER.path }, 1000);
    model = at(model, { type: 'state', id: 'id1', state: 'working' }, 2000);
    expect(model.sessions.map((s) => s.since)).toEqual([2000, 1000]);
  });

  it('shows the age on the row, after where the session runs', () => {
    const model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: REPO.path, folder: '/r/app-fix' },
      { type: 'sessionStarted', key: 's2', id: 'id2', branch: 'fix' },
    );
    const stamped = stamp(initialModel, model, 0 + 1);
    const [first, second] = stamped.sessions;
    expect(sessionDetail(first ?? fail(), 1 + 4 * 60_000)).toBe('4 min');
    expect(sessionDetail(second ?? fail(), 1 + 90 * 60_000)).toBe('fix · app-fix · 1 h');
  });

  it("writes a card's second line: branch unless it's the title's, then the age (sprint 2.11, P2)", () => {
    const model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: REPO.path, folder: '/r/app-fix' },
      { type: 'sessionStarted', key: 's2', id: 'id2', branch: 'fix' },
    );
    const [, second] = stamp(initialModel, model, 1).sessions;
    const entry = second ?? fail();
    // Under its own worktree's title: the folder name and the branch both go.
    expect(cardDetail(entry, 'fix', 1 + 90 * 60_000)).toEqual({ gone: false, age: '1 h' });
    // A switch inside the session: the branch shows.
    expect(cardDetail(entry, 'main', 1 + 90 * 60_000)).toEqual({
      gone: false,
      branch: 'fix',
      age: '1 h',
    });
    // Under the repo itself, with no worktree titles.
    expect(cardDetail(entry, undefined, 1)).toEqual({ gone: false, branch: 'fix', age: 'now' });
  });

  it("writes no branch on Canopy's own card, whose folder isn't a repo (sprint 7.3)", () => {
    const model = apply(oneSession(), {
      type: 'canopyRequested',
      folder: '/data/canopy-session',
      name: 'Canopy',
    });
    const entry = model.sessions.find((s) => s.canopy === true) ?? fail();
    expect(cardDetail({ ...entry, detached: true }, undefined, 0)).toEqual({ gone: false });
    expect(whereText({ ...entry, detached: true })).toBe('every repo');
  });

  it('writes ages short', () => {
    expect([0, 59_999, 60_000, 3_599_999, 3_600_000, 86_400_000 * 3].map(ageText)).toEqual([
      'now',
      'now',
      '1 min',
      '59 min',
      '1 h',
      '3 d',
    ]);
    expect([agoText(0), agoText(120_000)]).toEqual(['just now', '2 min ago']);
  });
});

describe('saved sessions', () => {
  const saved = (id: string, extra: Partial<ListedSession> = {}): ListedSession => ({
    id,
    agent: 'claude',
    repoPath: REPO.path,
    folder: REPO.path,
    label: `task ${id}`,
    branch: 'main',
    startedAt: 1000,
    since: 5000,
    open: true,
    ...extra,
  });

  const loaded = (...sessions: ListedSession[]) =>
    apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'repoAdded', repo: OTHER },
      { type: 'savedLoaded', sessions },
    );

  it('come back as closed rows with their label, folder, branch and age, numbered per repo', () => {
    const model = loaded(
      saved('a'),
      saved('b', { folder: '/r/app-session-2', branch: 'session-2', open: false }),
      saved('c', { repoPath: OTHER.path, folder: OTHER.path }),
    );
    expect(model.sessions.map((s) => [s.key, s.id, s.number, lightOf(s), s.openAtClose])).toEqual([
      ['s1', 'a', 1, 'closed', true],
      ['s2', 'b', 2, 'closed', false],
      ['s3', 'c', 1, 'closed', true],
    ]);
    const b = model.sessions[1];
    if (b === undefined) throw new Error('no row');
    expect(sessionLabel(b)).toBe('Session 2');
    expect(labelLine(b)).toBe('\ntask b');
    expect(sessionDetail(b, 5000 + 3 * 60_000)).toBe('session-2 · app-session-2 · 3 min');
    expect(model.selected).toBeUndefined();
    // Not running: they don't take their folder, and a new session is numbered after them.
    expect(runningIn(model, REPO.path)).toEqual([]);
    const next = apply(model, { type: 'sessionRequested', repoPath: REPO.path });
    expect(next.sessions.at(-1)).toMatchObject({ key: 's4', number: 3 });
    expect(shares(next)).toEqual([false, false, false, false]);
  });

  it('keep the number they were saved with, unless their repo already has it (T5-23)', () => {
    const model = loaded(
      saved('a', { number: 4 }),
      saved('b'),
      saved('c', { number: 4 }),
      saved('d', { repoPath: OTHER.path, folder: OTHER.path, number: 4 }),
    );
    expect(model.sessions.map((s) => [s.id, s.number])).toEqual([
      ['a', 4],
      ['b', 5],
      ['c', 6],
      ['d', 4],
    ]);
    expect(sessionLabel(model.sessions[0] ?? fail())).toBe('Session 4');
    const running = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'savedLoaded', sessions: [saved('a', { number: 1 })] },
    );
    expect(running.sessions.map((s) => s.number)).toEqual([1, 2]);
  });

  it('keep the age they were saved with', () => {
    const before = apply(initialModel, { type: 'repoAdded', repo: REPO });
    const after = stamp(
      before,
      reduce(before, { type: 'savedLoaded', sessions: [saved('a')] }),
      9000,
    );
    expect(after.sessions[0]?.since).toBe(5000);
  });

  it('are loaded once', () => {
    const model = apply(loaded(saved('a')), { type: 'savedLoaded', sessions: [saved('a')] });
    expect(model.sessions).toHaveLength(1);
  });

  it('offer the ones open at close for reopening, until dismissed', () => {
    let model = loaded(saved('a'), saved('b', { open: false }), saved('c'));
    expect(openAtClose(model).map((s) => s.id)).toEqual(['a', 'c']);
    model = apply(model, { type: 'reopenDismissed' });
    expect(openAtClose(model)).toEqual([]);
    expect(model.sessions.map(lightOf)).toEqual(['closed', 'closed', 'closed']);
  });

  it('reopen in a fresh terminal under their saved id, keeping number and label', () => {
    let model = loaded(saved('a'), saved('b'));
    model = apply(model, { type: 'reopenRequested', key: 's2' });
    const row = model.sessions[1];
    expect(row).toMatchObject({
      key: 's3',
      number: 2,
      label: 'task b',
      resumeId: 'b',
      closed: false,
    });
    expect(row?.id).toBeUndefined();
    expect(model.selected).toBe('s3');
    expect(lightOfKey(model, 's3')).toBe('starting');
    // A state that comes before the start resolves waits for it, as for a new session.
    model = apply(
      model,
      { type: 'state', id: 'b', state: 'working' },
      { type: 'sessionStarted', key: 's3', id: 'b', branch: 'main' },
    );
    expect(lightOfKey(model, 's3')).toBe('working');
    expect(runningIn(model, REPO.path).map((s) => s.key)).toEqual(['s3']);
    expect(openAtClose(model).map((s) => s.id)).toEqual(['a']);
  });

  it('a reopened row starts at seen, its conversation having had a turn; /clear in it makes it idle (P3)', () => {
    let model = apply(loaded(saved('a')), { type: 'reopenRequested', key: 's1' });
    expect(lightOfKey(model, 's2')).toBe('starting');
    // Main starts it at `idle` and its `SessionStart` (`source: resume`) changes no state; it reports a resumed start.
    model = apply(
      model,
      { type: 'sessionStarted', key: 's2', id: 'a', branch: 'main' },
      { type: 'conversationStart', id: 'a', start: 'resumed' },
    );
    expect(lightOfKey(model, 's2')).toBe('seen');
    model = apply(
      model,
      { type: 'state', id: 'a', state: 'working' },
      { type: 'state', id: 'a', state: 'turn_ended' },
      { type: 'state', id: 'a', state: 'idle' },
      { type: 'conversationStart', id: 'a', start: 'new' },
    );
    expect(lightOfKey(model, 's2')).toBe('idle');
  });

  it('a reopened row that /clears before any prompt goes idle, with no state from main (T2-29)', () => {
    let model = apply(
      loaded(saved('a')),
      { type: 'reopenRequested', key: 's1' },
      { type: 'sessionStarted', key: 's2', id: 'a', branch: 'main' },
      { type: 'conversationStart', id: 'a', start: 'resumed' },
    );
    expect(lightOfKey(model, 's2')).toBe('seen');
    model = apply(model, { type: 'conversationStart', id: 'a', start: 'new' });
    expect(lightOfKey(model, 's2')).toBe('idle');
  });

  it("a conversation start that comes before the session's id is kept until it starts (T2-29)", () => {
    let model = apply(loaded(saved('a')), { type: 'reopenRequested', key: 's1' });
    model = apply(model, { type: 'conversationStart', id: 'a', start: 'new' });
    expect(model.early['a']).toEqual({ start: 'new' });
    model = apply(model, { type: 'sessionStarted', key: 's2', id: 'a', branch: 'main' });
    expect(model.early).toEqual({});
    expect(lightOfKey(model, 's2')).toBe('idle');
  });

  it('go back to closed when reopening is refused', () => {
    let model = apply(loaded(saved('a')), { type: 'reopenRequested', key: 's1' });
    model = apply(model, { type: 'reopenFailed', key: 's2' });
    expect(model.sessions).toHaveLength(1);
    expect(model.sessions[0]).toMatchObject({
      key: 's2',
      id: 'a',
      closed: true,
      openAtClose: true,
    });
    expect(openAtClose(model)).toHaveLength(1);
    expect(model.sessions[0]).not.toHaveProperty('resumeId');
  });

  it('offer Reopen only when not running and there is a conversation', () => {
    let model = apply(oneSession(), { type: 'sessionRequested', repoPath: REPO.path });
    model = apply(
      model,
      { type: 'sessionStarted', key: 's2', id: 'id2' },
      { type: 'prompt', id: 'id1', text: 'fix it' },
    );
    const row = (key: string) => {
      const entry = model.sessions.find((s) => s.key === key);
      if (entry === undefined) throw new Error(key);
      return entry;
    };
    expect(canReopen(row('s1'))).toBe(false);
    const ended = { sessionId: '', exitCode: 0, signal: undefined };
    model = apply(
      model,
      { type: 'exited', exit: { ...ended, sessionId: 'id1' } },
      { type: 'exited', exit: { ...ended, sessionId: 'id2' } },
    );
    // s1 had a prompt; s2 never did, so there's nothing to resume.
    expect(canReopen(row('s1'))).toBe(true);
    expect(canReopen(row('s2'))).toBe(false);
    model = apply(model, { type: 'reopenRequested', key: 's1' });
    expect(model.sessions.map((s) => [s.key, s.resumeId, lightOf(s)])).toEqual([
      ['s3', 'id1', 'starting'],
      ['s2', undefined, 'exited'],
    ]);
  });

  it('whose folder is gone say so, and are neither reopened nor offered', () => {
    const model = loaded(
      saved('a'),
      saved('b', { folder: '/r/app-old', branch: 'old', gone: true }),
      saved('c', { gone: true, open: false }),
    );
    const b = model.sessions[1];
    if (b === undefined) throw new Error('no row');
    expect(sessionDetail(b, 5000)).toBe('folder gone · old · app-old · now');
    // A closed card keeps two lines, the gone folder first (sprint 2.11, P3).
    expect(cardDetail(b, 'old', 5000)).toEqual({ gone: true, age: 'now' });
    expect(model.sessions.map(canReopen)).toEqual([true, false, false]);
    expect(openAtClose(model).map((s) => s.id)).toEqual(['a']);
    expect(goneAtClose(model).map((s) => s.id)).toEqual(['b']);
    expect(apply(model, { type: 'reopenRequested', key: 's2' })).toEqual(model);
    const dismissed = apply(model, { type: 'reopenDismissed' });
    expect(goneAtClose(dismissed)).toEqual([]);
    // Removing it is still allowed.
    expect(apply(model, { type: 'remove', key: 's2' }).sessions.map((s) => s.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('go with a worktree an ask removed, and one reopened since stays (T5-89)', () => {
    let model = loaded(saved('a'), saved('b'), saved('c'));
    model = apply(model, { type: 'reopenRequested', key: 's3' });
    model = apply(model, { type: 'worktreeRemoved', ids: ['b', 'c', 'unknown'] });
    // c was reopened: its row starts again, so it stays.
    expect(model.sessions.map((s) => s.id ?? s.resumeId)).toEqual(['a', 'c']);
  });

  it('can be removed, and go with their repo', () => {
    let model = loaded(saved('a'), saved('b'));
    model = apply(model, { type: 'remove', key: 's1' });
    expect(model.sessions.map((s) => s.id)).toEqual(['b']);
    model = apply(model, { type: 'repoRemoved', path: REPO.path });
    expect(model.sessions).toEqual([]);
    expect(model.repos.map((r) => r.name)).toEqual(['lib']);
  });
});

describe('tabs and shells', () => {
  const entryOf = (model: Model, key = 's1') => {
    const entry = model.sessions.find((s) => s.key === key);
    if (entry === undefined) throw new Error(`no session ${key}`);
    return entry;
  };
  const shellKeys = (model: Model) => entryOf(model).shells.map((sh) => sh.key);

  it('opens on Claude with no panel, and a new shell opens in the panel as Shell 1, Shell 2', () => {
    let model = oneSession();
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    expect(entryOf(model).panel).toEqual(NO_PANEL);
    model = apply(
      model,
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
    );
    const entry = entryOf(model);
    expect(entry.shells.map((sh) => sh.number)).toEqual([1, 2]);
    expect(entry.tab).toBe(CLAUDE_TAB);
    expect(entry.panel).toMatchObject({ shown: true, shell: entry.shells[1]?.key, focus: true });
    expect(panelShell(entry)).toBe(entry.shells[1]);
    expect(entry.shells.map(shellLabel)).toEqual(['Shell 1', 'Shell 2']);
  });

  it('adds a Setup tab for a session in a new worktree with a setup script, out of the way (sprint 5.2; 5.17, P5)', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path, item: { kind: 'sprint', id: '5.2' } },
      { type: 'sessionStarted', key: 's1', id: 'id1', setup: true },
    );
    const entry = entryOf(model);
    expect(entry.item).toEqual({ kind: 'sprint', id: '5.2' });
    expect(entry.shells).toEqual([{ key: 's1-shell1', number: 1, setup: true }]);
    // Sprint 5.17, P5: the panel isn't opened for it, and its tab isn't selected.
    expect(entry.panel.shown).toBe(false);
    expect(entry.panel.shell).toBeUndefined();
    expect(entry.shells.map(shellLabel)).toEqual(['Setup']);
    expect(entry.shells.map(shellName)).toEqual(['Setup']);
    expect(setupMark(entry)).toMatchObject({ kind: 'running' });
    expect(entryOf(oneSession()).shells).toEqual([]);
  });

  it('closes a Setup tab whose script passed, and opens the panel on one that failed (sprint 5.17, P5, P6)', () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's1', id: 'id1', setup: true, sendsAfterSetup: true },
      { type: 'shellOpened', shellKey: 's1-shell1', id: 'sh1' },
      { type: 'shellProgram', id: 'sh1', program: 'setup.sh' },
    );
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Setup · setup.sh']);
    const running = setupMark(entryOf(model));
    if (running === undefined) throw new Error('no mark');
    expect(setupMarkTitle(running, 'scripts/setup.sh')).toBe(
      'The setup script, setup.sh, is running. Its first command is sent when setup finishes. Click to watch it.',
    );
    model = apply(model, { type: 'shellExited', id: 'sh1', exitCode: 0 });
    expect(entryOf(model).shells).toEqual([]);
    expect(entryOf(model).panel.shown).toBe(false);
    expect(setupMark(entryOf(model))).toBeUndefined();

    const failed = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's1', id: 'id1', setup: true, sendsAfterSetup: true },
      { type: 'shellOpened', shellKey: 's1-shell1', id: 'sh1' },
      { type: 'shellExited', id: 'sh1', exitCode: 2 },
    );
    expect(entryOf(failed).shells.map(shellLabel)).toEqual(['Setup · exit 2']);
    expect(entryOf(failed).panel).toMatchObject({ shown: true, shell: 's1-shell1', focus: false });
    const mark = setupMark(entryOf(failed));
    expect(mark?.kind).toBe('failed');
    if (mark === undefined) throw new Error('no mark');
    expect(setupMarkTitle(mark, undefined)).toBe(
      'The setup script ended with exit code 2: its first command was typed, not sent. Click to see it.',
    );
  });

  it('keeps a Setup tab whose script could not start, shown, as a failed setup (sprint 5.17, P5)', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's1', id: 'id1', setup: true },
      { type: 'shellFailed', shellKey: 's1-shell1' },
    );
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Setup · didn’t start']);
    expect(entryOf(model).panel).toMatchObject({ shown: true, shell: 's1-shell1' });
    expect(setupMark(entryOf(model))?.kind).toBe('failed');
  });

  it('opens the panel on a Setup tab that asks, and runs or skips on the answer (T5-63)', () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's1', id: 'id1', setup: true, sendsAfterSetup: true },
      { type: 'setupAsks', shellKey: 's1-shell1' },
    );
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Setup · changed']);
    expect(entryOf(model).panel).toMatchObject({ shown: true, shell: 's1-shell1', focus: false });
    const mark = setupMark(entryOf(model));
    expect(mark?.kind).toBe('asks');
    if (mark === undefined) throw new Error('no mark');
    expect(setupMarkTitle(mark, '.canopy/setup.sh')).toBe(
      'The setup script, setup.sh, changed since you trusted it: it runs only once you choose, and its first command waits. Click to see the change.',
    );

    // Run: the tab is a running setup again.
    const ran = apply(model, { type: 'shellOpened', shellKey: 's1-shell1', id: 'sh1' });
    expect(entryOf(ran).shells[0]).not.toHaveProperty('asks');
    expect(setupMark(entryOf(ran))?.kind).toBe('running');

    // Skip: the tab says so, with no mark on the card.
    model = apply(model, { type: 'setupSkipped', shellKey: 's1-shell1' });
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Setup · skipped']);
    expect(entryOf(model).shells[0]).not.toHaveProperty('asks');
    expect(setupMark(entryOf(model))).toBeUndefined();
  });

  it('moves a dragged shell tab beside another of its session’s, the shown one kept (T2-21)', () => {
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
    );
    const [a, b, c] = shellKeys(model);
    const shown = entryOf(model).panel.shell;
    model = apply(model, { type: 'shellMoved', from: c ?? '', to: a ?? '', after: false });
    expect(shellKeys(model)).toEqual([c, a, b]);
    expect(entryOf(model).panel.shell).toBe(shown);
    model = apply(model, { type: 'shellMoved', from: c ?? '', to: b ?? '', after: true });
    expect(shellKeys(model)).toEqual([a, b, c]);
    expect(apply(model, { type: 'shellMoved', from: a ?? '', to: 'other', after: true })).toBe(
      model,
    );
    expect(apply(model, { type: 'shellMoved', from: a ?? '', to: b ?? '', after: false })).toBe(
      model,
    );
  });

  it('never reuses a shell number within a session', () => {
    let model = apply(oneSession(), { type: 'shellRequested', key: 's1' });
    const first = entryOf(model).shells[0]?.key ?? '';
    model = apply(
      model,
      { type: 'shellOpened', shellKey: first, id: 'sh1' },
      { type: 'shellExited', id: 'sh1' },
      { type: 'shellRequested', key: 's1' },
    );
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Shell 2']);
  });

  it('shows the shell to the left when the shown one ends, and hides the panel when the last does', () => {
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
    );
    const [a, b, c] = shellKeys(model);
    model = apply(
      model,
      { type: 'shellOpened', shellKey: a ?? '', id: 'sh1' },
      { type: 'shellOpened', shellKey: b ?? '', id: 'sh2' },
      { type: 'shellOpened', shellKey: c ?? '', id: 'sh3' },
      { type: 'tab', key: 's1', tab: b ?? '' },
      { type: 'shellExited', id: 'sh3' },
    );
    expect(entryOf(model).panel.shell).toBe(b);
    model = apply(model, { type: 'shellExited', id: 'sh2' });
    expect(entryOf(model).panel.shell).toBe(a);
    model = apply(model, { type: 'panelHeight', key: 's1', height: 0.5 });
    model = apply(model, { type: 'shellExited', id: 'sh1' });
    expect(entryOf(model).panel).toEqual({ shown: false, focus: false, height: 0.5 });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
  });

  it('shows the shell to the right when the first one ends', () => {
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'shellRequested', key: 's1' },
    );
    const [a, b] = shellKeys(model);
    model = apply(
      model,
      { type: 'shellOpened', shellKey: a ?? '', id: 'sh1' },
      { type: 'shellOpened', shellKey: b ?? '', id: 'sh2' },
      { type: 'tab', key: 's1', tab: a ?? '' },
      { type: 'shellExited', id: 'sh1' },
    );
    expect(entryOf(model).panel.shell).toBe(b);
  });

  it('keeps the top tab when a shell shows, and the panel when a top tab does', () => {
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'tab', key: 's1', tab: FILES_TAB },
    );
    expect(entryOf(model).tab).toBe(FILES_TAB);
    expect(entryOf(model).panel).toMatchObject({ shown: true, focus: false });
    model = apply(model, { type: 'tab', key: 's1', tab: shellKeys(model)[0] ?? '' });
    expect(entryOf(model).tab).toBe(FILES_TAB);
    expect(entryOf(model).panel.focus).toBe(true);
    expect(apply(model, { type: 'tab', key: 's1', tab: 'nope' })).toBe(model);
  });

  it('hides and shows the panel, which needs a shell to show', () => {
    expect(apply(oneSession(), { type: 'panel', key: 's1', shown: true })).toEqual(oneSession());
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'panel', key: 's1', shown: false },
    );
    expect(entryOf(model).panel).toMatchObject({ shown: false, focus: false });
    expect(panelShell(entryOf(model))).toBeUndefined();
    model = apply(model, { type: 'panelFocus', key: 's1', focus: true });
    expect(entryOf(model).panel.focus).toBe(false);
    model = apply(model, { type: 'panel', key: 's1', shown: true });
    expect(entryOf(model).panel).toMatchObject({ shown: true, focus: true });
    model = apply(model, { type: 'panelFocus', key: 's1', focus: false });
    expect(entryOf(model).panel.focus).toBe(false);
  });

  it('keeps the panel’s height within its bounds', () => {
    let model = apply(oneSession(), { type: 'panelHeight', key: 's1', height: 0.6 });
    expect(entryOf(model).panel.height).toBe(0.6);
    model = apply(model, { type: 'panelHeight', key: 's1', height: 0.99 });
    expect(entryOf(model).panel.height).toBe(PANEL_HEIGHT.max);
    model = apply(model, { type: 'panelHeight', key: 's1', height: 0 });
    expect(entryOf(model).panel.height).toBe(PANEL_HEIGHT.min);
  });

  it('moves between the top tabs by position and by step, wrapping, in the selected session', () => {
    let model = apply(oneSession(), { type: 'shellRequested', key: 's1' });
    model = apply(model, { type: 'tabAt', index: 0 });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    expect(entryOf(model).panel.focus).toBe(false);
    model = apply(model, { type: 'tabAt', index: 1 });
    expect(entryOf(model).tab).toBe(CHANGES_TAB);
    model = apply(model, { type: 'tabAt', index: 2 });
    expect(entryOf(model).tab).toBe(FILES_TAB);
    expect(apply(model, { type: 'tabAt', index: 3 })).toBe(model);
    model = apply(model, { type: 'tabStep', delta: 1 });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    model = apply(model, { type: 'tabStep', delta: -1 });
    expect(entryOf(model).tab).toBe(FILES_TAB);
  });

  it("shows Canopy's own session no Changes, and Files only once its folder holds something (T7-2)", () => {
    expect(shownTabs({}, false)).toEqual([CLAUDE_TAB, CHANGES_TAB, FILES_TAB]);
    expect(shownTabs({ canopy: true }, false)).toEqual([CLAUDE_TAB]);
    expect(shownTabs({ canopy: true }, true)).toEqual([CLAUDE_TAB, FILES_TAB]);
  });

  it('moves by position and by step through the tabs a session shows (T7-2)', () => {
    const tabs = [CLAUDE_TAB, FILES_TAB];
    let model = apply(oneSession(), { type: 'tabAt', index: 1, tabs });
    expect(entryOf(model).tab).toBe(FILES_TAB);
    expect(apply(model, { type: 'tabAt', index: 2, tabs })).toBe(model);
    model = apply(model, { type: 'tabStep', delta: 1, tabs });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    model = apply(model, { type: 'tabStep', delta: 1, tabs: [CLAUDE_TAB] });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
  });

  it('drops a shell that failed to start', () => {
    let model = apply(oneSession(), { type: 'shellRequested', key: 's1' });
    const key = entryOf(model).shells[0]?.key ?? '';
    model = apply(model, { type: 'shellFailed', shellKey: key });
    expect(entryOf(model).shells).toEqual([]);
    expect(entryOf(model).panel.shown).toBe(false);
  });

  it("remembers each session's panel across switches, and a click on a session opens its Claude tab (T2-27)", () => {
    let model = apply(
      oneSession(),
      { type: 'shellRequested', key: 's1' },
      { type: 'tab', key: 's1', tab: FILES_TAB },
    );
    const panel = entryOf(model).panel;
    model = apply(
      model,
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'select', key: 's1' },
    );
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    expect(entryOf(model).panel).toEqual(panel);
    expect(entryOf(model, 's2').tab).toBe(CLAUDE_TAB);
    expect(entryOf(model, 's2').panel).toEqual(NO_PANEL);
  });

  it("ignores a tab that isn't the session's", () => {
    const model = oneSession();
    expect(apply(model, { type: 'tab', key: 's1', tab: 'nope' })).toBe(model);
  });

  it('shows the program running in a shell', () => {
    let model = apply(oneSession(), { type: 'shellRequested', key: 's1' });
    const key = entryOf(model).shells[0]?.key ?? '';
    model = apply(
      model,
      { type: 'shellOpened', shellKey: key, id: 'sh1' },
      { type: 'shellProgram', id: 'sh1', program: 'node' },
    );
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Shell 1 · node']);
    model = apply(model, { type: 'shellProgram', id: 'sh1', program: undefined });
    expect(entryOf(model).shells.map(shellLabel)).toEqual(['Shell 1']);
  });

  it('a finished turn is seen only once Claude is shown, a shell in the panel or not', () => {
    let model = apply(
      oneSession(),
      { type: 'tab', key: 's1', tab: FILES_TAB },
      { type: 'shellRequested', key: 's1' },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'tab', key: 's1', tab: CLAUDE_TAB });
    expect(lightOfKey(model, 's1')).toBe('seen');
    // Claude's terminal stays in view over the panel, so a turn ending while the shell has focus is seen.
    model = apply(
      model,
      { type: 'tab', key: 's1', tab: entryOf(model).shells[0]?.key ?? '' },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('seen');
  });

  it('a turn finished on Files is seen once a click on the session opens Claude (T2-27)', () => {
    let model = apply(
      oneSession(),
      { type: 'tab', key: 's1', tab: FILES_TAB },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
      { type: 'sessionRequested', repoPath: REPO.path },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'select', key: 's1' });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    expect(lightOfKey(model, 's1')).toBe('seen');
    // A click on the selected session, left on Files, opens Claude too.
    model = apply(
      model,
      { type: 'tab', key: 's1', tab: FILES_TAB },
      { type: 'state', id: 'id1', state: 'working' },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'select', key: 's1' });
    expect(entryOf(model).tab).toBe(CLAUDE_TAB);
    expect(lightOfKey(model, 's1')).toBe('seen');
  });

  it('offers shells for a session started in this run, running or exited, not for a closed row', () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
    );
    expect(canOpenShell(entryOf(model))).toBe(false);
    model = apply(model, { type: 'sessionStarted', key: 's1', id: 'id1' });
    expect(canOpenShell(entryOf(model))).toBe(true);
    model = apply(model, {
      type: 'exited',
      exit: { sessionId: 'id1', exitCode: 0, signal: undefined },
    });
    expect(canOpenShell(entryOf(model))).toBe(true);
    const closed = apply(initialModel, {
      type: 'savedLoaded',
      sessions: [
        {
          id: 'old',
          agent: 'claude',
          repoPath: REPO.path,
          folder: REPO.path,
          label: 'x',
          startedAt: 1,
          since: 1,
          open: false,
        },
      ],
    });
    expect(canOpenShell(entryOf(closed))).toBe(false);
    expect(apply(closed, { type: 'shellRequested', key: 's1' })).toBe(closed);
  });

  it('keeps the shells of an exited session when it is reopened, on Claude', () => {
    let model = apply(
      oneSession(),
      { type: 'prompt', id: 'id1', text: 'hello' },
      { type: 'shellRequested', key: 's1' },
    );
    const key = entryOf(model).shells[0]?.key ?? '';
    model = apply(
      model,
      { type: 'shellOpened', shellKey: key, id: 'sh1' },
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: undefined } },
      { type: 'reopenRequested', key: 's1' },
    );
    const reopened = model.sessions[0];
    expect(reopened?.shells.map((sh) => sh.id)).toEqual(['sh1']);
    expect(reopened?.tab).toBe(CLAUDE_TAB);
  });
});

describe('session links (sprint 2.12)', () => {
  it("keeps a session's latest artifact until it exits", () => {
    const first = { kind: 'artifact', title: 'First' } as const;
    const latest = { kind: 'artifact', title: 'Latest' } as const;
    let model = apply(
      oneSession(),
      { type: 'link', id: 'id1', link: first },
      { type: 'link', id: 'id1', link: latest },
      { type: 'link', id: 'nobody', link: first },
    );
    expect(model.sessions[0]?.artifact).toEqual(latest);
    model = apply(model, {
      type: 'exited',
      exit: { sessionId: 'id1', exitCode: 0, signal: undefined },
    });
    expect(model.sessions[0]).not.toHaveProperty('artifact');
  });
});

describe('usage', () => {
  const format = {
    time: (ms: number) => `t${String(ms)}`,
    dayAndTime: (ms: number) => `d${String(ms)}`,
  };

  it("keeps each session's latest usage, and the plan's latest limits", () => {
    let model = apply(
      oneSession(),
      { type: 'usage', id: 'id1', usage: { costUsd: 0 } },
      { type: 'usage', id: 'id1', usage: { contextPercent: 10, costUsd: 0.155 } },
      { type: 'limits', limits: { fiveHour: { usedPercent: 65, resetsAt: 5000 } } },
    );
    expect(model.sessions[0]?.usage).toEqual({ contextPercent: 10, costUsd: 0.155 });
    expect(model.limits).toEqual({ fiveHour: { usedPercent: 65, resetsAt: 5000 } });
    model = apply(model, { type: 'usage', id: 'nobody', usage: { costUsd: 1 } });
    expect(model.sessions[0]?.usage?.costUsd).toBe(0.155);
  });

  it("keeps each window's freshest report, never a stale one from an idle session (trial, sprint 2.1 Log)", () => {
    const window = (usedPercent: number, resetsAt: number) => ({ usedPercent, resetsAt });
    const model = apply(
      oneSession(),
      { type: 'limits', limits: { fiveHour: window(22, 5000), week: window(13, 9000) } },
      // A busier session's reply: the 5-hour window has grown.
      { type: 'limits', limits: { fiveHour: window(23, 5000), week: window(13, 9000) } },
      // The idle session re-sends what it saw at its last reply.
      { type: 'limits', limits: { fiveHour: window(22, 5000), week: window(13, 9000) } },
      // A report without the week keeps the week known.
      { type: 'limits', limits: { fiveHour: window(23, 5000) } },
    );
    expect(model.limits).toEqual({ fiveHour: window(23, 5000), week: window(13, 9000) });
    // A new window (it reset later) wins, though its % is lower; the old window's late report doesn't.
    expect(freshestLimit(window(90, 5000), window(2, 23000))).toEqual(window(2, 23000));
    expect(freshestLimit(window(2, 23000), window(90, 5000))).toEqual(window(2, 23000));
    expect(freshestLimit(undefined, undefined)).toBeUndefined();
  });

  it('writes the session line once there is something to say', () => {
    expect(usageParts(undefined)).toBeUndefined();
    // Before the first reply (measured on 2.1.337): cost 0, no context.
    expect(usageParts({ costUsd: 0 })).toBeUndefined();
    expect(usageParts({ contextPercent: 9.6, costUsd: 0.15544 })).toEqual({
      contextPercent: 9.6,
      cost: '$0.16',
    });
    expect(usageParts({ contextPercent: 0, costUsd: 0 })).toEqual({
      contextPercent: 0,
      cost: '$0.00',
    });
    expect(usageParts({ costUsd: 2 })).toEqual({ cost: '$2.00' });
  });

  it('colours a bar blue under 75%, yellow up to 90%, red above', () => {
    expect([0, 74.9, 75, 90, 90.1, 100].map((p) => usageLevel(p))).toEqual([
      'ok',
      'ok',
      'high',
      'high',
      'critical',
      'critical',
    ]);
  });

  it('reads a context bar against its compaction point (sprint 2.11, P10)', () => {
    // A 1M model's default window compacts at about 91.6%; a 200k one at about 83.5%.
    expect([0, 73.2, 73.3, 86.9, 87.1, 100].map((p) => usageLevel(p, 91.6))).toEqual([
      'ok',
      'ok',
      'high',
      'high',
      'critical',
      'critical',
    ]);
    expect(usageLevel(80, 83.5)).toBe('critical');
    expect(usageLevel(80)).toBe('high');
  });

  it('carries the compaction point with the context, never without it', () => {
    expect(usageParts({ contextPercent: 66, compactPercent: 67.1, costUsd: 0.01 })).toEqual({
      contextPercent: 66,
      compactPercent: 67.1,
      cost: '$0.01',
    });
    expect(usageParts({ compactPercent: 67.1, costUsd: 0.01 })).toEqual({ cost: '$0.01' });
  });

  it('writes the plan line, dropping a window whose reset time has passed', () => {
    const limits = {
      fiveHour: { usedPercent: 64.6, resetsAt: 2000 },
      week: { usedPercent: 9, resetsAt: 9000 },
    };
    expect(limitParts(limits, 1000, format)).toEqual([
      { label: '5-hour', percent: 65, resets: 't2000' },
      { label: 'week', percent: 9, resets: 'd9000' },
    ]);
    expect(limitParts(limits, 2000, format)).toEqual([
      { label: 'week', percent: 9, resets: 'd9000' },
    ]);
    expect(limitParts(undefined, 0, format)).toEqual([]);
  });
});

describe('labelFromPrompt', () => {
  it('keeps a short prompt, on one line', () => {
    expect(labelFromPrompt('  fix\nthe   bug ')).toBe('fix the bug');
  });

  it('cuts a long prompt at a word', () => {
    expect(
      labelFromPrompt('refactor the session manager so that it can hold several sessions at once'),
    ).toBe('refactor the session manager so that it…');
  });

  it('gives nothing for an empty prompt', () => {
    expect(labelFromPrompt(' \n ')).toBeUndefined();
  });
});

describe('names (sprint 5.11)', () => {
  it("shows a session by its name before its label, the label on the card's tooltip", () => {
    let model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      { type: 'sessionStarted', key: 's1', id: 'id1', name: 'app-1.3' },
    );
    const named = model.sessions[0] ?? fail();
    expect(sessionLabel(named)).toBe('app-1.3');
    expect(labelLine(named)).toBe('');
    model = apply(model, { type: 'prompt', id: 'id1', text: 'fix the login bug' });
    const labelled = model.sessions[0] ?? fail();
    expect(sessionLabel(labelled)).toBe('app-1.3');
    expect(labelLine(labelled)).toBe('\nfix the login bug');
  });

  it('takes a rename (P5): the card shows the new name, its label in the tooltip', () => {
    let model = apply(oneSession(), { type: 'prompt', id: 'id1', text: 'fix the login bug' });
    model = apply(model, { type: 'sessionRenamed', id: 'id1', name: 'login fix' });
    const renamed = model.sessions[0] ?? fail();
    expect(sessionLabel(renamed)).toBe('login fix');
    expect(labelLine(renamed)).toBe('\nfix the login bug');
    expect(apply(model, { type: 'sessionRenamed', id: 'other', name: 'x' }).sessions).toEqual(
      model.sessions,
    );
  });

  it('shows an unnamed session as Session N for good, its label on the tooltip (T5-23)', () => {
    let model = oneSession();
    expect(sessionLabel(model.sessions[0] ?? fail())).toBe('Session 1');
    expect(labelLine(model.sessions[0] ?? fail())).toBe('');
    model = apply(model, { type: 'prompt', id: 'id1', text: 'fix the login bug' });
    const labelled = model.sessions[0] ?? fail();
    expect(sessionLabel(labelled)).toBe('Session 1');
    expect(labelLine(labelled)).toBe('\nfix the login bug');
  });

  it('selects a session main starts, unless it asks not to', () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      { type: 'sessionRequested', repoPath: REPO.path },
      {
        type: 'sessionRequested',
        repoPath: REPO.path,
        folder: '/r/app-t1',
        ticket: 't1',
        select: false,
      },
    );
    expect(model.selected).toBe('s1');
    expect(model.sessions[1]?.ticket).toBe('t1');
    const selected = apply(model, { type: 'sessionRequested', repoPath: REPO.path, ticket: 't2' });
    expect(selected.selected).toBe('s3');
  });

  it("keeps a saved session's name", () => {
    const model = apply(
      initialModel,
      { type: 'repoAdded', repo: REPO },
      {
        type: 'savedLoaded',
        sessions: [
          {
            id: 'a',
            agent: 'claude',
            repoPath: REPO.path,
            folder: REPO.path,
            label: 'task a',
            name: 'app-T1-1',
            startedAt: 1000,
            since: 5000,
            open: true,
          },
        ],
      },
    );
    expect(sessionLabel(model.sessions[0] ?? fail())).toBe('app-T1-1');
  });
});

function fail(): never {
  throw new Error('missing');
}

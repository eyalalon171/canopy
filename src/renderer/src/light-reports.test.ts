import { describe, expect, it } from 'vitest';

import { reportsToSend } from './light-reports';
import { initialModel, reduce, type Action, type Model } from './model';

const REPO = {
  path: '/r/app',
  name: 'app',
  worktrees: 'ask',
  found: 'show',
  collapsed: false,
  collapsedGroups: [],
  plan: { kind: 'none' },
} as const;

function apply(model: Model, ...actions: Action[]): Model {
  return actions.reduce(reduce, model);
}

/** Two started sessions in REPO, `s1` (id `id1`) and `s2` (id `id2`); `s2` selected, the window focused. */
function twoSessions(): Model {
  return apply(
    initialModel,
    { type: 'repoAdded', repo: REPO },
    { type: 'focus', focused: true },
    { type: 'sessionRequested', repoPath: REPO.path },
    { type: 'sessionStarted', key: 's1', id: 'id1' },
    { type: 'sessionRequested', repoPath: REPO.path },
    { type: 'sessionStarted', key: 's2', id: 'id2' },
    { type: 'select', key: 's2' },
  );
}

describe('the light reports (T2-30)', () => {
  it('tells main each session at rest, with the state it came from, and again only when it changes', () => {
    const sent = new Map<string, string>();
    let model = twoSessions();
    // Main starts every session at idle and reports only changes, so a session with no state yet is main's idle.
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id1', state: 'idle', light: 'idle' },
      { sessionId: 'id2', state: 'idle', light: 'idle' },
    ]);
    expect(reportsToSend(model.sessions, sent)).toEqual([]);
    // A turn: at work nothing is reported; its end, not looked at, is *finished*.
    model = apply(model, { type: 'state', id: 'id1', state: 'working' });
    expect(reportsToSend(model.sessions, sent)).toEqual([]);
    model = apply(model, { type: 'state', id: 'id1', state: 'turn_ended' });
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id1', state: 'turn_ended', light: 'finished' },
    ]);
    // The user looks at it: *seen*.
    model = apply(model, { type: 'select', key: 's1' });
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id1', state: 'turn_ended', light: 'seen' },
    ]);
  });

  it('reports a rest that looks like the last one again once the session was at work between', () => {
    const sent = new Map<string, string>();
    let model = apply(twoSessions(), { type: 'state', id: 'id2', state: 'turn_ended' });
    expect(reportsToSend(model.sessions, sent)).toContainEqual({
      sessionId: 'id2',
      state: 'turn_ended',
      light: 'seen',
    });
    model = apply(model, { type: 'state', id: 'id2', state: 'working' });
    expect(reportsToSend(model.sessions, sent)).toEqual([]);
    model = apply(model, { type: 'state', id: 'id2', state: 'turn_ended' });
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id2', state: 'turn_ended', light: 'seen' },
    ]);
  });

  it('reports a /resume as seen and a /clear as idle, though main stays idle for both (T2-29)', () => {
    const sent = new Map<string, string>();
    let model = apply(twoSessions(), { type: 'state', id: 'id1', state: 'idle' });
    reportsToSend(model.sessions, sent);
    model = apply(model, { type: 'conversationStart', id: 'id1', start: 'resumed' });
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id1', state: 'idle', light: 'seen' },
    ]);
    model = apply(model, { type: 'conversationStart', id: 'id1', start: 'new' });
    expect(reportsToSend(model.sessions, sent)).toEqual([
      { sessionId: 'id1', state: 'idle', light: 'idle' },
    ]);
  });

  it('reports nothing for a session that ended, and forgets it', () => {
    const sent = new Map<string, string>();
    let model = twoSessions();
    reportsToSend(model.sessions, sent);
    model = apply(model, {
      type: 'exited',
      exit: { sessionId: 'id1', exitCode: 0, signal: undefined },
    });
    expect(reportsToSend(model.sessions, sent)).toEqual([]);
    expect([...sent.keys()]).toEqual(['id2']);
  });
});

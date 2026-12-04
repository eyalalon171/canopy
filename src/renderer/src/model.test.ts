import { describe, expect, it } from 'vitest';

import {
  initialModel,
  labelFromPrompt,
  lightOf,
  reduce,
  sessionLabel,
  type Action,
  type Model,
} from './model';

const REPO = { path: '/r/app', name: 'app', worktrees: 'ask' } as const;
const OTHER = { path: '/r/lib', name: 'lib', worktrees: 'ask' } as const;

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

  it('finished turns idle once the user looks: selected while the window has focus', () => {
    let model = apply(
      oneSession(),
      { type: 'sessionRequested', repoPath: OTHER.path },
      { type: 'state', id: 'id1', state: 'turn_ended' },
    );
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'focus', focused: false }, { type: 'select', key: 's1' });
    expect(lightOfKey(model, 's1')).toBe('finished');
    model = apply(model, { type: 'focus', focused: true });
    expect(lightOfKey(model, 's1')).toBe('idle');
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

  it('a turn that ends while the user is looking goes straight to idle', () => {
    const model = apply(oneSession(), { type: 'state', id: 'id1', state: 'turn_ended' });
    expect(lightOfKey(model, 's1')).toBe('idle');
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
    expect(sessionLabel(model.sessions[0] ?? fail())).toBe('early prompt');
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
    expect(model.sessions.map((s) => [s.key, s.number, s.sharesFolder])).toEqual([
      ['s1', 1, false],
      ['s2', 2, true],
      ['s3', 1, false],
    ]);
    expect(model.selected).toBe('s3');
  });

  it('a session started after the other one exited does not share the folder', () => {
    const model = apply(
      oneSession(),
      { type: 'exited', exit: { sessionId: 'id1', exitCode: 0, signal: undefined } },
      { type: 'sessionRequested', repoPath: REPO.path },
    );
    expect(model.sessions[1]?.sharesFolder).toBe(false);
  });

  it('labels a session with its first prompt only', () => {
    const model = apply(
      oneSession(),
      { type: 'prompt', id: 'id1', text: 'fix the login bug' },
      { type: 'prompt', id: 'id1', text: 'and now the tests' },
    );
    expect(sessionLabel(model.sessions[0] ?? fail())).toBe('fix the login bug');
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

function fail(): never {
  throw new Error('missing');
}

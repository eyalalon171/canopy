import { describe, expect, it } from 'vitest';

import type { TurnRecord } from '../../shared/activity';
import type { MessageEntry } from '../../shared/api';
import type { FlyLine } from '../../shared/fly';
import { messageSender } from '../../shared/message-sender';
import { FlyFeed, senderName, turnText } from './feed';

function turn(id: string, extra: Partial<TurnRecord> = {}): TurnRecord {
  return {
    id,
    startedAt: 1,
    endedAt: 2,
    prompt: 'fix it',
    reply: 'Fixed.',
    tools: [{ name: 'Bash', count: 2 }],
    calls: [],
    files: [],
    ending: 'done',
    from: 'user',
    ...extra,
  };
}

function feed(max = 1000) {
  const added: FlyLine[] = [];
  let n = 0;
  const f = new FlyFeed({
    added: (line) => added.push(line),
    session: (id) =>
      id === 'c'
        ? { name: 'Canopy', repoPath: '/data/canopy-session', canopy: true }
        : { name: `name-${id}`, repoPath: '/w/repo' },
    now: () => 5,
    newId: () => `l${String((n += 1))}`,
    max,
  });
  return { f, added };
}

describe('FlyFeed (sprint 7.1, P6)', () => {
  it("words a turn's ending, its tools and its spend, and what woke it", () => {
    expect(turnText(turn('t'))).toBe('Turn ended · 2 tools');
    expect(turnText(turn('t', { spendUsd: 0.125, tools: [] }))).toBe('Turn ended · $0.13');
    expect(turnText(turn('t', { ending: 'failed', from: 'task', tools: [] }))).toBe(
      'Turn failed (woken by a background task)',
    );
  });

  it('gives a turn one line, marked with the sender a message names, and keeps its reply whole', () => {
    const { f, added } = feed();
    f.turn('s1', turn('t1', { from: 'message', sender: 'lead', reply: 'long '.repeat(1000) }));
    f.turn('s1', turn('t1', { spendUsd: 0.5 }));
    expect(added).toEqual([
      {
        id: 'l1',
        at: 2,
        kind: 'turn',
        sessionId: 's1',
        sessionName: 'name-s1',
        repoPath: '/w/repo',
        text: 'Turn ended · 2 tools',
        sender: 'lead',
      },
    ]);
    expect(f.replies()).toEqual({ s1: 'Fixed.' });
    f.forget('s1');
    expect(f.replies()).toEqual({});
  });

  it("names Canopy's own session with no repo, and keeps the newest lines up to the limit", () => {
    const { f } = feed(2);
    f.task('c', false, 'Plan');
    f.task('c', true, 'Plan');
    f.window('Confirmed: start', { sessionId: 's1', repoPath: '/w/repo' }, 'you');
    expect(f.lines().map((l) => l.text)).toEqual(['Confirmed: start', 'Task done: Plan']);
    expect(f.lines()[1]).not.toHaveProperty('repoPath');
    expect(f.lines()[0]).toMatchObject({ by: 'you', repoPath: '/w/repo' });
  });

  it("gives a message its sender and receiver as the log names them, a notice's included", () => {
    const { f } = feed();
    const entry = {
      id: 'm1',
      at: 9,
      from: { sessionId: 'canopy', name: 'the Canopy app', repoPath: '/w/repo' },
      to: { sessionId: 's1', name: 'worker', repoPath: '/w/repo' },
      text: 'Your ask was confirmed.\nMore.',
      status: 'delivered',
    } satisfies MessageEntry;
    f.message(entry);
    expect(f.lines()[0]).toEqual({
      id: 'l1',
      at: 9,
      kind: 'message',
      sessionName: 'the Canopy app',
      repoPath: '/w/repo',
      text: '→ worker: Your ask was confirmed.',
      from: 'app', // 7.7, P6
      to: 'session',
    });
  });

  it('shows a note to the user as its own text, its first line', () => {
    const { f } = feed();
    f.message({
      id: 'm2',
      at: 7,
      from: { sessionId: 'canopy', name: 'the Canopy app', repoPath: '/w/repo' },
      to: { sessionId: 'user', name: 'you', repoPath: '/w/repo' },
      text: 'The train was built: 3 branches.\nNo conflict.',
      status: 'delivered',
    });
    expect(f.lines().map((l) => l.text)).toEqual(['The train was built: 3 branches.']);
    expect(f.lines()[0]).toMatchObject({ from: 'app', to: 'user' }); // 7.7, P6
  });

  it('marks a message between sessions by its sender and receiver, and a window line by its action (7.7, P6)', () => {
    const { f } = feed();
    f.message({
      id: 'm3',
      at: 8,
      from: { sessionId: 's2', name: 'lead', repoPath: '/w/repo' },
      to: { sessionId: 's1', name: 'worker', repoPath: '/w/repo' },
      text: 'Rebase on main.',
      status: 'delivered',
    });
    expect(f.lines()[0]).toMatchObject({ kind: 'message', from: 'session', to: 'session' });
    f.window('Lead set: lead', { repoPath: '/w/repo' }, undefined, 'lead');
    expect(f.lines()[0]).toMatchObject({ kind: 'window', action: 'lead' });
    expect(f.lines()[0]).not.toHaveProperty('by');
  });

  it("names the worktree a line's session runs in, as the sidebar titles it: its branch, else its folder (T7-7)", () => {
    const added: FlyLine[] = [];
    const sessions: Record<string, object> = {
      a: { name: 'Session 1', repoPath: '/w/app', folder: '/w/app', branch: 'main' },
      b: { name: 'Session 1', repoPath: '/w/api', folder: '/w/api-t1-2' },
      c: {
        name: 'Canopy',
        repoPath: '/data/canopy-session',
        folder: '/data/canopy-session',
        canopy: true,
      },
    };
    const f = new FlyFeed({
      added: (line) => added.push(line),
      session: (id) => sessions[id],
      now: () => 5,
      newId: () => 'l',
    });
    f.task('a', false, 'one');
    f.window('Confirmed: start', { sessionId: 'b' });
    f.task('c', false, 'two');
    f.message({
      id: 'm1',
      at: 9,
      from: { sessionId: 'a', name: 'Session 1', repoPath: '/w/app', branch: 'task-t1-3-x' },
      to: { sessionId: 'b', name: 'Session 1', repoPath: '/w/api' },
      text: 'hi',
      status: 'delivered',
    });
    f.message({
      id: 'm2',
      at: 9,
      from: { sessionId: 'canopy', name: 'the Canopy app', repoPath: '/w/app' },
      to: { sessionId: 'a', name: 'Session 1', repoPath: '/w/app' },
      text: 'notice',
      status: 'delivered',
    });
    expect(added.map((l) => l.where)).toEqual([
      'main',
      'api-t1-2',
      undefined,
      'task-t1-3-x',
      undefined,
    ]);
  });

  it("shows a turn woken by the app's notice as the Canopy app's, not its wrapper's plain name (T7-8)", () => {
    const { f } = feed();
    f.turn('s1', turn('t1', { from: 'message', sender: 'the-Canopy-app' }));
    expect(f.lines()[0]?.sender).toBe('the Canopy app');
    expect(senderName('canopy-lead')).toBe('canopy-lead');
  });

  it("shows a turn's sender as the message log named it, and one the log never had as its wrapper did (T7-8, T7-27, T7-12)", () => {
    const log: MessageEntry[] = [
      {
        id: 'm1',
        at: 3,
        from: { sessionId: 's2', name: 'Session 2', repoPath: '/w/repo' },
        to: { sessionId: 's1', name: 'Session 1', repoPath: '/w/repo' },
        text: 'please merge',
        status: 'delivered',
      },
    ];
    const f = new FlyFeed({
      added: () => undefined,
      session: () => undefined,
      sender: (receiverId, handle) => messageSender(log, receiverId, handle),
    });
    f.turn('s1', turn('t1', { from: 'message', sender: 'Session-2' }));
    expect(f.lines()[0]?.sender).toBe('Session 2');
    // Never logged, as an ask's notice was to the feed (T7-12): the wrapper's name, the app's as Canopy names it.
    f.turn('s1', turn('t2', { from: 'message', sender: 'Session-9' }));
    expect(f.lines()[0]?.sender).toBe('Session-9');
    f.turn('s1', turn('t3', { from: 'message', sender: 'the-Canopy-app' }));
    expect(f.lines()[0]?.sender).toBe('the Canopy app');
    // Another session got no message from Session 2: its handle isn't mapped from s1's.
    f.turn('s3', turn('t4', { from: 'message', sender: 'Session-2' }));
    expect(f.lines()[0]?.sender).toBe('Session-2');
  });

  it("names a turn's opening sender as the message log does, for the card, the HUD and the detail (T7-27)", () => {
    const f = new FlyFeed({
      added: () => undefined,
      session: () => undefined,
      sender: (receiverId, handle) =>
        receiverId === 's1' && handle === 'Session-2' ? 'Session 2' : undefined,
    });
    f.turnStart('s1', { turnId: 't1', from: 'message', sender: 'Session-2' });
    f.turnStart('s1', { turnId: 't2', from: 'message', sender: 'Session-9' });
    f.turnStart('s1', { turnId: 't3', from: 'user', prompt: 'go' });
    expect(f.starts()['s1']).toEqual([
      { turnId: 't1', from: 'message', sender: 'Session 2', answers: [] },
      { turnId: 't2', from: 'message', sender: 'Session-9', answers: [] },
      { turnId: 't3', from: 'user', prompt: 'go', answers: [] },
    ]);
  });
});

// Sprint 7.7 (P12): what started a session's turns and the answers in them, in memory, dropped with the session.
describe('FlyFeed: what started a turn (sprint 7.7, P12)', () => {
  it('keeps the latest three turns, the answers on the open one, and forgets them with the session', () => {
    const f = new FlyFeed({ added: () => undefined, session: () => undefined });
    f.answers('s1', [{ question: 'Q?', answer: 'A' }]); // no turn seen: nothing to put them on
    expect(f.starts()).toEqual({});
    for (const id of ['t1', 't2', 't3', 't4'])
      f.turnStart('s1', { turnId: id, from: 'user', prompt: id });
    f.answers('s1', [{ question: 'Which colour?', answer: 'Red' }]);
    f.answers('s1', [{ question: 'Which size?', answer: 'Big' }]);
    expect(f.starts()['s1']?.map((s) => s.turnId)).toEqual(['t2', 't3', 't4']);
    expect(f.starts()['s1']?.at(-1)?.answers).toEqual([
      { question: 'Which colour?', answer: 'Red' },
      { question: 'Which size?', answer: 'Big' },
    ]);
    expect(f.starts()['s1']?.[0]?.answers).toEqual([]);
    f.forget('s1');
    expect(f.starts()).toEqual({});
  });
});

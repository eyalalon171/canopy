import { describe, expect, it } from 'vitest';

import type { TurnRecord } from '../../shared/activity';
import type { MessageEntry } from '../../shared/api';
import type { FlyLine } from '../../shared/fly';
import { FlyFeed, turnText } from './feed';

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
  });
});

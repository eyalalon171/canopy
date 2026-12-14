import { describe, expect, it } from 'vitest';

import type { MessageEntry, MessageStatus } from '../../shared/api';
import type { Ask } from '../../shared/asks';
import { withEntry, type MessageMap } from './messages-view';
import type { DoneAsk } from '../../shared/modes';
import {
  doneOutOfView,
  waitingFor,
  waitingItems,
  waitingKey,
  waitingSession,
  withSeen,
  type Waiting,
} from './waiting';

function message(id: string, at: number, status: MessageStatus, to: string): MessageEntry {
  return {
    id,
    at,
    from: { sessionId: 'w1', name: 'w1', repoPath: '/site' },
    to: { sessionId: to, name: to, repoPath: '/canopy' },
    text: id,
    status,
  };
}

function ask(id: string, at: number, caller: string): Ask {
  return {
    id,
    kind: 'end_session',
    caller: { sessionId: caller, name: caller, repoPath: '/canopy' },
    title: `End ${caller}`,
    details: [],
    notes: [],
    choices: [],
    rows: [],
    at,
  };
}

const log = (...entries: MessageEntry[]): MessageMap =>
  entries.reduce<MessageMap>((map, e) => withEntry(map, e), new Map());

const SESSIONS = [
  { id: 'lead', running: true },
  { id: 'open', running: true },
  { id: 'closed', running: false },
];

const keys = (items: readonly Waiting[]) => items.map(waitingKey);

describe('what waits (sprint 5.25, P1)', () => {
  it('names the session each kind waits on', () => {
    const items = waitingItems(
      [ask('a1', 3, 'lead')],
      log(message('h1', 1, 'held', 'open'), message('q1', 2, 'queued', 'open')),
      SESSIONS,
    );
    expect(items.map((item) => [item.kind, waitingSession(item)])).toEqual([
      ['held', 'open'],
      ['queued', 'open'],
      ['ask', 'lead'],
    ]);
  });

  it('lists oldest first, a queued list by its oldest message', () => {
    const items = waitingItems(
      [ask('a2', 50, 'open'), ask('a1', 10, 'lead')],
      log(
        message('q2', 40, 'queued', 'lead'),
        message('q1', 5, 'queued', 'lead'),
        message('h1', 20, 'held', 'open'),
      ),
      SESSIONS,
    );
    expect(keys(items)).toEqual(['queued:lead', 'ask:a1', 'held:h1', 'ask:a2']);
    const queued = items[0];
    expect(queued?.kind === 'queued' && queued.messages.map((m) => m.id)).toEqual(['q1', 'q2']);
  });

  it('keeps a held message for a closed receiver, waiting on that session', () => {
    const items = waitingItems([], log(message('h1', 1, 'held', 'closed')), SESSIONS);
    expect(keys(waitingFor(items, 'closed'))).toEqual(['held:h1']);
  });

  it('drops an ask once its caller ends, as main drops it (ADR 0021)', () => {
    const items = waitingItems([ask('a1', 1, 'closed'), ask('a2', 2, 'gone')], new Map(), SESSIONS);
    expect(items).toEqual([]);
  });

  it('lists queued messages only while their session runs, as the dialog asked', () => {
    const queued = log(message('q1', 1, 'queued', 'closed'));
    expect(waitingItems([], queued, SESSIONS)).toEqual([]);
    const reopened = SESSIONS.map((s) => (s.id === 'closed' ? { ...s, running: true } : s));
    expect(keys(waitingItems([], queued, reopened))).toEqual(['queued:closed']);
  });

  it('leaves out settled messages, and lists one session’s items', () => {
    const items = waitingItems(
      [ask('a1', 1, 'lead')],
      log(message('d1', 2, 'delivered', 'lead'), message('h1', 3, 'held', 'lead')),
      SESSIONS,
    );
    expect(keys(waitingFor(items, 'lead'))).toEqual(['ask:a1', 'held:h1']);
    expect(waitingFor(items, 'open')).toEqual([]);
    expect(waitingFor(items, undefined)).toEqual([]);
  });
});

// T7-3: a semi-auto lead's done lines point from the sidebar while its dock is out of view.
function done(id: string, at: number, sessionId = 'lead'): DoneAsk {
  return {
    id,
    sessionId,
    name: sessionId,
    repoPath: '/canopy',
    title: `End ${id}`,
    outcome: 'ok',
    at,
  };
}

describe('doneOutOfView (T7-3)', () => {
  const none = new Set<string>();
  const outOfView = () => false;

  it('names the lines of the last minute whose dock is out of view, newest first', () => {
    const lines = [done('a', 1000), done('b', 30_000), done('old', 0)];
    expect(doneOutOfView(lines, SESSIONS, 60_500, outOfView, none).map((d) => d.id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('names none while the lead’s dock is in view, and none for a session not in the list', () => {
    const lines = [done('a', 1000), done('gone', 1000, 'ended')];
    expect(doneOutOfView(lines, SESSIONS, 2000, (id) => id === 'lead', none)).toEqual([]);
  });

  it('names no line already read in the dock', () => {
    expect(doneOutOfView([done('a', 1000)], SESSIONS, 2000, outOfView, new Set(['a']))).toEqual([]);
  });
});

describe('withSeen (T7-3)', () => {
  it('adds the lines in view, drops the ones main no longer sends, and keeps the same set when nothing changed', () => {
    const lines = [done('a', 1000), done('b', 1000, 'open')];
    const seen = withSeen(new Set(['gone']), lines, (id) => id === 'lead');
    expect([...seen]).toEqual(['a']);
    expect(withSeen(seen, lines, (id) => id === 'lead')).toBe(seen);
    expect(withSeen(seen, lines, () => false)).toBe(seen);
  });
});

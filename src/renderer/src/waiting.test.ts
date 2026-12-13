import { describe, expect, it } from 'vitest';

import type { MessageEntry, MessageStatus } from '../../shared/api';
import type { Ask } from '../../shared/asks';
import { withEntry, type MessageMap } from './messages-view';
import { waitingFor, waitingItems, waitingKey, waitingSession, type Waiting } from './waiting';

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

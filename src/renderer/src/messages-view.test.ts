import { describe, expect, it } from 'vitest';

import type { MessageEntry, MessageStatus } from '../../shared/api';
import {
  heldCount,
  heldMessages,
  newestFirst,
  noteDelivered,
  queuedFor,
  repoLog,
  seen,
  unseenCount,
  withEntry,
  type MessageMap,
} from './messages-view';

function entry(
  id: string,
  at: number,
  status: MessageStatus,
  from: [string, string],
  to: [string, string],
): MessageEntry {
  return {
    id,
    at,
    from: { sessionId: from[0], name: from[0], repoPath: from[1] },
    to: { sessionId: to[0], name: to[0], repoPath: to[1] },
    text: id,
    status,
  };
}

const LOG: MessageMap = [
  entry('a', 1, 'delivered', ['s1', '/canopy'], ['s2', '/canopy']),
  entry('b', 2, 'held', ['w1', '/site'], ['s1', '/canopy']),
  entry('c', 3, 'queued', ['s1', '/canopy'], ['old', '/canopy']),
  entry('d', 4, 'held', ['w1', '/site'], ['s2', '/canopy']),
  entry('e', 5, 'queued', ['s2', '/canopy'], ['old', '/canopy']),
  entry('f', 6, 'delivered', ['w1', '/site'], ['w2', '/site']),
].reduce<MessageMap>((log, e) => withEntry(log, e), new Map());

describe('the log', () => {
  it('lists newest first, and a changed entry in its place', () => {
    expect(newestFirst(LOG).map((e) => e.id)).toEqual(['f', 'e', 'd', 'c', 'b', 'a']);
    const changed = withEntry(LOG, {
      ...entry('b', 2, 'held', ['w1', '/site'], ['s1', '/canopy']),
      status: 'delivered',
    });
    expect(newestFirst(changed).find((e) => e.id === 'b')?.status).toBe('delivered');
    expect(changed.size).toBe(LOG.size);
  });

  it("a repo's log has every message from or to its sessions", () => {
    expect(repoLog(LOG, '/canopy').map((e) => e.id)).toEqual(['e', 'd', 'c', 'b', 'a']);
    expect(repoLog(LOG, '/site').map((e) => e.id)).toEqual(['f', 'd', 'b']);
  });

  it('held messages are asked oldest first, and counted on each repo involved', () => {
    expect(heldMessages(LOG).map((e) => e.id)).toEqual(['b', 'd']);
    expect(heldCount(LOG, '/canopy')).toBe(2);
    expect(heldCount(LOG, '/site')).toBe(2);
    expect(heldCount(LOG, '/other')).toBe(0);
  });

  it("a closed session's queue, oldest first", () => {
    expect(queuedFor(LOG, 'old').map((e) => e.id)).toEqual(['c', 'e']);
    expect(queuedFor(LOG, 's1')).toEqual([]);
  });
});

describe('unseen deliveries (the card mark)', () => {
  const delivered = entry('x', 9, 'delivered', ['s1', '/canopy'], ['s2', '/canopy']);

  it('counts a delivery to a session not selected, once, until it is selected', () => {
    let unseen = noteDelivered(new Map(), delivered, 's1');
    unseen = noteDelivered(unseen, delivered, 's1');
    unseen = noteDelivered(unseen, { ...delivered, id: 'y' }, undefined);
    expect(unseenCount(unseen, 's2')).toBe(2);
    expect(unseenCount(seen(unseen, 's2'), 's2')).toBe(0);
    expect(seen(unseen, 's1')).toBe(unseen);
  });

  it('counts nothing for the selected session, or for an entry not delivered', () => {
    expect(unseenCount(noteDelivered(new Map(), delivered, 's2'), 's2')).toBe(0);
    expect(
      unseenCount(noteDelivered(new Map(), { ...delivered, status: 'pending' }, 's1'), 's2'),
    ).toBe(0);
  });
});

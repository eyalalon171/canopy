import { describe, expect, it } from 'vitest';

import type { MessageEntry } from './api';
import { messageSender } from './message-sender';

function entry(
  id: string,
  from: string,
  to: string,
  extra: Partial<MessageEntry> = {},
): MessageEntry {
  return {
    id,
    at: 1,
    from: { sessionId: `id-${from}`, name: from, repoPath: '/w/repo' },
    to: { sessionId: to, name: to, repoPath: '/w/repo' },
    text: 'hello',
    status: 'delivered',
    ...extra,
  };
}

describe('messageSender (T7-27)', () => {
  it('names the sender as the log did, from the newest message delivered to the receiver under that handle', () => {
    const log = [
      entry('m1', 'Session 2', 's1', { at: 1, settledAt: 2 }),
      entry('m2', 'Session-2', 's1', { at: 5, settledAt: 6 }),
      entry('m3', 'Session 3', 's1', { status: 'held' }),
      entry('m4', 'Session 4', 's9'),
    ];
    expect(messageSender(log, 's1', 'Session-2')).toBe('Session-2');
    expect(messageSender([...log].reverse(), 's1', 'Session-2')).toBe('Session-2');
    expect(messageSender(log.slice(0, 1), 's1', 'Session-2')).toBe('Session 2');
    // Not delivered, delivered to another session, or never sent: nothing is guessed.
    expect(messageSender(log, 's1', 'Session-3')).toBeUndefined();
    expect(messageSender(log, 's1', 'Session-4')).toBeUndefined();
    expect(messageSender(new Map(log.map((e) => [e.id, e])).values(), 's9', 'Session-4')).toBe(
      'Session 4',
    );
  });
});

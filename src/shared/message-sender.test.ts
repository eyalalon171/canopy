import { describe, expect, it } from 'vitest';

import type { MessageEntry } from './api';
import { APP_NAME, deliveredMessage, knownSenders, senderName } from './message-sender';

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

describe('senderName (T7-27, T7-53)', () => {
  const log = [
    entry('m1', 'Session 2', 's1', { at: 1, settledAt: 2 }),
    entry('m2', 'Session-2', 's1', { at: 5, settledAt: 6 }),
    entry('m3', 'Session 3', 's1', { status: 'held' }),
    entry('m4', 'Session 4', 's9'),
  ];
  const by = (handle: string, receiverId: string, l: Iterable<MessageEntry> = log) =>
    senderName(handle, { log: l, receiverId });

  it('names the sender as the log did, from the newest message delivered to the receiver under that handle', () => {
    expect(by('Session-2', 's1')).toBe('Session-2');
    expect(by('Session-2', 's1', [...log].reverse())).toBe('Session-2');
    expect(by('Session-2', 's1', log.slice(0, 1))).toBe('Session 2');
    expect(by('Session-4', 's9', new Map(log.map((e) => [e.id, e])).values())).toBe('Session 4');
  });

  it('guesses nothing from a message not delivered, or delivered to another session: the handle as it came', () => {
    expect(by('Session-3', 's1')).toBe('Session-3');
    expect(by('Session-4', 's1')).toBe('Session-4');
    expect(senderName('Session-2', { log })).toBe('Session-2');
  });

  it("names the app's notices as the app, the log first, then the names the caller knows", () => {
    expect(senderName('the-Canopy-app')).toBe(APP_NAME);
    expect(by('the-Canopy-app', 's1', [entry('n1', APP_NAME, 's1')])).toBe(APP_NAME);
    const known = new Map([['Session-2', 'Session 2']]);
    expect(senderName('Session-2', { known })).toBe('Session 2');
    expect(senderName('Session-2', { log, receiverId: 's1', known })).toBe('Session-2');
    expect(senderName('Gone-1', { log, receiverId: 's1', known })).toBe('Gone-1');
  });

  it('gives a name it gave back as it was, so main and the window name one sender alike', () => {
    const named = [entry('m1', 'Session 2', 's1'), entry('m5', 'lead', 's1')];
    for (const handle of ['Session-2', 'the-Canopy-app', 'lead', 'Gone-1']) {
      const once = by(handle, 's1', named);
      expect(by(once, 's1', named)).toBe(once);
      expect(senderName(once, { known: new Map([['Session-2', 'Session 2']]) })).toBe(once);
    }
  });
});

describe('deliveredMessage (T7-57)', () => {
  const log = [
    entry('m1', 'Session 2', 's1', { at: 1, settledAt: 2, text: 'first' }),
    entry('m2', 'Session 2', 's1', { at: 5, settledAt: 6, text: 'newest' }),
    entry('m3', 'Session 2', 's1', { at: 9, status: 'held', text: 'held' }),
    entry('m4', 'Session 2', 's9', { at: 9, text: 'elsewhere' }),
    entry('m5', 'Session 3', 's1', { at: 9, text: 'another sender' }),
  ];

  it('finds the newest message delivered to the receiver from the sender, by its name or its handle', () => {
    expect(deliveredMessage(log, 's1', 'Session 2')?.text).toBe('newest');
    expect(deliveredMessage([...log].reverse(), 's1', 'Session-2')?.text).toBe('newest');
  });

  it('finds none held, delivered elsewhere, or from no such sender', () => {
    expect(deliveredMessage(log.slice(2, 4), 's1', 'Session 2')).toBeUndefined();
    expect(deliveredMessage(log, 's1', 'Session 4')).toBeUndefined();
  });
});

describe('knownSenders (T5-130)', () => {
  it('knows the newest name the rows give a handle, whatever their order', () => {
    const rows = [
      { at: 20, sessionName: 'loop:sender' },
      { at: 10, sessionName: 'loop sender' },
      { at: 30 },
    ];
    expect(knownSenders(rows).get('loop-sender')).toBe('loop:sender');
    expect(knownSenders([...rows].reverse()).get('loop-sender')).toBe('loop:sender');
    expect(knownSenders(rows).size).toBe(1);
  });
});

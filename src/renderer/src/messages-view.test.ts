import { describe, expect, it } from 'vitest';

import type { MessageEntry, MessageStatus } from '../../shared/api';
import {
  statusText,
  codeSpans,
  heldCount,
  heldMessages,
  newestFirst,
  queuedFor,
  repoLog,
  sessionLog,
  linkLabel,
  unseenIds,
  withEntry,
  withSeen,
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

  it("a session's own log: what it sent and what was sent to it, newest first (sprint 5.10)", () => {
    expect(sessionLog(LOG, 's1').map((e) => e.id)).toEqual(['c', 'b', 'a']);
    expect(sessionLog(LOG, 's2').map((e) => e.id)).toEqual(['e', 'd', 'a']);
    expect(sessionLog(LOG, 'nobody')).toEqual([]);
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
  it('counts delivered messages to a session not yet seen', () => {
    expect(unseenIds(LOG, new Set(), 's2')).toEqual(['a']);
    expect(unseenIds(LOG, new Set(['a']), 's2')).toEqual([]);
    expect(unseenIds(LOG, new Set(), 'old')).toEqual([]);
  });

  it('counts a link the session showed the user too (sprint 5.11, P5)', () => {
    const shown: MessageEntry = {
      ...entry('z', 9, 'delivered', ['s2', '/canopy'], ['user', '/canopy']),
      link: { kind: 'file', path: 'a.ts', line: 3 },
    };
    const log = withEntry(LOG, shown);
    expect(unseenIds(log, new Set(), 's2')).toEqual(['a', 'z']);
    // A message it sent with no link is not new to it.
    expect(unseenIds(log, new Set(), 's1')).toEqual([]);
  });

  it('adds what was seen, and keeps the same set when nothing is new', () => {
    const seen = withSeen(new Set(), ['a']);
    expect([...seen]).toEqual(['a']);
    expect(withSeen(seen, ['a'])).toBe(seen);
  });
});

describe('linkLabel (sprint 5.11, P5)', () => {
  it('says what a click opens, and where', () => {
    expect(linkLabel({ kind: 'file', path: 'src/a.ts', line: 12 })).toBe(
      'Open src/a.ts:12 in Files',
    );
    expect(linkLabel({ kind: 'file', path: 'src/a.ts' })).toBe('Open src/a.ts in Files');
    expect(linkLabel({ kind: 'diff', path: 'src/a.ts' })).toBe(
      'Open the diff of src/a.ts in Changes',
    );
    expect(linkLabel({ kind: 'plan', item: 'T5-3' })).toBe('Open T5-3 in Plans');
  });
});

describe('codeSpans', () => {
  it("cuts Canopy's notices into plain runs and code spans", () => {
    expect(codeSpans('T1-1 (`task-t1-1-a`) merged; bring `main` in')).toEqual([
      { text: 'T1-1 (', code: false },
      { text: 'task-t1-1-a', code: true },
      { text: ') merged; bring ', code: false },
      { text: 'main', code: true },
      { text: ' in', code: false },
    ]);
  });

  it('keeps text with no pair of backticks as typed', () => {
    expect(codeSpans('plain')).toEqual([{ text: 'plain', code: false }]);
    expect(codeSpans('one ` alone')).toEqual([{ text: 'one ` alone', code: false }]);
    expect(codeSpans('')).toEqual([]);
    // A span never runs across lines, nor is it empty.
    expect(codeSpans('a `b\nc d')).toEqual([{ text: 'a `b\nc d', code: false }]);
    expect(codeSpans('empty `` pair')).toEqual([{ text: 'empty `` pair', code: false }]);
  });

  it('starts and ends with a span', () => {
    expect(codeSpans('`dfb779b`')).toEqual([{ text: 'dfb779b', code: true }]);
  });
});

describe("a held message's status (sprint 7.3, P5)", () => {
  it("says why the loop guard holds it, and only 'waits for you' for another repo's", () => {
    const held = entry('h', 1, 'held', ['s1', '/canopy'], ['s2', '/canopy']);
    expect(statusText(held)).toBe('waits for you');
    const note = 'held by the loop guard: s1 and s2 woke each other 3 times without you';
    expect(statusText({ ...held, note })).toBe(note);
    expect(statusText({ ...held, note: 'not posted: no inbox' })).toBe('waits for you');
  });
});

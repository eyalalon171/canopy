import { describe, expect, it } from 'vitest';

import type { ActivityRow, CallRow, TurnRow, WindowRow } from '../../shared/activity';
import type { MessageEntry } from '../../shared/api';
import {
  activityItems,
  activitySessions,
  CANOPY_REPO,
  firstSentence,
  inline,
  senderNames,
  spendText,
  tookText,
  turnStarter,
  type ActivityKind,
} from './activity-view';

const ALL = new Set<ActivityKind>(['turn', 'call', 'window']);

const turn = (
  id: string,
  sessionId: string,
  startedAt: number,
  endedAt: number,
  repoPath = '/r/app',
): TurnRow => ({
  kind: 'turn',
  id,
  at: startedAt,
  sessionId,
  sessionName: sessionId,
  repoPath,
  startedAt,
  endedAt,
  prompt: id,
  tools: [],
  calls: [],
  files: [],
  ending: 'done',
});
/** A row of Canopy's own session: no repo. */
function noRepo<T extends ActivityRow>(row: T): T {
  const copy = { ...row };
  delete (copy as { repoPath?: string }).repoPath;
  return copy;
}
const call = (
  id: string,
  sessionId: string | undefined,
  at: number,
  repoPath?: string,
): CallRow => ({
  kind: 'call',
  id,
  at,
  ...(sessionId === undefined ? {} : { sessionId, sessionName: sessionId }),
  ...(repoPath === undefined ? {} : { repoPath }),
  tool: 'batch',
  args: {},
  outcome: 'ok',
  ms: 1,
});
const action = (id: string, at: number, repoPath?: string): WindowRow => ({
  kind: 'window',
  id,
  at,
  ...(repoPath === undefined ? {} : { repoPath }),
  action: 'lead',
  text: id,
});

describe('activityItems (sprint 5.19, P6)', () => {
  const rows: ActivityRow[] = [
    turn('t1', 's1', 100, 200),
    call('c1', 's1', 150, '/r/app'),
    call('c2', 's1', 120, '/r/app'),
    call('c3', 's2', 150, '/r/app'), // another session's, at the same time
    call('c4', 's1', 250, '/r/app'), // after the turn
    action('w1', 300, '/r/app'),
    noRepo(turn('t2', 'k', 400, 500)),
  ];

  it("nests each call under its session's turn that holds its time, newest first, the rest as lines", () => {
    const items = activityItems(rows, { kinds: ALL });
    expect(items.map((i) => [i.kind, i.row.id])).toEqual([
      ['turn', 't2'],
      ['window', 'w1'],
      ['call', 'c4'],
      ['call', 'c3'],
      ['turn', 't1'],
    ]);
    const t1 = items.find((i) => i.row.id === 't1');
    expect(t1?.kind === 'turn' ? t1.calls.map((c) => c.id) : []).toEqual(['c2', 'c1']);
  });

  it('shows every call as a line when turns are filtered out, and turns bare when calls are', () => {
    expect(activityItems(rows, { kinds: new Set(['call']) }).map((i) => i.row.id)).toEqual([
      'c4',
      'c1',
      'c3',
      'c2',
    ]);
    const bare = activityItems(rows, { kinds: new Set(['turn']) });
    expect(bare.map((i) => i.row.id)).toEqual(['t2', 't1']);
    expect(bare.every((i) => i.kind !== 'turn' || i.calls.length === 0)).toBe(true);
  });

  it("filters by session, by repo, and by Canopy's own session (no repo)", () => {
    expect(activityItems(rows, { kinds: ALL, sessionId: 's2' }).map((i) => i.row.id)).toEqual([
      'c3',
    ]);
    expect(activityItems(rows, { kinds: ALL, repo: '/r/app' }).map((i) => i.row.id)).toEqual([
      'w1',
      'c4',
      'c3',
      't1',
    ]);
    const canopy = noRepo(turn('t3', 'canopy', 600, 700));
    expect(
      activityItems([...rows, canopy], { kinds: ALL, repo: CANOPY_REPO }).map((i) => i.row.id),
    ).toEqual(['t3', 't2']);
  });
});

describe("the view's words", () => {
  it('names the sessions by their latest name', () => {
    expect(
      activitySessions([
        { ...call('a', 's1', 1), sessionName: 'old' },
        { ...call('b', 's1', 2), sessionName: 'new' },
        call('c', undefined, 3),
      ]),
    ).toEqual([{ id: 's1', name: 'new' }]);
  });

  it('says how long, how much, and the first sentence', () => {
    expect(tookText(12)).toBe('12 ms');
    expect(tookText(22_000)).toBe('22s');
    expect(tookText(192_000)).toBe('3m 12s');
    expect(tookText(3_840_000)).toBe('1h 4m');
    expect(spendText(0.41)).toBe('$0.41');
    expect(spendText(0.001)).toBe('<$0.01');
    expect(spendText(0)).toBe('$0.00');
    expect(firstSentence('Done: it works. Then more.\nNext line')).toBe('Done: it works.');
    expect(firstSentence('No stop here\nsecond')).toBe('No stop here');
    expect(firstSentence('v1.2 shipped. ok')).toBe('v1.2 shipped.');
    expect(inline({ a: 'x'.repeat(200) }, 20)).toHaveLength(20);
  });
});

describe('who started a turn (T5-111)', () => {
  const started = (from: TurnRow['from'], prompt: string, sender?: string): TurnRow => ({
    ...turn('t', 's1', 0, 1),
    prompt,
    ...(from === undefined ? {} : { from }),
    ...(sender === undefined ? {} : { sender }),
  });

  it("names a message's sender as Canopy does, and drops the log's own words for it from the prompt", () => {
    const known = senderNames([{ ...turn('a', 's2', 0, 1), sessionName: 'Session 2' }]);
    expect(
      turnStarter(
        started('message', 'Message from @Session-2: rebase on main', 'Session-2'),
        known,
      ),
    ).toEqual({
      label: 'from Session 2',
      title: 'Started by a message from Session 2',
      prompt: 'rebase on main',
    });
    expect(
      turnStarter(
        started('message', 'Message from @the-Canopy-app: You are now the lead', 'the-Canopy-app'),
      ),
    ).toMatchObject({ label: 'from the Canopy app', prompt: 'You are now the lead' });
    // A session the rows don't name: its plain name, as the wrapper carried it.
    expect(turnStarter(started('message', 'Message from @Gone-1: hi', 'Gone-1'))?.label).toBe(
      'from Gone-1',
    );
    expect(turnStarter(started('message', 'Message from @session: hi'))?.label).toBe('a message');
  });

  it("T5-130: names a message's sender from the message log, as Fly does, before the rows' own names", () => {
    const entry = (id: string, to: string, name: string, at: number): MessageEntry => ({
      id,
      at,
      from: { sessionId: `from-${id}`, name, repoPath: '/r/other' },
      to: { sessionId: to, name: 'Session 1', repoPath: '/r/app' },
      text: 'rebase on main',
      status: 'delivered',
      settledAt: at,
    });
    const row = started('message', 'Message from @Session-2: rebase on main', 'Session-2');
    // A sender the rows never logged, in another repo: only the message log names it.
    expect(turnStarter(row, new Map(), [entry('m1', 's1', 'Session 2', 5)])?.label).toBe(
      'from Session 2',
    );
    // The log wins over the rows, and its newest message delivered to this session under that handle.
    const rows = new Map([['Session-2', 'Session-2']]);
    expect(
      turnStarter(row, rows, [
        entry('m1', 's1', 'Session 2', 5),
        entry('m2', 's1', 'Session?2', 9),
        entry('m3', 'other', 'Session_2', 20),
      ])?.title,
    ).toBe('Started by a message from Session?2');
    // Nothing delivered to this session under that handle: the rows' name, then the handle.
    expect(turnStarter(row, rows, [entry('m3', 'other', 'Session 2', 20)])?.label).toBe(
      'from Session-2',
    );
  });

  it('T5-130: knows the newest name the rows give a handle, whatever their order', () => {
    const named = (id: string, at: number, sessionName: string) => ({
      ...turn(id, id, at, at + 1),
      sessionName,
    });
    const rows = [named('b', 20, 'loop:sender'), named('a', 10, 'loop sender')];
    expect(senderNames(rows).get('loop-sender')).toBe('loop:sender');
    expect(senderNames([...rows].reverse()).get('loop-sender')).toBe('loop:sender');
  });

  it("names a task's and a subagent's turn, and none for the user's or a row from before 7.1", () => {
    expect(turnStarter(started('task', 'A background task ended'))).toEqual({
      label: 'background task',
      title: 'Started by a background task’s end',
      prompt: 'A background task ended',
    });
    expect(turnStarter(started('subagent', "A subagent's report"))?.label).toBe('subagent');
    expect(turnStarter(started('user', 'fix the tests'))).toBeUndefined();
    expect(turnStarter(started(undefined, 'Message from @x: old row'))).toBeUndefined();
  });
});

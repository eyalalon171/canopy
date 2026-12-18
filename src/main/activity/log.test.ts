import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ACTIVITY_CLIP, type ActivityRow, type TurnRecord } from '../../shared/activity';
import { ActivityLog, insideFolder, type ActivitySession } from './log';

const SESSIONS: Record<string, ActivitySession> = {
  s1: { name: 'app-T1-2', repoPath: '/r/app', folder: '/r/app-T1-2' },
  canopy: {
    name: 'Canopy',
    repoPath: '/data/canopy-session',
    folder: '/data/canopy-session',
    canopy: true,
  },
};

function log() {
  const added: ActivityRow[] = [];
  const sent: ActivityRow[] = [];
  let n = 0;
  const activity = new ActivityLog({
    add: (r) => added.push(r),
    send: (r) => sent.push(r),
    session: (id) => SESSIONS[id],
    now: () => 5000,
    newId: () => `r${String(++n)}`,
  });
  return { activity, added, sent };
}

const record = (over: Partial<TurnRecord> = {}): TurnRecord => ({
  id: 't1',
  startedAt: 1000,
  endedAt: 4000,
  prompt: 'Fix the bug',
  reply: 'Fixed.',
  tools: [{ name: 'Edit', count: 2 }],
  calls: [{ name: 'batch', count: 1 }],
  files: ['/r/app-T1-2/src/a.ts', '/elsewhere/b.ts', '/r/app-T1-2/src/a.test.ts'],
  spendUsd: 0.2,
  ending: 'done',
  ...over,
});

describe('ActivityLog (sprint 5.19)', () => {
  it('makes a turn row with the session, files inside its folder relative and those outside counted', () => {
    const { activity, added, sent } = log();
    activity.turn('s1', record());
    expect(added).toEqual([
      {
        kind: 'turn',
        id: 't1',
        at: 1000,
        sessionId: 's1',
        sessionName: 'app-T1-2',
        repoPath: '/r/app',
        startedAt: 1000,
        endedAt: 4000,
        prompt: 'Fix the bug',
        reply: 'Fixed.',
        tools: [{ name: 'Edit', count: 2 }],
        calls: [{ name: 'batch', count: 1 }],
        files: ['src/a.ts', 'src/a.test.ts'],
        filesOutside: 1,
        spendUsd: 0.2,
        ending: 'done',
      },
    ]);
    expect(sent).toEqual(added);
  });

  // T5-110: the rows read for T7-13 couldn't tell the user's turns from a message's or a task's.
  it("carries who started a turn, and a message's sender, on disk and to the window", () => {
    const { activity, added, sent } = log();
    activity.turn('s1', record({ id: 't1', from: 'message', sender: 'Session 2' }));
    activity.turn('s1', record({ id: 't2', from: 'task' }));
    activity.turn('s1', record({ id: 't3' }));
    expect(
      added.map((r) => [r.id, 'from' in r ? r.from : '-', 'sender' in r ? r.sender : '-']),
    ).toEqual([
      ['t1', 'message', 'Session 2'],
      ['t2', 'task', '-'],
      ['t3', '-', '-'],
    ]);
    expect(sent).toEqual(added);
  });

  it('clips prompt and reply to 200 characters, and keeps the whole last reply of each session only', () => {
    const { activity, added } = log();
    const long = 'y'.repeat(500);
    activity.turn('s1', record({ prompt: long, reply: long }));
    const row = added[0] as { prompt: string; reply: string; replyClipped?: boolean };
    expect(row.prompt).toHaveLength(ACTIVITY_CLIP);
    expect(row.reply).toHaveLength(ACTIVITY_CLIP);
    expect(row.reply.endsWith('…')).toBe(true);
    expect(row.replyClipped).toBe(true);
    expect(activity.reply('s1', 't1')).toBe(long);
    activity.turn('s1', record({ id: 't2', reply: 'next' }));
    expect(activity.reply('s1', 't1')).toBeUndefined();
    expect(activity.reply('s1', 't2')).toBe('next');
    activity.forget('s1');
    expect(activity.reply('s1', 't2')).toBeUndefined();
  });

  it("names no repo for Canopy's own session, and none for a refused call", () => {
    const { activity, added } = log();
    activity.call({
      sessionId: 'canopy',
      tool: 'repos',
      args: {},
      result: [],
      outcome: 'ok',
      at: 10,
      ms: 2,
    });
    activity.call({ tool: 'sessions', args: {}, outcome: 'refused', error: 'no', at: 11, ms: 0 });
    expect(added).toEqual([
      {
        kind: 'call',
        id: 'r1',
        at: 10,
        sessionId: 'canopy',
        sessionName: 'Canopy',
        tool: 'repos',
        args: {},
        result: [],
        outcome: 'ok',
        ms: 2,
      },
      {
        kind: 'call',
        id: 'r2',
        at: 11,
        tool: 'sessions',
        args: {},
        outcome: 'refused',
        error: 'no',
        ms: 0,
      },
    ]);
  });

  it("makes a row for a window action, with the session's repo or the one given", () => {
    const { activity, added } = log();
    activity.window('lead', 'app-T1-2 marked this repo’s lead', {
      sessionId: 's1',
      repoPath: '/r/app',
    });
    activity.window('ended', 'Session ended: its process ended', {
      sessionId: 'gone',
      repoPath: '/r/x',
    });
    expect(added).toEqual([
      {
        kind: 'window',
        id: 'r1',
        at: 5000,
        sessionId: 's1',
        sessionName: 'app-T1-2',
        repoPath: '/r/app',
        action: 'lead',
        text: 'app-T1-2 marked this repo’s lead',
      },
      {
        kind: 'window',
        id: 'r2',
        at: 5000,
        sessionId: 'gone',
        repoPath: '/r/x',
        action: 'ended',
        text: 'Session ended: its process ended',
      },
    ]);
  });

  it('tells a file inside a folder from one outside it', () => {
    expect(insideFolder('/r/a/b.ts', '/r/a')).toBe('b.ts');
    expect(insideFolder('/r/ab/b.ts', '/r/a')).toBeUndefined();
    expect(insideFolder('/r/a', '/r/a')).toBeUndefined();
    expect(insideFolder('/r/a/b.ts', undefined)).toBeUndefined();
    // T7-45: a name that starts with `..` is inside; a `..` that leaves the folder isn't.
    expect(insideFolder('/r/a/..x', '/r/a')).toBe('..x');
    expect(insideFolder('/r/a/../b.ts', '/r/a')).toBeUndefined();
  });

  it('reads a file inside a linked folder as inside, whichever side goes through the link (T7-45)', () => {
    // `linked` is a link to the folder the repo is in, as macOS's `/var` is to `/private/var`.
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-activity-')));
    try {
      mkdirSync(join(base, 'real', 'repo', 'src'), { recursive: true });
      writeFileSync(join(base, 'real', 'repo', 'src', 'a.ts'), '');
      symlinkSync(join(base, 'real'), join(base, 'linked'));
      const real = join(base, 'real', 'repo');
      const viaLink = join(base, 'linked', 'repo');
      expect(insideFolder(join(real, 'src', 'a.ts'), viaLink)).toBe(join('src', 'a.ts'));
      expect(insideFolder(join(viaLink, 'src', 'a.ts'), real)).toBe(join('src', 'a.ts'));
      expect(insideFolder(join(real, 'gone.ts'), viaLink)).toBe('gone.ts'); // a file since deleted
      expect(insideFolder(join(base, 'real', 'other.ts'), viaLink)).toBeUndefined();
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

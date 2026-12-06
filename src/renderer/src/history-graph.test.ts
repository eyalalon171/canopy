import { describe, expect, it } from 'vitest';

import type { Commit, CommitRef } from '../../shared/api';
import {
  dotIndex,
  INCOMING_ID,
  layoutGraph,
  OUTGOING_ID,
  rowShapes,
  shortRef,
  type GraphRow,
} from './history-graph';

function c(hash: string, parents: string[], refs: CommitRef[] = []): Commit {
  return { hash, parents, author: 'A', time: 0, subject: hash, message: hash, refs };
}

const MAIN: CommitRef = { name: 'refs/heads/main', kind: 'branch' };
const ORIGIN_MAIN: CommitRef = { name: 'refs/remotes/origin/main', kind: 'remote' };

function lanes(row: GraphRow | undefined): string {
  return `${(row?.input ?? []).map((l) => l.id).join(',')} → ${(row?.output ?? []).map((l) => l.id).join(',')}`;
}

describe('layoutGraph (P5)', () => {
  it('keeps a linear history in one lane, in the branch’s colour', () => {
    const rows = layoutGraph({
      commits: [c('a', ['b'], [MAIN]), c('b', ['c']), c('c', [])],
      head: 'a',
      current: 'refs/heads/main',
    });
    expect(rows.map(lanes)).toEqual([' → b', 'b → c', 'c → ']);
    expect(rows.map((r) => r.kind)).toEqual(['head', 'node', 'node']);
    expect(rows.map(dotIndex)).toEqual([0, 0, 0]);
    expect(rows.flatMap((r) => r.output.map((l) => l.color))).toEqual(['ref', 'ref']);
  });

  it('puts a second tip in a new lane that curves into their parent', () => {
    const rows = layoutGraph({
      commits: [c('x', ['m']), c('y', ['m']), c('m', [])],
      head: 'x',
    });
    expect(rows.map(lanes)).toEqual([' → m', 'm → m,m', 'm,m → ']);
    expect(rows.map(dotIndex)).toEqual([0, 1, 0]);
    // The second lane heading to `m` ends in its dot with a curve.
    expect(rowShapes(rows[2] as GraphRow).paths.some((p) => p.d.includes(' A '))).toBe(true);
  });

  it('draws a merge with a line out to its second parent', () => {
    const rows = layoutGraph({
      commits: [c('M', ['p1', 'p2']), c('p1', ['b']), c('p2', ['b']), c('b', [])],
      head: 'M',
    });
    expect(rows.map(lanes)).toEqual([' → p1,p2', 'p1,p2 → b,p2', 'b,p2 → b,b', 'b,b → ']);
    expect(rows.map(dotIndex)).toEqual([0, 0, 1, 0]);
    expect(rowShapes({ ...(rows[0] as GraphRow), kind: 'node' }).dot.kind).toBe('merge');
    // Its second parent's lane gets its own colour.
    expect(rows[0]?.output.map((l) => l.color)).toEqual(['c1', 'c2']);
  });

  it('moves a lane left when the one beside it ends, past a root commit too', () => {
    const rows = layoutGraph({
      commits: [c('a', ['x']), c('b', ['y']), c('x', []), c('y', [])],
      head: 'a',
    });
    expect(rows.map(lanes)).toEqual([' → x', 'x → x,y', 'x,y → y', 'y → ']);
    const moving = rowShapes(rows[2] as GraphRow).paths.find((p) => p.d.includes('V 6'));
    expect(moving?.d.startsWith('M 22 0')).toBe(true);
  });

  it('adds VS Code’s Outgoing and Incoming rows when the branch and its upstream have parted', () => {
    const rows = layoutGraph({
      commits: [c('H', ['B'], [MAIN]), c('U', ['B'], [ORIGIN_MAIN]), c('B', [])],
      head: 'H',
      current: 'refs/heads/main',
      upstream: { ref: 'refs/remotes/origin/main', commit: 'U' },
      mergeBase: 'B',
    });
    expect(rows.map((r) => r.kind)).toEqual(['outgoing', 'head', 'node', 'incoming', 'node']);
    expect(rows[0]?.id).toBe(OUTGOING_ID);
    expect(rows[3]?.id).toBe(INCOMING_ID);
    // The upstream's lane heads to the Incoming row, which heads on to the merge base.
    expect(rows[2]?.output.map((l) => l.id)).toEqual(['B', INCOMING_ID]);
    expect(rows[3]?.parents).toEqual(['B']);
    expect(rows[2]?.output.map((l) => l.color)).toEqual(['ref', 'remote']);
  });

  it('adds no marker rows without an upstream, or when it is at HEAD', () => {
    const commits = [c('H', ['B'], [MAIN, ORIGIN_MAIN]), c('B', [])];
    expect(layoutGraph({ commits, head: 'H' }).map((r) => r.kind)).toEqual(['head', 'node']);
    expect(
      layoutGraph({
        commits,
        head: 'H',
        upstream: { ref: ORIGIN_MAIN.name, commit: 'H' },
        mergeBase: 'H',
      }).map((r) => r.kind),
    ).toEqual(['head', 'node']);
  });

  it('shortens ref names as people say them', () => {
    expect(['refs/heads/a/b', 'refs/remotes/origin/main', 'refs/tags/v1'].map(shortRef)).toEqual([
      'a/b',
      'origin/main',
      'v1',
    ]);
  });
});

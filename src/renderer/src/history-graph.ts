/*!
 * @license MIT (Visual Studio Code's, below): kept in the built app, whose minifier keeps `/*!` comments.
 *
 * The *Graph*'s lane layout and drawing (sprint 2.5, P5), apart from React.
 *
 * Adapted from Visual Studio Code's `src/vs/workbench/contrib/scm/browser/scmHistory.ts`
 * (`toISCMHistoryItemViewModelArray`, `addIncomingOutgoingChangesHistoryItems` and `renderSCMHistoryItemGraph`),
 * read on 2026-12-06. Its license:
 *
 *   MIT License
 *
 *   Copyright (c) 2015 - present Microsoft Corporation
 *
 *   All rights reserved.
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 *   to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or substantial portions
 *   of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 *   THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 *   CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 *   IN THE SOFTWARE.
 *
 * Changed for Canopy: plain data in and out (no VS Code services, no DOM), lanes coloured by name rather than theme
 * colour ids, and the drawing returned as shapes for React to render.
 */
import type { Commit } from '../../shared/api';

/** A lane's colour: the branch, its upstream, the base, or one of five for other lines of history. */
export type LaneColor = 'ref' | 'remote' | 'base' | 'c1' | 'c2' | 'c3' | 'c4' | 'c5';

const ROTATION: readonly LaneColor[] = ['c1', 'c2', 'c3', 'c4', 'c5'];

/** A lane: the commit it is heading to, and its colour. */
export interface Lane {
  readonly id: string;
  readonly color: LaneColor;
}

/** The ids of the two marker rows, which no commit can have. */
export const INCOMING_ID = 'incoming-changes';
export const OUTGOING_ID = 'outgoing-changes';

export type GraphRowKind = 'node' | 'head' | 'incoming' | 'outgoing';

export interface GraphRow {
  readonly kind: GraphRowKind;
  readonly id: string;
  readonly parents: readonly string[];
  /** The commit, for `node` and `head` rows. */
  readonly commit?: Commit;
  /** The lanes coming in at the row's top, and going out at its bottom. */
  readonly input: Lane[];
  readonly output: Lane[];
}

export interface GraphInput {
  readonly commits: readonly Commit[];
  readonly head: string;
  /** Full refs: the branch checked out, its upstream, the base branch. */
  readonly current?: string;
  readonly upstream?: { readonly ref: string; readonly commit: string };
  readonly base?: string;
  readonly mergeBase?: string;
}

/** The colour a commit's lane takes from a ref pointing at it: the branch, its upstream or the base. */
function labelColor(commit: Commit, colors: ReadonlyMap<string, LaneColor>): LaneColor | undefined {
  for (const ref of commit.refs) {
    const color = colors.get(ref.name);
    if (color !== undefined) return color;
  }
  return undefined;
}

/**
 * Lays out the rows. Each row's input lanes are the row above's output. The commit sits in the first lane heading to
 * it, or a new one on the right; in its output that lane heads on to its first parent, other lanes heading to it end
 * there, and further parents get new lanes on the right.
 */
export function layoutGraph(input: GraphInput): GraphRow[] {
  const colors = new Map<string, LaneColor>();
  if (input.current !== undefined) colors.set(input.current, 'ref');
  if (input.upstream !== undefined) colors.set(input.upstream.ref, 'remote');
  if (input.base !== undefined) colors.set(input.base, 'base');
  const byHash = new Map(input.commits.map((c) => [c.hash, c]));

  let rotation = -1;
  const nextColor = (): LaneColor => {
    rotation = (rotation + 1) % ROTATION.length;
    return ROTATION[rotation] ?? 'c1';
  };

  const rows: GraphRow[] = [];
  for (const commit of input.commits) {
    const lanesIn = (rows.at(-1)?.output ?? []).map((lane) => ({ ...lane }));
    const lanesOut: Lane[] = [];
    let firstParentAdded = false;

    // The first parent takes over the commit's lane; other lanes heading to the commit end here. Unlike VS Code's,
    // the other lanes go on past a root commit too (a repo with two roots would otherwise lose them).
    for (const lane of lanesIn) {
      if (lane.id === commit.hash) {
        const first = commit.parents[0];
        if (first !== undefined && !firstParentAdded) {
          lanesOut.push({ id: first, color: labelColor(commit, colors) ?? lane.color });
          firstParentAdded = true;
        }
        continue;
      }
      lanesOut.push({ ...lane });
    }

    // Parents not yet placed get lanes of their own.
    for (let i = firstParentAdded ? 1 : 0; i < commit.parents.length; i++) {
      const parentId = commit.parents[i] ?? '';
      let color: LaneColor | undefined;
      if (i === 0) {
        color = labelColor(commit, colors);
      } else {
        const parent = byHash.get(parentId);
        color = parent === undefined ? undefined : labelColor(parent, colors);
      }
      lanesOut.push({ id: parentId, color: color ?? nextColor() });
    }

    rows.push({
      kind: commit.hash === input.head ? 'head' : 'node',
      id: commit.hash,
      parents: commit.parents,
      commit,
      input: lanesIn,
      output: lanesOut,
    });
  }

  addIncomingOutgoing(rows, input);
  return rows;
}

/**
 * VS Code's marker rows, only when the branch has an upstream at another commit: *Outgoing changes* above `HEAD`,
 * and *Incoming changes* where the upstream's commits meet the branch, at their merge base.
 */
function addIncomingOutgoing(rows: GraphRow[], input: GraphInput): void {
  const { upstream, mergeBase, head } = input;
  if (upstream === undefined || mergeBase === undefined || upstream.commit === head) return;

  if (upstream.commit !== mergeBase) {
    // The merge base may not be loaded yet.
    let before = -1;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i]?.output.some((lane) => lane.id === mergeBase)) {
        before = i;
        break;
      }
    }
    const after = rows.findIndex((row) => row.id === mergeBase);
    const beforeRow = rows[before];
    const afterRow = rows[after];
    // Incoming changes already merged into the branch get no row (VS Code issue 276064).
    const merged =
      beforeRow !== undefined &&
      beforeRow.parents.length === 2 &&
      beforeRow.parents.includes(mergeBase);
    if (beforeRow !== undefined && afterRow !== undefined && !merged) {
      const toIncoming = (lane: Lane): Lane =>
        lane.id === mergeBase && lane.color === 'remote' ? { ...lane, id: INCOMING_ID } : lane;
      const updated: GraphRow = {
        ...beforeRow,
        input: beforeRow.input.map(toIncoming),
        output: beforeRow.output.map(toIncoming),
      };
      rows[before] = updated;
      rows.splice(after, 0, {
        kind: 'incoming',
        id: INCOMING_ID,
        parents: [mergeBase],
        input: updated.output.map((lane) => ({ ...lane })),
        output: afterRow.input.map((lane) => ({ ...lane })),
      });
    }
  }

  if (head !== mergeBase) {
    const at = rows.findIndex((row) => row.kind === 'head' && row.id === head);
    const headRow = rows[at];
    if (headRow !== undefined) {
      const lanes = headRow.input.slice();
      rows.splice(at, 0, {
        kind: 'outgoing',
        id: OUTGOING_ID,
        parents: [head],
        input: lanes,
        output: [...lanes, { id: head, color: 'ref' }],
      });
      headRow.input.push({ id: head, color: 'ref' });
    }
  }
}

/** Row height and lane spacing, in px, as VS Code draws them. */
export const ROW_HEIGHT = 22;
export const LANE_WIDTH = 11;
const CURVE_RADIUS = 5;
const CIRCLE_RADIUS = 4;

export interface GraphPath {
  readonly d: string;
  readonly color: LaneColor;
}

export interface GraphShapes {
  readonly width: number;
  readonly paths: readonly GraphPath[];
  /** Where the row's dot is, its lane's colour, and how it's drawn. */
  readonly dot: {
    readonly x: number;
    readonly color: LaneColor;
    readonly kind: GraphRowKind | 'merge';
  };
}

function vertical(x: number, y1: number, y2: number): string {
  return `M ${String(x)} ${String(y1)} V ${String(y2)}`;
}

/** The index of a row's dot: the first lane heading to it, or a new lane on the right. */
export function dotIndex(row: GraphRow): number {
  const at = row.input.findIndex((lane) => lane.id === row.id);
  return at !== -1 ? at : row.input.length;
}

/** A row's lines and dot, as VS Code's `renderSCMHistoryItemGraph` draws them. */
export function rowShapes(row: GraphRow): GraphShapes {
  const W = LANE_WIDTH;
  const H = ROW_HEIGHT;
  const paths: GraphPath[] = [];
  const inputIndex = row.input.findIndex((lane) => lane.id === row.id);
  const circle = dotIndex(row);
  const circleColor: LaneColor = row.output[circle]?.color ?? row.input[circle]?.color ?? 'ref';

  let out = 0;
  for (let index = 0; index < row.input.length; index++) {
    const lane = row.input[index];
    if (lane === undefined) continue;
    if (lane.id === row.id) {
      if (index !== circle) {
        // Another lane heading to this commit: curve into its dot.
        paths.push({
          d: `M ${String(W * (index + 1))} 0 A ${String(W)} ${String(W)} 0 0 1 ${String(W * index)} ${String(W)} H ${String(W * (circle + 1))}`,
          color: lane.color,
        });
      } else if (row.parents.length > 0) {
        // Its lane goes on to its first parent; a root commit's ends here (Canopy's change, as in layoutGraph).
        out++;
      }
    } else if (out < row.output.length && lane.id === row.output[out]?.id) {
      if (index === out) {
        paths.push({ d: vertical(W * (index + 1), 0, H), color: lane.color });
      } else {
        // A lane moving left, to close a gap.
        paths.push({
          d: [
            `M ${String(W * (index + 1))} 0`,
            'V 6',
            `A ${String(CURVE_RADIUS)} ${String(CURVE_RADIUS)} 0 0 1 ${String(W * (index + 1) - CURVE_RADIUS)} ${String(H / 2)}`,
            `H ${String(W * (out + 1) + CURVE_RADIUS)}`,
            `A ${String(CURVE_RADIUS)} ${String(CURVE_RADIUS)} 0 0 0 ${String(W * (out + 1))} ${String(H / 2 + CURVE_RADIUS)}`,
            `V ${String(H)}`,
          ].join(' '),
          color: lane.color,
        });
      }
      out++;
    }
  }

  // Lines out to the other parents of a merge.
  for (let i = 1; i < row.parents.length; i++) {
    let parentAt = -1;
    for (let j = row.output.length - 1; j >= 0; j--) {
      if (row.output[j]?.id === row.parents[i]) {
        parentAt = j;
        break;
      }
    }
    const lane = row.output[parentAt];
    if (lane === undefined) continue;
    paths.push({
      d: `M ${String(W * parentAt)} ${String(H / 2)} A ${String(W)} ${String(W)} 0 0 1 ${String(W * (parentAt + 1))} ${String(H)} M ${String(W * parentAt)} ${String(H / 2)} H ${String(W * (circle + 1))}`,
      color: lane.color,
    });
  }

  const into = row.input[inputIndex];
  if (into !== undefined)
    paths.push({ d: vertical(W * (circle + 1), 0, H / 2), color: into.color });
  if (row.parents.length > 0) {
    paths.push({ d: vertical(W * (circle + 1), H / 2, H), color: circleColor });
  }

  const kind = row.kind === 'node' && row.parents.length > 1 ? 'merge' : row.kind;
  return {
    width: W * (Math.max(row.input.length, row.output.length, 1) + 1),
    paths,
    dot: { x: W * (circle + 1), color: circleColor, kind },
  };
}

/** The dot's centre height and base radius, as VS Code draws them. */
export const DOT_Y = ROW_HEIGHT / 2;
export const DOT_RADIUS = CIRCLE_RADIUS;

/** A ref's name as people say it: `main`, `origin/main`, `v1`. */
export function shortRef(name: string): string {
  for (const prefix of ['refs/heads/', 'refs/remotes/', 'refs/tags/']) {
    if (name.startsWith(prefix)) return name.slice(prefix.length);
  }
  return name;
}

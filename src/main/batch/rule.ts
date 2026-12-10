/**
 * A batch's merge order (sprint 5.7, P2; ADR 0023): each open sprint or task branch's state, worked out from what its
 * session reported (its gate), what it waits on (a `depends_on` sprint, a declared *merges after*), the user's hold and
 * put-ahead, and the default branch as `origin` has it after the last fetch. Pure: the service gathers the facts with
 * git and keeps what must last.
 *
 * A branch is **clear** when (sessions brief, decision 9 as amended 2026-12-10):
 * 1. its gate passed on its head, or on an earlier commit with only Markdown since and a check passed on the head;
 * 2. nothing it waits on is unmerged;
 * 3. the default branch's tip is in its head: nothing came into `main` since it brought `main` in.
 *
 * Among branches whose own conditions are met, one is clear at a time, the first in the order; the others wait on it,
 * as each must bring `main` in once it merges. A held branch is never clear; a branch put ahead goes first once its own
 * conditions are met.
 */

import type { BatchState, BatchWait } from '../../shared/batch';
import { branchItem, keyedId } from '../../shared/plan';

export type { BatchState } from '../../shared/batch';

/** A gate a session reported for its branch: running, or how it ended, on a commit. */
export interface GateRecord {
  readonly sha: string;
  readonly result: 'running' | 'passed' | 'failed';
  readonly at: number;
}

/** A check that passed on a commit (`pnpm check` here), which keeps a gate when only Markdown came after it. */
export interface CheckRecord {
  readonly sha: string;
  readonly at: number;
}

/** Something a branch waits on: an item or branch, and why. */
export type Wait = BatchWait;

/** One branch's facts, as the service gathered them on this check. */
export interface BranchFacts {
  readonly branch: string;
  /** Its head; undefined when the branch is gone. */
  readonly head?: string;
  /** The default branch's tip, as `origin` had it at the last fetch, is in the head. */
  readonly hasMain: boolean;
  /** Seen ahead of the default branch once, and in it now. */
  readonly merged: boolean;
  /** The last gate its session reported. */
  readonly gate?: GateRecord;
  /** The last check its session reported as passed. */
  readonly check?: CheckRecord;
  /** Every change from the gate's commit to the head is Markdown (`*.md`); false when there is no gate. */
  readonly markdownSinceGate: boolean;
  /** What it still waits on: an unmerged `depends_on` sprint or *merges after*. */
  readonly unmet: readonly Wait[];
  readonly held: boolean;
  /** When the user put it ahead; undefined when they didn't. */
  readonly aheadAt?: number;
  /** When its own conditions were all first met, as the last check gave it. */
  readonly readySince?: number;
}

export interface BranchVerdict {
  readonly branch: string;
  readonly state: BatchState;
  /** Its place in the merge order, from 1; undefined for a branch not in the order yet, held or merged. */
  readonly place?: number;
  /** What it waits on, in order: its own constraints, else the branch that's clear. */
  readonly waitsOn: readonly Wait[];
  /** One line, for the window's menu, the `batch` tool and the notices. */
  readonly reason: string;
  /** When its own conditions were all first met; undefined while they aren't. Kept for the next check. */
  readonly readySince?: number;
}

export interface BatchInput {
  /** The default branch's name (`main`). */
  readonly base: string;
  readonly branches: readonly BranchFacts[];
  readonly now: number;
}

/** A commit as the user reads it. */
export function short(sha: string): string {
  return sha.slice(0, 7);
}

/**
 * The plan item a branch is for, by the format's names (`sprint-5.7-…` → `5.7`, `task-t2-30-…` → `T2-30`), keyed when
 * its plan is (`sprint-ops-1.2-…` → `ops-1.2`; sprint 5.13).
 */
export function itemOf(branch: string): string | undefined {
  const item = branchItem(branch);
  return item === undefined ? undefined : keyedId(item.id, item.key);
}

/** How a branch is named to the user: its plan item, else the branch. */
export function shownBranch(branch: string): string {
  return itemOf(branch) ?? branch;
}

/** Whether the gate counts for the head as it is now. */
function gateHolds(b: BranchFacts): boolean {
  const { gate, head } = b;
  if (gate?.result !== 'passed' || head === undefined) return false;
  if (gate.sha === head) return true;
  return b.markdownSinceGate && b.check?.sha === head;
}

/** A branch's own state, before the order: everything but *clear* among branches ready together. */
function ownState(b: BranchFacts, base: string): { state: BatchState; reason: string } {
  if (b.merged) return { state: 'merged', reason: `merged into ${base}` };
  if (b.held) return { state: 'held', reason: 'held by the user: no clear until released' };
  const { gate, head } = b;
  if (head === undefined) return { state: 'working', reason: 'its branch is gone' };
  if (gate?.result === 'running' && gate.sha === head) {
    return { state: 'gating', reason: `gate running on ${short(gate.sha)}` };
  }
  if (!gateHolds(b)) {
    if (gate === undefined || gate.result === 'running')
      return { state: 'working', reason: 'no gate on its head yet' };
    if (gate.result === 'failed')
      return { state: 'working', reason: `gate failed on ${short(gate.sha)}` };
    return {
      state: 'working',
      reason: `its gate was on ${short(gate.sha)}; its head is ${short(head)} now`,
    };
  }
  const gated = short(gate?.sha ?? head);
  if (b.unmet.length > 0) {
    return {
      state: 'waiting',
      reason: b.unmet.map((w) => `waits on ${w.on} (${w.why})`).join('; '),
    };
  }
  if (!b.hasMain) {
    return {
      state: 'needs-main',
      reason: `${base} moved after its gate on ${gated}: bring ${base} in and gate again`,
    };
  }
  return {
    state: 'clear',
    reason: `gate green on ${gated}, ${base} unchanged, nothing to wait for`,
  };
}

/**
 * The order: branches with a gate that holds, put-ahead ones first (the latest first), then those ready longest, then
 * by when they gated; a branch never before one it waits on.
 */
function order(inOrder: readonly BranchFacts[], ready: ReadonlyMap<string, number>): BranchFacts[] {
  const sorted = [...inOrder].sort((a, b) => {
    const ahead = (b.aheadAt ?? -Infinity) - (a.aheadAt ?? -Infinity);
    if (ahead !== 0 && !Number.isNaN(ahead)) return ahead;
    const ra = ready.get(a.branch) ?? Infinity;
    const rb = ready.get(b.branch) ?? Infinity;
    if (ra !== rb) return ra < rb ? -1 : 1;
    const ga = a.gate?.at ?? 0;
    const gb = b.gate?.at ?? 0;
    if (ga !== gb) return ga - gb;
    return a.branch < b.branch ? -1 : a.branch > b.branch ? 1 : 0;
  });
  // A branch waits on items or branches; one it waits on that's in the order goes first.
  const names = new Map(sorted.map((b) => [b.branch, b]));
  const byItem = new Map(sorted.map((b) => [shownBranch(b.branch), b.branch]));
  const placed: BranchFacts[] = [];
  const done = new Set<string>();
  const waitsOn = (b: BranchFacts): string[] =>
    b.unmet
      .map((w) => (names.has(w.on) ? w.on : byItem.get(w.on)))
      .filter((n): n is string => n !== undefined && n !== b.branch);
  let rest = sorted;
  while (rest.length > 0) {
    const next = rest.find((b) => waitsOn(b).every((n) => done.has(n))) ?? rest[0];
    if (next === undefined) break;
    placed.push(next);
    done.add(next.branch);
    rest = rest.filter((b) => b !== next);
  }
  return placed;
}

/** Works out every branch's state and place. */
export function workOut(input: BatchInput): BranchVerdict[] {
  const own = new Map(input.branches.map((b) => [b.branch, ownState(b, input.base)]));
  const ready = new Map<string, number>();
  for (const b of input.branches) {
    if (own.get(b.branch)?.state === 'clear') ready.set(b.branch, b.readySince ?? input.now);
  }
  const inOrder = input.branches.filter((b) => {
    const state = own.get(b.branch)?.state;
    return state === 'waiting' || state === 'needs-main' || state === 'clear';
  });
  const ordered = order(inOrder, ready);
  const places = new Map(ordered.map((b, i) => [b.branch, i + 1]));
  const first = ordered.find((b) => ready.has(b.branch));

  return input.branches.map((b) => {
    const mine = own.get(b.branch) ?? { state: 'working' as const, reason: '' };
    const place = places.get(b.branch);
    const readySince = ready.get(b.branch);
    const base = {
      branch: b.branch,
      ...(place === undefined ? {} : { place }),
      ...(readySince === undefined ? {} : { readySince }),
    };
    if (mine.state === 'clear' && first !== undefined && first.branch !== b.branch) {
      const on = shownBranch(first.branch);
      return {
        ...base,
        state: 'waiting',
        waitsOn: [{ on, why: 'clear to merge first' }],
        reason: `ready; waits on ${on}, clear to merge first: it brings ${input.base} in after`,
      };
    }
    return {
      ...base,
      state: mine.state,
      waitsOn: mine.state === 'waiting' ? b.unmet : [],
      reason: mine.reason,
    };
  });
}

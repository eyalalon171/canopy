/**
 * How the window shows a batch (sprint 5.7, P5 and P6; ADR 0023): a chip on each sprint or task worktree's title row
 * with its place and state, the title row's right-click menu, and the waiting mark on a session's card. Sprint 5.12
 * (P3): a session card's right-click menu, which makes it its repo's coordinator, and the mark on the coordinator's card.
 */
import type { BatchBranch, RepoBatch } from '../../shared/batch';

/** Each repo's batch, by its path. */
export type BatchMap = ReadonlyMap<string, RepoBatch>;

/** The map with a repo's batch as main sent it; a batch with no branches leaves it. */
export function withBatch(current: BatchMap, batch: RepoBatch): BatchMap {
  const next = new Map(current);
  if (batch.branches.length === 0) next.delete(batch.repoPath);
  else next.set(batch.repoPath, batch);
  return next;
}

/** A branch in its repo's batch, if it's there. */
export function batchBranch(
  batches: BatchMap,
  repoPath: string,
  branch: string | undefined,
): { readonly batch: RepoBatch; readonly branch: BatchBranch } | undefined {
  if (branch === undefined) return undefined;
  const batch = batches.get(repoPath);
  const found = batch?.branches.find((b) => b.branch === branch);
  return batch === undefined || found === undefined ? undefined : { batch, branch: found };
}

/**
 * The title row's chip: its place, when it has one, and its state (`1 · clear`, `2 · needs main`, `3 · waits`,
 * `gating`, `held`, `merged`). A branch still being worked on gets none: the chip says where it stands once it's
 * near the merge.
 */
export function chipText(b: BatchBranch, base: string): string | undefined {
  const state = {
    clear: 'clear',
    waiting: 'waits',
    'needs-main': `needs ${base}`,
    ready: 'ready', // sprint 5.18
    gating: 'gating',
    held: 'held',
    merged: 'merged',
    working: undefined,
  }[b.state];
  if (state === undefined) return undefined;
  return b.place === undefined ? state : `${String(b.place)} · ${state}`;
}

/** What the title row's menu does: its items, for `popupMenu`. */
export type BatchMenuChoice = 'hold' | 'release' | 'ahead' | 'not-ahead';

/** The title row's right-click menu: why it's in its state, then *Hold* or *Release*, and *Put ahead* or its undo. */
export function batchMenu(b: BatchBranch): {
  readonly id: BatchMenuChoice | 'reason';
  readonly label: string;
  readonly enabled?: boolean;
}[] {
  const reason = { id: 'reason' as const, label: `${b.branch}: ${b.reason}`, enabled: false };
  if (b.state === 'merged') return [reason];
  return [
    reason,
    b.held
      ? { id: 'release', label: 'Release' }
      : { id: 'hold', label: 'Hold — no clear until released' },
    b.ahead
      ? { id: 'not-ahead', label: "Don't put ahead" }
      : { id: 'ahead', label: 'Put ahead — clear first once ready' },
  ];
}

/** P6: the mark on a session's card while its branch waits on another or needs the default branch; else none. */
export function waitingMark(b: BatchBranch, base: string): string | undefined {
  if (b.state === 'needs-main') return `needs ${base}`;
  if (b.state !== 'waiting' || b.waitsOn.length === 0) return undefined;
  const on = [...new Set(b.waitsOn.map((w) => w.on))];
  return `waits on ${on.join(', ')} to merge`;
}

/** Sprint 5.12 (P3): what a session card's menu does. */
export type CardMenuChoice = 'coordinator' | 'not-coordinator';

/**
 * A running session's card menu (P3), in a repo with a batch: *Canopy's notices go here*, or its undo on the
 * coordinator's own card. Undefined when it has nothing to offer.
 */
export function cardMenu(
  batches: BatchMap,
  repoPath: string,
  sessionId: string | undefined,
  running: boolean,
):
  | readonly { readonly id: CardMenuChoice; readonly label: string; readonly enabled?: boolean }[]
  | undefined {
  const batch = batches.get(repoPath);
  if (sessionId === undefined || !running || batch === undefined) return undefined;
  return batch.coordinator === sessionId
    ? [{ id: 'not-coordinator', label: "Canopy's notices go to each session concerned" }]
    : [{ id: 'coordinator', label: "Canopy's notices go here" }];
}

/** P3: whether a session is its repo's coordinator. */
export function isCoordinator(
  batches: BatchMap,
  repoPath: string,
  sessionId: string | undefined,
): boolean {
  return sessionId !== undefined && batches.get(repoPath)?.coordinator === sessionId;
}

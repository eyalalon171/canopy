/**
 * How the window shows a batch (sprint 5.7, P5 and P6; ADR 0023): a chip on each sprint or task worktree's title row
 * with its place and state, the title row's right-click menu, and the waiting mark on a session's card. Sprint 5.12
 * (P3): a session card's right-click menu, which makes it its repo's coordinator, and the mark on the coordinator's card.
 * Sprint 5.18 (P12): a branch in a lead's batch shows its place in the train and the train's state, its menu the
 * train's commit and order, and the coordinator is the repo's lead.
 */
import type { BatchBranch, RepoBatch, TrainView } from '../../shared/batch';

/** Each repo's batch, by its path. */
export type BatchMap = ReadonlyMap<string, RepoBatch>;

/**
 * The map with a repo's batch as main sent it; a batch with no branches leaves it, unless it names the repo's lead
 * (T5-93: a lead taken before its batch, or with none of its branches left, keeps its mark and its *No lead*).
 */
export function withBatch(current: BatchMap, batch: RepoBatch): BatchMap {
  const next = new Map(current);
  if (batch.branches.length === 0 && batch.coordinator === undefined) next.delete(batch.repoPath);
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
 * Sprint 5.18 (P12): what a ready branch in a lead's batch shows of its train: `ready` while the others aren't,
 * then the train's state, in a word, so the branch's name keeps its room. A branch the train stopped on says
 * `conflict`; the others, `stopped`.
 */
export function trainLabel(train: TrainView, branch: string): string {
  if (train.state === 'conflict') return train.conflict?.branch === branch ? 'conflict' : 'stopped';
  return {
    building: 'ready',
    built: 'built',
    gating: 'gating',
    passed: 'clear',
    failed: 'failed',
    merging: 'merging',
    merged: 'merged',
  }[train.state];
}

/** The train a branch rides, when it's in its repo's lead's batch and ready or clear in it. */
function riding(b: BatchBranch, train: TrainView | undefined): TrainView | undefined {
  return b.batched === true && (b.state === 'ready' || b.state === 'clear') ? train : undefined;
}

/**
 * The title row's chip: its place, when it has one, and its state (`1 · clear`, `2 · needs main`, `3 · waits`,
 * `gating`, `held`, `merged`). A branch still being worked on gets none: the chip says where it stands once it's
 * near the merge. Sprint 5.18: a branch riding a lead's train shows its place in it and the train's state
 * (`2 · gating`).
 */
export function chipText(b: BatchBranch, base: string, train?: TrainView): string | undefined {
  const rides = riding(b, train);
  if (rides !== undefined) {
    const label = trainLabel(rides, b.branch);
    return b.place === undefined ? label : `${String(b.place)} · ${label}`;
  }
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

/** Sprint 5.18: the chip's colour, as its state's; a train's own state where the branch rides one. */
export function chipClass(b: BatchBranch, train?: TrainView): string {
  const rides = riding(b, train);
  if (rides === undefined) return b.state;
  if (rides.state === 'conflict')
    return rides.conflict?.branch === b.branch ? 'needs-main' : 'waiting';
  if (rides.state === 'built' || rides.state === 'gating') return 'gating';
  if (rides.state === 'failed') return 'held';
  if (rides.state === 'passed' || rides.state === 'merging') return 'clear';
  return b.state;
}

/** Sprint 5.18 (P12): the train's commit and order, for the menu: one greyed line, at most two. */
export function trainLines(train: TrainView): string[] {
  const at = train.commit === undefined ? `not built (${train.state})` : train.commit.slice(0, 12);
  const lines = [
    `Train ${at}${train.subset === true ? ', a part' : ''}: ${train.cars.join(' → ')}`,
  ];
  const c = train.conflict;
  if (train.state === 'conflict' && c !== undefined) {
    const files = c.files.slice(0, 3).join(', ') + (c.files.length > 3 ? ', …' : '');
    lines.push(`Stopped: ${c.branch} conflicts with ${c.with ?? 'the default branch'} in ${files}`);
  }
  return lines;
}

/** What the title row's menu does: its items, for `popupMenu`. */
export type BatchMenuChoice = 'hold' | 'release' | 'ahead' | 'not-ahead';

/**
 * The title row's right-click menu: why it's in its state, then *Hold* or *Release*, and *Put ahead* or its undo.
 * Sprint 5.18 (P12): a branch in a lead's batch shows the train's commit and order under its reason; its order is
 * the train's, so it has no *Put ahead*, and *Hold* takes it out of the train.
 */
export function batchMenu(
  b: BatchBranch,
  train?: TrainView,
): {
  readonly id: BatchMenuChoice | 'reason' | 'train';
  readonly label: string;
  readonly enabled?: boolean;
}[] {
  const reason = { id: 'reason' as const, label: `${b.branch}: ${b.reason}`, enabled: false };
  const trainInfo =
    b.batched === true && train !== undefined
      ? trainLines(train).map((label) => ({ id: 'train' as const, label, enabled: false }))
      : [];
  if (b.state === 'merged') return [reason, ...trainInfo];
  const hold = b.held
    ? { id: 'release' as const, label: 'Release' }
    : b.batched === true
      ? { id: 'hold' as const, label: 'Hold — out of the train until released' }
      : { id: 'hold' as const, label: 'Hold — no clear until released' };
  if (b.batched === true) return [reason, ...trainInfo, hold];
  return [
    reason,
    hold,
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
 * A running session's card menu (P3): *Make this the repo's lead*, or its undo on the lead's own card (sprint 5.18:
 * the coordinator is the lead, which gets its batch's events). T5-28: in every repo with an `origin`, batch or not,
 * since a batch exists only once a session is on a sprint or task branch. T5-112: a stopped session's card offers only
 * *No lead*, on the lead's own, so a closed lead can be cleared (main queues its notice, T5-108). Undefined when it has
 * nothing to offer.
 */
export function cardMenu(
  batches: BatchMap,
  repoPath: string,
  sessionId: string | undefined,
  running: boolean,
  origin: boolean,
):
  | readonly { readonly id: CardMenuChoice; readonly label: string; readonly enabled?: boolean }[]
  | undefined {
  const batch = batches.get(repoPath);
  if (sessionId === undefined) return undefined;
  if (batch?.coordinator === sessionId)
    return [{ id: 'not-coordinator', label: 'No lead — branches merge one at a time' }];
  if (!running || (batch === undefined && !origin)) return undefined;
  return [{ id: 'coordinator', label: "Make this the repo's lead — its batch's events come here" }];
}

/** P3: whether a session is its repo's coordinator. */
export function isCoordinator(
  batches: BatchMap,
  repoPath: string,
  sessionId: string | undefined,
): boolean {
  return sessionId !== undefined && batches.get(repoPath)?.coordinator === sessionId;
}

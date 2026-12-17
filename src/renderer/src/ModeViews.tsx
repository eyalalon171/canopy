/**
 * The modes in the window (sprint 7.6; P1's look, picked 2026-12-13):
 *
 * - `ModeChip`: an amber *semi-auto* chip after a repo's name while its batch is semi-auto; a click opens *Manual for
 *   this batch* (P5).
 * - `AllToManual`: *N batches semi-auto · All to manual* under *Add repository…*, only while one is (P5): every batch,
 *   every repo's own mode and the global default to manual.
 * - `DoneDock`: the asks a semi-auto batch's lead made that ran with no *Confirm* (P4), one line each in the *CANOPY*
 *   frame where its asks dock, the last three, each kept for a minute, with no buttons, and a link to the repo's log.
 *
 * Sprint 7.4 (P3): a full-auto batch's chip is orchid, *full-auto* (compact `F`), and *All to manual* counts it too.
 */
import { useEffect, useState } from 'react';

import type { RepoBatch } from '../../shared/batch';
import { DONE_KEEP_MS, doneFor, type DoneAsk } from '../../shared/modes';
import { CanopyFrame } from './CanopyFrame';

/** The repos whose batch is semi-auto (7.4: or full-auto). */
export function semiAutoRepos(batches: ReadonlyMap<string, RepoBatch>): string[] {
  return [...batches.values()].filter((b) => b.train?.mode !== undefined).map((b) => b.repoPath);
}

/**
 * The amber chip on a repo's row while its batch is semi-auto, with its menu (P5). In sprint 1.7's compact look, below
 * 180 px, it is one amber `A`, named in its tooltip, so the repo's name keeps its room.
 */
export function ModeChip({
  repoName,
  batch,
  compact = false,
}: {
  repoName: string;
  batch: RepoBatch | undefined;
  compact?: boolean;
}) {
  const mode = batch?.train?.mode;
  if (batch === undefined || mode === undefined) return null;
  const full = mode === 'full-auto'; // sprint 7.4
  const open = async () => {
    const chosen = await window.canopy.popupMenu([
      { id: 'info', label: `${repoName}’s batch: ${mode}, set at its start`, enabled: false },
      { id: 'manual', label: 'Manual for this batch' },
    ]);
    if (chosen === 'manual') await window.canopy.setBatchManual(batch.repoPath);
  };
  return (
    <button
      type="button"
      className={['mode-chip', compact ? 'compact' : '', full ? 'full-auto' : ''].join(' ').trim()}
      aria-label={`${repoName}’s batch is ${mode}`}
      title={
        full
          ? 'This batch is full-auto: its lead’s cleanup, ends, restarts and adoptions run with no Confirm, it merges the passed train, and it proposes answers you still give. Click for Manual.'
          : 'This batch is semi-auto: its lead’s cleanup, ends, restarts and adoptions run with no Confirm. Click for Manual.'
      }
      onClick={(event) => {
        event.stopPropagation();
        void open();
      }}
    >
      {compact ? (full ? 'F' : 'A') : mode}
    </button>
  );
}

/**
 * *N batches semi-auto · All to manual*, only while a batch is semi-auto (P5). In the compact look the button alone, as
 * *+ Add* is, with the count in its tooltip.
 */
export function AllToManual({ count, compact = false }: { count: number; compact?: boolean }) {
  if (count === 0) return null;
  // Sprint 7.4: full-auto batches count too.
  const many = count === 1 ? '1 batch in auto' : `${String(count)} batches in auto`;
  const what =
    "every batch, every repo's own mode and the default to manual: asks wait for your Confirm";
  return (
    <div
      className={compact ? 'all-manual compact' : 'all-manual'}
      role="region"
      aria-label="Batches in auto"
    >
      {!compact && <span>{many}</span>}
      <button
        type="button"
        aria-label="All to manual"
        title={compact ? `${many}: ${what}` : `All to manual: ${what}`}
        onClick={() => void window.canopy.allToManual()}
      >
        {compact ? 'All manual' : 'All to manual'}
      </button>
    </div>
  );
}

/** The *done* asks of the last minute, followed as main sends them (P4). */
export function useDoneAsks(): readonly DoneAsk[] {
  const [done, setDone] = useState<readonly DoneAsk[]>([]);
  useEffect(() => {
    let live = true;
    void window.canopy.doneAsks().then((list) => {
      if (live) setDone(list);
    });
    const off = window.canopy.onDoneAsks(setDone);
    return () => {
      live = false;
      off();
    };
  }, []);
  return done;
}

/** The time a line reads, `15:02`. */
function clock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * A session's *done* lines in the dock (P4; P1's look C): newest first, at most three, each gone a minute after it ran.
 * Its outcome is the line's tooltip; the whole is in the repo's *Messages*.
 */
export function DoneDock({
  done,
  sessionId,
  onMessages,
}: {
  done: readonly DoneAsk[];
  sessionId: string;
  onMessages: (repoPath: string) => void;
}) {
  // A line newer than `now` still shows (its age reads below a minute); the timer moves `now` when the oldest goes.
  const [now, setNow] = useState(() => Date.now());
  const shown = doneFor(done, sessionId, now);
  const next = shown.length === 0 ? undefined : Math.min(...shown.map((d) => d.at)) + DONE_KEEP_MS;
  useEffect(() => {
    if (next === undefined) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, next - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [next, done]);
  const first = shown[0];
  if (first === undefined) return null;
  return (
    <div className="done-dock">
      <CanopyFrame region="Done in semi-auto" more="done in semi-auto · each kept 1 min">
        {shown.map((d) => (
          <p key={d.id} className="done-line" title={d.outcome}>
            <span className="done-ok" aria-hidden="true">
              ✓
            </span>
            <span className="done-title">{d.title}</span>
            <span className="done-when">{clock(d.at)}</span>
          </p>
        ))}
        <button
          type="button"
          className="done-messages"
          onClick={() => {
            onMessages(first.repoPath);
          }}
        >
          All in Messages
        </button>
      </CanopyFrame>
    </div>
  );
}

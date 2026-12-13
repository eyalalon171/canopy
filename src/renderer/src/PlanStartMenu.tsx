/**
 * Where an item of the plan starts (sprint 5.2, P2): a right-click on a sprint or task row, or *Start* when the repo is
 * set to *ask*. It lists every place main found for the item: the worktree already on its branch (first, when there
 * is one), a new worktree on the item's branch name, which the user may type over, and the repo's own folder. Main
 * found the item, its branch and the base; this only shows them, and sends back the choice and the typed name. When
 * `origin` already has the item's new branch, it says what happens and offers a merged copy's tick (T5-82).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import type { PlanPlace, PlanPlacesResult, PlanStartRequest } from '../../shared/api';
import type { PlanItemRef } from '../../shared/start';
import { agoText } from './model';

type Places = Extract<PlanPlacesResult, { kind: 'places' }>;

interface Props {
  readonly repoName: string;
  readonly places: Places;
  readonly item: PlanItemRef;
  readonly repoPath: string;
  /** Where the menu opens: the pointer, or the *Start* button. */
  readonly at: { readonly x: number; readonly y: number };
  /** Why the last try was refused, shown at the top. */
  readonly reason?: string;
  /** The chosen place is being made ready: every choice waits, and the menu says *Starting…* (T5-5). */
  readonly busy: boolean;
  readonly now: number;
  readonly onChoose: (request: PlanStartRequest) => void;
  readonly onClose: () => void;
}

const WIDTH = 360;

export function PlanStartMenu({
  repoName,
  places,
  item,
  repoPath,
  at,
  reason,
  busy,
  now,
  onChoose,
  onClose,
}: Props) {
  const [name, setName] = useState(places.branch);
  /** T5-82: the tick that deletes a merged copy of the item's branch on `origin`, off until the user ticks it. */
  const [deleteOrigin, setDeleteOrigin] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.querySelector<HTMLElement>('button:not(:disabled), input')?.focus();
    const away = (event: PointerEvent) => {
      if (root.current !== null && !root.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
    };
  }, [onClose]);

  // T5-82: `origin` has the item's new branch: said, with a merged copy's tick, while its name is the one typed.
  const onOrigin =
    places.origin !== undefined && places.existing === undefined && name.trim() === places.branch
      ? places.origin
      : undefined;

  const choose = (place: PlanPlace) => {
    const typed = name.trim();
    onChoose({
      repoPath,
      item,
      place,
      ...(place === 'worktree' && typed !== places.branch ? { name: typed } : {}),
      ...(place === 'worktree' &&
      places.base !== undefined &&
      !(places.branchExists && typed === places.branch)
        ? { baseCommit: places.base.commit }
        : {}),
      // T5-82: the commit the menu showed is the delete's lease, so a copy pushed to since is kept.
      ...(place === 'worktree' && onOrigin !== undefined && deleteOrigin
        ? { deleteOrigin: onOrigin.commit }
        : {}),
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  const checksOut = places.branchExists && name.trim() === places.branch;
  // The item's own branch goes in the folder main named from its id (sprint 5.5); a typed name names both.
  const folder =
    name.trim() === places.branch
      ? places.folder
      : `${repoName}-${name.trim().replaceAll('/', '-')}`;
  // A deleted worktree folder still holds the branch until it's pruned: said here, before a click (sprint 5.5).
  const stale = checksOut && places.staleFolder !== undefined;
  const canMake =
    places.existing === undefined &&
    !stale &&
    name.trim() !== '' &&
    (checksOut || places.base !== undefined);
  const left = Math.max(8, Math.min(at.x, window.innerWidth - WIDTH - 8));
  // T5-82: the origin line and its tick make the menu taller.
  const top = Math.max(
    8,
    Math.min(at.y, window.innerHeight - (onOrigin === undefined ? 260 : 360)),
  );

  return (
    <div
      className="plan-start-menu"
      role="dialog"
      aria-label={`Start ${places.label}`}
      ref={root}
      style={{ left, top, width: WIDTH }}
      onKeyDown={onKeyDown}
    >
      <div className="plan-start-title">Start {places.label}</div>
      {reason !== undefined && (
        <p className="plan-start-reason" role="alert">
          {reason}
        </p>
      )}
      {busy && (
        <p className="plan-start-busy" role="status">
          <span className="plans-spinner" aria-hidden="true" />
          Starting…
        </p>
      )}
      {places.existing !== undefined && (
        <button
          type="button"
          className="plan-start-place"
          disabled={busy}
          onClick={() => {
            choose('existing');
          }}
        >
          <strong>In {places.existing.name}</strong>
          <span className="plans-dim">the folder already on {places.branch}</span>
        </button>
      )}
      <div className="plan-start-place plan-start-new">
        <label>
          <strong>In a new worktree</strong>
          <input
            type="text"
            aria-label="Branch and worktree name"
            value={name}
            spellCheck={false}
            disabled={busy || places.existing !== undefined}
            onChange={(event) => {
              setName(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && canMake && !busy) choose('worktree');
            }}
          />
        </label>
        <span className="plans-dim">
          {places.existing !== undefined
            ? `${places.branch} is already checked out.`
            : stale
              ? `${places.branch} is still checked out in ${places.staleFolder}, a folder that’s gone: git worktree prune clears it.`
              : checksOut
                ? `${folder}, checking out the existing ${places.branch}.`
                : places.base === undefined
                  ? 'The repo has no commits to start a branch from.'
                  : `${folder}, a new branch from ${places.base.label} at ${places.base.short} (committed ${agoText(now - places.base.time * 1000)}).`}
        </span>
        {onOrigin !== undefined && (
          <span className="plan-start-origin">
            {onOrigin.line}
            {onOrigin.tick !== undefined && (
              <label className="plan-start-origin-tick">
                <input
                  type="checkbox"
                  checked={deleteOrigin}
                  disabled={busy}
                  onChange={(event) => {
                    setDeleteOrigin(event.target.checked);
                  }}
                />
                {onOrigin.tick}
              </label>
            )}
          </span>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy || !canMake}
          onClick={() => {
            choose('worktree');
          }}
        >
          Create and start
        </button>
      </div>
      <button
        type="button"
        className="plan-start-place"
        disabled={busy}
        onClick={() => {
          choose('folder');
        }}
      >
        <strong>In {repoName}&apos;s own folder</strong>
        <span className="plans-dim">whatever it has checked out</span>
      </button>
    </div>
  );
}

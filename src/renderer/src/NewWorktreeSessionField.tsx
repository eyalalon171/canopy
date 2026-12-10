/**
 * A repo's *Start a session in a new worktree* in Settings (sprint 5.14, P4): a worktree added to the sidebar, by
 * its *Add* or at once, gets a session when none runs in it. On by default.
 */
import { useState } from 'react';

import type { Repo } from '../../shared/api';

interface Props {
  readonly repo: Repo;
  /** Saves the choice; resolves false when main refused it. */
  readonly onChange: (repo: Repo, on: boolean) => Promise<boolean>;
}

export function NewWorktreeSessionField({ repo, onChange }: Props) {
  /** The choice just made, shown until the repo's saved value catches up; dropped if main refuses it. */
  const [draft, setDraft] = useState<{ readonly path: string; readonly on: boolean }>();
  const on = draft?.path === repo.path ? draft.on : repo.newWorktreeSession !== false;

  return (
    <div className="settings-field">
      <label htmlFor="repo-new-worktree-session">Start a session in a new worktree</label>
      <input
        id="repo-new-worktree-session"
        type="checkbox"
        checked={on}
        onChange={(event) => {
          const next = event.target.checked;
          setDraft({ path: repo.path, on: next });
          void onChange(repo, next).then((saved) => {
            if (!saved) setDraft(undefined);
          });
        }}
      />
      <span className="settings-help">
        When a worktree is added to the sidebar and no session runs in it, Canopy starts one there.
        On a sprint&apos;s or task&apos;s branch, with a plan on, its start command is typed but not
        sent.
      </span>
    </div>
  );
}

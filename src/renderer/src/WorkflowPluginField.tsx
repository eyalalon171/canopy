/**
 * A repo's *Workflow plugin* in Settings (sprint 5.3): its sessions start with Canopy's plan-keeping skills
 * (`/canopy:task`, `/canopy:sprint-start` and the rest), loaded per session. Off by default. A change reaches only
 * sessions started or reopened after it, so the field says so once it's changed.
 */
import { useState } from 'react';

import type { Repo } from '../../shared/api';

interface Props {
  readonly repo: Repo;
  /** Saves the choice; resolves false when main refused it. */
  readonly onChange: (repo: Repo, on: boolean) => Promise<boolean>;
}

export function WorkflowPluginField({ repo, onChange }: Props) {
  /** The repo whose choice changed while this page was open. */
  const [changed, setChanged] = useState<string>();
  /** The choice just made, shown until the repo's saved value catches up; dropped if main refuses it. */
  const [draft, setDraft] = useState<{ readonly path: string; readonly on: boolean }>();
  const on = draft?.path === repo.path ? draft.on : repo.workflow === true;

  return (
    <div className="settings-field">
      <label htmlFor="repo-workflow">Workflow plugin</label>
      <input
        id="repo-workflow"
        type="checkbox"
        checked={on}
        onChange={(event) => {
          const next = event.target.checked;
          setDraft({ path: repo.path, on: next });
          void onChange(repo, next).then((saved) => {
            if (saved) setChanged(repo.path);
            else setDraft(undefined);
          });
        }}
      />
      <span className="settings-help">
        Starts this repo&apos;s sessions with Canopy&apos;s skills for keeping a plan in its format:{' '}
        <code>/canopy:task</code>, <code>/canopy:sprint-plan</code>,{' '}
        <code>/canopy:sprint-start</code> and more. Nothing is written to the repo or to your Claude
        Code settings.
      </span>
      {changed === repo.path && (
        <span className="settings-help" role="status">
          {on ? 'On' : 'Off'} for sessions started or reopened from now on. Running sessions keep
          what they started with.
        </span>
      )}
    </div>
  );
}

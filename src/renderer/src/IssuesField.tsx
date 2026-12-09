/**
 * A repo's *Issues* in Settings (sprint 5.8): its open issues are shown in *Plans*, read through the user's own `gh`
 * (GitHub) or `glab` (GitLab) with their login. Off by default; nothing is read for the repo while it's off.
 */
import { useState } from 'react';

import type { Repo } from '../../shared/api';

interface Props {
  readonly repo: Repo;
  /** Saves the choice; resolves false when main refused it. */
  readonly onChange: (repo: Repo, on: boolean) => Promise<boolean>;
}

export function IssuesField({ repo, onChange }: Props) {
  /** The choice just made, shown until the repo's saved value catches up; dropped if main refuses it. */
  const [draft, setDraft] = useState<{ readonly path: string; readonly on: boolean }>();
  const on = draft?.path === repo.path ? draft.on : repo.issues === true;

  return (
    <div className="settings-field">
      <label htmlFor="repo-issues">Issues</label>
      <input
        id="repo-issues"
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
        Shows the open issues of this repo&apos;s <code>origin</code> below its plan in{' '}
        <em>Plans</em>, read with your own <code>gh</code> (GitHub) or <code>glab</code> (GitLab)
        and their login while <em>Plans</em> shows. Needs a plan source. Nothing is read while this
        is off.
      </span>
    </div>
  );
}

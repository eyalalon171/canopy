/**
 * A repo's *Plan source* in Settings (sprint 5.1, P4): none, or Canopy's plan format at a path inside the repo. Main
 * checks the path before it saves it. While the source is off, main looks at the default path's headings only, and
 * the field offers to turn the source on when they're the format's.
 */
import { useEffect, useState } from 'react';

import type { Repo } from '../../shared/api';
import { DEFAULT_PLAN_PATH, type PlanSource } from '../../shared/plan';

interface Props {
  readonly repo: Repo;
  /** Saves the source; resolves why main refused it, or undefined. */
  readonly onChange: (repo: Repo, source: PlanSource) => Promise<string | undefined>;
}

export function PlanSourceField({ repo, onChange }: Props) {
  const saved = repo.plan.kind === 'canopy' ? repo.plan.path : DEFAULT_PLAN_PATH;
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  const [error, setError] = useState<string>();
  /** The repo whose default path has the format's headings, as main last said. */
  const [suggested, setSuggested] = useState<string>();
  const [lastRepo, setLastRepo] = useState(repo.path);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }
  if (repo.path !== lastRepo) {
    setLastRepo(repo.path);
    setError(undefined);
  }

  useEffect(() => {
    if (repo.plan.kind !== 'none') return;
    let live = true;
    void window.canopy.suggestPlan(repo.path).then((yes) => {
      if (live) setSuggested(yes ? repo.path : undefined);
    });
    return () => {
      live = false;
    };
  }, [repo.path, repo.plan.kind]);

  const save = async (source: PlanSource) => {
    setError(await onChange(repo, source));
  };
  const commitPath = () => {
    if (repo.plan.kind === 'canopy' && draft !== saved)
      void save({ kind: 'canopy', path: draft.trim() });
  };

  return (
    <>
      <div className="settings-field">
        <label htmlFor="repo-plan">Plan source</label>
        <select
          id="repo-plan"
          value={repo.plan.kind}
          onChange={(event) => {
            void save(
              event.target.value === 'canopy'
                ? { kind: 'canopy', path: draft.trim() || DEFAULT_PLAN_PATH }
                : { kind: 'none' },
            );
          }}
        >
          <option value="none">None</option>
          <option value="canopy">Canopy format</option>
        </select>
        <span className="settings-help">
          A roadmap in Canopy&apos;s plan format, shown in <em>Plans</em> with each open
          branch&apos;s changes. Nothing is read while it&apos;s off.
        </span>
      </div>
      {suggested === repo.path && repo.plan.kind === 'none' && (
        <p className="settings-offer" role="note">
          This repo&apos;s {DEFAULT_PLAN_PATH} is in Canopy&apos;s plan format.{' '}
          <button
            type="button"
            className="primary"
            onClick={() => {
              void save({ kind: 'canopy', path: DEFAULT_PLAN_PATH });
            }}
          >
            Turn it on
          </button>
        </p>
      )}
      {repo.plan.kind === 'canopy' && (
        <div className="settings-field">
          <label htmlFor="repo-plan-path">Roadmap</label>
          <input
            id="repo-plan-path"
            className={error === undefined ? '' : 'bad'}
            spellCheck={false}
            autoComplete="off"
            value={draft}
            placeholder={DEFAULT_PLAN_PATH}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onBlur={commitPath}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitPath();
              if (event.key === 'Escape' && draft !== saved) {
                event.preventDefault();
                setDraft(saved);
              }
            }}
          />
          <span className="settings-help">The roadmap&apos;s path inside the repo.</span>
        </div>
      )}
      {error !== undefined && (
        <span className="settings-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

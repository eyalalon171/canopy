/**
 * A repo's *Plan source* in Settings (sprint 5.1, P4): none, or Canopy's plan format at a path inside the repo. Main
 * checks the path before it saves it. While the source is off, main looks at the default path's headings only, and
 * the field offers to turn the source on when they're the format's.
 *
 * Sprint 5.13 (P2): it also offers each roadmap main found committed on the default branch, and, with the source on,
 * lists the repo's other plans (`MorePlansField`).
 */
import { useEffect, useState } from 'react';

import type { Repo } from '../../shared/api';
import { DEFAULT_PLAN_PATH, type KeyedPlanPath, type PlanSource } from '../../shared/plan';
import { MorePlansField, PlanSearchField } from './MorePlansField';

interface Props {
  readonly repo: Repo;
  /** Saves the source; resolves why main refused it, or undefined. */
  readonly onChange: (repo: Repo, source: PlanSource) => Promise<string | undefined>;
  // Several plans (sprint 5.13)
  readonly onMorePlans: (
    repo: Repo,
    plans: readonly KeyedPlanPath[],
  ) => Promise<string | undefined>;
  readonly onPlanSearch: (repo: Repo, folder: string | undefined) => Promise<string | undefined>;
}

export function PlanSourceField({ repo, onChange, onMorePlans, onPlanSearch }: Props) {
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

  // Sprint 5.13: the roadmaps main found on the default branch, read again when the source or the search changes.
  const [found, setFound] = useState<{
    readonly repo: string;
    readonly files: readonly string[];
  }>();
  const plansKey = `${repo.plan.kind === 'canopy' ? repo.plan.path : ''}|${(repo.morePlans ?? []).map((p) => p.path).join('|')}`;
  useEffect(() => {
    let live = true;
    void window.canopy.planFiles(repo.path).then((files) => {
      if (live) setFound({ repo: repo.path, files });
    });
    return () => {
      live = false;
    };
  }, [repo.path, repo.planSearch, plansKey]);
  const foundFiles = found?.repo === repo.path ? found.files : [];
  const offers = [
    ...(suggested === repo.path ? [DEFAULT_PLAN_PATH] : []),
    ...foundFiles.filter((f) => f !== DEFAULT_PLAN_PATH || suggested !== repo.path),
  ];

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
      {repo.plan.kind === 'none' &&
        offers.map((file) => (
          <p className="settings-offer" role="note" key={file}>
            This repo&apos;s {file} is in Canopy&apos;s plan format.{' '}
            <button
              type="button"
              className="primary"
              onClick={() => {
                void save({ kind: 'canopy', path: file });
              }}
            >
              Turn it on
            </button>
          </p>
        ))}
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
      {/* Several plans (sprint 5.13) */}
      {repo.plan.kind === 'canopy' && (
        <MorePlansField repo={repo} found={foundFiles} onChange={onMorePlans} />
      )}
      <PlanSearchField repo={repo} onSearch={onPlanSearch} />
    </>
  );
}

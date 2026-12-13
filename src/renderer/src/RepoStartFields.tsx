/**
 * A repo's own choices for starting from the plan (sprint 5.2, P3 and P8), on its page in Settings: where its sprints
 * and tasks start when they differ from *General*'s, and its setup script. Main checks the script's path, and that
 * it names an executable file inside the repo, before it saves it.
 */
import { useState } from 'react';

import type { Repo, Settings } from '../../shared/api';
import type { PlanItemRef, StartIn } from '../../shared/start';

export const START_IN_CHOICES: readonly { value: StartIn; label: string }[] = [
  { value: 'worktree', label: 'A new worktree on its branch' },
  { value: 'folder', label: "The repo's folder" },
  { value: 'ask', label: 'Ask each time' },
];

const labelOf = (value: StartIn) => START_IN_CHOICES.find((c) => c.value === value)?.label ?? '';

/** The example the field starts from. */
const SETUP_EXAMPLE = '.canopy/setup.sh';

export function RepoStartInFields({
  repo,
  settings,
  onChange,
}: {
  readonly repo: Repo;
  readonly settings: Settings;
  readonly onChange: (repo: Repo, kind: PlanItemRef['kind'], value?: StartIn) => void;
}) {
  const rows: { kind: PlanItemRef['kind']; label: string; own?: StartIn; appWide: StartIn }[] = [
    {
      kind: 'sprint',
      label: 'Sprints start in',
      ...(repo.startIn?.sprints === undefined ? {} : { own: repo.startIn.sprints }),
      appWide: settings.plans.sprintsStartIn,
    },
    {
      kind: 'task',
      label: 'Tasks start in',
      ...(repo.startIn?.tasks === undefined ? {} : { own: repo.startIn.tasks }),
      appWide: settings.plans.tasksStartIn,
    },
  ];
  return (
    <>
      {rows.map((row) => (
        <div className="settings-field" key={row.kind}>
          <label htmlFor={`repo-start-${row.kind}`}>{row.label}</label>
          <select
            id={`repo-start-${row.kind}`}
            value={row.own ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              onChange(repo, row.kind, value === '' ? undefined : (value as StartIn));
            }}
          >
            <option value="">As in General ({labelOf(row.appWide).toLowerCase()})</option>
            {START_IN_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </>
  );
}

export function SetupScriptField({
  repo,
  onChange,
}: {
  readonly repo: Repo;
  /** Saves the script, or with undefined turns it off; resolves why main refused it. */
  readonly onChange: (repo: Repo, path?: string) => Promise<string | undefined>;
}) {
  const saved = repo.setupScript ?? SETUP_EXAMPLE;
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  const [error, setError] = useState<string>();
  const [lastRepo, setLastRepo] = useState(repo.path);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }
  if (repo.path !== lastRepo) {
    setLastRepo(repo.path);
    setError(undefined);
  }
  const on = repo.setupScript !== undefined;

  const save = async (path?: string) => {
    setError(await onChange(repo, path));
  };
  const commit = () => {
    if (on && draft.trim() !== repo.setupScript) void save(draft.trim());
  };

  return (
    <>
      <div className="settings-field">
        <label htmlFor="repo-setup">Setup script</label>
        <input
          id="repo-setup"
          type="checkbox"
          checked={on}
          onChange={(event) => {
            void save(event.target.checked ? draft.trim() || SETUP_EXAMPLE : undefined);
          }}
        />
        <span className="settings-help">
          Runs in each new worktree Canopy makes, in a <em>Setup</em> tab beside Claude, with the
          repo&apos;s folder in <code>CANOPY_REPO_PATH</code>: install dependencies, link{' '}
          <code>.env</code> files. Run directly, not through a shell, so it needs{' '}
          <code>chmod +x</code> and a <code>#!</code> line. Canopy keeps the version you turn on:
          once the file changes, its next run shows you the change and waits for your choice.
        </span>
      </div>
      <div className="settings-field">
        <label htmlFor="repo-setup-path">Script</label>
        <input
          id="repo-setup-path"
          className={error === undefined ? '' : 'bad'}
          spellCheck={false}
          autoComplete="off"
          value={draft}
          placeholder={SETUP_EXAMPLE}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape' && draft !== saved) {
              event.preventDefault();
              setDraft(saved);
            }
          }}
        />
        <span className="settings-help">Its path inside the repo&apos;s folder.</span>
      </div>
      {error !== undefined && (
        <span className="settings-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

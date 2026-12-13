/**
 * A repo's own choices for starting from the plan (sprint 5.2, P3 and P8), on its page in Settings: where its sprints
 * and tasks start when they differ from *General*'s, and its setup script. Main checks the script's path, and that
 * it names an executable file inside the repo, before it saves it.
 *
 * Sprint 5.26 (P2, P3): under the script, whether it's the version the user trusted, and when it changed since, the
 * change and *Trust this version*, which runs nothing here.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { Repo, SetupState, Settings } from '../../shared/api';
import { SetupDiff } from './SetupDiff'; // sprint 5.26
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
      {on && <SetupTrustField repo={repo} />}
    </>
  );
}

/**
 * Sprint 5.26 (P2, P3): the setup script's trust, read when the page opens, when its script changes, and (T5-90) when
 * the window regains focus or a trust elsewhere answers a *Setup* tab: trusted; changed since, or never trusted (turned
 * on before Canopy kept a copy), with the change and *Trust this version*; or a file that can't be run or shown, with
 * why. A trust runs nothing here, and answers the *Setup* tabs waiting on the same text.
 */
function SetupTrustField({ repo }: { readonly repo: Repo }) {
  const script = repo.setupScript;
  /** What main read, for the repo and script it was read for: a read for another shows nothing until its own. */
  const key = `${repo.path}\0${script ?? ''}`;
  const [read, setRead] = useState<{ readonly key: string; readonly state: SetupState }>();
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [trusting, setTrusting] = useState(false);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setNote(undefined);
    setError(undefined);
  }
  const state = read?.key === key ? read.state : undefined;
  /**
   * T5-90: each read takes the next number, and so does a trust's answer; a read's answer is kept only while it is
   * the newest, so a read that started before a newer read or a trust's answer can't put back what it saw.
   */
  const latest = useRef(0);
  /** A state equal to the one shown keeps it, so a read again doesn't reload the diff. */
  const keep = useEffectEvent((state: SetupState) => {
    setRead((shown) =>
      shown?.key === key && JSON.stringify(shown.state) === JSON.stringify(state)
        ? shown
        : { key, state },
    );
  });

  // Read when the page opens and when its script changes; read again (T5-90) when the window comes back, where the
  // file may have changed on disk (an editor, a pull), and when a trust given elsewhere answered a *Setup* tab.
  useEffect(() => {
    let current = true;
    const readNow = () => {
      const number = ++latest.current;
      void window.canopy.setupState(repo.path).then((state) => {
        if (current && number === latest.current) keep(state);
      });
    };
    readNow();
    window.addEventListener('focus', readNow);
    const offAnswered = window.canopy.onSetupAnswered(readNow);
    return () => {
      current = false;
      window.removeEventListener('focus', readNow);
      offAnswered();
    };
  }, [repo.path, key]);

  if (state === undefined || state.kind === 'off') return null;

  const trust = (shown: string, text: string) => {
    setTrusting(true);
    setError(undefined);
    void window.canopy.trustSetupScript(repo.path, shown, text).then((result) => {
      setTrusting(false);
      // T5-90: the trust's answer is the newest; a read still on its way may have read before it.
      latest.current++;
      if (result.kind === 'trusted') {
        setRead({ key, state: { kind: 'trusted', script: shown } });
        setNote(
          result.answered === 0
            ? undefined
            : result.answered === 1
              ? 'One waiting Setup tab runs it now.'
              : `${String(result.answered)} waiting Setup tabs run it now.`,
        );
      } else if (result.kind === 'changed') {
        setRead({ key, state: result.state });
        setError('It changed again; here is the new change.');
      } else setError(result.reason);
    });
  };

  const status =
    state.kind === 'trusted'
      ? 'Trusted'
      : state.kind === 'unreadable'
        ? 'Can’t be checked'
        : state.change.trusted === undefined
          ? 'Not yet trusted'
          : 'Changed since you trusted it';

  return (
    <>
      <div className="settings-field">
        <span className="settings-label">Version</span>
        <span className={`setup-trust-status ${state.kind}`} data-testid="setup-trust-status">
          {status}
        </span>
        {state.kind === 'unreadable' && <span className="settings-help">{state.reason}</span>}
        {state.kind === 'changed' && (
          <span className="settings-help">
            {state.change.trusted === undefined
              ? 'It was turned on before Canopy kept the version you trusted, so all of it shows as new.'
              : 'New worktrees ask before they run it, until you trust this version.'}
          </span>
        )}
        {note !== undefined && <span className="settings-help">{note}</span>}
        {error !== undefined && (
          <span className="settings-error" role="alert">
            {error}
          </span>
        )}
      </div>
      {state.kind === 'changed' && (
        <div className="setup-trust-change" role="region" aria-label="The setup script's change">
          <div className="setup-trust-diff">
            <SetupDiff group="setup-settings" change={state.change} />
          </div>
          <button
            type="button"
            disabled={trusting}
            onClick={() => {
              trust(state.change.script, state.change.current);
            }}
            title="Run this version in new worktrees without asking. It runs nothing now."
          >
            Trust this version
          </button>
        </div>
      )}
    </>
  );
}

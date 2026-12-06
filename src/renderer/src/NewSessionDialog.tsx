/**
 * The New session dialog (sprint 1.4, P1–P3): start in a new worktree, an existing one, or the repo's own folder. A
 * new worktree's name is checked as it's typed, and it starts from the base shown here — the commit main was given,
 * not whatever the branch points to by the time the user confirms.
 */
import { useEffect, useRef, useState } from 'react';

import type { Repo, WorktreeOptions } from '../../shared/api';
import { agoText } from './model';

type Choice = 'new' | 'existing' | 'repo';

interface Props {
  readonly repo: Repo;
  readonly options: WorktreeOptions;
  /** Folders a session is running in now. */
  readonly busyFolders: ReadonlySet<string>;
  readonly now: number;
  readonly onStart: (folder: string) => void;
  readonly onCancel: () => void;
}

/** The folder a new worktree gets, as main makes it (`worktreeFolder`): `<repo>-<name>`, `/` made `-`. */
function newFolderName(repo: Repo, name: string): string {
  return `${repo.name}-${name.replaceAll('/', '-')}`;
}

export function NewSessionDialog({ repo, options, busyFolders, now, onStart, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const usable = options.worktrees.filter((w) => w.missing !== true);
  const repoBusy = busyFolders.has(repo.path);
  const [choice, setChoice] = useState<Choice>(() => {
    if (!repoBusy) return 'repo';
    if (options.base !== undefined) return 'new';
    return usable.length > 0 ? 'existing' : 'repo';
  });
  const [name, setName] = useState(options.suggestedName);
  const [nameError, setNameError] = useState<string>();
  const [existing, setExisting] = useState(
    () => (usable.find((w) => !busyFolders.has(w.path)) ?? usable[0])?.path,
  );
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const element = dialog.current;
    if (element !== null && !element.open) element.showModal();
  }, []);

  // Check the name shortly after typing stops; only the latest answer counts.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      void window.canopy.checkWorktreeName(repo.path, name).then((reason) => {
        if (current) setNameError(reason);
      });
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [repo.path, name]);

  const base = options.base;
  const canStart =
    !working &&
    (choice === 'repo' ||
      (choice === 'existing' && existing !== undefined) ||
      (choice === 'new' && base !== undefined && nameError === undefined && name.trim() !== ''));

  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!canStart) return;
    setError(undefined);
    if (choice === 'repo') {
      onStart(repo.path);
      return;
    }
    if (choice === 'existing') {
      if (existing !== undefined) onStart(existing);
      return;
    }
    if (base === undefined) return;
    setWorking(true);
    const result = await window.canopy.createWorktree({
      repoPath: repo.path,
      name,
      baseCommit: base.commit,
    });
    setWorking(false);
    if (result.kind === 'created') onStart(result.worktree.path);
    else setError(result.reason);
  };

  return (
    <dialog
      ref={dialog}
      className="new-session-dialog"
      aria-labelledby="new-session-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!working) onCancel();
      }}
    >
      <form onSubmit={(event) => void submit(event)}>
        <h2 id="new-session-title">New session in {repo.name}</h2>

        <label className="choice">
          <input
            type="radio"
            name="where"
            value="new"
            checked={choice === 'new'}
            disabled={base === undefined}
            onChange={() => {
              setChoice('new');
            }}
          />
          <span>
            <strong>New worktree</strong>
            <span className="hint">
              {base === undefined
                ? 'The repo has no commits yet, so a worktree has nothing to start from.'
                : `A folder beside the repo on a new branch, from ${base.label} at ${base.short} (committed ${agoText(now - base.time * 1000)}).`}
            </span>
          </span>
        </label>
        {choice === 'new' && base !== undefined && (
          <div className="choice-detail">
            <label>
              Branch name{' '}
              <input
                type="text"
                name="worktree-name"
                value={name}
                spellCheck={false}
                autoFocus
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </label>
            <p className={nameError === undefined ? 'hint' : 'hint problem'} role="status">
              {nameError ?? `Folder: ${newFolderName(repo, name)}`}
            </p>
          </div>
        )}

        {options.worktrees.length > 0 && (
          <>
            <label className="choice">
              <input
                type="radio"
                name="where"
                value="existing"
                checked={choice === 'existing'}
                disabled={usable.length === 0}
                onChange={() => {
                  setChoice('existing');
                }}
              />
              <span>
                <strong>Existing worktree</strong>
              </span>
            </label>
            {choice === 'existing' && (
              <ul className="choice-detail worktree-list">
                {options.worktrees.map((w) => (
                  <li key={w.path}>
                    <label title={w.path}>
                      <input
                        type="radio"
                        name="worktree"
                        value={w.path}
                        checked={existing === w.path}
                        disabled={w.missing === true}
                        onChange={() => {
                          setExisting(w.path);
                        }}
                      />
                      <span>{w.name}</span>
                      <span className="hint">
                        {w.missing === true ? 'missing' : (w.branch ?? 'detached')}
                        {busyFolders.has(w.path) && ' · a session runs here'}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <label className="choice">
          <input
            type="radio"
            name="where"
            value="repo"
            checked={choice === 'repo'}
            onChange={() => {
              setChoice('repo');
            }}
          />
          <span>
            <strong>The repo&apos;s own folder</strong>
            {repoBusy && (
              <span className="hint problem">
                A session is already running there; both would edit the same files.
              </span>
            )}
          </span>
        </label>

        {error !== undefined && <p className="problem">{error}</p>}
        <div className="buttons">
          <button type="button" disabled={working} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!canStart}>
            {working ? 'Creating…' : 'Start'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

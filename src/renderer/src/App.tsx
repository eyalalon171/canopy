import { useEffect, useEffectEvent, useMemo, useReducer, useState } from 'react';

import type {
  ChangedFile,
  MenuCommand,
  Repo,
  WorktreeChoice,
  WorktreeOptions,
} from '../../shared/api';
import { Light, LIGHT_NAMES } from './Light';
import {
  canOpenShell,
  canReopen,
  CHANGES_TAB,
  CLAUDE_TAB,
  FILES_TAB,
  goneAtClose,
  initialModel,
  isRunning,
  lightOf,
  openAtClose,
  reduce,
  runningIn,
  limitParts,
  sessionDetail,
  sessionLabel,
  shellLabel,
  stamp,
  usageParts,
  type UsageParts,
  whereText,
  type Action,
  type Model,
  type SessionEntry,
  type ShellTab,
} from './model';
import { changeCount } from './changes-view';
import { ChangesPane } from './ChangesPane';
import { changeTints, isDirty, nameOf } from './files-view';
import { EMPTY_FILES, FilesPane, type FilesState } from './FilesPane';
import { NewSessionDialog } from './NewSessionDialog';
import { ShellPane } from './ShellPane';
import { UsageBar } from './UsageBar';
import { TerminalPane } from './TerminalPane';
import { useChangeList } from './useChangeList';
import { useFolders } from './useFolders';

/** The reducer, with each light change stamped with the time (for the row's age). */
function reduceNow(model: Model, action: Action): Model {
  return stamp(model, reduce(model, action), Date.now());
}

/** What a session's usage line means (sprint 2.1, P10). */
const USAGE_TITLE =
  'How full the context is (of the point where Claude Code compacts it), and the estimated cost at list ' +
  'price: not what a subscription bills.';

/** A session's usage: a context bar with its %, then the cost (sprint 2.1, P10). */
function SessionUsageLine({ parts, className }: { parts: UsageParts; className: string }) {
  return (
    <span className={className} title={USAGE_TITLE}>
      {parts.contextPercent !== undefined && (
        <>
          <span className="usage-label">ctx</span>
          <UsageBar percent={parts.contextPercent} label="Context used" />
          <span>{Math.round(parts.contextPercent)}%</span>
        </>
      )}
      {parts.contextPercent !== undefined && parts.cost !== undefined && <span>·</span>}
      {parts.cost !== undefined && <span>{parts.cost}</span>}
    </span>
  );
}

/** How often the rows' ages are redrawn. */
const AGE_TICK_MS = 30_000;

const WORKTREE_CHOICES: readonly { value: WorktreeChoice; label: string }[] = [
  { value: 'ask', label: 'Ask' },
  { value: 'always', label: 'New worktree' },
  { value: 'never', label: 'Repo folder' },
];

function exitText(entry: SessionEntry): string | undefined {
  if (entry.exit === undefined) return undefined;
  if (entry.stopped === true) return 'stopped';
  return entry.exit.signal === undefined
    ? `exited with code ${String(entry.exit.exitCode)}`
    : `ended by signal ${String(entry.exit.signal)}`;
}

export function App() {
  const [model, dispatch] = useReducer(reduceNow, initialModel);
  const [message, setMessage] = useState<string>();
  /** Information rather than a problem, e.g. that a picked folder was a worktree. */
  const [notice, setNotice] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<{ repo: Repo; options: WorktreeOptions }>();
  const [hasVsCode, setHasVsCode] = useState(false);
  /** Hide whitespace-only changes in diffs (maintainer, 2026-12-05): the default, until Canopy quits. */
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  /** Each session's open diff in *Changes*, by its row's key. */
  const [changeRows, setChangeRows] = useState<Readonly<Record<string, ChangedFile>>>({});
  /** Each session's *Files* tab: open folders and the open file with its unsaved text (sprint 2.3). */
  const [filesStates, setFilesStates] = useState<Readonly<Record<string, FilesState>>>({});

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, AGE_TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const offState = window.canopy.onState(({ sessionId, state }) => {
      dispatch({ type: 'state', id: sessionId, state });
    });
    const offPrompt = window.canopy.onPrompt(({ sessionId, text }) => {
      dispatch({ type: 'prompt', id: sessionId, text });
    });
    const offExit = window.canopy.onExit((exit) => {
      dispatch({ type: 'exited', exit });
    });
    const offBranch = window.canopy.onBranch(({ sessionId, branch }) => {
      dispatch({ type: 'branch', id: sessionId, branch });
    });
    const offShellExit = window.canopy.onShellExit(({ shellId }) => {
      dispatch({ type: 'shellExited', id: shellId });
    });
    const offShellProgram = window.canopy.onShellProgram(({ shellId, program }) => {
      dispatch({ type: 'shellProgram', id: shellId, program });
    });
    const offUsage = window.canopy.onUsage(({ sessionId, usage }) => {
      dispatch({ type: 'usage', id: sessionId, usage });
    });
    const offLimits = window.canopy.onLimits((limits) => {
      dispatch({ type: 'limits', limits });
    });
    void window.canopy.hasVsCode().then(setHasVsCode);
    const onFocus = () => {
      dispatch({ type: 'focus', focused: true });
    };
    const onBlur = () => {
      dispatch({ type: 'focus', focused: false });
    };
    void window.canopy.listRepos().then(({ repos, warning }) => {
      dispatch({ type: 'reposLoaded', repos });
      if (warning !== undefined) setMessage(warning);
    });
    void window.canopy.listSessions().then(({ sessions, warning }) => {
      dispatch({ type: 'savedLoaded', sessions });
      if (warning !== undefined) setMessage(warning);
    });
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    dispatch({ type: 'focus', focused: document.hasFocus() });
    return () => {
      offState();
      offPrompt();
      offExit();
      offBranch();
      offShellExit();
      offShellProgram();
      offUsage();
      offLimits();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const addRepo = async () => {
    const result = await window.canopy.pickRepo();
    setNotice(undefined);
    if (result.kind === 'refused') setMessage(result.reason);
    if (result.kind !== 'picked') return;
    setMessage(undefined);
    setNotice(result.note);
    dispatch({ type: 'repoAdded', repo: result.repo });
  };

  const setWorktrees = async (repo: Repo, worktrees: WorktreeChoice) => {
    if (await window.canopy.setWorktrees(repo.path, worktrees)) {
      dispatch({ type: 'repoChanged', repo: { ...repo, worktrees } });
    }
  };

  const startIn = (repo: Repo, folder: string) => {
    setDialog(undefined);
    dispatch({ type: 'sessionRequested', repoPath: repo.path, folder });
  };

  /**
   * New session (sprint 1.4, P1, P4): straight into the repo's folder when nothing else is going on in the repo (or
   * the repo is set to *never*); straight into a new worktree when the repo's folder is taken and it's set to
   * *always*; otherwise the dialog.
   */
  const newSession = async (repo: Repo) => {
    setMessage(undefined);
    setNotice(undefined);
    if (repo.worktrees === 'never') {
      startIn(repo, repo.path);
      return;
    }
    const repoBusy = runningIn(model, repo.path).length > 0;
    const anyRunning = model.sessions.some((s) => s.repoPath === repo.path && isRunning(s));
    const options = await window.canopy.worktreeOptions(repo.path);
    if (options === undefined) {
      setMessage(`${repo.name} isn't available: its folder may be gone.`);
      return;
    }
    const others = options.worktrees.some((w) => w.missing !== true);
    if (repo.worktrees === 'always') {
      if (!repoBusy) {
        startIn(repo, repo.path);
        return;
      }
      if (options.base !== undefined) {
        const result = await window.canopy.createWorktree({
          repoPath: repo.path,
          name: options.suggestedName,
          baseCommit: options.base.commit,
        });
        if (result.kind === 'created') {
          startIn(repo, result.worktree.path);
          return;
        }
      }
    } else if (!anyRunning && !others) {
      startIn(repo, repo.path);
      return;
    }
    setDialog({ repo, options });
  };

  const removeRepo = async (path: string) => {
    if (await window.canopy.removeRepo(path)) dispatch({ type: 'repoRemoved', path });
  };

  const stop = async (entry: SessionEntry) => {
    if (entry.id === undefined) return;
    // Marked before the exit arrives, so the header never flashes the hang-up's exit code.
    dispatch({ type: 'stopping', key: entry.key, stopping: true });
    if (!(await window.canopy.stopSession(entry.id))) {
      dispatch({ type: 'stopping', key: entry.key, stopping: false });
    }
  };

  /** Asks about a session's unsaved file before it'd be lost (sprint 2.3, P6); true when it's fine to go on. */
  const settleFiles = async (entry: SessionEntry): Promise<boolean> => {
    const file = filesStates[entry.key]?.file;
    if (file === undefined || !isDirty(file) || entry.id === undefined) return true;
    const choice = await window.canopy.askUnsaved(nameOf(file.path));
    if (choice !== 'save') return choice === 'discard';
    const saved = await window.canopy.saveFile({
      sessionId: entry.id,
      path: file.path,
      text: file.buffer,
      baseHash: file.base?.hash ?? null,
    });
    return saved.kind === 'saved';
  };

  /** Removes an ended or closed row, and forgets its saved session. */
  const removeSession = async (entry: SessionEntry) => {
    if (!(await settleFiles(entry))) return;
    dispatch({ type: 'remove', key: entry.key });
    if (entry.id !== undefined) void window.canopy.forgetSession(entry.id);
  };

  const reopen = (entry: SessionEntry) => {
    setMessage(undefined);
    dispatch({ type: 'reopenRequested', key: entry.key });
  };

  const reopenAll = () => {
    setMessage(undefined);
    for (const entry of openAtClose(model)) dispatch({ type: 'reopenRequested', key: entry.key });
  };

  const dismissReopen = () => {
    dispatch({ type: 'reopenDismissed' });
    void window.canopy.dismissReopen();
  };

  const newShell = (entry: SessionEntry) => {
    setMessage(undefined);
    dispatch({ type: 'shellRequested', key: entry.key });
  };

  /** Asks main to end a shell; it asks the user first if a command runs there. The tab goes when the shell ends. */
  const closeShell = (shell: ShellTab) => {
    if (shell.id !== undefined)
      void window.canopy.closeShell(shell.id, `Shell ${String(shell.number)}`);
  };

  /** A *Session* menu command (sprint 2.1, P7), for the selected session. */
  const onMenu = useEffectEvent((command: MenuCommand) => {
    const entry = model.sessions.find((s) => s.key === model.selected);
    if (entry === undefined) return;
    switch (command.kind) {
      case 'newShell':
        if (canOpenShell(entry)) newShell(entry);
        return;
      case 'closeTab': {
        // Only a shell tab closes: ⌘W on Claude does nothing, so it never quits Canopy.
        const shell = entry.shells.find((sh) => sh.key === entry.tab);
        if (shell !== undefined) closeShell(shell);
        return;
      }
      case 'tabAt':
        dispatch({ type: 'tabAt', index: command.index });
        return;
      case 'tabStep':
        dispatch({ type: 'tabStep', delta: command.delta });
        return;
    }
  });

  useEffect(() => window.canopy.onMenu(onMenu), []);

  const openInVsCode = async (entry: SessionEntry) => {
    if (entry.id === undefined) return;
    if (!(await window.canopy.openInVsCode(entry.id))) setMessage("Couldn't open VS Code.");
  };

  const selected = model.sessions.find((s) => s.key === model.selected);
  const changes = useChangeList(
    selected?.id,
    selected?.state,
    selected?.tab === CHANGES_TAB || selected?.tab === FILES_TAB,
  );
  const tints = useMemo(() => changeTints(changes.list), [changes.list]);
  const selectedKey = selected?.key;
  const selectedFiles =
    (selectedKey === undefined ? undefined : filesStates[selectedKey]) ?? EMPTY_FILES;
  const updateFiles = (update: (files: FilesState) => FilesState) => {
    if (selectedKey === undefined) return;
    setFilesStates((all) => ({ ...all, [selectedKey]: update(all[selectedKey] ?? EMPTY_FILES) }));
  };
  const folders = useFolders(
    selected?.id,
    selectedFiles.open,
    selected?.state,
    selected?.tab === FILES_TAB,
  );
  // Main asks before a quit loses unsaved edits (sprint 2.3, P6).
  const unsavedNames = model.sessions.flatMap((entry) => {
    const file = filesStates[entry.key]?.file;
    return file !== undefined && isDirty(file) ? [nameOf(file.path)] : [];
  });
  const unsavedKey = unsavedNames.join('\0');
  useEffect(() => {
    window.canopy.setUnsaved(unsavedKey === '' ? [] : unsavedKey.split('\0'));
  }, [unsavedKey]);
  const changed = changeCount(changes.list);
  const limits = limitParts(model.limits, now);
  const selectedRepo = model.repos.find((r) => r.path === selected?.repoPath);
  const reopenable = openAtClose(model);
  const goneOnes = goneAtClose(model);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-list">
          <h1>Canopy</h1>
          <button type="button" onClick={() => void addRepo()}>
            Add repository…
          </button>
          {message !== undefined && <p className="message">{message}</p>}
          {notice !== undefined && <p className="notice">{notice}</p>}
          {reopenable.length + goneOnes.length > 0 && (
            <div className="reopen-bar" role="region" aria-label="Sessions to reopen">
              <p>
                {reopenable.length + goneOnes.length === 1
                  ? '1 session was open when Canopy closed.'
                  : `${String(reopenable.length + goneOnes.length)} sessions were open when Canopy closed.`}
                {goneOnes.length > 0 &&
                  (goneOnes.length === 1
                    ? ' 1 can’t be reopened: its folder is gone.'
                    : ` ${String(goneOnes.length)} can’t be reopened: their folders are gone.`)}
              </p>
              {reopenable.length > 0 && (
                <button type="button" onClick={reopenAll}>
                  Reopen all
                </button>
              )}
              <button type="button" onClick={dismissReopen}>
                Dismiss
              </button>
            </div>
          )}
          <ul className="repos">
            {model.repos.map((repo) => {
              const busy = model.sessions.some((s) => s.repoPath === repo.path && isRunning(s));
              return (
                <li key={repo.path} className="repo" data-repo={repo.path}>
                  <div
                    className="repo-row"
                    title={repo.missing === true ? `${repo.path} — folder not found` : repo.path}
                  >
                    <span className={repo.missing === true ? 'repo-name missing' : 'repo-name'}>
                      {repo.name}
                      {repo.missing === true && ' (missing)'}
                    </span>
                    <button
                      type="button"
                      className="repo-remove"
                      title={
                        busy
                          ? 'Stop its sessions first'
                          : `Remove ${repo.name} from the list (the folder isn't touched)`
                      }
                      disabled={busy}
                      onClick={() => void removeRepo(repo.path)}
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className="new-session"
                      title={
                        repo.missing === true ? 'The folder is gone' : `New session in ${repo.name}`
                      }
                      disabled={repo.missing === true}
                      onClick={() => void newSession(repo)}
                    >
                      New session
                    </button>
                  </div>
                  <label
                    className={repo.worktrees === 'ask' ? 'repo-setting' : 'repo-setting set'}
                    title="Where a second session on this repo runs"
                  >
                    Second session:{' '}
                    <select
                      value={repo.worktrees}
                      onChange={(event) =>
                        void setWorktrees(repo, event.target.value as WorktreeChoice)
                      }
                    >
                      {WORKTREE_CHOICES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ul className="sessions">
                    {model.sessions
                      .filter((s) => s.repoPath === repo.path)
                      .map((entry) => {
                        const light = lightOf(entry);
                        return (
                          <li
                            key={entry.key}
                            className={
                              entry.key === model.selected ? 'session selected' : 'session'
                            }
                            data-session-key={entry.key}
                            data-light={light}
                          >
                            <button
                              type="button"
                              className="session-select"
                              title={`${sessionLabel(entry)} · ${LIGHT_NAMES[light]}`}
                              onClick={() => {
                                dispatch({ type: 'select', key: entry.key });
                              }}
                            >
                              <Light light={light} />
                              <span className="session-text">
                                <span className="session-label">{sessionLabel(entry)}</span>
                                <span className="session-detail">{sessionDetail(entry, now)}</span>
                                {usageParts(entry.usage) !== undefined && (
                                  <SessionUsageLine
                                    parts={usageParts(entry.usage) ?? {}}
                                    className="session-usage"
                                  />
                                )}
                              </span>
                            </button>
                            {isRunning(entry) ? (
                              <button
                                type="button"
                                className="session-action"
                                title="End this session"
                                disabled={entry.id === undefined}
                                onClick={() => void stop(entry)}
                              >
                                Stop
                              </button>
                            ) : (
                              <>
                                {canReopen(entry) && (
                                  <button
                                    type="button"
                                    className="session-action"
                                    title="Reopen this session's conversation in its folder"
                                    onClick={() => {
                                      reopen(entry);
                                    }}
                                  >
                                    Reopen
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="session-action session-remove"
                                  aria-label="Remove"
                                  title="Remove from the list (its conversation stays with Claude Code)"
                                  onClick={() => {
                                    void removeSession(entry);
                                  }}
                                >
                                  ×
                                </button>
                              </>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </div>
        {limits.length > 0 && (
          <footer
            className="plan-usage"
            aria-label="Plan usage"
            title="Your plan's usage limits, as Claude Code last reported them"
          >
            {limits.map((part) => (
              <span key={part.label} className="plan-limit">
                <span className="plan-limit-text">
                  <span>
                    {part.label} · resets {part.resets}
                  </span>
                  <span>{part.percent}%</span>
                </span>
                <UsageBar percent={part.percent} label={`${part.label} limit used`} />
              </span>
            ))}
          </footer>
        )}
      </aside>
      <main className="pane">
        {selected === undefined ? (
          <p className="empty">
            {model.sessions.length > 0
              ? 'Select a session, or start a new one.'
              : 'Add a repository, then start a Claude session in it.'}
          </p>
        ) : (
          <header className="pane-header">
            <Light light={lightOf(selected)} />
            <span>{selectedRepo?.name}</span>
            {whereText(selected) !== '' && (
              <span className="pane-where" title={selected.folder}>
                {whereText(selected)}
              </span>
            )}
            <span className="pane-label">{sessionLabel(selected)}</span>
            {usageParts(selected.usage) !== undefined && (
              <SessionUsageLine parts={usageParts(selected.usage) ?? {}} className="pane-usage" />
            )}
            {selected.closed ? (
              <span className="closed-status">{selected.gone ? 'folder gone' : 'not running'}</span>
            ) : (
              exitText(selected) !== undefined && (
                <span className="exited">{exitText(selected)}</span>
              )
            )}
            {selected.sharesFolder && isRunning(selected) && (
              <span className="note">
                Another session is running in this folder; both edit the same files.
              </span>
            )}
            <span className="spacer" />
            <button
              type="button"
              className="open-vscode"
              title={
                !hasVsCode
                  ? "VS Code isn't installed"
                  : canOpenShell(selected)
                    ? `Open ${selected.folder} in VS Code`
                    : 'Reopen this session to open its folder'
              }
              disabled={!hasVsCode || !canOpenShell(selected)}
              onClick={() => void openInVsCode(selected)}
            >
              Open in VS Code
            </button>
          </header>
        )}
        {selected !== undefined && (
          <div className="tabs" role="tablist" aria-label="Session tabs">
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={selected.tab === CLAUDE_TAB}
              onClick={() => {
                dispatch({ type: 'tab', key: selected.key, tab: CLAUDE_TAB });
              }}
            >
              <Light light={lightOf(selected)} />
              Claude
            </button>
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={selected.tab === CHANGES_TAB}
              title="What this session changed and isn't committed yet"
              onClick={() => {
                dispatch({ type: 'tab', key: selected.key, tab: CHANGES_TAB });
              }}
            >
              Changes
              {changed !== undefined && changed > 0 && (
                <>
                  {' '}
                  <span className="tab-count">{changed.toLocaleString()}</span>
                </>
              )}
            </button>
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={selected.tab === FILES_TAB}
              title="The session's folder: browse and lightly edit its files"
              onClick={() => {
                dispatch({ type: 'tab', key: selected.key, tab: FILES_TAB });
              }}
            >
              Files
              {isDirty(selectedFiles.file) && <span className="unsaved-dot" aria-label="unsaved" />}
            </button>
            {selected.shells.map((shell) => (
              <span
                key={shell.key}
                className={selected.tab === shell.key ? 'tab-shell open' : 'tab-shell'}
              >
                <button
                  type="button"
                  role="tab"
                  className="tab"
                  aria-selected={selected.tab === shell.key}
                  onClick={() => {
                    dispatch({ type: 'tab', key: selected.key, tab: shell.key });
                  }}
                >
                  {shellLabel(shell)}
                </button>
                <button
                  type="button"
                  className="tab-close"
                  aria-label={`Close Shell ${String(shell.number)}`}
                  title="Close this shell"
                  disabled={shell.id === undefined}
                  onClick={() => {
                    closeShell(shell);
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="tab-new"
              aria-label="New shell"
              title={
                canOpenShell(selected)
                  ? `New shell in ${selected.folder}`
                  : 'Reopen this session to open a shell in its folder'
              }
              disabled={!canOpenShell(selected)}
              onClick={() => {
                newShell(selected);
              }}
            >
              +
            </button>
          </div>
        )}
        <div className="terminals">
          {selected?.closed === true && selected.tab === CLAUDE_TAB && (
            <div className="closed-note">
              <p>
                {selected.openAtClose
                  ? 'This session was open when Canopy closed.'
                  : "This session isn't running."}
              </p>
              {selected.gone && (
                <p>
                  Its folder is gone, so it can’t be reopened there. Remove it when you no longer
                  need it in the list.
                </p>
              )}
              {canReopen(selected) && (
                <button
                  type="button"
                  onClick={() => {
                    reopen(selected);
                  }}
                >
                  Reopen
                </button>
              )}
            </div>
          )}
          {selected?.tab === CHANGES_TAB && selected.id !== undefined && (
            <ChangesPane
              key={selected.key}
              sessionId={selected.id}
              list={changes.list}
              row={changeRows[selected.key]}
              onRow={(row) => {
                setChangeRows((rows) => ({ ...rows, [selected.key]: row }));
              }}
              ignoreWhitespace={ignoreWhitespace}
              onIgnoreWhitespace={setIgnoreWhitespace}
              onRefresh={changes.refresh}
            />
          )}
          {selected?.tab === FILES_TAB && selected.id !== undefined && (
            <FilesPane
              key={selected.key}
              sessionId={selected.id}
              files={selectedFiles}
              onFiles={updateFiles}
              listings={folders.listings}
              onRefresh={() => {
                folders.refresh();
                changes.refresh();
              }}
              tints={tints}
              sessionState={selected.state}
            />
          )}
          {model.sessions
            .filter((entry) => !entry.closed)
            .map((entry) => (
              <TerminalPane
                key={entry.key}
                sessionKey={entry.key}
                repoPath={entry.repoPath}
                folder={entry.folder}
                resumeId={entry.resumeId}
                active={entry.key === model.selected && entry.tab === CLAUDE_TAB}
                onStarted={(id, branch) => {
                  dispatch({ type: 'sessionStarted', key: entry.key, id, branch });
                }}
                onFailed={(reason) => {
                  setMessage(reason);
                  dispatch({
                    type: entry.resumeId === undefined ? 'sessionFailed' : 'reopenFailed',
                    key: entry.key,
                  });
                }}
              />
            ))}
          {model.sessions.flatMap((entry) =>
            entry.id === undefined
              ? []
              : entry.shells.map((shell) => (
                  <ShellPane
                    key={shell.key}
                    shellKey={shell.key}
                    sessionId={entry.id ?? ''}
                    active={entry.key === model.selected && entry.tab === shell.key}
                    onOpened={(id) => {
                      dispatch({ type: 'shellOpened', shellKey: shell.key, id });
                    }}
                    onFailed={(reason) => {
                      setMessage(reason);
                      dispatch({ type: 'shellFailed', shellKey: shell.key });
                    }}
                  />
                )),
          )}
        </div>
      </main>
      {dialog !== undefined && (
        <NewSessionDialog
          repo={dialog.repo}
          options={dialog.options}
          busyFolders={new Set(model.sessions.filter(isRunning).map((s) => s.folder))}
          now={now}
          onStart={(folder) => {
            startIn(dialog.repo, folder);
          }}
          onCancel={() => {
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}

import { useEffect, useReducer, useState } from 'react';

import { Light, LIGHT_NAMES } from './Light';
import { initialModel, lightOf, reduce, sessionLabel, type SessionEntry } from './model';
import { TerminalPane } from './TerminalPane';

function exitText(entry: SessionEntry): string | undefined {
  if (entry.exit === undefined) return undefined;
  if (entry.stopped === true) return 'stopped';
  return entry.exit.signal === undefined
    ? `exited with code ${String(entry.exit.exitCode)}`
    : `ended by signal ${String(entry.exit.signal)}`;
}

export function App() {
  const [model, dispatch] = useReducer(reduce, initialModel);
  const [message, setMessage] = useState<string>();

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
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    dispatch({ type: 'focus', focused: document.hasFocus() });
    return () => {
      offState();
      offPrompt();
      offExit();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const addRepo = async () => {
    const result = await window.canopy.pickRepo();
    if (result.kind === 'refused') setMessage(result.reason);
    if (result.kind !== 'picked') return;
    setMessage(undefined);
    dispatch({ type: 'repoAdded', repo: result.repo });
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

  const selected = model.sessions.find((s) => s.key === model.selected);
  const selectedRepo = model.repos.find((r) => r.path === selected?.repoPath);

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>Canopy</h1>
        <button type="button" onClick={() => void addRepo()}>
          Add repository…
        </button>
        {message !== undefined && <p className="message">{message}</p>}
        <ul className="repos">
          {model.repos.map((repo) => {
            const busy = model.sessions.some(
              (s) => s.repoPath === repo.path && s.exit === undefined,
            );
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
                    onClick={() => {
                      setMessage(undefined);
                      dispatch({ type: 'sessionRequested', repoPath: repo.path });
                    }}
                  >
                    New session
                  </button>
                </div>
                <ul className="sessions">
                  {model.sessions
                    .filter((s) => s.repoPath === repo.path)
                    .map((entry) => {
                      const light = lightOf(entry);
                      return (
                        <li
                          key={entry.key}
                          className={entry.key === model.selected ? 'session selected' : 'session'}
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
                            <span className="session-label">{sessionLabel(entry)}</span>
                          </button>
                          {entry.exit === undefined ? (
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
                            <button
                              type="button"
                              className="session-action"
                              title="Remove from the list"
                              onClick={() => {
                                dispatch({ type: 'remove', key: entry.key });
                              }}
                            >
                              Remove
                            </button>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </li>
            );
          })}
        </ul>
      </aside>
      <main className="pane">
        {selected === undefined ? (
          <p className="empty">Add a repository, then start a Claude session in it.</p>
        ) : (
          <header className="pane-header">
            <Light light={lightOf(selected)} />
            <span>{selectedRepo?.name}</span>
            <span className="pane-label">{sessionLabel(selected)}</span>
            {exitText(selected) !== undefined && (
              <span className="exited">{exitText(selected)}</span>
            )}
            {selected.sharesFolder && selected.exit === undefined && (
              <span className="note">
                Another session is running in this folder; both edit the same files. Worktrees come
                in a later version.
              </span>
            )}
          </header>
        )}
        <div className="terminals">
          {model.sessions.map((entry) => (
            <TerminalPane
              key={entry.key}
              sessionKey={entry.key}
              repoPath={entry.repoPath}
              active={entry.key === model.selected}
              onStarted={(id) => {
                dispatch({ type: 'sessionStarted', key: entry.key, id });
              }}
              onFailed={(reason) => {
                setMessage(reason);
                dispatch({ type: 'sessionFailed', key: entry.key });
              }}
            />
          ))}
        </div>
      </main>
    </div>
  );
}

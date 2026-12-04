import { useEffect, useState } from 'react';

import type { HookEventNotice, Repo, SessionExit } from '../../shared/api';
import { TerminalPane } from './TerminalPane';

type SessionView =
  | { readonly phase: 'starting'; readonly repo: Repo; readonly attempt: number }
  | {
      readonly phase: 'running';
      readonly repo: Repo;
      readonly attempt: number;
      readonly id: string;
    }
  | {
      readonly phase: 'exited';
      readonly repo: Repo;
      readonly attempt: number;
      readonly id: string;
      readonly exit: SessionExit;
    };

export function App() {
  const [repos, setRepos] = useState<readonly Repo[]>([]);
  const [message, setMessage] = useState<string>();
  const [session, setSession] = useState<SessionView>();
  const [lastHook, setLastHook] = useState<HookEventNotice>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const off = window.canopy.onHookEvent(setLastHook);
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      off();
      clearInterval(timer);
    };
  }, []);

  const addRepo = async () => {
    const result = await window.canopy.pickRepo();
    if (result.kind === 'refused') setMessage(result.reason);
    if (result.kind !== 'picked') return;
    setMessage(undefined);
    setRepos((current) =>
      current.some((r) => r.path === result.repo.path) ? current : [...current, result.repo],
    );
  };

  const start = (repo: Repo) => {
    setMessage(undefined);
    setLastHook(undefined);
    setSession((current) => ({ phase: 'starting', repo, attempt: (current?.attempt ?? 0) + 1 }));
  };

  const running = session !== undefined && session.phase !== 'exited';
  const hookForSession =
    session !== undefined && session.phase !== 'starting' && lastHook?.sessionId === session.id
      ? lastHook
      : undefined;

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>Canopy</h1>
        <button type="button" onClick={() => void addRepo()}>
          Add repository…
        </button>
        {message !== undefined && <p className="message">{message}</p>}
        <ul className="repos">
          {repos.map((repo) => (
            <li key={repo.path} title={repo.path}>
              <span>{repo.name}</span>
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  start(repo);
                }}
              >
                New session
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="pane">
        {session === undefined ? (
          <p className="empty">Add a repository, then start a Claude session in it.</p>
        ) : (
          <>
            <header className="pane-header">
              <span>{session.repo.name}</span>
              {session.phase === 'exited' && (
                <span className="exited">
                  exited
                  {session.exit.signal === undefined
                    ? ` with code ${String(session.exit.exitCode)}`
                    : ` (signal ${String(session.exit.signal)})`}
                  <button
                    type="button"
                    onClick={() => {
                      start(session.repo);
                    }}
                  >
                    Start again
                  </button>
                </span>
              )}
            </header>
            <TerminalPane
              key={session.attempt}
              repoPath={session.repo.path}
              onStarted={(id) => {
                setSession((s) => (s === undefined ? s : { ...s, phase: 'running', id }));
              }}
              onFailed={(reason) => {
                setMessage(reason);
                setSession(undefined);
              }}
              onExit={(exit) => {
                setSession((s) => (s?.phase === 'running' ? { ...s, phase: 'exited', exit } : s));
              }}
            />
            <footer className="debug" title="Temporary (sprint 1.1): proves hook events arrive">
              {hookForSession === undefined
                ? 'no hook events yet'
                : `last hook: ${hookForSession.eventName} · ${String(
                    Math.max(0, Math.round((now - hookForSession.receivedAt) / 1000)),
                  )} s ago`}
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

/**
 * One session's terminal. It measures itself first, then starts the session at that size, so the first screen
 * `claude` draws already fits. Keys go to the PTY untouched: Canopy never types into a session on its own (T1-1).
 */
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal } from '@xterm/xterm';
import { useEffect, useEffectEvent, useRef } from 'react';

import type { SessionExit } from '../../shared/api';

interface Props {
  readonly repoPath: string;
  readonly onStarted: (sessionId: string) => void;
  readonly onFailed: (reason: string) => void;
  readonly onExit: (exit: SessionExit) => void;
}

export function TerminalPane({ repoPath, onStarted, onFailed, onExit }: Props) {
  const host = useRef<HTMLDivElement>(null);
  // The parent's callbacks change identity on every render; the effect must still run once per mount.
  const started = useEffectEvent(onStarted);
  const failed = useEffectEvent(onFailed);
  const exited = useEffectEvent(onExit);

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: 'Menlo, Monaco, "SF Mono", monospace',
      fontSize: 13,
      macOptionIsMeta: true,
      scrollback: 10_000,
      theme: { background: '#1e1e1e' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = '11';
    term.open(element);
    fit.fit();

    let sessionId: string | undefined;
    let disposed = false;
    // Output can arrive before startSession resolves with the id; hold it until then.
    const early = new Map<string, string[]>();

    const offData = window.canopy.onData((id, data) => {
      if (id === sessionId) term.write(data);
      else if (sessionId === undefined) early.set(id, [...(early.get(id) ?? []), data]);
    });
    const offExit = window.canopy.onExit((exit) => {
      if (exit.sessionId !== sessionId) return;
      // Nothing reads the terminal any more: stop the cursor and input so it doesn't look typeable.
      term.options.cursorBlink = false;
      term.options.disableStdin = true;
      term.write('\x1b[?25l\r\n\x1b[2m[session ended]\x1b[0m\r\n');
      exited(exit);
    });
    const input = term.onData((data) => {
      if (sessionId !== undefined) window.canopy.write(sessionId, data);
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
    });
    observer.observe(element);
    const resize = term.onResize(({ cols, rows }) => {
      if (sessionId !== undefined) window.canopy.resize(sessionId, cols, rows);
    });

    void window.canopy
      .startSession({ repoPath, cols: term.cols, rows: term.rows })
      .then((result) => {
        if (disposed) return;
        if (result.kind === 'failed') {
          failed(result.reason);
          return;
        }
        sessionId = result.sessionId;
        for (const chunk of early.get(sessionId) ?? []) term.write(chunk);
        early.clear();
        started(sessionId);
        term.focus();
      });

    return () => {
      disposed = true;
      observer.disconnect();
      resize.dispose();
      input.dispose();
      offData();
      offExit();
      term.dispose();
    };
  }, [repoPath]);

  return <div className="terminal" ref={host} />;
}

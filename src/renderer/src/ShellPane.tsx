/**
 * One shell's terminal (sprint 2.1, P3). Like Claude's pane it measures itself, then opens the shell at that size, and
 * stays mounted while hidden so its output and scrollback are kept (P2). Unlike it, it has no light, and its tab goes
 * when the shell ends.
 */
import type { Terminal } from '@xterm/xterm';
import { useEffect, useEffectEvent, useRef } from 'react';

import type { OpenShellResult } from '../../shared/api';
import { openTerminal } from './terminal';

interface Props {
  /** The window's key for this shell: one open per key. */
  readonly shellKey: string;
  /** The session it opens in, whose folder it runs in. */
  readonly sessionId: string;
  readonly active: boolean;
  readonly onOpened: (shellId: string) => void;
  readonly onFailed: (reason: string) => void;
}

/** Opens are remembered per key, so a remount (React's development double-mount) reuses the shell. */
const opens = new Map<string, Promise<OpenShellResult>>();

function openOnce(key: string, sessionId: string, cols: number, rows: number) {
  let open = opens.get(key);
  if (open === undefined) {
    open = window.canopy.openShell({ sessionId, cols, rows });
    opens.set(key, open);
  }
  return open;
}

export function ShellPane({ shellKey, sessionId, active, onOpened, onFailed }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal>(undefined);
  const opened = useEffectEvent(onOpened);
  const failed = useEffectEvent(onFailed);

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    const { term, fit } = openTerminal(element);
    terminal.current = term;

    let shellId: string | undefined;
    let disposed = false;
    // Output can arrive before openShell resolves with the id; hold it until then.
    const early = new Map<string, string[]>();

    const offData = window.canopy.onShellData((id, data) => {
      if (id === shellId) term.write(data);
      else if (shellId === undefined) early.set(id, [...(early.get(id) ?? []), data]);
    });
    const input = term.onData((data) => {
      if (shellId !== undefined) window.canopy.writeShell(shellId, data);
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
    });
    observer.observe(element);
    const resize = term.onResize(({ cols, rows }) => {
      if (shellId !== undefined) window.canopy.resizeShell(shellId, cols, rows);
    });

    void openOnce(shellKey, sessionId, term.cols, term.rows).then((result) => {
      if (disposed) return;
      if (result.kind === 'failed') {
        opens.delete(shellKey);
        failed(result.reason);
        return;
      }
      shellId = result.shellId;
      for (const chunk of early.get(shellId) ?? []) term.write(chunk);
      early.clear();
      window.canopy.resizeShell(shellId, term.cols, term.rows);
      opened(shellId);
    });

    return () => {
      disposed = true;
      terminal.current = undefined;
      observer.disconnect();
      resize.dispose();
      input.dispose();
      offData();
      term.dispose();
    };
  }, [shellKey, sessionId]);

  useEffect(() => {
    if (active) terminal.current?.focus();
  }, [active]);

  return (
    <div
      className={active ? 'session-terminal' : 'session-terminal hidden'}
      ref={host}
      data-shell-key={shellKey}
    />
  );
}

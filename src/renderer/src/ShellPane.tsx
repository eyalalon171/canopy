/**
 * One shell's terminal (sprint 2.1, P3). Like Claude's pane it measures itself, then opens the shell at that size, and
 * stays mounted while hidden so its output and scrollback are kept (P2). Unlike it, it has no light, and its tab goes
 * when the shell ends.
 */
import type { Terminal } from '@xterm/xterm';
import { useEffect, useEffectEvent, useRef } from 'react';

import type { OpenShellResult } from '../../shared/api';
import { openTerminal } from './terminal';
import type { FilesTarget } from './terminal-linker';

interface Props {
  /** The window's key for this shell: one open per key. */
  readonly shellKey: string;
  /** The session it opens in, whose folder it runs in. */
  readonly sessionId: string;
  /** The session's *Setup* tab (sprint 5.2, P9): main runs the repo's setup script in it instead of a shell. */
  readonly setup?: boolean;
  /** Shown: the selected session's, under its tab or in its panel. */
  readonly active: boolean;
  /**
   * Takes the focus when shown (sprint 2.10, P3): Claude's terminal and a shell can both show, and only the one the
   * user last worked in takes it.
   */
  readonly focused: boolean;
  readonly onOpened: (shellId: string) => void;
  readonly onFailed: (reason: string) => void;
  /** A ⌘-clicked path inside the session's folder, to open in *Files* (sprint 2.9). */
  readonly onOpenInFiles: (target: FilesTarget) => void;
}

/** Opens are remembered per key, so a remount (React's development double-mount) reuses the shell. */
const opens = new Map<string, Promise<OpenShellResult>>();

function openOnce(key: string, sessionId: string, setup: boolean, cols: number, rows: number) {
  let open = opens.get(key);
  if (open === undefined) {
    open = window.canopy.openShell({ sessionId, cols, rows, ...(setup ? { setup: true } : {}) });
    opens.set(key, open);
  }
  return open;
}

export function ShellPane({
  shellKey,
  sessionId,
  setup = false,
  active,
  focused,
  onOpened,
  onFailed,
  onOpenInFiles,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal>(undefined);
  const opened = useEffectEvent(onOpened);
  const failed = useEffectEvent(onFailed);
  const openInFiles = useEffectEvent(onOpenInFiles);

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    // A shell's paths are read against its session's folder, where it started.
    const { term, fit, links } = openTerminal(element, {
      key: shellKey,
      sessionId: () => sessionId,
      openInFiles: (target) => {
        openInFiles(target);
      },
    });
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
    // A *Setup* tab stays once its script ends (sprint 5.2, P9): it says how it ended, and takes no more keys.
    const offExit = window.canopy.onShellExit((exit) => {
      if (!setup || exit.shellId !== shellId) return;
      term.options.cursorBlink = false;
      term.options.disableStdin = true;
      const how =
        exit.exitCode === 0
          ? '\x1b[32m[setup script finished]\x1b[0m'
          : `\x1b[31m[setup script ended with exit code ${String(exit.exitCode)}]\x1b[0m`;
      term.write(`\x1b[?25l\r\n${how}\r\n`);
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
    });
    observer.observe(element);
    const resize = term.onResize(({ cols, rows }) => {
      if (shellId !== undefined) window.canopy.resizeShell(shellId, cols, rows);
    });

    void openOnce(shellKey, sessionId, setup, term.cols, term.rows).then((result) => {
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
      offExit();
      links.dispose();
      term.dispose();
    };
  }, [shellKey, sessionId, setup]);

  useEffect(() => {
    if (active && focused) terminal.current?.focus();
  }, [active, focused]);

  return (
    <div
      className={active ? 'session-terminal' : 'session-terminal hidden'}
      ref={host}
      data-shell-key={shellKey}
    />
  );
}

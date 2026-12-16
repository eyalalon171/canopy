/**
 * One session's terminal. It measures itself first, then starts the session at that size, so the first screen
 * `claude` draws already fits. Keys go to the PTY as typed: Canopy never types into a session on its own (T1-1).
 * Two exceptions, both the user's own keys: keys typed before the session has started are held and sent once it has
 * drawn its first output (T2-7), and Shift+Enter sends `ESC CR`, which Claude Code reads as a new line in its prompt
 * (T2-8). Sent before that, the terminal echoes them over Claude's first screen (sprint 2.4, seen with the real
 * `claude`).
 *
 * Every session's pane stays mounted while others are shown, so its scrollback and any output that arrives while
 * hidden are there when it's selected again (sprint 1.2, P7). Hidden panes keep their size (`visibility`, not
 * `display`), so they keep fitting the window.
 */
import type { Terminal } from '@xterm/xterm';
import { useEffect, useEffectEvent, useRef } from 'react';

import type { StartSessionResult } from '../../shared/api';
import type { PlanItemRef } from '../../shared/start';
import { isShiftEnter, SHIFT_ENTER } from './keys';
import { lendable, openTerminal, refit, trackFit } from './terminal';
import type { FilesTarget } from './terminal-linker';

interface Props {
  /** The window's key for this session: one start per key. */
  readonly sessionKey: string;
  readonly repoPath: string;
  /** The repo's own folder or one of its worktrees. */
  readonly folder: string;
  /** Resume this saved session instead of starting a new one (sprint 1.5). */
  readonly resumeId: string | undefined;
  /** Started from an item of the plan (sprint 5.2): main types its prompt once the session is ready. */
  readonly item?: PlanItemRef | undefined;
  /** Started by *Add to plan* on this issue (sprint 5.8, P7): main types the add step once the session is ready. */
  readonly issue?: number | undefined;
  /** Started by *Start a plan* (sprint 5.9, P4): main types `/canopy:plan-init` once the session is ready. */
  readonly planInit?: true | undefined;
  /** Started by main (sprint 5.11, P2): its ticket, which main names and types the prompt for. */
  readonly ticket?: string | undefined;
  /** Its *Session N* (sprint 5.10, P1): main names it so until it has a label. */
  readonly number: number;
  /** Canopy's own session (sprint 7.3, P2): main picks its folder and conversation. */
  readonly canopy?: true | undefined;
  /** Shown: the selected session's, under its tab or in its panel. */
  readonly active: boolean;
  /**
   * Takes the focus when shown (sprint 2.10, P3): Claude's terminal and a shell can both show, and only the one the
   * user last worked in takes it.
   */
  readonly focused: boolean;
  /**
   * `name`: the one Canopy gave it with the agent, if any (sprint 5.11). `sendsAfterSetup`: an ask's first command
   * waits on its setup script (sprint 5.17, P6).
   */
  readonly onStarted: (
    sessionId: string,
    branch: string | undefined,
    setup: boolean,
    name: string | undefined,
    sendsAfterSetup: boolean,
  ) => void;
  readonly onFailed: (reason: string) => void;
  /** A ⌘-clicked path inside the session's folder, to open in *Files* (sprint 2.9). */
  readonly onOpenInFiles: (target: FilesTarget) => void;
}

/**
 * Starts are remembered per key, so a remount (React's development double-mount, or a future re-render path) reuses
 * the session instead of starting a second `claude`.
 */
const starts = new Map<string, Promise<StartSessionResult>>();

/** How long keys typed early wait for the session's first output before they're sent anyway. */
const TYPED_EARLY_FALLBACK_MS = 3000;

function startOnce(
  key: string,
  repoPath: string,
  folder: string,
  resumeId: string | undefined,
  item: PlanItemRef | undefined,
  issue: number | undefined,
  planInit: true | undefined,
  ticket: string | undefined,
  number: number,
  cols: number,
  rows: number,
  canopy: true | undefined,
) {
  let start = starts.get(key);
  if (start === undefined) {
    start =
      canopy === true
        ? window.canopy.startCanopySession(cols, rows) // sprint 7.3
        : resumeId === undefined
          ? window.canopy.startSession({
              repoPath,
              folder,
              cols,
              rows,
              ...(item === undefined ? {} : { item }),
              ...(issue === undefined ? {} : { issue }),
              ...(planInit === true ? { planInit } : {}),
              ...(ticket === undefined ? {} : { fromMain: ticket }),
              number,
            })
          : window.canopy.reopenSession({ sessionId: resumeId, cols, rows, number });
    starts.set(key, start);
  }
  return start;
}

export function TerminalPane({
  sessionKey,
  repoPath,
  folder,
  resumeId,
  item,
  issue,
  planInit,
  ticket,
  number,
  canopy,
  active,
  focused,
  onStarted,
  onFailed,
  onOpenInFiles,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal>(undefined);
  // The parent's callbacks change identity on every render; the effect must still run once per mount.
  const started = useEffectEvent(onStarted);
  const failed = useEffectEvent(onFailed);
  const openInFiles = useEffectEvent(onOpenInFiles);

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    let sessionId: string | undefined;
    const { term, fit, links } = openTerminal(element, {
      key: sessionKey,
      sessionId: () => sessionId,
      openInFiles: (target) => {
        openInFiles(target);
      },
    });
    terminal.current = term;
    // Sprint 7.8: its fits held while Fly shows (P10), and lent to the HUD (P8).
    const untrack = trackFit(fit);
    const unlend = lendable(sessionKey, term, fit, element);

    let disposed = false;
    // Output can arrive before startSession resolves with the id; hold it until then.
    const early = new Map<string, string[]>();
    // So can the user's keys (T2-7): held in order, sent once the session has drawn something, or after a while.
    const typedEarly: string[] = [];
    let drawn = false;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const sendTyped = () => {
      if (drawn || sessionId === undefined) return;
      drawn = true;
      if (typedEarly.length > 0) window.canopy.write(sessionId, typedEarly.splice(0).join(''));
    };

    const offData = window.canopy.onData((id, data) => {
      if (id === sessionId) {
        term.write(data);
        sendTyped();
      } else if (sessionId === undefined) early.set(id, [...(early.get(id) ?? []), data]);
    });
    const offExit = window.canopy.onExit((exit) => {
      if (exit.sessionId !== sessionId) return;
      // Nothing reads the terminal any more: stop the cursor and input so it doesn't look typeable.
      term.options.cursorBlink = false;
      term.options.disableStdin = true;
      term.write('\x1b[?25l\r\n\x1b[2m[session ended]\x1b[0m\r\n');
    });
    const input = term.onData((data) => {
      if (sessionId !== undefined && drawn) window.canopy.write(sessionId, data);
      else typedEarly.push(data);
    });
    term.attachCustomKeyEventHandler((event) => {
      if (!isShiftEnter(event)) return true;
      // keydown sends it; keypress and keyup are swallowed, so xterm doesn't also send its plain CR.
      if (event.type === 'keydown') term.input(SHIFT_ENTER);
      return false;
    });
    const observer = new ResizeObserver(() => {
      refit(fit);
    });
    observer.observe(element);
    const resize = term.onResize(({ cols, rows }) => {
      if (sessionId !== undefined) window.canopy.resize(sessionId, cols, rows);
    });

    void startOnce(
      sessionKey,
      repoPath,
      folder,
      resumeId,
      item,
      issue,
      planInit,
      ticket,
      number,
      term.cols,
      term.rows,
      canopy,
    ).then((result) => {
      if (disposed) return;
      if (result.kind === 'failed') {
        starts.delete(sessionKey);
        failed(result.reason);
        return;
      }
      sessionId = result.sessionId;
      const drawnAlready = (early.get(sessionId) ?? []).length > 0;
      for (const chunk of early.get(sessionId) ?? []) term.write(chunk);
      early.clear();
      if (drawnAlready) sendTyped();
      // An agent that draws nothing for a while still gets the keys.
      else fallback = setTimeout(sendTyped, TYPED_EARLY_FALLBACK_MS);
      // The pane may have been resized between measuring and the start.
      window.canopy.resize(sessionId, term.cols, term.rows);
      started(
        sessionId,
        result.branch,
        result.setup === true,
        result.name,
        result.sendsAfterSetup === true,
      );
    });

    return () => {
      disposed = true;
      clearTimeout(fallback);
      terminal.current = undefined;
      untrack();
      unlend();
      observer.disconnect();
      resize.dispose();
      input.dispose();
      offData();
      offExit();
      links.dispose();
      term.dispose();
    };
  }, [sessionKey, repoPath, folder, resumeId, item, issue, planInit, ticket, number, canopy]);

  useEffect(() => {
    if (active && focused) terminal.current?.focus();
  }, [active, focused]);

  return (
    <div
      className={active ? 'session-terminal' : 'session-terminal hidden'}
      ref={host}
      data-session-key={sessionKey}
    />
  );
}

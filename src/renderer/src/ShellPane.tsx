/**
 * One shell's terminal (sprint 2.1, P3). Like Claude's pane it measures itself, then opens the shell at that size, and
 * stays mounted while hidden so its output and scrollback are kept (P2). Unlike it, it has no light, and its tab goes
 * when the shell ends.
 *
 * A *Setup* tab whose script's file isn't the version the user turned on asks first (T5-63): the change, and *Run
 * once*, *Trust this version* or *Skip*, over its terminal until answered. Sprint 5.26, P1: a trust of the same text in
 * another tab or in the repo's settings answers it too, and main sends the result.
 */
import type { Terminal } from '@xterm/xterm';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { OpenShellResult, SetupAnswer, SetupChange } from '../../shared/api';
import { SetupDiff } from './SetupDiff'; // sprint 5.26
import { openTerminal, refit, trackFit } from './terminal';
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
  /** A *Setup* tab's script changed since the user trusted it: the tab asks (T5-63). */
  readonly onAsks?: () => void;
  /** The user skipped a *Setup* tab's script (T5-63). */
  readonly onSkipped?: () => void;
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
  onAsks,
  onSkipped,
  onOpenInFiles,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal>(undefined);
  const opened = useEffectEvent(onOpened);
  const failed = useEffectEvent(onFailed);
  const asks = useEffectEvent(() => onAsks?.());
  const skipped = useEffectEvent(() => onSkipped?.());
  const openInFiles = useEffectEvent(onOpenInFiles);
  /** T5-63: the change a *Setup* tab asks about, until answered; whether an answer is on its way. */
  const [ask, setAsk] = useState<SetupChange>();
  const [answering, setAnswering] = useState(false);
  /** Takes an open's or an answer's result, in the mounted terminal. */
  const take = useRef<(result: OpenShellResult) => void>(undefined);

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
    const untrack = trackFit(fit); // sprint 7.8, P10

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
      refit(fit); // sprint 7.8, P10: held while Fly shows
    });
    observer.observe(element);
    const resize = term.onResize(({ cols, rows }) => {
      if (shellId !== undefined) window.canopy.resizeShell(shellId, cols, rows);
    });

    const handle = (result: OpenShellResult) => {
      if (disposed) return;
      // A remount takes the latest: an answer's result, not the ask it answered.
      opens.set(shellKey, Promise.resolve(result));
      switch (result.kind) {
        case 'failed':
          opens.delete(shellKey);
          setAsk(undefined);
          failed(result.reason);
          return;
        case 'asks': // T5-63
          setAsk(result.change);
          asks();
          return;
        case 'skipped':
          setAsk(undefined);
          term.options.cursorBlink = false;
          term.options.disableStdin = true;
          term.write(
            '\x1b[?25l\x1b[2m[setup script skipped: it didn’t run in this worktree]\x1b[0m\r\n',
          );
          skipped();
          return;
        case 'opened':
          setAsk(undefined);
          shellId = result.shellId;
          for (const chunk of early.get(shellId) ?? []) term.write(chunk);
          early.clear();
          window.canopy.resizeShell(shellId, term.cols, term.rows);
          opened(shellId);
      }
    };
    take.current = handle;
    // Sprint 5.26, P1: answered by a trust given elsewhere, as by an answer of its own.
    const offAnswered = setup
      ? window.canopy.onSetupAnswered((answered) => {
          if (answered.sessionId === sessionId) handle(answered.result);
        })
      : undefined;
    void openOnce(shellKey, sessionId, setup, term.cols, term.rows).then(handle);

    return () => {
      disposed = true;
      take.current = undefined;
      terminal.current = undefined;
      untrack();
      observer.disconnect();
      resize.dispose();
      input.dispose();
      offData();
      offExit();
      offAnswered?.();
      links.dispose();
      term.dispose();
    };
  }, [shellKey, sessionId, setup]);

  useEffect(() => {
    if (active && focused) terminal.current?.focus();
  }, [active, focused]);

  /** Sends the user's answer to the ask; main checks the file again before anything runs (T5-63). */
  const answer = (choice: SetupAnswer) => {
    const term = terminal.current;
    setAnswering(true);
    void window.canopy
      .answerSetup({ sessionId, answer: choice, cols: term?.cols ?? 80, rows: term?.rows ?? 24 })
      .then((result) => {
        setAnswering(false);
        take.current?.(result);
      });
  };

  return (
    <>
      <div
        className={active ? 'session-terminal' : 'session-terminal hidden'}
        ref={host}
        data-shell-key={shellKey}
      />
      {ask !== undefined && (
        <SetupAsk
          change={ask}
          shellKey={shellKey}
          active={active}
          answering={answering}
          onAnswer={answer}
        />
      )}
    </>
  );
}

/**
 * A *Setup* tab's ask (T5-63): its script's file isn't the version the user turned on or last trusted, so it shows the
 * change and runs nothing until the user picks. *Trust this version* needs a change it could show.
 */
function SetupAsk({
  change,
  shellKey,
  active,
  answering,
  onAnswer,
}: {
  readonly change: SetupChange;
  readonly shellKey: string;
  readonly active: boolean;
  readonly answering: boolean;
  readonly onAnswer: (answer: SetupAnswer) => void;
}) {
  const { script, trusted, current, unshowable } = change;
  return (
    <div
      className={active ? 'session-terminal setup-ask' : 'session-terminal setup-ask hidden'}
      role="region"
      aria-label="The setup script changed"
      data-shell-key={shellKey}
    >
      <div className="setup-ask-head">
        <h3>
          {trusted === undefined
            ? 'Canopy kept no copy of the setup script you turned on'
            : 'The setup script changed'}
        </h3>
        <p>
          <code>{script}</code>{' '}
          {trusted === undefined
            ? 'was turned on before Canopy kept the version you trusted, so all of it shows as new.'
            : 'isn’t the version you turned on for this repo.'}{' '}
          It runs in this worktree only once you choose.
          {unshowable !== undefined && <> Its change can’t be shown: {unshowable}.</>}
        </p>
        <div className="setup-ask-buttons">
          <button
            type="button"
            disabled={answering}
            onClick={() => {
              onAnswer('once');
            }}
            title="Run this version here, and ask again next time"
          >
            Run once
          </button>
          {current !== undefined && (
            <button
              type="button"
              disabled={answering}
              onClick={() => {
                onAnswer('trust');
              }}
              title="Run it, and run this version in new worktrees without asking"
            >
              Trust this version
            </button>
          )}
          <button
            type="button"
            disabled={answering}
            onClick={() => {
              onAnswer('skip');
            }}
            title="Run nothing in this worktree"
          >
            Skip
          </button>
        </div>
      </div>
      {current !== undefined && (
        <SetupDiff group={`setup-${shellKey}`} change={{ ...change, current }} />
      )}
    </div>
  );
}

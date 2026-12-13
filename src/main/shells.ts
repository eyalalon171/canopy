/**
 * Extra shells in a session's folder (sprint 2.1, brief decision 6): the user's login shell in a PTY, with no hooks
 * and no light. Agent-neutral, like `PtySession`: a shell belongs to a session only in that it runs in the session's
 * folder and ends with it (maintainer, 2026-12-05).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { promisify } from 'node:util';

import type { OpenShellResult, ShellExit } from '../shared/api';
import { PtySession } from './pty-session';

const run = promisify(execFile);

/** Where a shell's output, end and foreground program go: the window, in the app. */
export interface ShellSink {
  data(shellId: string, data: string): void;
  exit(exit: ShellExit): void;
  /** The program running in the shell changed: its name, or undefined when the shell is at its prompt. */
  program(shellId: string, program: string | undefined): void;
}

export interface OpenShellOptions {
  /** The session it belongs to: it ends with that session. */
  readonly sessionId: string;
  readonly cwd: string;
  readonly cols: number;
  readonly rows: number;
  /**
   * A program to run instead of the login shell (sprint 5.2, P9: a repo's setup script), run directly, never through
   * a shell, with `env` added to the shell's environment. While it runs it counts as a command running in the tab.
   */
  readonly program?: {
    readonly file: string;
    readonly name: string;
    readonly env: Readonly<Record<string, string>>;
  };
}

/** A command running in a shell. */
export interface BusyShell {
  readonly shellId: string;
  readonly program: string;
}

interface Shell {
  readonly sessionId: string;
  readonly pty: PtySession;
  /** The program last reported to the sink. */
  program: string | undefined;
  /** The program it runs instead of a shell, by name (sprint 5.2). */
  readonly runs?: string;
}

/** Variables of VS Code's own terminal, inherited when Canopy is started from one. */
function fromVsCodeTerminal(key: string): boolean {
  return key === 'TERM_PROGRAM' || key === 'TERM_PROGRAM_VERSION' || key.startsWith('VSCODE_');
}

/**
 * What an enclosing Canopy session hands down when Canopy is started inside one (T4-22): the session API's socket and
 * secret, and the user's status line, by the names the Claude adapter gives them. `claudeEnv` drops the same keys, so
 * a shell never calls the outer Canopy under the outer session's name.
 */
const ENCLOSING_CANOPY_SESSION = new Set([
  'CANOPY_API_SOCKET',
  'CANOPY_API_SECRET',
  'CANOPY_USER_STATUSLINE',
]);

/**
 * A shell's environment: Canopy's own, minus what would tie the shell to another program: an enclosing Claude Code
 * session (Canopy started from one), an enclosing Canopy session's API (T4-22) or a VS Code terminal (Canopy started
 * from one), as `claude` gets since sprint 1.5. A `claude` run in the shell is then a plain session, not linked to an
 * editor.
 */
export function shellEnv(
  base: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue;
    if (key === 'CLAUDECODE' || key.startsWith('CLAUDE_CODE_') || fromVsCodeTerminal(key)) continue;
    if (ENCLOSING_CANOPY_SESSION.has(key)) continue;
    env[key] = value;
  }
  env['TERM'] = 'xterm-256color';
  env['COLORTERM'] = 'truecolor';
  return env;
}

/** The user's login shell: `$SHELL -l`, or `/bin/sh` when `SHELL` isn't an absolute path. */
export function shellCommand(env: Readonly<Record<string, string | undefined>>): {
  file: string;
  args: string[];
} {
  const shell = env['SHELL'];
  return { file: shell?.startsWith('/') === true ? shell : '/bin/sh', args: ['-l'] };
}

/**
 * Each shell's terminal foreground process group (`tpgid`), by the shell's pid, from `ps`. A shell is at its prompt
 * when that group is its own; a command in the foreground has its own group (trial 2026-12-05: `/bin/sh` and `zsh`;
 * a job started with `&` stays in the background and doesn't count). Undefined when `ps` couldn't be read.
 */
export async function foregroundGroups(
  pids: readonly number[],
): Promise<Map<number, number> | undefined> {
  if (pids.length === 0) return new Map();
  let stdout: string;
  try {
    ({ stdout } = await run('ps', ['-o', 'pid=,tpgid=', '-p', pids.join(',')], { timeout: 2000 }));
  } catch (error) {
    // ps exits 1 when one of the pids is gone, but still lists the others.
    const out = (error as { stdout?: unknown }).stdout;
    if (typeof out !== 'string' || out.trim() === '') return undefined;
    stdout = out;
  }
  const groups = new Map<number, number>();
  for (const line of stdout.split('\n')) {
    const [pid, tpgid] = line.trim().split(/\s+/).map(Number);
    if (
      pid !== undefined &&
      tpgid !== undefined &&
      Number.isInteger(pid) &&
      Number.isInteger(tpgid)
    ) {
      groups.set(pid, tpgid);
    }
  }
  return groups;
}

export class Shells {
  readonly #shells = new Map<string, Shell>();
  #timer: NodeJS.Timeout | undefined;
  #polling = false;

  constructor(
    private readonly sink: ShellSink,
    private readonly baseEnv: Readonly<Record<string, string | undefined>> = process.env,
    /** How often the shells' foreground programs are read while any shell is open. */
    private readonly pollMs = 1000,
  ) {}

  open(options: OpenShellOptions): OpenShellResult {
    // node-pty doesn't refuse a folder that's gone: the shell starts and exits 1 at once.
    if (statSync(options.cwd, { throwIfNoEntry: false })?.isDirectory() !== true) {
      return { kind: 'failed', reason: `The folder ${options.cwd} is gone.` };
    }
    const env = { ...shellEnv(this.baseEnv), ...options.program?.env };
    const { file, args } =
      options.program === undefined
        ? shellCommand(env)
        : { file: options.program.file, args: [] as string[] };
    const shellId = randomUUID();
    let pty: PtySession;
    try {
      pty = new PtySession(
        { file, args, cwd: options.cwd, env, cols: options.cols, rows: options.rows },
        (data) => {
          this.sink.data(shellId, data);
        },
      );
    } catch (error) {
      return {
        kind: 'failed',
        reason: `Couldn't start ${file}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    this.#shells.set(shellId, {
      sessionId: options.sessionId,
      pty,
      program: undefined,
      ...(options.program === undefined ? {} : { runs: options.program.name }),
    });
    void pty.exited.then(({ exitCode, signal }) => {
      this.#shells.delete(shellId);
      if (this.#shells.size === 0) this.#stopPolling();
      this.sink.exit({ shellId, sessionId: options.sessionId, exitCode, signal });
    });
    this.#startPolling();
    return { kind: 'opened', shellId };
  }

  write(shellId: string, data: string): void {
    this.#shells.get(shellId)?.pty.write(data);
  }

  resize(shellId: string, cols: number, rows: number): void {
    this.#shells.get(shellId)?.pty.resize(cols, rows);
  }

  has(shellId: string): boolean {
    return this.#shells.has(shellId);
  }

  /** The session's open shells. */
  ofSession(sessionId: string): string[] {
    return [...this.#shells].filter(([, s]) => s.sessionId === sessionId).map(([id]) => id);
  }

  /**
   * The commands running in the given shells (all of them by default). When `ps` can't be read, every shell counts
   * as busy, so closing one asks rather than ending a command unasked.
   */
  async busy(shellIds: readonly string[] = [...this.#shells.keys()]): Promise<BusyShell[]> {
    const shells = shellIds.flatMap((id) => {
      const shell = this.#shells.get(id);
      return shell === undefined ? [] : [{ id, shell }];
    });
    const groups = await foregroundGroups(shells.map(({ shell }) => shell.pty.pid));
    const result: BusyShell[] = [];
    for (const { id, shell } of shells) {
      if (!shell.pty.isRunning) continue;
      if (shell.runs !== undefined) {
        result.push({ shellId: id, program: shell.runs });
        continue;
      }
      const group = groups?.get(shell.pty.pid);
      if (groups !== undefined && (group === undefined || group <= 0 || group === shell.pty.pid))
        continue;
      result.push({ shellId: id, program: shell.pty.foreground || 'a command' });
    }
    return result;
  }

  /** The command running in one shell, or undefined at its prompt. */
  async running(shellId: string): Promise<string | undefined> {
    return (await this.busy([shellId]))[0]?.program;
  }

  /** Ends one shell, as closing its terminal would. */
  async close(shellId: string): Promise<void> {
    await this.#shells.get(shellId)?.pty.kill();
  }

  /** Ends a session's shells (sprint 2.1, P5). */
  async endSession(sessionId: string): Promise<void> {
    await Promise.all(this.ofSession(sessionId).map((id) => this.close(id)));
  }

  async endAll(): Promise<void> {
    await Promise.all([...this.#shells.values()].map((s) => s.pty.kill()));
  }

  #startPolling(): void {
    if (this.#timer !== undefined) return;
    this.#timer = setInterval(() => {
      void this.#poll();
    }, this.pollMs);
    this.#timer.unref();
  }

  #stopPolling(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  /** Reports each shell whose foreground program changed since the last read. */
  async #poll(): Promise<void> {
    if (this.#polling) return;
    this.#polling = true;
    try {
      const busy = new Map((await this.busy()).map((b) => [b.shellId, b.program]));
      for (const [id, shell] of this.#shells) {
        const program = busy.get(id);
        if (program === shell.program) continue;
        shell.program = program;
        this.sink.program(id, program);
      }
    } finally {
      this.#polling = false;
    }
  }
}

/** One process in a pseudo-terminal Canopy owns (brief decision 2). Agent-neutral: it runs whatever it's given. */
import { basename } from 'node:path';

import { spawn, type IPty } from 'node-pty';

export interface PtySessionOptions {
  readonly file: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly cols: number;
  readonly rows: number;
}

export interface PtyExit {
  readonly exitCode: number;
  readonly signal: number | undefined;
}

export class PtySession {
  readonly #pty: IPty;
  #exited = false;
  readonly exited: Promise<PtyExit>;

  constructor(options: PtySessionOptions, onData: (data: string) => void) {
    this.#pty = spawn(options.file, [...options.args], {
      name: 'xterm-256color',
      cwd: options.cwd,
      env: options.env,
      cols: clampSize(options.cols, 80),
      rows: clampSize(options.rows, 24),
    });
    this.#pty.onData(onData);
    this.exited = new Promise((resolve) => {
      this.#pty.onExit(({ exitCode, signal }) => {
        this.#exited = true;
        resolve({ exitCode, signal: signal === 0 ? undefined : signal });
      });
    });
  }

  get pid(): number {
    return this.#pty.pid;
  }

  get isRunning(): boolean {
    return !this.#exited;
  }

  /**
   * The name of the terminal's foreground program, as node-pty reads it (`sleep`, `vim`; the shell itself at its
   * prompt). Only a name: a login `/bin/sh` on macOS calls itself `bash`, so it can't tell whether a shell is busy
   * (sprint 2.1 Log). Empty once the process has exited.
   */
  get foreground(): string {
    if (this.#exited) return '';
    try {
      return basename(this.#pty.process);
    } catch {
      return '';
    }
  }

  write(data: string): void {
    if (!this.#exited) this.#pty.write(data);
  }

  resize(cols: number, rows: number): void {
    if (!this.#exited) this.#pty.resize(clampSize(cols, 80), clampSize(rows, 24));
  }

  /** Ends the process: SIGHUP, as a closing terminal would, then SIGKILL if it's still there after `graceMs`. */
  async kill(graceMs = 2000): Promise<void> {
    if (this.#exited) return;
    this.#pty.kill('SIGHUP');
    const timer = setTimeout(() => {
      if (!this.#exited) this.#pty.kill('SIGKILL');
    }, graceMs);
    await this.exited;
    clearTimeout(timer);
  }
}

function clampSize(value: number, fallback: number): number {
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : fallback;
}

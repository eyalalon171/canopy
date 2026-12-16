/**
 * One `claude` session in a pseudo-terminal the harness owns, rendered by a headless xterm so the harness can read
 * the screen the way a user would see it. Screen changes are timestamped on the harness clock: they are E1's ground
 * truth.
 */
import { accessSync, chmodSync, constants, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import xtermHeadless from '@xterm/headless';
import { spawn, type IPty } from 'node-pty';

import { now } from './clock.ts';

const { Terminal } = xtermHeadless;

/**
 * node-pty's macOS prebuilds ship `spawn-helper` without the execute bit when unpacked by some package managers,
 * and every spawn then fails with "posix_spawnp failed". Restore the bit once, before the first spawn.
 */
function ensureSpawnHelperExecutable(): void {
  const lib = dirname(fileURLToPath(import.meta.resolve('node-pty')));
  const candidates = [
    join(lib, '..', 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper'),
    join(lib, '..', 'build', 'Release', 'spawn-helper'),
  ];
  for (const helper of candidates) {
    if (!existsSync(helper)) continue;
    try {
      accessSync(helper, constants.X_OK);
    } catch {
      chmodSync(helper, 0o755);
    }
  }
}

let spawnHelperChecked = false;

export interface SessionOptions {
  readonly label: string;
  readonly cwd: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cols?: number;
  readonly rows?: number;
}

interface ScreenWaiter {
  readonly pred: (screen: string) => boolean;
  readonly resolve: (at: number) => void;
}

export class PtySession {
  readonly label: string;
  exitedAt: number | undefined;
  exitCode: number | undefined;
  private readonly pty: IPty;
  private readonly term: InstanceType<typeof Terminal>;
  private waiters: ScreenWaiter[] = [];
  private readonly exitWaiters: ((at: number) => void)[] = [];
  private readonly outputListeners: ((data: string, at: number) => void)[] = [];

  constructor(options: SessionOptions) {
    this.label = options.label;
    const cols = options.cols ?? 120;
    const rows = options.rows ?? 40;
    this.term = new Terminal({ cols, rows, allowProposedApi: true, scrollback: 2000 });
    if (!spawnHelperChecked) {
      ensureSpawnHelperExecutable();
      spawnHelperChecked = true;
    }
    this.pty = spawn('claude', [...options.args], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: options.cwd,
      env: options.env,
    });
    this.pty.onData((data) => {
      const at = now();
      for (const listener of this.outputListeners) listener(data, at);
      this.term.write(data, () => {
        this.checkWaiters(at);
      });
    });
    this.pty.onExit(({ exitCode }) => {
      const at = now();
      this.exitedAt = at;
      this.exitCode = exitCode;
      for (const resolve of this.exitWaiters) resolve(at);
    });
  }

  get pid(): number {
    return this.pty.pid;
  }

  /** Calls `listener` with each write the session makes, as Canopy's terminal gets it (T1-18), from now on. */
  onOutput(listener: (data: string, at: number) => void): void {
    this.outputListeners.push(listener);
  }

  /** The visible screen as plain text, one line per row. */
  screen(): string {
    const buffer = this.term.buffer.active;
    const lines: string[] = [];
    for (let row = 0; row < this.term.rows; row++) {
      lines.push(buffer.getLine(buffer.viewportY + row)?.translateToString(true) ?? '');
    }
    return lines.join('\n');
  }

  /** Sprint 7.8: resizes the terminal, then the PTY, as Canopy's fit does when Fly lends a session's terminal. */
  resize(cols: number, rows: number): void {
    this.term.resize(cols, rows);
    this.pty.resize(cols, rows);
  }

  /** Sprint 7.8: every line the terminal holds, its scrollback included, as plain text. */
  text(): string {
    const buffer = this.term.buffer.active;
    const lines: string[] = [];
    for (let row = 0; row < buffer.length; row++) {
      lines.push(buffer.getLine(row)?.translateToString(true) ?? '');
    }
    return lines.join('\n');
  }

  /** Types text, then presses Enter after a short pause (so the TUI doesn't treat Enter as part of a paste). */
  async type(text: string, enter = true): Promise<void> {
    this.pty.write(text);
    if (enter) {
      await delay(150);
      this.pty.write('\r');
    }
  }

  /** Sends raw keys, e.g. '\r' for Enter or '\x1b' for Esc. */
  press(keys: string): void {
    this.pty.write(keys);
  }

  /**
   * Resolves with the time of the screen update that first made `pred` true — immediately if it already holds —
   * or rejects after `timeoutMs`.
   */
  waitForScreen(pred: (screen: string) => boolean, timeoutMs: number): Promise<number> {
    if (pred(this.screen())) return Promise.resolve(now());
    return new Promise((resolve, reject) => {
      const waiter: ScreenWaiter = {
        pred,
        resolve: (at) => {
          clearTimeout(timer);
          resolve(at);
        },
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(
          new Error(
            `${this.label}: screen condition not met within ${String(timeoutMs)} ms\n${this.screen()}`,
          ),
        );
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  waitForExit(timeoutMs: number): Promise<number> {
    if (this.exitedAt !== undefined) return Promise.resolve(this.exitedAt);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${this.label}: did not exit within ${String(timeoutMs)} ms`));
      }, timeoutMs);
      this.exitWaiters.push((at) => {
        clearTimeout(timer);
        resolve(at);
      });
    });
  }

  kill(signal = 'SIGTERM'): void {
    this.pty.kill(signal);
  }

  private checkWaiters(at: number): void {
    if (this.waiters.length === 0) return;
    const screen = this.screen();
    const met = this.waiters.filter((w) => w.pred(screen));
    if (met.length === 0) return;
    this.waiters = this.waiters.filter((w) => !met.includes(w));
    for (const waiter of met) waiter.resolve(at);
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

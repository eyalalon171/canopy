import type { EventEmitter } from 'node:events';

import type { IPty } from 'node-pty';
import { describe, expect, it, vi } from 'vitest';

import { PtySession } from './pty-session';

// The terminals spawned, so a test can wait for node-pty's own `close` (T1-16). Everything else passes through.
const spawned: IPty[] = [];
vi.mock('node-pty', async (importOriginal) => {
  const pty = await importOriginal<typeof import('node-pty')>();
  return {
    ...pty,
    spawn: (...args: Parameters<typeof pty.spawn>) => {
      const terminal = pty.spawn(...args);
      spawned.push(terminal);
      return terminal;
    },
  };
});

function shell(script: string, onData: (data: string) => void, cols = 80, rows = 24): PtySession {
  return new PtySession(
    { file: '/bin/sh', args: ['-c', script], cwd: '/', env: { PATH: '/usr/bin:/bin' }, cols, rows },
    onData,
  );
}

describe('PtySession', () => {
  it('runs a command in a terminal and reports its exit code', async () => {
    let out = '';
    const pty = shell('test -t 0 && echo tty; exit 3', (d) => (out += d));
    expect(await pty.exited).toEqual({ exitCode: 3, signal: undefined });
    expect(out).toContain('tty');
    expect(pty.isRunning).toBe(false);
  });

  it('passes what is written to the process', async () => {
    let out = '';
    const pty = shell('read line; echo "got:$line"', (d) => (out += d));
    pty.write('hello\r');
    await pty.exited;
    expect(out).toContain('got:hello');
  });

  it('starts at the given size and follows a resize', async () => {
    let out = '';
    const pty = shell('stty size; read _; stty size', (d) => (out += d), 100, 30);
    await expect.poll(() => out).toContain('30 100');
    pty.resize(120, 40);
    pty.write('\r');
    await pty.exited;
    expect(out).toContain('40 120');
  });

  it('falls back to a sane size for nonsense dimensions', async () => {
    let out = '';
    const pty = shell('stty size', (d) => (out += d), 0, Number.NaN);
    await pty.exited;
    expect(out).toContain('24 80');
  });

  it('kill ends the process, escalating when SIGHUP is ignored', async () => {
    const pty = shell("trap '' HUP; echo ready; sleep 30", () => undefined);
    await new Promise((r) => setTimeout(r, 300));
    const started = Date.now();
    await pty.kill(300);
    expect(pty.isRunning).toBe(false);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('ignores writes and resizes after exit', async () => {
    const pty = shell('exit 0', () => undefined);
    await pty.exited;
    expect(() => {
      pty.write('x');
      pty.resize(10, 10);
    }).not.toThrow();
  });

  // T1-16: node-pty closes the terminal's descriptor when its read side ends, which can come before its own exit
  // callback; `onExit` waits for that. A resize in between threw `ioctl(2) failed, EBADF`, uncaught in main. A child
  // that ends after a short sleep lands there 40 times in 40 (trial, 2026-12-11), but not every time: in a busy
  // `pnpm ci:local` the exit came first (T1-17). So a child that misses the race is let go and a new one started, up
  // to a few tries, and a run where none lands fails, saying so.
  it('ignores writes and resizes once the terminal has closed, before the exit', async () => {
    const tries = 5;
    let pty: PtySession | undefined;
    for (let i = 0; i < tries && !pty; i++) {
      const candidate = shell('sleep 0.2', () => undefined);
      const terminal = spawned.at(-1) as IPty & EventEmitter;
      await new Promise((resolve) => terminal.once('close', resolve));
      if (candidate.isRunning) {
        pty = candidate; // the race happened: closed, not yet exited
      } else {
        await candidate.exited;
      }
    }
    if (!pty) {
      expect.fail(`the terminal's close never came before the exit, in ${String(tries)} tries`);
    }
    expect(() => {
      pty.resize(100, 30);
      pty.write('x');
    }).not.toThrow();
    expect(pty.foreground).toBe('');
    await pty.exited;
  });
});

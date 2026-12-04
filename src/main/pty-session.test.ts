import { describe, expect, it } from 'vitest';

import { PtySession } from './pty-session';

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
});

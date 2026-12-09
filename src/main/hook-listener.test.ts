import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';

import {
  FORWARD_COMMAND,
  INBOX_ENV,
  SESSION_ENV,
  SESSION_START_COMMAND,
  SOCKET_ENV,
} from './agents/claude/hooks';
import { listenForHooks, parsePayload, type HookListener, type HookPayload } from './hook-listener';

const run = promisify(execFile);

describe('parsePayload', () => {
  it('accepts any JSON object', () => {
    expect(parsePayload('{"session_id":"s","hook_event_name":"Stop","x":1}')).toEqual({
      session_id: 's',
      hook_event_name: 'Stop',
      x: 1,
    });
  });

  it.each(['', 'not json', '[]', 'null', '"Stop"', '42'])('drops %j', (text) => {
    expect(parsePayload(text)).toBeUndefined();
  });
});

describe('listenForHooks', () => {
  let dir = '';
  let listener: HookListener | undefined;

  afterEach(async () => {
    await listener?.close();
    listener = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  async function start(received: HookPayload[]): Promise<string> {
    // Short base path: Unix socket paths are limited to ~104 bytes.
    dir = mkdtempSync(join(tmpdir(), 'cnp-'));
    listener = await listenForHooks(join(dir, 'run', 'h.sock'), (p) => received.push(p));
    return listener.socketPath;
  }

  function send(socketPath: string, text: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = connect(socketPath, () => {
        socket.end(text);
      });
      socket.on('close', () => {
        resolve();
      });
      socket.on('error', reject);
    });
  }

  it("delivers a payload sent through the real forwarder command, wrapped with Canopy's id, multi-line JSON included", async () => {
    const received: HookPayload[] = [];
    const socketPath = await start(received);
    const payload = JSON.stringify({ session_id: 's1', hook_event_name: 'PreToolUse' }, null, 2);
    await run('/bin/sh', ['-c', `printf '%s\n' '${payload}' | ${FORWARD_COMMAND}`], {
      env: { ...process.env, [SOCKET_ENV]: socketPath, [SESSION_ENV]: 'k1' },
    });
    await expect
      .poll(() => received)
      .toEqual([
        { canopy_session: 'k1', hook: { session_id: 's1', hook_event_name: 'PreToolUse' } },
      ]);
  });

  it.each([
    ['a path of plain characters', '/tmp/cc-socks/4242.sock', '/tmp/cc-socks/4242.sock'],
    ['a path with a quote, left out', '/tmp/a"b.sock', ''],
    ['a relative path, left out', 'cc-socks/1.sock', ''],
    ['no inbox', undefined, ''],
  ])(
    "delivers SessionStart through the real forwarder with the session's inbox: %s (sprint 5.4, P6)",
    async (_name, inbox, reported) => {
      const received: HookPayload[] = [];
      const socketPath = await start(received);
      const payload = JSON.stringify({ session_id: 's1', hook_event_name: 'SessionStart' });
      // Claude Code gives the whole command the payload on stdin: `{ …; }` does the same here.
      await run('/bin/sh', ['-c', `printf '%s\n' '${payload}' | { ${SESSION_START_COMMAND}; }`], {
        env: {
          // Not the inbox of the Claude Code session running the tests, if any.
          ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== INBOX_ENV)),
          [SOCKET_ENV]: socketPath,
          [SESSION_ENV]: 'k1',
          ...(inbox === undefined ? {} : { [INBOX_ENV]: inbox }),
        },
      });
      await expect
        .poll(() => received)
        .toEqual([
          {
            canopy_session: 'k1',
            canopy_inbox: reported,
            hook: { session_id: 's1', hook_event_name: 'SessionStart' },
          },
        ]);
    },
  );

  it('closes the connection itself once the JSON is complete, for an nc that waits (OpenBSD nc on Linux)', async () => {
    const received: HookPayload[] = [];
    const socketPath = await start(received);
    const closedByServer = await new Promise<boolean>((resolve) => {
      const socket = connect(socketPath, () => {
        // Write without ending our side, as OpenBSD nc does after its input ends.
        socket.write('{"session_id":"s3",');
        socket.write('"hook_event_name":"Stop"}');
      });
      socket.on('end', () => {
        socket.end();
        resolve(true);
      });
      setTimeout(() => {
        socket.destroy();
        resolve(false);
      }, 2000);
    });
    expect(closedByServer).toBe(true);
    expect(received.map((p) => p['session_id'])).toEqual(['s3']);
  });

  it('drops malformed payloads and keeps listening', async () => {
    const received: HookPayload[] = [];
    const socketPath = await start(received);
    await send(socketPath, 'garbage');
    await send(socketPath, '{"session_id":"s2","hook_event_name":"Stop"}');
    await expect.poll(() => received.map((p) => p['session_id'])).toEqual(['s2']);
  });

  it('keeps its folder and socket private to the user', async () => {
    const socketPath = await start([]);
    expect(statSync(join(dir, 'run')).mode & 0o777).toBe(0o700);
    expect(statSync(socketPath).mode & 0o777).toBe(0o600);
  });

  it('refuses a socket path too long for macOS', async () => {
    await expect(listenForHooks(`/tmp/${'x'.repeat(120)}.sock`, () => undefined)).rejects.toThrow(
      /too long/,
    );
  });
});

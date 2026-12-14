import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  API_BRIDGE_COMMAND,
  API_SECRET_ENV,
  API_SOCKET_ENV,
  SESSION_ENV,
} from '../agents/claude/hooks';
import { ApiCallers } from './callers';
import { SessionDirectory } from './directory';
import {
  callOutcome,
  listenForApi,
  NOT_A_SESSION,
  parseHello,
  toolCallOf,
  type ApiServer,
  type LoggedCall,
} from './server';

describe('parseHello', () => {
  it('takes a session id and a 64-hex secret, and nothing else', () => {
    const secret = 'a'.repeat(64);
    expect(parseHello(`abc-123 ${secret}`)).toEqual({ sessionId: 'abc-123', secret });
    expect(parseHello(`abc ${secret} extra`)).toBeUndefined();
    expect(parseHello(` ${secret}`)).toBeUndefined();
    expect(parseHello('abc short')).toBeUndefined();
    expect(parseHello('{"jsonrpc":"2.0"}')).toBeUndefined();
  });
});

describe('listenForApi', () => {
  let dir = '';
  let server: ApiServer | undefined;
  const bridges: ChildProcessWithoutNullStreams[] = [];

  afterEach(async () => {
    for (const bridge of bridges.splice(0)) bridge.kill();
    await server?.close();
    server = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /** Sprint 5.19 (P3): what the server logged. */
  let logged: LoggedCall[] = [];

  async function start() {
    logged = [];
    // Short base path: Unix socket paths are limited to ~104 bytes.
    dir = mkdtempSync(join(tmpdir(), 'cnp-'));
    const directory = new SessionDirectory();
    const callers = new ApiCallers();
    directory.started('s1', { repoPath: '/w/app', folder: '/w/app', branch: 'main' });
    directory.started('s2', { repoPath: '/w/app', folder: '/w/app-wt', branch: 'feature' });
    const secret = callers.issue('s1');
    server = await listenForApi(join(dir, 'run', 'a.sock'), {
      model: {
        sessions: () => directory.list(),
        repos: () => Promise.resolve([{ name: 'app', path: '/w/app', plan: { kind: 'none' } }]),
        plan: () => Promise.resolve(undefined),
        closed: () => [],
        message: () => Promise.resolve({ kind: 'error', message: 'none' }),
      },
      verify: (id, s) => directory.has(id) && callers.verify(id, s),
      logCall: (entry) => logged.push(entry),
    });
    return { socketPath: server.socketPath, secret, callers, directory };
  }

  /** The bridge Claude Code runs for a session, with the environment Canopy gives it. */
  function bridge(socketPath: string, sessionId: string, secret: string) {
    const child = spawn('/bin/sh', ['-c', API_BRIDGE_COMMAND], {
      env: {
        ...process.env,
        [SESSION_ENV]: sessionId,
        [API_SECRET_ENV]: secret,
        [API_SOCKET_ENV]: socketPath,
      },
    });
    bridges.push(child);
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (out += d));
    const lines = () =>
      out
        .split('\n')
        .filter((l) => l !== '')
        .map((l) => JSON.parse(l) as Record<string, unknown>);
    return {
      child,
      send: (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`),
      sendRaw: (text: string) => child.stdin.write(text),
      lines,
    };
  }

  it('is a socket only its user can use', async () => {
    const { socketPath } = await start();
    expect(statSync(socketPath).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'run')).mode & 0o777).toBe(0o700);
  });

  it("answers MCP through the real bridge for a running session's caller, which it marks as `you`", async () => {
    const { socketPath, secret } = await start();
    const b = bridge(socketPath, 's1', secret);
    b.send({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18' },
    });
    b.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    b.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sessions' } });
    await expect.poll(() => b.lines().length).toBe(2);
    const [init, call] = b.lines();
    expect(init).toMatchObject({ id: 0, result: { serverInfo: { name: 'canopy' } } });
    const text =
      (call as { result: { content: { text: string }[] } }).result.content[0]?.text ?? '';
    const sessions = (
      JSON.parse(text) as { sessions: { id: string; you?: true; branch: string }[] }
    ).sessions;
    expect(sessions.map((s) => [s.id, s.you === true, s.branch])).toEqual([
      ['s1', true, 'main'],
      ['s2', false, 'feature'],
    ]);
  });

  // Sprint 5.19, P3: every tool call answered is logged once, with its caller, arguments and whole result.
  it('logs each tool call it answers, a failing one and a refused caller’s, and nothing else', async () => {
    const { socketPath, secret } = await start();
    const b = bridge(socketPath, 's1', secret);
    b.send({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} });
    b.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    b.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    b.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'sessions' } });
    b.send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'message', arguments: { to: 's2', text: 'hi' } },
    });
    await expect.poll(() => b.lines().length).toBe(4);
    const refused = bridge(socketPath, 's2', secret);
    refused.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'repos' } });
    await expect.poll(() => logged.length).toBe(3);
    const [sessions, message, other] = logged;
    expect(sessions).toMatchObject({ sessionId: 's1', tool: 'sessions', args: {}, outcome: 'ok' });
    expect((sessions?.result as { sessions: { id: string }[] }).sessions.map((s) => s.id)).toEqual([
      's1',
      's2',
    ]);
    expect(message).toMatchObject({
      sessionId: 's1',
      tool: 'message',
      args: { to: 's2', text: 'hi' },
      outcome: 'error',
      error: 'none',
    });
    expect(other).toMatchObject({ tool: 'repos', outcome: 'refused' });
    expect(other?.sessionId).toBeUndefined();
    for (const entry of logged) expect(entry.ms).toBeGreaterThanOrEqual(0);
  });

  it('reads a tool call from a line, and an outcome from its answer', () => {
    expect(
      toolCallOf('{"method":"tools/call","params":{"name":"batch","arguments":{"repo":"a"}}}'),
    ).toEqual({ tool: 'batch', args: { repo: 'a' } });
    expect(toolCallOf('{"method":"tools/list"}')).toBeUndefined();
    expect(toolCallOf('{oops')).toBeUndefined();
    expect(callOutcome(undefined)).toEqual({ outcome: 'error', error: 'No answer.' });
    expect(
      callOutcome({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Name a tool.' } }),
    ).toEqual({ outcome: 'error', error: 'Name a tool.' });
    expect(
      callOutcome({
        jsonrpc: '2.0',
        id: 1,
        result: { content: [{ type: 'text', text: 'plain' }] },
      }),
    ).toEqual({ outcome: 'ok', result: 'plain' });
  });

  it('refuses a caller with a wrong secret, or another session’s id, and runs no tool', async () => {
    const { socketPath, secret } = await start();
    for (const [id, s] of [
      ['s1', 'b'.repeat(64)],
      ['s2', secret],
      ['nobody', secret],
    ] as const) {
      const b = bridge(socketPath, id, s);
      b.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sessions' } });
      await expect.poll(() => b.lines().length).toBe(1);
      expect(b.lines()[0]).toEqual({
        jsonrpc: '2.0',
        id: 1,
        error: { code: NOT_A_SESSION, message: "Canopy doesn't know this session." },
      });
    }
  });

  it('answers a malformed line with an error and keeps the connection for the next request', async () => {
    const { socketPath, secret } = await start();
    const b = bridge(socketPath, 's1', secret);
    b.sendRaw('{oops\n');
    b.send({ jsonrpc: '2.0', id: 7, method: 'ping' });
    await expect.poll(() => b.lines().length).toBe(2);
    expect(b.lines()[0]).toMatchObject({ id: null, error: { code: -32700 } });
    expect(b.lines()[1]).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
  });

  it('refuses a session that ended, and closes its connection', async () => {
    const { socketPath, secret, callers, directory } = await start();
    const b = bridge(socketPath, 's1', secret);
    b.send({ jsonrpc: '2.0', id: 1, method: 'ping' });
    await expect.poll(() => b.lines().length).toBe(1);
    // Checked again at each request: a forgotten secret is refused even on an open connection.
    callers.forget('s1');
    b.send({ jsonrpc: '2.0', id: 2, method: 'ping' });
    await expect.poll(() => b.lines().length).toBe(2);
    expect(b.lines()[1]).toMatchObject({ id: 2, error: { code: NOT_A_SESSION } });
    directory.ended('s1');
    const exited = new Promise((resolve) => b.child.on('exit', resolve));
    server?.ended('s1');
    b.child.stdin.end();
    await exited;
  });

  it('closes a connection whose line grows past 1 MB', async () => {
    const { socketPath } = await start();
    const closed = await new Promise<boolean>((resolve) => {
      const socket = connect(socketPath, () => {
        socket.write('x'.repeat(1024 * 1024 + 10));
      });
      socket.on('close', () => {
        resolve(true);
      });
      socket.on('error', () => undefined);
      setTimeout(() => {
        resolve(false);
      }, 3000);
    });
    expect(closed).toBe(true);
  });

  it('refuses a socket path too long for a Unix socket', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cnp-'));
    await expect(
      listenForApi(join(dir, 'x'.repeat(120), 'a.sock'), {
        model: {
          sessions: () => [],
          repos: () => Promise.resolve([]),
          plan: () => Promise.resolve(undefined),
          closed: () => [],
          message: () => Promise.resolve({ kind: 'error', message: 'none' }),
        },
        verify: () => false,
      }),
    ).rejects.toThrow(/too long/);
  });
});

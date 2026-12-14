/**
 * The session API's socket (sprint 5.4, P2): request and response, apart from the one-way hook socket (ADR 0006).
 * Each session's MCP bridge holds one connection open for the session's life: its first line is
 * `<Canopy's session id> <secret>` (`ApiCallers`), then MCP's newline-delimited JSON-RPC both ways
 * (`protocol.ts`). A connection whose first line isn't a running session's is refused: each of its requests gets an
 * error, and no tool runs. The pair is checked again at each request, so a session that ended can't keep calling.
 */
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { dirname } from 'node:path';

import { answerLine, errorResponse, type JsonRpcResponse } from './protocol';
import type { ApiModel } from './tools';

/** macOS `sun_path` holds 104 bytes including the terminator (as the hook socket). */
const MAX_SOCKET_PATH = 103;

/** A line longer than this closes the connection; real requests are a few hundred bytes. */
const MAX_LINE_BYTES = 1024 * 1024;

/** The JSON-RPC error a refused caller gets: not one of Canopy's running sessions. */
export const NOT_A_SESSION = -32001;

export interface ApiServerHost {
  readonly model: ApiModel;
  /** Whether `secret` is running session `sessionId`'s. */
  readonly verify: (sessionId: string, secret: string) => boolean;
  /** Sprint 5.19 (P3): each tool call answered, for *Activity*. */
  readonly logCall?: (entry: LoggedCall) => void;
}

/** A tool call as the server answered it (sprint 5.19, P3; ADR 0025). */
export interface LoggedCall {
  /** The caller; undefined for a refused one. */
  readonly sessionId?: string;
  readonly tool: string;
  readonly args: unknown;
  /** The tool's answer, whole (maintainer, 2026-12-14): its JSON, or its text when it isn't JSON. */
  readonly result?: unknown;
  readonly outcome: 'ok' | 'error' | 'refused';
  readonly error?: string;
  readonly at: number;
  readonly ms: number;
}

/** A line's tool call, when it is one: `tools/call` with a tool's name. */
export function toolCallOf(line: string): { tool: string; args: unknown } | undefined {
  try {
    const message = JSON.parse(line) as unknown;
    if (typeof message !== 'object' || message === null) return undefined;
    const { method, params } = message as { method?: unknown; params?: unknown };
    if (method !== 'tools/call' || typeof params !== 'object' || params === null) return undefined;
    const { name, arguments: args } = params as { name?: unknown; arguments?: unknown };
    return typeof name === 'string' ? { tool: name, args: args ?? {} } : undefined;
  } catch {
    return undefined;
  }
}

/** What a tool call's response says, for the log: its result, or the error it gave. */
export function callOutcome(
  response: JsonRpcResponse | undefined,
): Pick<LoggedCall, 'result' | 'outcome' | 'error'> {
  if (response === undefined) return { outcome: 'error', error: 'No answer.' };
  if ('error' in response) {
    return { outcome: 'error', error: response.error.message };
  }
  const result = (response as { result?: unknown }).result as
    { content?: { text?: unknown }[]; isError?: unknown } | undefined;
  const text = result?.content?.[0]?.text;
  if (typeof text !== 'string') return { outcome: 'ok', result };
  if (result?.isError === true) return { outcome: 'error', error: text };
  try {
    return { outcome: 'ok', result: JSON.parse(text) as unknown };
  } catch {
    return { outcome: 'ok', result: text };
  }
}

export interface ApiServer {
  readonly socketPath: string;
  /** Closes session `sessionId`'s connections: it ended. */
  ended(sessionId: string): void;
  close(): Promise<void>;
}

/** The caller a first line names, when it has the shape `<id> <secret>`. */
export function parseHello(line: string): { sessionId: string; secret: string } | undefined {
  const match = /^([0-9A-Za-z-]{1,64}) ([0-9a-f]{64})$/.exec(line.trim());
  if (match === null || match[1] === undefined || match[2] === undefined) return undefined;
  return { sessionId: match[1], secret: match[2] };
}

/** Requests' ids from a line, so a refusal can answer each; undefined for a notification. */
function requestId(line: string): string | number | null | undefined {
  try {
    const message = JSON.parse(line) as unknown;
    if (typeof message !== 'object' || message === null || !('id' in message)) return undefined;
    const id = message.id;
    return typeof id === 'string' || typeof id === 'number' ? id : null;
  } catch {
    return null;
  }
}

export async function listenForApi(socketPath: string, host: ApiServerHost): Promise<ApiServer> {
  if (Buffer.byteLength(socketPath) > MAX_SOCKET_PATH) {
    throw new Error(`API socket path is too long for a Unix socket: ${socketPath}`);
  }
  mkdirSync(dirname(socketPath), { recursive: true, mode: 0o700 });
  chmodSync(dirname(socketPath), 0o700);
  rmSync(socketPath, { force: true });

  const bySession = new Map<string, Set<Socket>>();
  const all = new Set<Socket>();

  const server: Server = createServer((socket) => {
    all.add(socket);
    let buffer = '';
    let caller: { sessionId: string; secret: string } | undefined;
    let helloSeen = false;
    // Lines are answered in order, one at a time.
    let queue: Promise<void> = Promise.resolve();

    const send = (response: JsonRpcResponse | undefined): void => {
      if (response !== undefined && !socket.destroyed)
        socket.write(`${JSON.stringify(response)}\n`);
    };

    const handle = async (line: string): Promise<void> => {
      if (!helloSeen) {
        helloSeen = true;
        const hello = parseHello(line);
        if (hello !== undefined && host.verify(hello.sessionId, hello.secret)) {
          caller = hello;
          const open = bySession.get(hello.sessionId) ?? new Set<Socket>();
          open.add(socket);
          bySession.set(hello.sessionId, open);
        }
        return;
      }
      if (line.trim() === '') return;
      const call = host.logCall === undefined ? undefined : toolCallOf(line); // 5.19
      const at = Date.now();
      if (caller === undefined || !host.verify(caller.sessionId, caller.secret)) {
        const id = requestId(line);
        if (id !== undefined) {
          send(errorResponse(id, NOT_A_SESSION, "Canopy doesn't know this session."));
        }
        if (call !== undefined) {
          host.logCall?.({
            ...call,
            outcome: 'refused',
            error: "Canopy doesn't know this session.",
            at,
            ms: 0,
          });
        }
        return;
      }
      const response = await answerLine(line, caller.sessionId, host.model);
      send(response);
      if (call !== undefined) {
        host.logCall?.({
          sessionId: caller.sessionId,
          ...call,
          ...callOutcome(response),
          at,
          ms: Date.now() - at,
        });
      }
    };

    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > MAX_LINE_BYTES && !buffer.includes('\n')) {
        socket.destroy();
        return;
      }
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        queue = queue.then(() => handle(line)).catch(() => undefined);
      }
    });
    socket.on('close', () => {
      all.delete(socket);
      if (caller === undefined) return;
      const open = bySession.get(caller.sessionId);
      open?.delete(socket);
      if (open?.size === 0) bySession.delete(caller.sessionId);
    });
    socket.on('error', () => {
      // The bridge went away mid-write: its session ended.
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, () => {
      server.off('error', reject);
      resolve();
    });
  });
  chmodSync(socketPath, 0o600);

  return {
    socketPath,
    ended(sessionId) {
      for (const socket of bySession.get(sessionId) ?? []) socket.destroy();
      bySession.delete(sessionId);
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of all) socket.destroy();
        bySession.clear();
        server.close(() => {
          rmSync(socketPath, { force: true });
          resolve();
        });
      }),
  };
}

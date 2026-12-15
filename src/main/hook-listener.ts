/**
 * Receives hook payloads on a Unix socket (ADR 0006): one connection per event carrying one JSON object. Anything
 * that isn't a JSON object is dropped; which session a payload belongs to is the agent adapter's call (ADR 0004).
 *
 * Canopy closes each connection itself as soon as the JSON is complete: Linux's OpenBSD `nc` doesn't close on end of
 * input and would otherwise wait forever (macOS's does). A connection idle for `IDLE_TIMEOUT_MS` is dropped, so a
 * stuck forwarder can't pile up.
 */
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { dirname } from 'node:path';

/** A JSON object as it arrived; nothing about its fields is checked here. */
export type HookPayload = Readonly<Record<string, unknown>>;

/**
 * Sprint 7.2 (P3; ADR 0006, amended): an answering hook's connection, held open while it waits for main's reply. The
 * hook prints the reply, which is its agent's decision; closing with none leaves the dialog to the terminal.
 */
export interface HookWaiter {
  /** Writes `output` (none: no decision) and closes the connection. Once; later calls do nothing. */
  reply(output?: string): void;
  /** True once the connection closed: replied, or the hook ended first (its timeout, or the dialog answered). */
  readonly closed: boolean;
  /** Called once when the connection closes, whoever closed it. */
  onClose(listener: () => void): void;
}

/** What a payload's handler gets beside it (sprint 7.2): `hold` keeps its connection for a reply. */
export interface HookConnection {
  hold(): HookWaiter;
}

/** Payloads larger than this are cut off and dropped; real ones are a few KB. */
const MAX_PAYLOAD_BYTES = 1024 * 1024;

/** How long a connection may sit without completing its payload. Real payloads arrive in a few ms. */
const IDLE_TIMEOUT_MS = 5000;

/** macOS `sun_path` holds 104 bytes including the terminator. */
const MAX_SOCKET_PATH = 103;

export function parsePayload(text: string): HookPayload | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return value as HookPayload;
}

function isCompleteJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

export interface HookListener {
  readonly socketPath: string;
  close(): Promise<void>;
}

/**
 * Listens at `socketPath`, creating its folder readable only by the user. A stale socket from a crashed run is
 * replaced.
 */
export async function listenForHooks(
  socketPath: string,
  onPayload: (payload: HookPayload, connection: HookConnection) => void,
): Promise<HookListener> {
  if (Buffer.byteLength(socketPath) > MAX_SOCKET_PATH) {
    throw new Error(`hook socket path is too long for a Unix socket: ${socketPath}`);
  }
  mkdirSync(dirname(socketPath), { recursive: true, mode: 0o700 });
  chmodSync(dirname(socketPath), 0o700);
  rmSync(socketPath, { force: true });

  /** Sprint 7.2: the held connections, closed with no decision when the listener closes (Canopy quits). */
  const heldOpen = new Set<HookWaiter>();
  const server: Server = createServer((socket) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    let held: HookWaiter | undefined;
    const closeListeners: (() => void)[] = [];
    let closed = false;
    socket.on('close', () => {
      closed = true;
      for (const listener of closeListeners.splice(0)) listener();
    });
    const connection: HookConnection = {
      hold: () => {
        if (held !== undefined) return held;
        // 7.2: a held connection waits as long as its hook does; the hook keeps it open with a space every 5 s.
        socket.setTimeout(0);
        let replied = false;
        held = {
          reply: (output) => {
            if (replied || closed) return;
            replied = true;
            // Closed both ways once the reply is out: Linux's OpenBSD `nc` waits on with its input open after a
            // half-close, and the hook's writer keeps that open (the train of 2026-12-15).
            socket.end(output === undefined ? '' : `${output}\n`, () => socket.destroy());
          },
          get closed() {
            return closed;
          },
          onClose: (listener) => {
            if (closed) listener();
            else closeListeners.push(listener);
          },
        };
        const waiter = held;
        heldOpen.add(waiter);
        closeListeners.push(() => heldOpen.delete(waiter));
        return held;
      },
    };
    /** True when the handler held the connection for a reply. */
    const finish = (text: string): boolean => {
      if (done) return held !== undefined;
      done = true;
      const payload = parsePayload(text);
      if (payload !== undefined) onPayload(payload, connection);
      return held !== undefined;
    };
    socket.setTimeout(IDLE_TIMEOUT_MS, () => {
      socket.destroy();
    });
    socket.on('data', (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_PAYLOAD_BYTES) {
        done = true;
        socket.destroy();
        return;
      }
      chunks.push(chunk);
      const text = Buffer.concat(chunks).toString('utf8');
      if (isCompleteJson(text)) {
        if (!finish(text)) socket.end();
      }
    });
    socket.on('end', () => {
      finish(Buffer.concat(chunks).toString('utf8'));
    });
    socket.on('error', () => {
      // A forwarder that died mid-write; nothing to do.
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
    close: () =>
      new Promise<void>((resolve) => {
        for (const waiter of [...heldOpen]) waiter.reply();
        server.close(() => {
          rmSync(socketPath, { force: true });
          resolve();
        });
      }),
  };
}

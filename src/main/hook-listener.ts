/**
 * Receives hook payloads on a Unix socket (ADR 0006): one connection per event, the payload is the whole connection.
 * Anything that isn't a JSON object with a `session_id` and a `hook_event_name` is dropped.
 */
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { dirname } from 'node:path';

export interface HookPayload {
  readonly session_id: string;
  readonly hook_event_name: string;
  readonly [field: string]: unknown;
}

/** Payloads larger than this are cut off and dropped; real ones are a few KB. */
const MAX_PAYLOAD_BYTES = 1024 * 1024;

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
  const record = value as Record<string, unknown>;
  if (typeof record['session_id'] !== 'string' || typeof record['hook_event_name'] !== 'string') {
    return undefined;
  }
  return record as HookPayload;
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
  onPayload: (payload: HookPayload) => void,
): Promise<HookListener> {
  if (Buffer.byteLength(socketPath) > MAX_SOCKET_PATH) {
    throw new Error(`hook socket path is too long for a Unix socket: ${socketPath}`);
  }
  mkdirSync(dirname(socketPath), { recursive: true, mode: 0o700 });
  chmodSync(dirname(socketPath), 0o700);
  rmSync(socketPath, { force: true });

  const server: Server = createServer((socket) => {
    const chunks: Buffer[] = [];
    let size = 0;
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_PAYLOAD_BYTES) {
        socket.destroy();
        return;
      }
      chunks.push(chunk);
    });
    socket.on('end', () => {
      const payload = parsePayload(Buffer.concat(chunks).toString('utf8'));
      if (payload !== undefined) onPayload(payload);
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
        server.close(() => {
          rmSync(socketPath, { force: true });
          resolve();
        });
      }),
  };
}

/**
 * Receives hook events over both transports and timestamps them on the harness's single clock.
 */
import { appendFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer as createNetServer, type Server as NetServer } from 'node:net';

import { now } from './clock.ts';
import { asHookPayload, type HookPayload } from './state.ts';

export interface ReceivedEvent {
  /** Harness clock, ms. */
  readonly at: number;
  readonly transport: 'http' | 'command';
  readonly payload: HookPayload;
  /** The scenario that sent it, for `pnpm e1 checks` (`emit.ts <tag>`). */
  readonly tag?: string;
}

/** A status line's JSON (ADR 0011), forwarded by `emit.ts <tag> status`. */
export interface ReceivedStatus {
  readonly at: number;
  readonly tag: string;
  readonly status: Readonly<Record<string, unknown>>;
}

export class Listener {
  readonly events: ReceivedEvent[] = [];
  readonly statuses: ReceivedStatus[] = [];
  private readonly subscribers = new Set<(event: ReceivedEvent) => void>();
  private http: HttpServer | undefined;
  private socket: NetServer | undefined;

  private readonly logPath: string;
  private readonly socketPath: string;
  private readonly statusLogPath: string | undefined;

  constructor(logPath: string, socketPath: string, statusLogPath?: string) {
    this.logPath = logPath;
    this.socketPath = socketPath;
    this.statusLogPath = statusLogPath;
  }

  /** Starts both servers; resolves with the HTTP hook URL. */
  async start(): Promise<string> {
    this.http = createHttpServer((req, res) => {
      const at = now();
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        // Answer first and with an empty object: an observer must never make a decision.
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        this.accept(at, 'http', Buffer.concat(chunks).toString('utf8'));
      });
    });
    this.socket = createNetServer((conn) => {
      const at = now();
      let buffer = '';
      conn.setEncoding('utf8');
      conn.on('data', (data: string) => {
        buffer += data;
      });
      conn.on('end', () => {
        for (const line of buffer.split('\n'))
          if (line.trim() !== '') this.accept(at, 'command', line);
      });
    });

    await new Promise<void>((resolve) => this.socket?.listen(this.socketPath, resolve));
    const port = await new Promise<number>((resolve) => {
      this.http?.listen(0, '127.0.0.1', () => {
        const address = this.http?.address();
        resolve(typeof address === 'object' && address !== null ? address.port : 0);
      });
    });
    return `http://127.0.0.1:${String(port)}/hook`;
  }

  subscribe(fn: (event: ReceivedEvent) => void): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  /** Resolves with the first event (already received or future) matching `pred`, or rejects after `timeoutMs`. */
  waitFor(
    pred: (event: ReceivedEvent) => boolean,
    timeoutMs: number,
    since = 0,
  ): Promise<ReceivedEvent> {
    const existing = this.events.find((e) => e.at >= since && pred(e));
    if (existing !== undefined) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(`no matching hook event within ${String(timeoutMs)} ms`));
      }, timeoutMs);
      const unsubscribe = this.subscribe((event) => {
        if (event.at >= since && pred(event)) {
          clearTimeout(timer);
          unsubscribe();
          resolve(event);
        }
      });
    });
  }

  async stop(): Promise<void> {
    await Promise.all([
      new Promise<void>((resolve) => {
        if (this.http === undefined) resolve();
        else
          this.http.close(() => {
            resolve();
          });
      }),
      new Promise<void>((resolve) => {
        if (this.socket === undefined) resolve();
        else
          this.socket.close(() => {
            resolve();
          });
      }),
    ]);
  }

  private accept(at: number, transport: 'http' | 'command', body: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return;
    }
    const status = asStatus(at, parsed);
    if (status !== undefined) {
      this.statuses.push(status);
      if (this.statusLogPath !== undefined)
        appendFileSync(this.statusLogPath, `${JSON.stringify(status)}\n`);
      return;
    }
    const payload = asHookPayload(parsed);
    if (payload === undefined) return;
    const tag = (payload as unknown as Record<string, unknown>)['e1_tag'];
    const event: ReceivedEvent =
      typeof tag === 'string' ? { at, transport, payload, tag } : { at, transport, payload };
    this.events.push(event);
    appendFileSync(this.logPath, `${JSON.stringify(event)}\n`);
    for (const fn of this.subscribers) fn(event);
  }
}

/** A forwarded status line report, or undefined when `value` is anything else. */
function asStatus(at: number, value: unknown): ReceivedStatus | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const status = record['e1_status'];
  const tag = record['e1_tag'];
  if (typeof tag !== 'string' || typeof status !== 'object' || status === null) return undefined;
  return { at, tag, status: status as Record<string, unknown> };
}

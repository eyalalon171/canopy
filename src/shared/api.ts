/**
 * The only surface the window can reach (ADR 0007): the preload exposes exactly this as `window.canopy`, and every
 * call goes through a named IPC channel the main process validates.
 */

export interface Repo {
  readonly path: string;
  readonly name: string;
}

export type PickRepoResult =
  | { readonly kind: 'picked'; readonly repo: Repo }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refused'; readonly reason: string };

export interface StartSessionRequest {
  readonly repoPath: string;
  readonly cols: number;
  readonly rows: number;
}

export type StartSessionResult =
  | { readonly kind: 'started'; readonly sessionId: string }
  | { readonly kind: 'failed'; readonly reason: string };

export interface SessionExit {
  readonly sessionId: string;
  readonly exitCode: number;
  readonly signal: number | undefined;
}

export interface HookEventNotice {
  readonly sessionId: string;
  readonly eventName: string;
  /** Epoch milliseconds when Canopy received it. */
  readonly receivedAt: number;
}

export type Unsubscribe = () => void;

export interface CanopyApi {
  pickRepo(): Promise<PickRepoResult>;
  startSession(request: StartSessionRequest): Promise<StartSessionResult>;
  write(sessionId: string, data: string): void;
  resize(sessionId: string, cols: number, rows: number): void;
  onData(listener: (sessionId: string, data: string) => void): Unsubscribe;
  onExit(listener: (exit: SessionExit) => void): Unsubscribe;
  onHookEvent(listener: (event: HookEventNotice) => void): Unsubscribe;
}

/** IPC channel names, shared by main and preload so they can't drift apart. */
export const CHANNELS = {
  pickRepo: 'repo:pick',
  startSession: 'session:start',
  write: 'session:write',
  resize: 'session:resize',
  data: 'session:data',
  exit: 'session:exit',
  hookEvent: 'session:hook',
} as const;

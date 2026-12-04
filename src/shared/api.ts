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

/**
 * A session's state as its agent adapter reports it (ADR 0003, ADR 0004). The window splits `turn_ended` into the
 * *finished* and *idle* lights by whether the user has looked at the session since.
 */
export type SessionState = 'idle' | 'working' | 'needs_you' | 'turn_ended' | 'exited';

export interface SessionStateNotice {
  readonly sessionId: string;
  readonly state: SessionState;
}

export interface SessionPromptNotice {
  readonly sessionId: string;
  readonly text: string;
}

export type Unsubscribe = () => void;

export interface CanopyApi {
  pickRepo(): Promise<PickRepoResult>;
  startSession(request: StartSessionRequest): Promise<StartSessionResult>;
  write(sessionId: string, data: string): void;
  resize(sessionId: string, cols: number, rows: number): void;
  /** Asks the user to confirm, then ends the session. Resolves true if it was ended. */
  stopSession(sessionId: string): Promise<boolean>;
  onData(listener: (sessionId: string, data: string) => void): Unsubscribe;
  onState(listener: (notice: SessionStateNotice) => void): Unsubscribe;
  onPrompt(listener: (notice: SessionPromptNotice) => void): Unsubscribe;
  onExit(listener: (exit: SessionExit) => void): Unsubscribe;
}

/** IPC channel names, shared by main and preload so they can't drift apart. */
export const CHANNELS = {
  pickRepo: 'repo:pick',
  startSession: 'session:start',
  write: 'session:write',
  resize: 'session:resize',
  stopSession: 'session:stop',
  data: 'session:data',
  state: 'session:state',
  prompt: 'session:prompt',
  exit: 'session:exit',
} as const;

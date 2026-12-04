/**
 * The only surface the window can reach (ADR 0007): the preload exposes exactly this as `window.canopy`, and every
 * call goes through a named IPC channel the main process validates.
 */

/** Whether a second session on a repo gets a worktree: ask each time, always, or never (brief decision 4). */
export type WorktreeChoice = 'ask' | 'always' | 'never';

export interface Repo {
  readonly path: string;
  readonly name: string;
  readonly worktrees: WorktreeChoice;
  /** The folder is gone (moved or deleted since it was added); no session can start in it. */
  readonly missing?: true;
}

export interface RepoList {
  readonly repos: readonly Repo[];
  /** Something the user should know about the saved list (set aside, or from a newer Canopy). */
  readonly warning?: string;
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
export type SessionState =
  'idle' | 'working' | 'background' | 'needs_you' | 'turn_ended' | 'exited';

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
  /** The saved repos (ADR 0008), each checked for a folder that's gone. */
  listRepos(): Promise<RepoList>;
  /** Picks a folder and, if it's a git repository, saves it. */
  pickRepo(): Promise<PickRepoResult>;
  /** Removes a repo from the list; its folder is never touched. Refused while a session runs in it. */
  removeRepo(path: string): Promise<boolean>;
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
  listRepos: 'repo:list',
  pickRepo: 'repo:pick',
  removeRepo: 'repo:remove',
  startSession: 'session:start',
  write: 'session:write',
  resize: 'session:resize',
  stopSession: 'session:stop',
  data: 'session:data',
  state: 'session:state',
  prompt: 'session:prompt',
  exit: 'session:exit',
} as const;

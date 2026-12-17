/**
 * Canopy's own session (sprint 7.3, P2): a Claude Code session Canopy starts at launch, in a folder of its own in its
 * data (`<app data>/canopy-session/`, ADR 0008), with the session API. It belongs to no repo. The user talks to it
 * about every project at once; it starts a repo's lead and never is one (P4).
 *
 * What's kept of it across launches is `canopy-session.json` beside the folder: its id, the conversation to resume
 * when it switched to another (`/clear`, `/resume`), and whether that conversation can be resumed. It can once the
 * user prompted it, as a saved session can (ADR 0010): before that, `--resume` finds no conversation and exits. So the
 * next launch resumes it with `--resume`, the only session Canopy reopens with no click (ADR 0010, amended), or starts
 * a new one. A resume that ends before its conversation started (the conversation is gone) isn't tried again. The
 * user's *New conversation* on its card (T5-120) makes the next start a new one, which the launch after resumes.
 *
 * The folder holds nothing Canopy writes: Claude Code keeps the conversation in its own folders.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { VersionedFile } from './json-file';

/** Its folder's name in Canopy's data folder. */
export const CANOPY_SESSION_FOLDER = 'canopy-session';

/** The name it goes by: in the sidebar, to other sessions, and with `-n`. */
export const CANOPY_SESSION_NAME = 'Canopy';

/**
 * Set to `1`, Canopy starts no session of its own (P2): `e2e/app.ts` sets it unless a spec asks for the session, so
 * the other specs keep their sidebar and their fake `claude` count.
 */
export const NO_CANOPY_SESSION_ENV = 'CANOPY_NO_SESSION';

/** Whether this run starts Canopy's session. */
export function canopySessionOn(env: Readonly<Record<string, string | undefined>>): boolean {
  return env[NO_CANOPY_SESSION_ENV] !== '1';
}

/** Its folder in Canopy's data folder `userData`. */
export function canopySessionFolder(userData: string): string {
  return join(userData, CANOPY_SESSION_FOLDER);
}

/** Makes its folder when it's missing, readable by the user only, as Canopy's data folder is. */
export async function makeCanopySessionFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
}

const VERSION = 1;

interface KeptFile {
  readonly version: number;
  /** Canopy's id for it: the agent's id for its first conversation. */
  readonly id: string;
  /** The conversation to resume, when it switched to another. Absent: `id`. */
  readonly conversationId?: string;
  /** Its conversation has a prompt, so `--resume` finds it. */
  readonly resumable: boolean;
}

function isKeptFile(value: unknown): value is KeptFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Number.isInteger(v['version']) &&
    v['version'] >= 1 &&
    typeof v['id'] === 'string' &&
    v['id'] !== '' &&
    (v['conversationId'] === undefined || typeof v['conversationId'] === 'string') &&
    typeof v['resumable'] === 'boolean'
  );
}

/** How the next start goes: a resume of the kept conversation, or a new session. */
export type CanopyStart =
  | { readonly kind: 'resume'; readonly id: string; readonly conversationId?: string }
  | { readonly kind: 'new' };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class CanopySessionStore {
  readonly #file: VersionedFile<KeptFile>;
  #kept: Mutable<KeptFile> | undefined;
  /** The running session's id, and whether its conversation has started (its first hook), this launch. */
  #running: { id: string; started: boolean } | undefined;
  /** Canopy is quitting: the end that follows isn't a failed resume. */
  #closing = false;

  constructor(path: string) {
    this.#file = new VersionedFile(path, VERSION, isKeptFile);
  }

  /** Reads the file; a missing or unreadable one means a new session. */
  async load(): Promise<void> {
    const loaded = await this.#file.read();
    this.#kept = loaded.kind === 'ok' ? { ...loaded.data } : undefined;
  }

  /** How the next start goes. */
  next(): CanopyStart {
    const kept = this.#kept;
    if (kept?.resumable !== true) return { kind: 'new' };
    return {
      kind: 'resume',
      id: kept.id,
      ...(kept.conversationId === undefined ? {} : { conversationId: kept.conversationId }),
    };
  }

  /** Whether `id` is Canopy's session, running now. */
  is(id: string): boolean {
    return this.#running?.id === id;
  }

  /** The running session's id, if it runs. */
  get runningId(): string | undefined {
    return this.#running?.id;
  }

  /** It started as `id`: a new one is kept, not resumable until its first prompt. */
  async started(id: string, resumed: boolean): Promise<void> {
    this.#running = { id, started: false };
    if (resumed && this.#kept?.id === id) return;
    this.#kept = { version: VERSION, id, resumable: false };
    await this.#save();
  }

  /** Its conversation started (its `SessionStart`): a resume found it. */
  conversationStarted(id: string): void {
    if (this.#running?.id === id) this.#running.started = true;
  }

  /** A prompt the user sent: its conversation can be resumed from now on. */
  async prompted(id: string): Promise<void> {
    if (this.#kept?.id !== id || this.#kept.resumable) return;
    this.#kept.resumable = true;
    await this.#save();
  }

  /** It switched to another conversation (`/clear`, `/resume`), which the next launch resumes. */
  async conversation(id: string, conversationId: string): Promise<void> {
    if (this.#kept?.id !== id) return;
    if (conversationId === id) delete this.#kept.conversationId;
    else this.#kept.conversationId = conversationId;
    await this.#save();
  }

  /**
   * It ended. One that ended before its conversation started was a resume of a conversation that's gone, or a start
   * that failed: the next start is a new session, not that resume again. Canopy quitting changes nothing.
   */
  async exited(id: string): Promise<void> {
    const running = this.#running;
    if (running?.id !== id) return;
    this.#running = undefined;
    if (this.#closing || running.started || this.#kept?.id !== id || !this.#kept.resumable) return;
    this.#kept.resumable = false;
    await this.#save();
  }

  /**
   * T5-120: the user's *New conversation*: the next start is a new session, which is kept in this one's place once it
   * starts. Saved at once, so a quit before that start doesn't resume this one either. The running one's end that
   * follows changes nothing more.
   */
  async fresh(): Promise<void> {
    const kept = this.#kept;
    if (kept === undefined || (!kept.resumable && kept.conversationId === undefined)) return;
    this.#kept = { version: VERSION, id: kept.id, resumable: false };
    await this.#save();
  }

  /** Canopy is quitting: the session's end keeps what's kept, to resume at the next launch. */
  closing(): void {
    this.#closing = true;
  }

  #save(): Promise<void> {
    const kept = this.#kept;
    return kept === undefined ? Promise.resolve() : this.#file.write(kept);
  }

  flush(): Promise<void> {
    return this.#file.flush();
  }
}

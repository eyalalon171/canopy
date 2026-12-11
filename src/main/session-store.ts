/**
 * The sessions Canopy remembers across restarts (sprint 1.5, ADR 0010), in `sessions.json` (ADR 0008 rules, via
 * `VersionedFile`). Main reports what happens to its sessions; this decides what's saved and when:
 *
 * - a session is saved once its first prompt gives it a label: before that, `--resume` has no conversation to open
 *   (the P1 trial: "No conversation found", exit 1);
 * - it's written again at each turn's end (its branch and age) and when it ends;
 * - an ended session is kept, marked not `open`, until the user removes it;
 * - when Canopy quits, its open sessions stay `open`: the ends that quitting causes don't count. A crash leaves them
 *   `open` too, as of their last turn's end;
 * - a session that switches conversation records the one to resume (sprint 2.1, P13). The field is optional, so the
 *   file stays version 1: an older Canopy reads it and resumes the first conversation, as before;
 * - a session Canopy named (sprint 5.4, P5) keeps its name, so a reopen gives it the same one. Optional too, so the
 *   file stays version 1;
 * - a session keeps its *Session N* (T5-23), the name it goes by without one Canopy gave. Optional too: a session an
 *   older Canopy saved is numbered at the load, after its repo's highest, oldest first.
 */
import type { SavedSession, SavedSessionList } from '../shared/api';
import { isSessionNumber, labelFromPrompt } from '../shared/label';
import { VersionedFile } from './json-file';

const VERSION = 1;

interface SessionFile {
  readonly version: number;
  readonly sessions: readonly SavedSession[];
}

function isSavedSession(value: unknown): value is SavedSession {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s['id'] === 'string' &&
    typeof s['agent'] === 'string' &&
    typeof s['repoPath'] === 'string' &&
    typeof s['folder'] === 'string' &&
    typeof s['label'] === 'string' &&
    (s['conversationId'] === undefined || typeof s['conversationId'] === 'string') &&
    (s['branch'] === undefined || typeof s['branch'] === 'string') &&
    (s['name'] === undefined || typeof s['name'] === 'string') &&
    (s['number'] === undefined || isSessionNumber(s['number'])) &&
    typeof s['startedAt'] === 'number' &&
    typeof s['since'] === 'number' &&
    typeof s['open'] === 'boolean'
  );
}

function isSessionFile(value: unknown): value is SessionFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Number.isInteger(v['version']) &&
    v['version'] >= 1 &&
    Array.isArray(v['sessions']) &&
    v['sessions'].every(isSavedSession)
  );
}

/** What main knows about a session when it starts. */
export interface StartedSession {
  readonly id: string;
  readonly agent: string;
  readonly repoPath: string;
  readonly folder: string;
  readonly branch: string | undefined;
  readonly startedAt: number;
  /** The conversation it switched to before its first prompt, if any (sprint 2.1, P13). */
  readonly conversationId?: string;
  /** The name Canopy gave it (sprint 5.4, P5). */
  readonly name?: string;
  /** Its *Session N*, as the window numbered it (T5-23). */
  readonly number?: number;
}

/**
 * `sessions` (oldest first) with a number each (T5-23): one an older Canopy saved without gets the next after its
 * repo's highest.
 */
function numbered(sessions: readonly SavedSession[]): SavedSession[] {
  const highest = new Map<string, number>();
  for (const s of sessions) {
    if (s.number !== undefined)
      highest.set(s.repoPath, Math.max(highest.get(s.repoPath) ?? 0, s.number));
  }
  return sessions.map((s) => {
    if (s.number !== undefined) return s;
    const number = (highest.get(s.repoPath) ?? 0) + 1;
    highest.set(s.repoPath, number);
    return { ...s, number };
  });
}

type Editable = { -readonly [K in keyof SavedSession]: SavedSession[K] };

/** `session` with conversation `conversationId`: no field when that is its own id. */
function withConversation(session: SavedSession, conversationId: string | undefined): SavedSession {
  const copy: Editable = { ...session };
  if (conversationId === undefined || conversationId === session.id) delete copy.conversationId;
  else copy.conversationId = conversationId;
  return copy;
}

/** `session` on `branch`; no `branch` field when it's undefined (detached or unknown). */
function withBranch(session: SavedSession, branch: string | undefined): SavedSession {
  const copy: Editable = { ...session };
  if (branch === undefined) delete copy.branch;
  else copy.branch = branch;
  return copy;
}

export class SessionStore {
  readonly #file: VersionedFile<SessionFile>;
  #sessions: SavedSession[] = [];
  /** Running sessions that have had no prompt yet, so aren't saved. */
  readonly #unsaved = new Map<string, StartedSession>();
  /** Canopy is quitting: sessions ending now stay `open`. */
  #closing = false;
  #warning: string | undefined;

  constructor(file: string) {
    this.#file = new VersionedFile(file, VERSION, isSessionFile);
  }

  /** Reads the file. Call it once, before any session starts: saving before then would lose what's on disk. */
  async load(): Promise<SavedSessionList> {
    const list = await this.read();
    this.#warning = list.warning;
    return list;
  }

  /** Why the saved list is empty or won't be saved, from `load`, for the user. */
  get warning(): string | undefined {
    return this.#warning;
  }

  private async read(): Promise<SavedSessionList> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        return { sessions: [] };
      case 'unreadable':
        return { sessions: [], warning: `Couldn't read ${name}; sessions won't be remembered.` };
      case 'newer':
        return {
          sessions: [],
          warning: `${name} is from a newer version of Canopy; sessions won't be remembered.`,
        };
      case 'set-aside':
        return {
          sessions: [],
          warning: `${name} couldn't be read, so it was set aside as ${loaded.aside}.`,
        };
      case 'ok':
        this.#sessions = numbered(
          [...loaded.data.sessions].sort((a, b) => a.startedAt - b.startedAt),
        );
        return { sessions: this.list() };
    }
  }

  /** The saved sessions, oldest first. */
  list(): SavedSession[] {
    return this.#sessions.map((s) => ({ ...s }));
  }

  get(id: string): SavedSession | undefined {
    const session = this.#sessions.find((s) => s.id === id);
    return session === undefined ? undefined : { ...session };
  }

  /**
   * A session started. A new one waits for its first prompt; a saved one (reopened) is `open` again at once, in the
   * folder it was saved with.
   */
  async started(session: StartedSession): Promise<void> {
    if (this.#sessions.some((s) => s.id === session.id)) {
      await this.change(session.id, (s) => ({
        ...withBranch(s, session.branch),
        ...(session.number === undefined ? {} : { number: session.number }),
        open: true,
        since: session.startedAt,
      }));
      return;
    }
    this.#unsaved.set(session.id, session);
  }

  /** A prompt the user sent. The first one with any text saves the session. */
  async prompted(id: string, text: string, at: number): Promise<void> {
    const pending = this.#unsaved.get(id);
    if (pending === undefined) return;
    const label = labelFromPrompt(text);
    if (label === undefined) return;
    this.#unsaved.delete(id);
    const saved: SavedSession = withConversation(
      withBranch(
        {
          id,
          agent: pending.agent,
          repoPath: pending.repoPath,
          folder: pending.folder,
          label,
          ...(pending.name === undefined ? {} : { name: pending.name }),
          ...(pending.number === undefined ? {} : { number: pending.number }),
          startedAt: pending.startedAt,
          since: at,
          open: true,
        },
        pending.branch,
      ),
      pending.conversationId,
    );
    this.#sessions = [...this.#sessions, saved].sort((a, b) => a.startedAt - b.startedAt);
    await this.save();
  }

  /**
   * The session now holds another conversation, which reopening it resumes (sprint 2.1, P13). Before its first prompt
   * it's kept for when the session is saved.
   */
  async conversation(id: string, conversationId: string): Promise<void> {
    const pending = this.#unsaved.get(id);
    if (pending !== undefined) {
      this.#unsaved.set(id, { ...pending, conversationId });
      return;
    }
    await this.change(id, (s) => withConversation(s, conversationId));
  }

  /** The session renamed itself (sprint 5.11, P5): a reopen passes the new name with `-n`. */
  async renamed(id: string, name: string): Promise<void> {
    const pending = this.#unsaved.get(id);
    if (pending !== undefined) {
      this.#unsaved.set(id, { ...pending, name });
      return;
    }
    await this.change(id, (s) => ({ ...s, name }));
  }

  /** A turn ended: its age, and its branch as just read. */
  async turnEnded(id: string, branch: string | undefined, at: number): Promise<void> {
    if (this.#unsaved.has(id)) {
      const pending = this.#unsaved.get(id);
      if (pending !== undefined) this.#unsaved.set(id, { ...pending, branch });
      return;
    }
    await this.change(id, (s) => ({ ...withBranch(s, branch), since: at }));
  }

  /** Its process ended. Not `open` any more, unless Canopy is quitting. */
  async exited(id: string, at: number): Promise<void> {
    this.#unsaved.delete(id);
    if (this.#closing) return;
    await this.change(id, (s) => ({ ...s, open: false, since: at }));
  }

  /**
   * Canopy is quitting: the sessions running now stay `open`, aged from now, and the ends that follow are ignored.
   * `running` is the ids of the sessions still running.
   */
  async closing(running: Iterable<string>, at: number): Promise<void> {
    this.#closing = true;
    const ids = new Set(running);
    if (!this.#sessions.some((s) => ids.has(s.id))) return;
    this.#sessions = this.#sessions.map((s) =>
      ids.has(s.id) ? { ...s, open: true, since: at } : s,
    );
    await this.save();
  }

  /**
   * The user dismissed the offer to reopen: sessions left open by the last quit or crash count as ended. `running`
   * is the ids of the sessions running now, which stay open.
   */
  async dismiss(running: Iterable<string>): Promise<void> {
    const ids = new Set(running);
    if (!this.#sessions.some((s) => s.open && !ids.has(s.id))) return;
    this.#sessions = this.#sessions.map((s) =>
      s.open && !ids.has(s.id) ? { ...s, open: false } : s,
    );
    await this.save();
  }

  /** The user removed its row. */
  async forget(id: string): Promise<void> {
    const before = this.#sessions.length;
    this.#sessions = this.#sessions.filter((s) => s.id !== id);
    if (this.#sessions.length !== before) await this.save();
  }

  /** The repo left the list: so do its sessions. */
  async forgetRepo(repoPath: string): Promise<void> {
    const before = this.#sessions.length;
    this.#sessions = this.#sessions.filter((s) => s.repoPath !== repoPath);
    if (this.#sessions.length !== before) await this.save();
  }

  /** Resolves once every save started so far has finished. */
  flush(): Promise<void> {
    return this.#file.flush();
  }

  private async change(id: string, update: (session: SavedSession) => SavedSession): Promise<void> {
    const index = this.#sessions.findIndex((s) => s.id === id);
    const session = this.#sessions[index];
    if (session === undefined) return;
    this.#sessions = this.#sessions.with(index, update(session));
    await this.save();
  }

  private save(): Promise<void> {
    const data: SessionFile = { version: VERSION, sessions: this.list() };
    return this.#file.write(data);
  }
}

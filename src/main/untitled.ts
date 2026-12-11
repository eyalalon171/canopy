/**
 * `untitled.json` (T2-33, ADR 0008 amended): the text of each session's untitled tabs in *Files*, kept across a
 * restart, as VS Code's hot exit keeps its untitled editors. The window sends a session's untitled tabs that have text
 * each time they change; main checks them, keeps them in memory, and writes the file a moment after the last change
 * and at quit.
 *
 * A session that was never saved (no prompt yet, ADR 0010) has no row to come back to: its tabs are named in the quit
 * question, as an unsaved file is, and dropped when Canopy next starts. So is anything too large to keep.
 */
import type { KeepUntitledResult, KeptUntitled, UntitledText } from '../shared/api';
import { VersionedFile } from './json-file';

export const UNTITLED_VERSION = 1;

/** What main keeps (ADR 0008 amended): per tab, and in all. */
export const UNTITLED_LIMITS = { tabs: 50, tabBytes: 1_000_000, totalBytes: 8_000_000 } as const;

/** How long after the last change the file is written. */
export const UNTITLED_WRITE_MS = 1000;

interface UntitledFile {
  readonly version: number;
  readonly sessions: readonly KeptUntitled[];
}

export function untitledName(number: number): string {
  return `Untitled-${String(number)}`;
}

function isUntitledText(value: unknown): value is UntitledText {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t['number'] === 'number' &&
    Number.isInteger(t['number']) &&
    t['number'] >= 1 &&
    t['number'] <= 9999 &&
    typeof t['text'] === 'string'
  );
}

/** A list of untitled tabs as the window may send it: numbers each once. */
export function isUntitledTabs(value: unknown): value is readonly UntitledText[] {
  if (!Array.isArray(value) || !value.every(isUntitledText)) return false;
  return new Set(value.map((tab) => tab.number)).size === value.length;
}

function isKeptUntitled(value: unknown): value is KeptUntitled {
  if (typeof value !== 'object' || value === null) return false;
  const k = value as Record<string, unknown>;
  return typeof k['sessionId'] === 'string' && isUntitledTabs(k['tabs']);
}

function isUntitledFile(value: unknown): value is UntitledFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Number.isInteger(v['version']) &&
    v['version'] >= 1 &&
    Array.isArray(v['sessions']) &&
    v['sessions'].every(isKeptUntitled)
  );
}

const bytesOf = (tabs: readonly UntitledText[]): number =>
  tabs.reduce((sum, tab) => sum + Buffer.byteLength(tab.text, 'utf8'), 0);

export class UntitledKeeper {
  readonly #file: VersionedFile<UntitledFile>;
  readonly #writeMs: number;
  /** Each session's tabs with text, in tab order. */
  readonly #kept = new Map<string, readonly UntitledText[]>();
  /** Each session's tabs that were too large to keep: named at quit. */
  readonly #unkept = new Map<string, readonly string[]>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #warning: string | undefined;

  constructor(file: string, writeMs = UNTITLED_WRITE_MS) {
    this.#file = new VersionedFile(file, UNTITLED_VERSION, isUntitledFile);
    this.#writeMs = writeMs;
  }

  get warning(): string | undefined {
    return this.#warning;
  }

  /** Reads the file, keeping only the sessions `isSaved` says have a row to come back to. */
  async load(isSaved: (sessionId: string) => boolean): Promise<void> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        return;
      case 'unreadable':
        this.#warning = `Couldn't read ${name}; untitled tabs won't be kept.`;
        return;
      case 'newer':
        this.#warning = `${name} is from a newer version of Canopy; untitled tabs won't be kept.`;
        return;
      case 'set-aside':
        this.#warning = `${name} couldn't be read, so it was set aside as ${loaded.aside}.`;
        return;
      case 'ok':
        break;
    }
    let dropped = false;
    for (const entry of loaded.data.sessions) {
      const tabs = entry.tabs.filter((tab) => tab.text !== '');
      if (isSaved(entry.sessionId) && tabs.length > 0) this.#kept.set(entry.sessionId, tabs);
      else dropped = true;
    }
    if (dropped) await this.#write();
  }

  /** The kept tabs, for the window as it opens. */
  list(): KeptUntitled[] {
    return [...this.#kept].map(([sessionId, tabs]) => ({ sessionId, tabs }));
  }

  /**
   * A session's untitled tabs with text, as the window sent them; `known` is whether main runs or saved the session.
   * Tabs with no text aren't kept.
   */
  keep(sessionId: string, tabs: unknown, known: boolean): KeepUntitledResult {
    if (!known) return { kind: 'refused', reason: 'Not a session Canopy knows.' };
    if (!isUntitledTabs(tabs)) return { kind: 'refused', reason: 'Not a list of untitled tabs.' };
    const withText = tabs.filter((tab) => tab.text !== '');
    const others = [...this.#kept]
      .filter(([id]) => id !== sessionId)
      .reduce((sum, [, kept]) => sum + bytesOf(kept), 0);
    const tooLarge =
      withText.length > UNTITLED_LIMITS.tabs ||
      withText.some((tab) => Buffer.byteLength(tab.text, 'utf8') > UNTITLED_LIMITS.tabBytes) ||
      others + bytesOf(withText) > UNTITLED_LIMITS.totalBytes;
    const had = this.#kept.has(sessionId);
    if (tooLarge) {
      this.#kept.delete(sessionId);
      this.#unkept.set(
        sessionId,
        withText.map((tab) => untitledName(tab.number)),
      );
      if (had) this.#schedule();
      return { kind: 'refused', reason: 'Too large to keep across a restart.' };
    }
    this.#unkept.delete(sessionId);
    if (withText.length === 0) {
      if (!had) return { kind: 'kept' };
      this.#kept.delete(sessionId);
    } else {
      this.#kept.set(sessionId, withText);
    }
    this.#schedule();
    return { kind: 'kept' };
  }

  /** A removed session's tabs go (the user was asked about them first). */
  forget(sessionId: string): void {
    this.#unkept.delete(sessionId);
    if (this.#kept.delete(sessionId)) this.#schedule();
  }

  /** The untitled tabs a quit loses: too large to keep, or in a session that won't come back. */
  lostAtQuit(isSaved: (sessionId: string) => boolean): string[] {
    const lost = [...this.#unkept.values()].flat();
    for (const [sessionId, tabs] of this.#kept) {
      if (!isSaved(sessionId)) lost.push(...tabs.map((tab) => untitledName(tab.number)));
    }
    return lost;
  }

  /** Writes now what's waiting to be written, and resolves once it's on disk. */
  async flush(): Promise<void> {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
      await this.#write();
    }
    await this.#file.flush();
  }

  #schedule(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#write().catch((error: unknown) => {
        console.error('Canopy: could not save untitled.json:', error);
      });
    }, this.#writeMs);
  }

  #write(): Promise<void> {
    return this.#file.write({ version: UNTITLED_VERSION, sessions: this.list() });
  }
}

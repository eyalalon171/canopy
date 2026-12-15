/**
 * *Activity*'s files (sprint 5.19, P5; ADR 0025): one JSON Lines file per day, `activity/<YYYY-MM-DD>.jsonl` in
 * Canopy's data, the day by local time of each row's `at`. Each file starts with `{"version":1}`; rows are appended at
 * most once a second while some wait, and when Canopy quits, so a crash loses at most a second. A row reported again
 * under its id (a turn whose spend came later) is appended again, and the last one counts when read. At launch, and
 * at the first write of each new day, every file of a day 30 or more days ago is deleted.
 *
 * ADR 0008's rules for a folder of files: 0700 for the folder, 0600 for each file; a file whose first line isn't a
 * version is set aside, never deleted; a file from a newer Canopy is left alone, neither read nor written. A line that
 * can't be read (a crash mid-write) is skipped.
 */
import { constants } from 'node:fs';
import { access, appendFile, mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { ACTIVITY_DAYS, type ActivityRow } from '../../shared/activity';

export const ACTIVITY_VERSION = 1;
/** How long rows wait before they're appended. */
export const FLUSH_MS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** The local day of `at`, `YYYY-MM-DD`. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The oldest day kept at `now`: the day after the one `ACTIVITY_DAYS` days ago, so no row is older than that. */
export function oldestDay(now: number): string {
  return dayOf(now - (ACTIVITY_DAYS - 1) * DAY_MS);
}

type FileState = 'ours' | 'newer';

function isRow(value: unknown): value is ActivityRow {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row['id'] === 'string' &&
    typeof row['at'] === 'number' &&
    (row['kind'] === 'turn' || row['kind'] === 'call' || row['kind'] === 'window')
  );
}

export class ActivityStore {
  /** Rows waiting to be appended, by day. */
  readonly #waiting = new Map<string, ActivityRow[]>();
  /** What each day's file is, once looked at. */
  readonly #files = new Map<string, FileState>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #flushing: Promise<void> = Promise.resolve();
  #prunedFor = '';
  #warning: string | undefined;

  constructor(
    private readonly dir: string,
    private readonly clock: () => number = Date.now,
    /** How rows are appended to a day's file; a test holds it to meet the race in `rows`. */
    private readonly append: (
      path: string,
      data: string,
      options: { mode: number },
    ) => Promise<void> = appendFile,
  ) {}

  get warning(): string | undefined {
    return this.#warning;
  }

  /** Makes the folder and deletes the days past keeping. Call it once, before any row is added. */
  async load(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await this.#prune();
  }

  /** Adds a row; it's appended within `FLUSH_MS`. */
  add(row: ActivityRow): void {
    const day = dayOf(row.at);
    const list = this.#waiting.get(day) ?? [];
    list.push(row);
    this.#waiting.set(day, list);
    this.#timer ??= setTimeout(() => {
      this.#timer = undefined;
      void this.flush().catch((error: unknown) => {
        console.error('Canopy: could not write Activity:', error);
      });
    }, FLUSH_MS);
    this.#timer.unref();
  }

  /** Appends every waiting row now, one flush at a time. */
  flush(): Promise<void> {
    this.#flushing = this.#flushing.then(() => this.#flushNow());
    return this.#flushing;
  }

  /** Appends what waits and stops the timer, when Canopy quits. */
  async close(): Promise<void> {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
    await this.flush();
  }

  /** The days with rows, newest first, the oldest kept included. */
  async days(): Promise<string[]> {
    const oldest = oldestDay(this.clock());
    const names = await readdir(this.dir).catch(() => [] as string[]);
    const days = new Set<string>();
    for (const name of names) {
      const day = FILE.exec(name)?.[1];
      if (day !== undefined && day >= oldest) days.add(day);
    }
    for (const day of this.#waiting.keys()) if (day >= oldest) days.add(day);
    return [...days].sort().reverse();
  }

  /**
   * A day's rows, the last report of each id, newest first; none past keeping. Read between flushes, never during one
   * (T4-39): a flush takes the waiting rows before its append ends, and a read in that gap found them in neither place.
   */
  rows(day: string): Promise<ActivityRow[]> {
    const read = this.#flushing.catch(() => undefined).then(() => this.#rows(day));
    this.#flushing = read.then(
      () => undefined,
      () => undefined,
    );
    return read;
  }

  async #rows(day: string): Promise<ActivityRow[]> {
    const since = this.clock() - ACTIVITY_DAYS * DAY_MS;
    if (day < oldestDay(this.clock())) return [];
    const byId = new Map<string, ActivityRow>();
    // A day with no file yet gets none from reading it.
    const exists = await access(this.#path(day)).then(
      () => true,
      () => false,
    );
    if (exists && (await this.#state(day)) === 'ours') {
      const text = await readFile(this.#path(day), 'utf8').catch(() => '');
      for (const line of text.split('\n').slice(1)) {
        if (line === '') continue;
        try {
          const row: unknown = JSON.parse(line);
          if (isRow(row)) byId.set(row.id, row);
        } catch {
          // A line cut short by a crash.
        }
      }
    }
    for (const row of this.#waiting.get(day) ?? []) byId.set(row.id, row);
    return [...byId.values()].filter((r) => r.at >= since).sort((a, b) => b.at - a.at);
  }

  #path(day: string): string {
    return join(this.dir, `${day}.jsonl`);
  }

  async #flushNow(): Promise<void> {
    const today = dayOf(this.clock());
    if (this.#prunedFor !== today) await this.#prune();
    const waiting = [...this.#waiting];
    this.#waiting.clear();
    for (const [day, rows] of waiting) {
      if (day < oldestDay(this.clock())) continue;
      if ((await this.#state(day)) === 'newer') continue;
      const lines = rows.map((r) => `${JSON.stringify(r)}\n`).join('');
      await this.append(this.#path(day), lines, { mode: 0o600 });
    }
  }

  /**
   * What a day's file is, looked at once: a new one gets its version line; one from a newer Canopy is left alone; one
   * with no version line is set aside and started again.
   */
  async #state(day: string): Promise<FileState> {
    const known = this.#files.get(day);
    if (known !== undefined) return known;
    const path = this.#path(day);
    let state: FileState | 'aside' = 'ours';
    const handle = await open(path, constants.O_RDWR | constants.O_CREAT, 0o600);
    try {
      const { size } = await handle.stat();
      if (size === 0) {
        await handle.write(`${JSON.stringify({ version: ACTIVITY_VERSION })}\n`);
      } else {
        const head = Buffer.alloc(Math.min(size, 256));
        await handle.read(head, 0, head.length, 0);
        const first = head.toString('utf8').split('\n')[0] ?? '';
        let version: unknown;
        try {
          version = (JSON.parse(first) as { version?: unknown }).version;
        } catch {
          version = undefined;
        }
        if (typeof version === 'number' && Number.isInteger(version)) {
          if (version > ACTIVITY_VERSION) {
            state = 'newer';
            this.#warning = `${day}.jsonl is from a newer version of Canopy; that day's activity isn't recorded.`;
          }
        } else {
          state = 'aside';
        }
      }
    } finally {
      await handle.close();
    }
    if (state === 'aside') {
      const aside = `${path}.corrupt-${new Date(this.clock()).toISOString().replace(/[:.]/g, '-')}`;
      await rename(path, aside);
      this.#warning = `${day}.jsonl couldn't be read, so it was set aside.`;
      return this.#state(day);
    }
    this.#files.set(day, state);
    return state;
  }

  async #prune(): Promise<void> {
    const now = this.clock();
    this.#prunedFor = dayOf(now);
    const oldest = oldestDay(now);
    const names = await readdir(this.dir).catch(() => [] as string[]);
    for (const name of names) {
      const day = FILE.exec(name)?.[1];
      if (day === undefined || day >= oldest) continue;
      await rm(join(this.dir, name), { force: true });
      this.#files.delete(day);
    }
  }
}

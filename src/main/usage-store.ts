/**
 * `usage.json` (sprint 2.8, ADR 0017): the usage ledger, loaded and saved under ADR 0008's rules through
 * `VersionedFile`. Saved at most once a minute while something changed, and when Canopy quits, so a crash loses at
 * most a minute.
 */
import type { UsageRange, UsageSummary } from '../shared/api';
import { VersionedFile } from './json-file';
import { isUsageFile, UsageLedger, USAGE_VERSION, type UsageFile } from './usage-ledger';

export const SAVE_EVERY_MS = 60_000;

export class UsageStore {
  readonly #file: VersionedFile<UsageFile>;
  #ledger = new UsageLedger();
  #warning: string | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    file: string,
    private readonly clock: () => number = Date.now,
  ) {
    this.#file = new VersionedFile(file, USAGE_VERSION, isUsageFile);
  }

  /** What the ledger records into. Replaced by `load`, so take it after loading. */
  get ledger(): UsageLedger {
    return this.#ledger;
  }

  get warning(): string | undefined {
    return this.#warning;
  }

  /** Reads the file. Call it once, before any session starts: saving before then would lose what's on disk. */
  async load(): Promise<void> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        break;
      case 'ok':
        this.#ledger = new UsageLedger(loaded.data);
        break;
      case 'unreadable':
        this.#warning = `Couldn't read ${name}; usage won't be recorded.`;
        break;
      case 'newer':
        this.#warning = `${name} is from a newer version of Canopy; usage won't be recorded.`;
        break;
      case 'set-aside':
        this.#warning = `${name} couldn't be read, so it was set aside as ${loaded.aside}; usage starts afresh.`;
        break;
    }
  }

  /** Saves once a minute while something changed. The timer doesn't keep Canopy running. */
  start(): void {
    this.#timer ??= setInterval(() => {
      if (this.#ledger.dirty) void this.save().catch(() => undefined);
    }, SAVE_EVERY_MS);
    this.#timer.unref();
  }

  /** Saves now (a no-op for a file that mustn't be written: `unreadable` or `newer`). */
  save(): Promise<void> {
    return this.#file.write(this.#ledger.taken(this.clock()));
  }

  /** Saves and stops the timer, when Canopy quits. */
  async close(): Promise<void> {
    if (this.#timer !== undefined) clearInterval(this.#timer);
    this.#timer = undefined;
    await this.save();
    await this.#file.flush();
  }

  summary(range: UsageRange): UsageSummary {
    const summary = this.#ledger.summary(range, this.clock());
    return this.#warning === undefined ? summary : { ...summary, warning: this.#warning };
  }
}

/** Whether `value` is a range the window may ask for (ADR 0007: checked in main). */
export function isUsageRange(value: unknown): value is UsageRange {
  return value === 7 || value === 30 || value === 90 || value === 'all';
}

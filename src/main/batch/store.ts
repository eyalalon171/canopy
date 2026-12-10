/**
 * `batch.json` (sprint 5.7, P2; ADR 0023): what Canopy keeps about each repo's batch across restarts, under ADR 0008's
 * rules through `VersionedFile`. Per open sprint or task branch: the last gate and check its session reported, the
 * *merges after* it declared, the user's hold and put-ahead, whether it was ever seen ahead of the default branch, when
 * it became ready, and which notices it was sent. A branch leaves when it merges or its saved session is removed.
 */
import type { CheckRecord, GateRecord } from './rule';
import { VersionedFile } from '../json-file';

export const BATCH_VERSION = 1;

/** A *merges after* a session declared: the item or branch it named, and why. */
export interface AfterRecord {
  readonly on: string;
  readonly why: string;
  readonly at: number;
}

export interface KeptBranch {
  readonly repoPath: string;
  readonly branch: string;
  readonly gate?: GateRecord;
  readonly check?: CheckRecord;
  readonly after: readonly AfterRecord[];
  /** When the user held it; undefined when it isn't held. */
  readonly heldAt?: number;
  /** When the user put it ahead; undefined when they didn't. */
  readonly aheadAt?: number;
  /** It had commits of its own, not in the default branch, at some check: only then can it read as merged. */
  readonly seenAhead: boolean;
  readonly readySince?: number;
  /** The notices sent for it, by event key (P4), so none goes twice. */
  readonly told: readonly string[];
}

interface BatchFile {
  readonly version: number;
  readonly branches: readonly KeptBranch[];
}

function isGate(value: unknown): value is GateRecord {
  if (typeof value !== 'object' || value === null) return false;
  const g = value as Record<string, unknown>;
  return (
    typeof g['sha'] === 'string' &&
    (g['result'] === 'running' || g['result'] === 'passed' || g['result'] === 'failed') &&
    typeof g['at'] === 'number'
  );
}

function isCheck(value: unknown): value is CheckRecord {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return typeof c['sha'] === 'string' && typeof c['at'] === 'number';
}

function isAfter(value: unknown): value is AfterRecord {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return typeof a['on'] === 'string' && typeof a['why'] === 'string' && typeof a['at'] === 'number';
}

const optionalNumber = (v: unknown): boolean => v === undefined || typeof v === 'number';

export function isKeptBranch(value: unknown): value is KeptBranch {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    typeof b['repoPath'] === 'string' &&
    typeof b['branch'] === 'string' &&
    (b['gate'] === undefined || isGate(b['gate'])) &&
    (b['check'] === undefined || isCheck(b['check'])) &&
    Array.isArray(b['after']) &&
    b['after'].every(isAfter) &&
    optionalNumber(b['heldAt']) &&
    optionalNumber(b['aheadAt']) &&
    typeof b['seenAhead'] === 'boolean' &&
    optionalNumber(b['readySince']) &&
    Array.isArray(b['told']) &&
    b['told'].every((t) => typeof t === 'string')
  );
}

function isBatchFile(value: unknown): value is BatchFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Number.isInteger(v['version']) &&
    v['version'] >= 1 &&
    Array.isArray(v['branches']) &&
    v['branches'].every(isKeptBranch)
  );
}

export class BatchStore {
  readonly #file: VersionedFile<BatchFile>;
  #warning: string | undefined;

  constructor(file: string) {
    this.#file = new VersionedFile(file, BATCH_VERSION, isBatchFile);
  }

  get warning(): string | undefined {
    return this.#warning;
  }

  async load(): Promise<KeptBranch[]> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        return [];
      case 'ok':
        return [...loaded.data.branches];
      case 'unreadable':
        this.#warning = `Couldn't read ${name}; the merge order won't be kept.`;
        return [];
      case 'newer':
        this.#warning = `${name} is from a newer version of Canopy; the merge order won't be kept.`;
        return [];
      case 'set-aside':
        this.#warning = `${name} couldn't be read, so it was set aside as ${loaded.aside}.`;
        return [];
    }
  }

  save(branches: readonly KeptBranch[]): Promise<void> {
    return this.#file.write({ version: BATCH_VERSION, branches });
  }

  flush(): Promise<void> {
    return this.#file.flush();
  }
}

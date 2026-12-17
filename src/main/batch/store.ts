/**
 * `batch.json` (sprint 5.7, P2; ADR 0023): what Canopy keeps about each repo's batch across restarts, under ADR 0008's
 * rules through `VersionedFile`. Per open sprint or task branch: the last gate and check its session reported, the
 * *merges after* it declared, the user's hold and put-ahead, whether it was ever seen ahead of the default branch, when
 * it became ready, and which notices it was sent. A branch leaves when it merges or its saved session is removed.
 *
 * Sprint 5.18 (ADR 0024): still version 1, with optional fields, as ADR 0008's note for 5.13 allows. A branch keeps
 * when it joined its repo's lead's batch and why the lead dropped it from the train; each repo with a lead's batch
 * keeps its lead and its train (`trains`). A Canopy from before 5.18 reads the file and drops them when it saves.
 *
 * Sprint 5.22: a train keeps the lead's named plan branch (`planBranch`), the same way.
 *
 * Sprint 7.6 (P3): a train keeps its batch's mode (`mode`), set by the user's tick on the batch's start ask, the same
 * way: absent is manual. It goes with the batch.
 *
 * T5-93: a train keeps whether a branch ever joined its batch (`joined`), the same way: once none is left, the batch is
 * done and its lead goes with it.
 */
import type { CheckRecord, GateRecord } from './rule';
import type { TrainCar } from './train';
import { VersionedFile } from '../json-file';
import { isBatchMode, type BatchMode } from '../../shared/modes'; // sprint 7.4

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
  /** When it joined its repo's lead's batch (sprint 5.18): the order the lead's `start_sessions` gave. */
  readonly batchedAt?: number;
  /**
   * Why the lead dropped it from the train (P6), and the head it was dropped on: ready reported on a new head, or the
   * lead's build naming it, brings it back (T5-118). `on` names the dropped branch it waits on, when that's why: it
   * comes back with that branch.
   */
  readonly dropped?: { readonly why: string; readonly head: string; readonly on?: string };
  /**
   * T5-129: the train's commit it rode in with no commit of its own over the train's base (T5-124). Once that train
   * merged it reads as merged while its head is in the default branch: it had nothing to merge, and isn't *working*.
   */
  readonly nothingToMerge?: string;
}

/** The pair that stopped a train's build, and the heads it was found on (sprint 5.18, P2). */
export interface TrainConflict {
  readonly branch: string;
  readonly with?: string;
  readonly files: readonly string[];
  readonly cars: readonly TrainCar[];
  readonly baseSha: string;
}

/** A repo's lead and its batch's train (sprint 5.18, ADR 0024). */
export interface KeptTrain {
  readonly repoPath: string;
  /** The lead's session. */
  readonly lead: string;
  /** The default branch's commit the train was built on. */
  readonly baseSha?: string;
  /** The train's commit, kept in `refs/canopy/train/<default>`. */
  readonly commit?: string;
  /** Its branches, in order, at the pushed heads it was built from. */
  readonly cars?: readonly TrainCar[];
  /** Built from the branches the lead named (P6). */
  readonly subset?: boolean;
  readonly conflict?: TrainConflict;
  /** The lead's gate on the train's commit. */
  readonly gate?: GateRecord;
  /**
   * A passed gate on an earlier train commit, kept through a rebuild after only Markdown came into the default branch
   * (P4): it counts for this commit once a check passes on it.
   */
  readonly carried?: GateRecord;
  /** A check that passed on the train's commit. */
  readonly check?: CheckRecord;
  /** Every branch merged and the tree was checked (P5). */
  readonly merged?: boolean;
  /**
   * The lead's own `plan-*` branch, named with `train` `own` (sprint 5.22, P1): it rides last in the train from any
   * worktree of the repo, with no session on it.
   */
  readonly planBranch?: string;
  /**
   * Sprint 7.6 (P3): the batch's mode, set by the user's tick on its start ask: semi-auto lets its lead's asks about
   * the batch run with no *Confirm*. Absent is manual. Sprint 7.4 (P3): or full-auto, which also lets its lead `merge`
   * a passed train and `propose` answers; `batch.json` stays version 1, as the field stays optional.
   */
  readonly mode?: BatchMode;
  /**
   * T5-93: a branch joined the lead's batch since it became the lead. Once none of its branches is left (and its own
   * `plan-*` merged), the batch is done and the lead stops being the repo's lead.
   */
  readonly joined?: boolean;
  /** The notices sent for it, by event key, so none goes twice. */
  readonly told: readonly string[];
}

interface BatchFile {
  readonly version: number;
  readonly branches: readonly KeptBranch[];
  readonly trains?: readonly KeptTrain[];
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
const optionalString = (v: unknown): boolean => v === undefined || typeof v === 'string';
const strings = (v: unknown): boolean => Array.isArray(v) && v.every((t) => typeof t === 'string');

function isCar(value: unknown): value is TrainCar {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return typeof c['branch'] === 'string' && typeof c['head'] === 'string';
}

function isDropped(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Record<string, unknown>;
  return typeof d['why'] === 'string' && typeof d['head'] === 'string' && optionalString(d['on']);
}

function isConflict(value: unknown): value is TrainConflict {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c['branch'] === 'string' &&
    optionalString(c['with']) &&
    strings(c['files']) &&
    Array.isArray(c['cars']) &&
    c['cars'].every(isCar) &&
    typeof c['baseSha'] === 'string'
  );
}

export function isKeptTrain(value: unknown): value is KeptTrain {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t['repoPath'] === 'string' &&
    typeof t['lead'] === 'string' &&
    optionalString(t['baseSha']) &&
    optionalString(t['commit']) &&
    (t['cars'] === undefined || (Array.isArray(t['cars']) && t['cars'].every(isCar))) &&
    (t['subset'] === undefined || typeof t['subset'] === 'boolean') &&
    (t['conflict'] === undefined || isConflict(t['conflict'])) &&
    (t['gate'] === undefined || isGate(t['gate'])) &&
    (t['carried'] === undefined || isGate(t['carried'])) &&
    (t['check'] === undefined || isCheck(t['check'])) &&
    (t['merged'] === undefined || typeof t['merged'] === 'boolean') &&
    optionalString(t['planBranch']) &&
    (t['mode'] === undefined || isBatchMode(t['mode'])) && // sprint 7.6; 7.4: full-auto too
    (t['joined'] === undefined || typeof t['joined'] === 'boolean') && // T5-93
    strings(t['told'])
  );
}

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
    b['told'].every((t) => typeof t === 'string') &&
    optionalNumber(b['batchedAt']) &&
    isDropped(b['dropped']) &&
    optionalString(b['nothingToMerge'])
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
    v['branches'].every(isKeptBranch) &&
    (v['trains'] === undefined || (Array.isArray(v['trains']) && v['trains'].every(isKeptTrain)))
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
    return (await this.loadAll()).branches;
  }

  /** The branches and, since sprint 5.18, each repo's lead and train. */
  async loadAll(): Promise<{ branches: KeptBranch[]; trains: KeptTrain[] }> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    const none = { branches: [], trains: [] };
    switch (loaded.kind) {
      case 'missing':
        return none;
      case 'ok':
        return { branches: [...loaded.data.branches], trains: [...(loaded.data.trains ?? [])] };
      case 'unreadable':
        this.#warning = `Couldn't read ${name}; the merge order won't be kept.`;
        return none;
      case 'newer':
        this.#warning = `${name} is from a newer version of Canopy; the merge order won't be kept.`;
        return none;
      case 'set-aside':
        this.#warning = `${name} couldn't be read, so it was set aside as ${loaded.aside}.`;
        return none;
    }
  }

  save(branches: readonly KeptBranch[], trains: readonly KeptTrain[] = []): Promise<void> {
    return this.#file.write({
      version: BATCH_VERSION,
      branches,
      ...(trains.length === 0 ? {} : { trains }),
    });
  }

  flush(): Promise<void> {
    return this.#file.flush();
  }
}

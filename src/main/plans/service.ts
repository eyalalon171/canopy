/**
 * The plans every repo with a source on (sprint 5.1, P5 and P8), kept fresh for the window:
 * - the live files read in each folder Canopy knows are checked every second, so an edit there shows within 2 s;
 * - every repo is read again when the window gains focus and every 10 s while it has it, which catches commits on
 *   branches that aren't checked out anywhere (ADR 0009's rhythm for found worktrees).
 * Each read that changes a repo's plan is sent to the window as the whole list. Nothing here writes.
 */
import { stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { PlanSource, RepoPlan } from '../../shared/plan';
import { PlanReader, type PlanReadResult } from './read';
import { CanopyFormatSource } from './source';

export const LIVE_CHECK_MS = 1000;
export const FOCUSED_READ_MS = 10_000;

/** A listed repo, as the plans need it. */
export interface PlanRepo {
  readonly path: string;
  readonly plan: PlanSource;
  /** The repo's own folder and the worktrees the user added. */
  readonly folders: readonly string[];
}

export interface PlansHost {
  repos(): Promise<readonly PlanRepo[]>;
  /** Sends every repo's plan to the window. */
  send(plans: readonly RepoPlan[]): void;
}

/**
 * How far before a read's start a file's time can fall and it still have been written during the read: a file's time
 * is coarser than the clock (a tick on Linux, 2 s on FAT).
 */
const COARSE_MTIME_MS = 2000;

/** Kept for a file that may have changed during its read: matches no signature, so the next live check reads again. */
const UNSETTLED = '?';

/** What a live file looks like now: its size and time as its signature, or gone. */
async function stamp(path: string): Promise<{ signature: string; mtimeMs?: number }> {
  try {
    const info = await stat(path);
    return { signature: `${String(info.size)}:${String(info.mtimeMs)}`, mtimeMs: info.mtimeMs };
  } catch {
    return { signature: '-' };
  }
}

/** Every live file of a read, by its path. */
function livePaths(live: PlanReadResult['live']): string[] {
  return live.flatMap((l) => l.files.map((file) => join(l.folder, file)));
}

interface Kept {
  readonly result: PlanReadResult;
  /** Each live file's signature, in `livePaths` order, from before it was read (T5-8). */
  readonly signatures: readonly string[];
}

export class PlansService {
  readonly #host: PlansHost;
  readonly #reader: PlanReader;
  readonly #kept = new Map<string, Kept>();
  #order: string[] = [];
  #live: NodeJS.Timeout | undefined;
  #focused: NodeJS.Timeout | undefined;
  /** One read at a time, so a slow git can't pile reads up. */
  #reading: Promise<void> = Promise.resolve();
  #checking = false;

  constructor(host: PlansHost, reader = new PlanReader()) {
    this.#host = host;
    this.#reader = reader;
  }

  /** Every repo's plan, read now. */
  async plans(): Promise<readonly RepoPlan[]> {
    await this.refresh();
    return this.#list();
  }

  /** One repo's plan, read now (sprint 5.2: an item is found again in it before it starts). */
  async repoPlan(path: string): Promise<RepoPlan | undefined> {
    await this.refresh(path);
    return this.#kept.get(path)?.result.plan;
  }

  /** One repo's plan as last read, without reading it again (sprint 5.7: the batch's 10 s check reads `depends_on`). */
  keptPlan(path: string): RepoPlan | undefined {
    return this.#kept.get(path)?.result.plan;
  }

  #list(): RepoPlan[] {
    return this.#order.flatMap((path) => {
      const kept = this.#kept.get(path);
      return kept === undefined ? [] : [kept.result.plan];
    });
  }

  /** Reads every repo with a source on (or only `only`), and sends the list when anything changed. */
  refresh(only?: string): Promise<void> {
    const next = this.#reading.then(() => this.#readAll(only));
    this.#reading = next.catch(() => undefined);
    return next;
  }

  async #readAll(only: string | undefined): Promise<void> {
    const repos = (await this.#host.repos()).filter((r) => r.plan.kind !== 'none');
    let changed = false;
    const order = repos.map((r) => r.path);
    if (order.join('\0') !== this.#order.join('\0')) changed = true;
    for (const path of this.#kept.keys()) {
      if (!order.includes(path)) {
        this.#kept.delete(path);
        changed = true;
      }
    }
    this.#order = order;
    for (const repo of repos) {
      if (only !== undefined && repo.path !== only && this.#kept.has(repo.path)) continue;
      if (repo.plan.kind !== 'canopy') continue;
      // Each file's signature is taken before it's read (T5-8), so an edit landing during the read differs from it and
      // the next live check reads again. A file this read finds first has none from before: one written since the
      // read began is kept unsettled instead.
      const before = this.#kept.get(repo.path);
      const earlier = new Map(
        await Promise.all(
          livePaths(before?.result.live ?? []).map(
            async (path) => [path, (await stamp(path)).signature] as const,
          ),
        ),
      );
      const started = Date.now();
      const result = await this.#reader.read({
        repo: repo.path,
        source: new CanopyFormatSource(repo.plan.path),
        path: repo.plan.path,
        folders: repo.folders,
      });
      const signatures = await Promise.all(
        livePaths(result.live).map(async (path) => {
          const was = earlier.get(path);
          if (was !== undefined) return was;
          const now = await stamp(path);
          return now.mtimeMs !== undefined && now.mtimeMs >= started - COARSE_MTIME_MS
            ? UNSETTLED
            : now.signature;
        }),
      );
      this.#kept.set(repo.path, { result, signatures });
      if (
        before === undefined ||
        JSON.stringify(before.result.plan) !== JSON.stringify(result.plan)
      )
        changed = true;
    }
    if (changed) this.#host.send(this.#list());
  }

  /** Checks the live files of every repo, and reads again any whose files changed. */
  async checkLive(): Promise<void> {
    if (this.#checking) return;
    this.#checking = true;
    try {
      for (const [path, kept] of this.#kept) {
        const now = await Promise.all(
          livePaths(kept.result.live).map(async (file) => (await stamp(file)).signature),
        );
        if (now.join('\0') !== kept.signatures.join('\0')) await this.refresh(path);
      }
    } finally {
      this.#checking = false;
    }
  }

  /** Starts checking live files. */
  start(): void {
    this.#live ??= setInterval(() => void this.checkLive(), LIVE_CHECK_MS);
  }

  /** The window gained or lost focus: read every repo now and every 10 s while it has focus. */
  focus(focused: boolean): void {
    if (this.#focused !== undefined) clearInterval(this.#focused);
    this.#focused = undefined;
    if (!focused) return;
    void this.refresh();
    this.#focused = setInterval(() => void this.refresh(), FOCUSED_READ_MS);
  }

  stop(): void {
    if (this.#live !== undefined) clearInterval(this.#live);
    if (this.#focused !== undefined) clearInterval(this.#focused);
    this.#live = undefined;
    this.#focused = undefined;
  }
}

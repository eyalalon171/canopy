/**
 * A session in each worktree added to the sidebar (sprint 5.14, P4). When a worktree is added while Canopy runs, by
 * the found row's *Add* or at once for a repo that adds found worktrees, main starts a session there, unless one runs
 * there already or the repo's *Start a session in a new worktree* is off. On a sprint's or task's branch its start
 * command is typed, not sent, when the repo's plan has the item.
 *
 * Main reads each repo that adds found worktrees every 10 s itself, focused or not, as the window reads them only
 * while it has focus. A worktree auto-added gets a session only when the read before didn't list it, so neither
 * those found on launch (a repo's first read only learns what's there) nor those already there when the repo's
 * *found* choice changes start one. Worktrees Canopy makes itself get theirs from the window, so they're skipped.
 */
import type { FoundWorktrees } from '../shared/api';
import { branchItem } from '../shared/plan';
import type { PlanItemRef } from '../shared/start';

/** How often main reads the repos' worktrees (the decision at the start: every 10 s). */
export const READ_EVERY_MS = 10_000;

/** How long a folder a session was asked for isn't asked again: the window takes a moment to start it. */
export const ASKED_HOLD_MS = 30_000;

/** One read of a repo's linked worktrees: every folder git lists, and those it added to the sidebar at once. */
export interface WorktreeListing {
  readonly listed: readonly string[];
  readonly added: readonly string[];
}

/** A session main asks to start: the window makes its card, as for *Start*. */
export interface WorktreeStart {
  readonly repoPath: string;
  readonly folder: string;
  /** Typed into the session once it's ready, never sent. */
  readonly prompt?: string;
  /**
   * Its card isn't selected: a worktree added at once, while the user may be typing in another session, whose keys
   * would then land in this one. A found row's *Add*, just clicked, selects it.
   */
  readonly select?: false;
}

export interface WorktreeSessionsWorld {
  /** The listed repos, with what each does with found worktrees and whether added ones get a session. */
  repos(): readonly {
    readonly path: string;
    readonly found: FoundWorktrees;
    readonly newWorktreeSession: boolean;
  }[];
  /** Reads a repo's worktrees, adding found ones as its choice says; `observe` is told what was read. */
  read(repoPath: string, observe: (listing: WorktreeListing) => void): Promise<unknown>;
  /** Whether a session runs in the folder already. */
  runningIn(folder: string): boolean;
  /** Whether Canopy made the folder itself, and the window starts its session. */
  madeByCanopy(folder: string): boolean;
  /** The branch checked out in the folder; undefined when detached or unreadable. */
  branch(folder: string): Promise<string | undefined>;
  /** The prompt for the item, as *Start* types it; undefined when the plan is off or hasn't the item. */
  prompt(repoPath: string, item: PlanItemRef, folder: string): Promise<string | undefined>;
  start(start: WorktreeStart): void;
  /** The time in ms; `Date.now` by default. */
  now?(): number;
}

/**
 * The plan item a worktree's branch is for, by the format's names; undefined on any other branch. A keyed plan's
 * branch (`sprint-ops-1.2-…`) gives its bare id and the key, as *Start* names it (sprint 5.13).
 */
export function itemRefOf(branch: string): PlanItemRef | undefined {
  const item = branchItem(branch);
  if (item === undefined) return undefined;
  return { kind: branch.startsWith('sprint-') ? 'sprint' : 'task', ...item };
}

export class WorktreeSessions {
  /** Per repo, the folders git listed at the last read; a repo not here hasn't been read since launch. */
  readonly #seen = new Map<string, ReadonlySet<string>>();
  /** Folders a session was asked for, with when, so two adds close together start one. */
  readonly #asked = new Map<string, number>();
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly world: WorktreeSessionsWorld) {}

  /** Reads the repos every `READ_EVERY_MS` until `stop`. */
  start(): void {
    if (this.#timer !== undefined) return;
    void this.tick();
    this.#timer = setInterval(() => void this.tick(), READ_EVERY_MS);
  }

  stop(): void {
    if (this.#timer !== undefined) clearInterval(this.#timer);
    this.#timer = undefined;
  }

  /** One read of every repo that adds found worktrees at once and gives added ones a session. */
  async tick(): Promise<void> {
    const due = this.world.repos().filter((r) => r.found === 'add' && r.newWorktreeSession);
    await Promise.all(
      due.map((r) =>
        this.world
          .read(r.path, (listing) => void this.observe(r.path, listing))
          .catch(() => undefined),
      ),
    );
  }

  /**
   * What a read of the repo found, main's own or the window's: a worktree it added at once gets a session if the
   * read before didn't list it. The repo's first read only learns what's there.
   */
  observe(repoPath: string, listing: WorktreeListing): Promise<void> {
    const before = this.#seen.get(repoPath);
    this.#seen.set(repoPath, new Set(listing.listed));
    if (before === undefined) return Promise.resolve();
    const fresh = listing.added.filter((folder) => !before.has(folder));
    return this.startIn(repoPath, fresh, false);
  }

  /** The user added one of the repo's worktrees to the sidebar (the found row's *Add*, or Settings'). */
  addedByHand(repoPath: string, folder: string): Promise<void> {
    return this.startIn(repoPath, [folder], true);
  }

  /** The repo was removed: its next first read only learns again. */
  forget(repoPath: string): void {
    this.#seen.delete(repoPath);
  }

  private async startIn(
    repoPath: string,
    folders: readonly string[],
    byHand: boolean,
  ): Promise<void> {
    const repo = this.world.repos().find((r) => r.path === repoPath);
    if (repo?.newWorktreeSession !== true) return;
    const now = this.world.now?.() ?? Date.now();
    for (const [folder, at] of this.#asked)
      if (now - at >= ASKED_HOLD_MS) this.#asked.delete(folder);
    for (const folder of folders) {
      if (this.#asked.has(folder)) continue;
      if (this.world.madeByCanopy(folder) || this.world.runningIn(folder)) continue;
      this.#asked.set(folder, now);
      const branch = await this.world.branch(folder).catch(() => undefined);
      const item = branch === undefined ? undefined : itemRefOf(branch);
      const prompt =
        item === undefined
          ? undefined
          : await this.world.prompt(repoPath, item, folder).catch(() => undefined);
      // Asked again: the user may have started one meanwhile.
      if (this.world.runningIn(folder)) continue;
      this.world.start({
        repoPath,
        folder,
        ...(prompt === undefined ? {} : { prompt }),
        ...(byHand ? {} : { select: false as const }),
      });
    }
  }
}

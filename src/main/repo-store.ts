/**
 * The repos the user added, kept across restarts in `repos.json` in Canopy's app data (ADR 0008): a versioned JSON
 * file, written atomically and readable only by the user. A corrupt file is set aside, never deleted; a file from a
 * newer Canopy is left alone and nothing is saved over it.
 *
 * Version 2 (sprint 1.4) adds each repo's `worktrees` choice. A version-1 file is read as `ask` for every repo and
 * written as version 2 on the next save.
 */
import { stat } from 'node:fs/promises';

import type { Repo, RepoList, WorktreeChoice } from '../shared/api';
import { VersionedFile } from './json-file';

const VERSION = 2;

const CHOICES: readonly unknown[] = ['ask', 'always', 'never'] satisfies WorktreeChoice[];

export function isWorktreeChoice(value: unknown): value is WorktreeChoice {
  return CHOICES.includes(value);
}

interface SavedRepo {
  readonly path: string;
  readonly name: string;
  readonly worktrees: WorktreeChoice;
}

interface RepoFile {
  readonly version: number;
  /** `worktrees` is absent in version 1. */
  readonly repos: readonly (Omit<SavedRepo, 'worktrees'> & {
    readonly worktrees?: WorktreeChoice;
  })[];
}

function isSavedRepo(value: unknown, version: number): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['path'] === 'string' &&
    typeof r['name'] === 'string' &&
    (version < 2 ? true : isWorktreeChoice(r['worktrees']))
  );
}

function isRepoFile(value: unknown): value is RepoFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const version = v['version'];
  return (
    typeof version === 'number' &&
    Number.isInteger(version) &&
    version >= 1 &&
    Array.isArray(v['repos']) &&
    v['repos'].every((r: unknown) => isSavedRepo(r, version))
  );
}

/**
 * For a saved folder that is a linked worktree, the repo it belongs to; otherwise undefined. Saved worktrees are
 * folded into their repo on load (sprint 1.4, P5).
 */
export type RepoOfWorktree = (
  path: string,
) => Promise<{ readonly path: string; readonly name: string } | undefined>;

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export class RepoStore {
  #repos: SavedRepo[] = [];
  readonly #file: VersionedFile<RepoFile>;

  constructor(
    file: string,
    private readonly repoOfWorktree: RepoOfWorktree = () => Promise.resolve(undefined),
  ) {
    this.#file = new VersionedFile(file, VERSION, isRepoFile);
  }

  async load(): Promise<RepoList> {
    const loaded = await this.#file.read();
    const name = this.#file.name;
    switch (loaded.kind) {
      case 'missing':
        return { repos: [] };
      case 'unreadable':
        return { repos: [], warning: `Couldn't read ${name}; repos won't be saved.` };
      case 'newer':
        return {
          repos: [],
          warning: `${name} is from a newer version of Canopy; repos added now won't be saved.`,
        };
      case 'set-aside':
        return {
          repos: [],
          warning: `${name} couldn't be read, so it was set aside as ${loaded.aside}.`,
        };
      case 'ok':
        break;
    }
    const saved = loaded.data.repos.map((r) => ({
      path: r.path,
      name: r.name,
      worktrees: r.worktrees ?? 'ask',
    }));
    const { repos, changed } = await this.fold(saved);
    this.#repos = repos;
    if (changed) await this.save();
    return { repos: await this.list() };
  }

  /**
   * Replaces each saved linked worktree by its repo, keeping its place and choice — or drops it when the repo is
   * listed already. A folder that's gone, or that git can't read, stays as it is.
   */
  private async fold(
    saved: readonly SavedRepo[],
  ): Promise<{ repos: SavedRepo[]; changed: boolean }> {
    const repos: SavedRepo[] = [];
    let changed = false;
    for (const entry of saved) {
      const repo = (await isFolder(entry.path))
        ? await this.repoOfWorktree(entry.path).catch(() => undefined)
        : undefined;
      if (repo === undefined) {
        repos.push(entry);
        continue;
      }
      changed = true;
      const listed = [...saved, ...repos].some((r) => r.path === repo.path);
      if (!listed) repos.push({ path: repo.path, name: repo.name, worktrees: entry.worktrees });
    }
    return { repos, changed };
  }

  /** The repos, in the order they were added, each checked for a folder that's gone. */
  async list(): Promise<Repo[]> {
    return Promise.all(
      this.#repos.map(async (r) =>
        (await isFolder(r.path)) ? { ...r } : { ...r, missing: true as const },
      ),
    );
  }

  /** One repo, as `list` gives it; undefined when it isn't listed. */
  async get(path: string): Promise<Repo | undefined> {
    return (await this.list()).find((r) => r.path === path);
  }

  /** Adds a repo, asking about worktrees by default. False when it was listed already. */
  async add(repo: { readonly path: string; readonly name: string }): Promise<boolean> {
    if (this.#repos.some((r) => r.path === repo.path)) return false;
    this.#repos.push({ path: repo.path, name: repo.name, worktrees: 'ask' });
    await this.save();
    return true;
  }

  /** Sets a repo's worktree choice. False when the repo isn't listed. */
  async setWorktrees(path: string, worktrees: WorktreeChoice): Promise<boolean> {
    const index = this.#repos.findIndex((r) => r.path === path);
    const repo = this.#repos[index];
    if (repo === undefined) return false;
    if (repo.worktrees !== worktrees) {
      this.#repos[index] = { ...repo, worktrees };
      await this.save();
    }
    return true;
  }

  async remove(path: string): Promise<void> {
    const before = this.#repos.length;
    this.#repos = this.#repos.filter((r) => r.path !== path);
    if (this.#repos.length !== before) await this.save();
  }

  private save(): Promise<void> {
    const data: RepoFile = { version: VERSION, repos: this.#repos.map((r) => ({ ...r })) };
    return this.#file.write(data);
  }
}

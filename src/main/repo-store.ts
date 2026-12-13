/**
 * The repos the user added, kept across restarts in `repos.json` in Canopy's app data (ADR 0008): a versioned JSON
 * file, written atomically and readable only by the user. A corrupt file is set aside, never deleted; a file from a
 * newer Canopy is left alone and nothing is saved over it.
 *
 * Version 2 (sprint 1.4) adds each repo's `worktrees` choice. A version-1 file is read as `ask` for every repo and
 * written as version 2 on the next save.
 *
 * Version 3 (sprint 2.4, P8) adds what Canopy does with worktrees it finds in the repo's git (`found`: show them
 * greyed, add them at once, or don't show them) and the worktrees the user `added` to the sidebar or `dismissed`. An
 * older file is read as `show` with none added or dismissed, and written as version 3 on the next save. Whether the
 * repo is `collapsed` in the sidebar, and which of its folders' sessions are (`collapsedGroups`, P13), may be absent
 * in version 3: nothing collapsed.
 *
 * Version 4 (sprint 5.1, P4) adds each repo's `plan` source (ADR 0018): none, or Canopy's format at a path inside the
 * repo. An older file is read as none, and written as version 4 on the next save.
 *
 * Sprint 5.3 adds whether the repo's sessions load Canopy's `workflow` plugin. It may be absent in version 4: off. An
 * older Canopy reads the file as before and drops the field on its next save, which turns the plugin off; no version
 * change, so a file isn't refused by a Canopy one sprint older.
 *
 * Sprint 5.8 adds whether the repo's open issues are read (`issues`), the same way as `workflow`: written only when
 * on, absent means off, no version change.
 *
 * Sprint 5.2 adds two optional fields, with no new version, so a Canopy one sprint older still reads the file: where
 * the repo's sprints and tasks start from *Plans* (`startIn`), and its `setupScript`. A value that doesn't check out
 * is read as absent.
 *
 * Sprint 5.13 adds two optional fields the same way, with no new version: the repo's roadmaps beyond the first, each
 * with its key (`morePlans`), and the folder Canopy looks for roadmaps in (`planSearch`, absent for the whole repo).
 * An older Canopy reads the first plan alone and drops both on its next save. An entry that doesn't check out is
 * dropped as the file is read.
 *
 * T5-63 adds the text of the setup script's version the user turned on or last trusted (`setupTrusted`, ADR 0015
 * amended 2026-12-13), the same way, with no new version: kept only beside a `setupScript`. A script turned on before
 * it has none, so its next run asks. An older Canopy drops it on its next save, and the next run asks again.
 *
 * Sprint 5.14 (P4) added whether a worktree added to the sidebar gets a session (`newWorktreeSession`), written only
 * when off. Sprint 5.22 (P6) took it out, as no found worktree gets a session of its own: the key is ignored as the
 * file is read, whatever its value, and dropped on the next save.
 */
import { stat } from 'node:fs/promises';

import type { FoundWorktrees, Repo, RepoList, WorktreeChoice } from '../shared/api';
import type { KeyedPlanPath, PlanSource } from '../shared/plan';
import { withOptional } from '../shared/optional';
import { isStartIn, withStartIn, type PlanItemRef, type StartIn } from '../shared/start';
import { VersionedFile } from './json-file';
import { isPlanSource, planFolderProblem, readMorePlans } from './plans/plan-source';
import { isSetupPath, isSetupText } from './setup-script';

const VERSION = 4;

const NO_PLAN: PlanSource = { kind: 'none' };

const CHOICES: readonly unknown[] = ['ask', 'always', 'never'] satisfies WorktreeChoice[];

export function isWorktreeChoice(value: unknown): value is WorktreeChoice {
  return CHOICES.includes(value);
}

const FOUND: readonly unknown[] = ['show', 'add', 'hide'] satisfies FoundWorktrees[];

export function isFoundWorktrees(value: unknown): value is FoundWorktrees {
  return FOUND.includes(value);
}

/** What the user did with a worktree found in the repo's git. */
export type WorktreeMark = 'added' | 'dismissed';

interface SavedRepo {
  readonly path: string;
  readonly name: string;
  readonly worktrees: WorktreeChoice;
  readonly found: FoundWorktrees;
  /** Worktree folders shown in the sidebar as rows of their own. */
  readonly added: readonly string[];
  /** Worktree folders the user chose not to see. */
  readonly dismissed: readonly string[];
  readonly collapsed: boolean;
  readonly collapsedGroups: readonly string[];
  /** Where the repo's plan comes from (version 4). */
  readonly plan: PlanSource;
  /** Its sessions load Canopy's workflow plugin (sprint 5.3; absent means off). */
  readonly workflow: boolean;
  /** Its open issues are read through `gh` or `glab` (sprint 5.8; absent means off). */
  readonly issues: boolean;
  /** Sprint 5.2: where its sprints and tasks start, when not the app-wide choice; its setup script. */
  readonly startIn?: { readonly sprints?: StartIn; readonly tasks?: StartIn };
  readonly setupScript?: string;
  /** T5-63: the text of the setup script's version the user turned on or last trusted; only beside `setupScript`. */
  readonly setupTrusted?: string;
  /** Sprint 5.13: its roadmaps beyond the first, and where Canopy looks for roadmaps. */
  readonly morePlans?: readonly KeyedPlanPath[];
  readonly planSearch?: string;
}

/** A saved `startIn`, with each value that doesn't check out dropped; undefined when none is left. */
function readStartIn(value: unknown): SavedRepo['startIn'] {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const sprints = isStartIn(v['sprints']) ? v['sprints'] : undefined;
  const tasks = isStartIn(v['tasks']) ? v['tasks'] : undefined;
  if (sprints === undefined && tasks === undefined) return undefined;
  return {
    ...(sprints === undefined ? {} : { sprints }),
    ...(tasks === undefined ? {} : { tasks }),
  };
}

interface RepoFile {
  readonly version: number;
  /** `worktrees` is absent in version 1; `found`, `added` and `dismissed` before version 3; `plan` before 4. */
  readonly repos: readonly (Pick<SavedRepo, 'path' | 'name'> & Partial<SavedRepo>)[];
}

function isPathList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((p) => typeof p === 'string');
}

function isSavedRepo(value: unknown, version: number): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['path'] === 'string' &&
    typeof r['name'] === 'string' &&
    (version < 2 || isWorktreeChoice(r['worktrees'])) &&
    (version < 3 ||
      (isFoundWorktrees(r['found']) &&
        isPathList(r['added']) &&
        isPathList(r['dismissed']) &&
        (r['collapsed'] === undefined || typeof r['collapsed'] === 'boolean') &&
        (r['collapsedGroups'] === undefined || isPathList(r['collapsedGroups'])))) &&
    (version < 4 || isPlanSource(r['plan'])) &&
    (r['workflow'] === undefined || typeof r['workflow'] === 'boolean') &&
    (r['issues'] === undefined || typeof r['issues'] === 'boolean')
  );
}

/** A repo as the window sees it: its own settings, not the worktrees it remembers. */
function shown(r: SavedRepo): Omit<Repo, 'missing'> {
  return {
    path: r.path,
    name: r.name,
    worktrees: r.worktrees,
    found: r.found,
    collapsed: r.collapsed,
    collapsedGroups: r.collapsedGroups,
    plan: r.plan,
    ...(r.workflow ? { workflow: true } : {}),
    ...(r.issues ? { issues: true } : {}),
    ...(r.startIn === undefined ? {} : { startIn: r.startIn }),
    ...(r.setupScript === undefined ? {} : { setupScript: r.setupScript }),
    ...(r.morePlans === undefined ? {} : { morePlans: r.morePlans }),
    ...(r.planSearch === undefined ? {} : { planSearch: r.planSearch }),
  };
}

/** Sprint 5.2's optional fields of a saved repo, each kept only when it checks out. */
function optionalFields(
  r: Partial<SavedRepo>,
): Pick<SavedRepo, 'startIn' | 'setupScript' | 'setupTrusted' | 'morePlans' | 'planSearch'> {
  const startIn = readStartIn(r.startIn);
  // Sprint 5.13
  const morePlans = readMorePlans(r.plan?.kind === 'canopy' ? r.plan.path : undefined, r.morePlans);
  const search = r.planSearch;
  return {
    ...(startIn === undefined ? {} : { startIn }),
    ...(isSetupPath(r.setupScript) ? { setupScript: r.setupScript } : {}),
    // T5-63
    ...(isSetupPath(r.setupScript) && isSetupText(r.setupTrusted)
      ? { setupTrusted: r.setupTrusted }
      : {}),
    ...(morePlans.length === 0 ? {} : { morePlans }),
    ...(typeof search === 'string' && planFolderProblem(search) === undefined
      ? { planSearch: search }
      : {}),
  };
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
    /** T5-28: whether a repo's folder has an `origin` remote. */
    private readonly hasOrigin: (path: string) => Promise<boolean> = () => Promise.resolve(false),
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
    const saved = loaded.data.repos.map((r): SavedRepo => ({
      path: r.path,
      name: r.name,
      worktrees: r.worktrees ?? 'ask',
      found: r.found ?? 'show',
      added: r.added ?? [],
      dismissed: r.dismissed ?? [],
      collapsed: r.collapsed ?? false,
      collapsedGroups: r.collapsedGroups ?? [],
      plan: r.plan ?? NO_PLAN,
      workflow: r.workflow ?? false,
      issues: r.issues ?? false,
      ...optionalFields(r),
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
      if (!listed)
        repos.push({
          ...entry,
          path: repo.path,
          name: repo.name,
          added: [],
          dismissed: [],
          collapsedGroups: [],
        });
    }
    return { repos, changed };
  }

  /** The repos, in the order they were added, each checked for a folder that's gone, and for an `origin` (T5-28). */
  async list(): Promise<Repo[]> {
    return Promise.all(
      this.#repos.map(async (r) => {
        if (!(await isFolder(r.path))) return { ...shown(r), missing: true as const };
        return (await this.hasOrigin(r.path).catch(() => false))
          ? { ...shown(r), origin: true as const }
          : shown(r);
      }),
    );
  }

  /** One repo, as `list` gives it; undefined when it isn't listed. */
  async get(path: string): Promise<Repo | undefined> {
    return (await this.list()).find((r) => r.path === path);
  }

  /** Adds a repo with its worktree choice (by default, ask). False when it was listed already. */
  async add(
    repo: { readonly path: string; readonly name: string },
    worktrees: WorktreeChoice = 'ask',
  ): Promise<boolean> {
    if (this.#repos.some((r) => r.path === repo.path)) return false;
    this.#repos.push({
      path: repo.path,
      name: repo.name,
      worktrees,
      found: 'show',
      added: [],
      dismissed: [],
      collapsed: false,
      collapsedGroups: [],
      plan: NO_PLAN,
      workflow: false,
      issues: false,
    });
    await this.save();
    return true;
  }

  /** Changes a listed repo; false when it isn't listed. Saves only when something changed. */
  private async change(path: string, update: (repo: SavedRepo) => SavedRepo): Promise<boolean> {
    const index = this.#repos.findIndex((r) => r.path === path);
    const repo = this.#repos[index];
    if (repo === undefined) return false;
    const next = update(repo);
    if (JSON.stringify(next) !== JSON.stringify(repo)) {
      this.#repos[index] = next;
      await this.save();
    }
    return true;
  }

  /** Sets a repo's worktree choice. False when the repo isn't listed. */
  setWorktrees(path: string, worktrees: WorktreeChoice): Promise<boolean> {
    return this.change(path, (repo) => ({ ...repo, worktrees }));
  }

  /** Sets what Canopy does with worktrees it finds in the repo (sprint 2.4, P8). */
  setFound(path: string, found: FoundWorktrees): Promise<boolean> {
    return this.change(path, (repo) => ({ ...repo, found }));
  }

  /** Collapses or expands a repo, or with `group` one of its folders' sessions (P13). */
  setCollapsed(path: string, collapsed: boolean, group?: string): Promise<boolean> {
    return this.change(path, (repo) => {
      if (group === undefined) return { ...repo, collapsed };
      const others = repo.collapsedGroups.filter((g) => g !== group);
      return { ...repo, collapsedGroups: collapsed ? [...others, group] : others };
    });
  }

  /** Sets where a repo's plan comes from (sprint 5.1, P4); the source is checked by the caller. */
  setPlan(path: string, plan: PlanSource): Promise<boolean> {
    return this.change(path, (repo) => ({ ...repo, plan }));
  }

  // Several plans (sprint 5.13, P2)
  /** Sets a repo's roadmaps beyond the first; checked by the caller. An empty list removes the field. */
  setMorePlans(path: string, plans: readonly KeyedPlanPath[]): Promise<boolean> {
    return this.change(path, (repo) =>
      withOptional(repo, 'morePlans', plans.length === 0 ? undefined : plans),
    );
  }

  /** Sets where Canopy looks for a repo's roadmaps; checked by the caller. Undefined: the whole repo. */
  setPlanSearch(path: string, folder: string | undefined): Promise<boolean> {
    return this.change(path, (repo) => withOptional(repo, 'planSearch', folder));
  }

  /** Turns the repo's workflow plugin on or off (sprint 5.3). False when the repo isn't listed. */
  setWorkflow(path: string, workflow: boolean): Promise<boolean> {
    return this.change(path, (repo) => ({ ...repo, workflow }));
  }

  /** Turns reading the repo's open issues on or off (sprint 5.8). False when the repo isn't listed. */
  setIssues(path: string, issues: boolean): Promise<boolean> {
    return this.change(path, (repo) => ({ ...repo, issues }));
  }

  /** Whether the repo's open issues are read (sprint 5.8); false when it isn't listed. */
  issues(path: string): boolean {
    return this.#repos.find((r) => r.path === path)?.issues ?? false;
  }

  /** Whether the repo's sessions load the workflow plugin (sprint 5.3); false when it isn't listed. */
  workflow(path: string): boolean {
    return this.#repos.find((r) => r.path === path)?.workflow ?? false;
  }

  // Sprint 5.2.

  /** Sets where a repo's sprints or tasks start from *Plans*; undefined follows the app-wide choice. */
  setStartIn(
    path: string,
    kind: PlanItemRef['kind'],
    value: StartIn | undefined,
  ): Promise<boolean> {
    return this.change(path, (repo) =>
      withOptional(repo, 'startIn', withStartIn(repo.startIn, kind, value)),
    );
  }

  /**
   * Sets a repo's setup script, checked by the caller, with the text of the version the user turned on (T5-63);
   * undefined turns it off and forgets that text.
   */
  setSetupScript(path: string, script: string | undefined, trusted?: string): Promise<boolean> {
    return this.change(path, (repo) =>
      withOptional(
        withOptional(repo, 'setupScript', script),
        'setupTrusted',
        script === undefined ? undefined : trusted,
      ),
    );
  }

  /**
   * T5-63: the text of `script`'s version the user turned on or last trusted, when it's still the repo's setup script;
   * undefined otherwise.
   */
  setupTrusted(path: string, script: string): string | undefined {
    const repo = this.#repos.find((r) => r.path === path);
    return repo?.setupScript === script ? repo.setupTrusted : undefined;
  }

  /** T5-63: trusts `text` as `script`'s version, when it's still the repo's setup script; false otherwise. */
  async trustSetup(path: string, script: string, text: string): Promise<boolean> {
    if (this.#repos.find((r) => r.path === path)?.setupScript !== script) return false;
    return this.change(path, (repo) => ({ ...repo, setupTrusted: text }));
  }

  /** The worktree folders a repo's user added or dismissed; undefined when it isn't listed. */
  marks(
    path: string,
  ): { readonly added: readonly string[]; readonly dismissed: readonly string[] } | undefined {
    const repo = this.#repos.find((r) => r.path === path);
    return repo === undefined ? undefined : { added: repo.added, dismissed: repo.dismissed };
  }

  /** Marks worktree folders of a repo added or dismissed; a folder is in one list at most. */
  mark(path: string, folders: readonly string[], mark: WorktreeMark): Promise<boolean> {
    return this.change(path, (repo) => {
      const added = repo.added.filter((f) => !folders.includes(f));
      const dismissed = repo.dismissed.filter((f) => !folders.includes(f));
      return mark === 'added'
        ? { ...repo, added: [...added, ...folders], dismissed }
        : { ...repo, added, dismissed: [...dismissed, ...folders] };
    });
  }

  /** Forgets any mark on worktree folders of a repo (T1-15). */
  unmark(path: string, folders: readonly string[]): Promise<boolean> {
    return this.change(path, (repo) => ({
      ...repo,
      added: repo.added.filter((f) => !folders.includes(f)),
      dismissed: repo.dismissed.filter((f) => !folders.includes(f)),
    }));
  }

  async remove(path: string): Promise<void> {
    const before = this.#repos.length;
    this.#repos = this.#repos.filter((r) => r.path !== path);
    if (this.#repos.length !== before) await this.save();
  }

  private save(): Promise<void> {
    // `workflow` (sprint 5.3) and `issues` (sprint 5.8) are written only when on: absent means off.
    const data: RepoFile = {
      version: VERSION,
      repos: this.#repos.map(({ workflow, issues, ...r }) => ({
        ...r,
        ...(workflow ? { workflow } : {}),
        ...(issues ? { issues } : {}),
      })),
    };
    return this.#file.write(data);
  }
}

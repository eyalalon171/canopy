/**
 * The repos the user added, kept across restarts in `repos.json` in Canopy's app data (ADR 0008): a versioned JSON
 * file, written atomically and readable only by the user. A corrupt file is set aside, never deleted; a file from a
 * newer Canopy is left alone and nothing is saved over it.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { Repo, RepoList } from '../shared/api';

const VERSION = 1;

interface RepoFile {
  readonly version: number;
  readonly repos: readonly { readonly path: string; readonly name: string }[];
}

function isRepoFile(value: unknown): value is RepoFile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'number' &&
    Array.isArray(v['repos']) &&
    v['repos'].every(
      (r: unknown) =>
        typeof r === 'object' &&
        r !== null &&
        typeof (r as Record<string, unknown>)['path'] === 'string' &&
        typeof (r as Record<string, unknown>)['name'] === 'string',
    )
  );
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export class RepoStore {
  #repos: { path: string; name: string }[] = [];
  /** False when the file on disk came from a newer Canopy: it is never overwritten. */
  #writable = true;
  /** Saves run one at a time, in order. */
  #saving: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<RepoList> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { repos: [] };
      this.#writable = false;
      return { repos: [], warning: `Couldn't read ${basename(this.file)}; repos won't be saved.` };
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
    // The version first: a newer Canopy may have changed the shape, and its file must not be set aside.
    const version = (data as { version?: unknown } | null)?.version;
    if (typeof version === 'number' && version > VERSION) {
      this.#writable = false;
      return {
        repos: [],
        warning: `${basename(this.file)} is from a newer version of Canopy; repos added now won't be saved.`,
      };
    }
    if (!isRepoFile(data)) {
      const aside = `${this.file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      await rename(this.file, aside);
      return {
        repos: [],
        warning: `${basename(this.file)} couldn't be read, so it was set aside as ${basename(aside)}.`,
      };
    }
    this.#repos = data.repos.map((r) => ({ path: r.path, name: r.name }));
    return { repos: await this.list() };
  }

  /** The repos, in the order they were added, each checked for a folder that's gone. */
  async list(): Promise<Repo[]> {
    return Promise.all(
      this.#repos.map(async (r) =>
        (await isFolder(r.path)) ? { ...r } : { ...r, missing: true as const },
      ),
    );
  }

  async add(repo: Repo): Promise<void> {
    if (this.#repos.some((r) => r.path === repo.path)) return;
    this.#repos.push({ path: repo.path, name: repo.name });
    await this.save();
  }

  async remove(path: string): Promise<void> {
    const before = this.#repos.length;
    this.#repos = this.#repos.filter((r) => r.path !== path);
    if (this.#repos.length !== before) await this.save();
  }

  private save(): Promise<void> {
    if (!this.#writable) return Promise.resolve();
    const data: RepoFile = { version: VERSION, repos: this.#repos.map((r) => ({ ...r })) };
    const text = `${JSON.stringify(data, null, 2)}\n`;
    const next = this.#saving.then(async () => {
      // Write a temporary file and rename it over the old one, so a crash never leaves half a file.
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
      const temp = join(dirname(this.file), `.${basename(this.file)}.${randomUUID()}.tmp`);
      await writeFile(temp, text, { mode: 0o600 });
      await rename(temp, this.file);
    });
    // One failed save mustn't block the ones after it.
    this.#saving = next.catch(() => undefined);
    return next;
  }
}

/**
 * One versioned JSON file in Canopy's app data, with the rules of ADR 0008: written to a temporary file and renamed
 * over the old one (0600, in a 0700 folder); a corrupt file is set aside, never deleted; a file from a newer Canopy is
 * left alone and nothing is ever saved over it.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export type Loaded<T> =
  /** No file yet: start empty. */
  | { readonly kind: 'missing' }
  | { readonly kind: 'ok'; readonly data: T }
  /** It couldn't be read (e.g. permissions): start empty and don't write over it. */
  | { readonly kind: 'unreadable' }
  /** A newer Canopy wrote it: start empty and don't write over it. */
  | { readonly kind: 'newer' }
  /** Not JSON of the expected shape: renamed to `aside`. */
  | { readonly kind: 'set-aside'; readonly aside: string };

export class VersionedFile<T> {
  /** False when the file on disk must not be overwritten (`unreadable`, `newer`). */
  #writable = true;
  /** Writes run one at a time, in order. */
  #saving: Promise<void> = Promise.resolve();

  constructor(
    readonly path: string,
    /** The version this Canopy writes. */
    readonly version: number,
    /** Whether `data` is a file this Canopy can read: any version from 1 to `version`. */
    private readonly isShape: (data: unknown) => data is T,
  ) {}

  get name(): string {
    return basename(this.path);
  }

  async read(): Promise<Loaded<T>> {
    let text: string;
    try {
      text = await readFile(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'missing' };
      this.#writable = false;
      return { kind: 'unreadable' };
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
    // The version first: a newer Canopy may have changed the shape, and its file must not be set aside.
    const version = (data as { version?: unknown } | null)?.version;
    if (typeof version === 'number' && version > this.version) {
      this.#writable = false;
      return { kind: 'newer' };
    }
    if (!this.isShape(data)) {
      const aside = `${this.path}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      await rename(this.path, aside);
      return { kind: 'set-aside', aside: basename(aside) };
    }
    return { kind: 'ok', data };
  }

  /** Saves `data` (which should carry `version`), after any save still running. Does nothing when not writable. */
  write(data: unknown): Promise<void> {
    if (!this.#writable) return Promise.resolve();
    const text = `${JSON.stringify(data, null, 2)}\n`;
    const next = this.#saving.then(async () => {
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
      const temp = join(dirname(this.path), `.${this.name}.${randomUUID()}.tmp`);
      await writeFile(temp, text, { mode: 0o600 });
      await rename(temp, this.path);
    });
    // One failed save mustn't block the ones after it.
    this.#saving = next.catch(() => undefined);
    return next;
  }

  /** Resolves once every save started so far has finished. */
  flush(): Promise<void> {
    return this.#saving;
  }
}

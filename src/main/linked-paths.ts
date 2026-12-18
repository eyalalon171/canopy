/**
 * A path compared with a session's folder (T7-52, the class `linked-paths`): both sides resolved first, as the disk has
 * them. The folder Canopy keeps may go through a link (macOS's `/var` and `/tmp` are links into `/private`) while a
 * hook names a file by its real path, or the other way round; compared as written, a file inside the folder reads as
 * outside it. *Fly*'s running line (T7-43), *Activity*'s files (T7-45), the batch's ownership warnings and the
 * adapter's request screen all compare through here.
 */
import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

/**
 * An absolute path as the system resolves it: step by step from the root, each link followed as it's met, so a `..`
 * after a link climbs from where the link leads, as the shell's does. Steps past the last that exists are kept as
 * named (a file about to be written).
 */
export function realPath(path: string): string {
  let at: string = sep;
  for (const step of path.split(/[/\\]+/)) {
    if (step === '' || step === '.') continue;
    if (step === '..') {
      at = dirname(at);
      continue;
    }
    const next = join(at, step);
    try {
      at = realpathSync(next);
    } catch {
      at = next;
    }
  }
  return at;
}

/**
 * `path`, absolute, relative to `folder` when it lies inside it, both resolved; undefined for the folder itself, a
 * path outside it, a relative path, or no folder. A name inside it that starts with `..` (`..x`) is inside.
 */
export function pathInside(path: string, folder: string | undefined): string | undefined {
  if (folder === undefined || !isAbsolute(path) || !isAbsolute(folder)) return undefined;
  const inside = relative(realPath(folder), realPath(path));
  if (inside === '' || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    return undefined;
  return inside;
}

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { pathInside, realPath } from './linked-paths';

let base: string | undefined;
afterEach(() => {
  if (base !== undefined) rmSync(base, { recursive: true, force: true });
  base = undefined;
});

/** `base/real/repo` with a file in it, `base/linked` a link to `base/real`, and `base/other` beside them. */
function linked() {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-linked-')));
  mkdirSync(join(base, 'real', 'repo', 'src'), { recursive: true });
  writeFileSync(join(base, 'real', 'repo', 'src', 'a.ts'), '');
  mkdirSync(join(base, 'other'));
  symlinkSync(join(base, 'real'), join(base, 'linked'));
  return { real: join(base, 'real', 'repo'), viaLink: join(base, 'linked', 'repo'), base };
}

describe('pathInside (T7-52)', () => {
  it('reads a path inside the folder relative to it, and nothing outside', () => {
    expect(pathInside('/w/repo/src/a.ts', '/w/repo')).toBe(join('src', 'a.ts'));
    expect(pathInside('/w/repo/src/./b/../a.ts', '/w/repo/')).toBe(join('src', 'a.ts'));
    expect(pathInside('/w/repo-other/a.ts', '/w/repo')).toBeUndefined();
    expect(pathInside('/w/repo/../x/a.ts', '/w/repo')).toBeUndefined();
    expect(pathInside('/w/repo', '/w/repo')).toBeUndefined();
    expect(pathInside('/w', '/w/repo')).toBeUndefined();
    expect(pathInside('src/a.ts', '/w/repo')).toBeUndefined();
    expect(pathInside('/w/repo/a.ts', 'repo')).toBeUndefined();
    expect(pathInside('/w/repo/a.ts', undefined)).toBeUndefined();
  });

  it('keeps a name inside the folder that starts with `..` (T7-45)', () => {
    expect(pathInside('/w/repo/..x', '/w/repo')).toBe('..x');
    expect(pathInside('/w/repo/..x/a.ts', '/w/repo')).toBe(join('..x', 'a.ts'));
  });

  it('reads a path inside a linked folder, whichever side goes through the link', () => {
    const f = linked();
    expect(pathInside(join(f.real, 'src', 'a.ts'), f.viaLink)).toBe(join('src', 'a.ts'));
    expect(pathInside(join(f.viaLink, 'src', 'a.ts'), f.real)).toBe(join('src', 'a.ts'));
    // A file not on disk yet, in a folder that isn't either.
    expect(pathInside(join(f.viaLink, 'new', 'c.ts'), f.real)).toBe(join('new', 'c.ts'));
    expect(pathInside(join(f.real, 'new', 'c.ts'), f.viaLink)).toBe(join('new', 'c.ts'));
    // Outside it, and the folder itself.
    expect(pathInside(join(f.base, 'other', 'b.ts'), f.viaLink)).toBeUndefined();
    expect(pathInside(join(f.base, 'linked', 'x.ts'), f.viaLink)).toBeUndefined();
    expect(pathInside(f.real, f.viaLink)).toBeUndefined();
  });
});

describe('realPath (T7-52)', () => {
  it('follows each link as it meets it, and keeps steps past the last that exists', () => {
    const f = linked();
    expect(realPath(join(f.viaLink, 'src', 'a.ts'))).toBe(join(f.real, 'src', 'a.ts'));
    expect(realPath(join(f.viaLink, 'new', 'c.ts'))).toBe(join(f.real, 'new', 'c.ts'));
    // A `..` after the link climbs from where it leads: `linked/repo/..` is `real`, not `linked`.
    expect(realPath(join(f.viaLink, '..', 'repo'))).toBe(f.real);
  });
});

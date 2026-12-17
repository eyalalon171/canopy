import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { filesReadBy } from '../vitest.config';

// A repo of its own: `src/` holds the test and its stylesheet, `src/fixture/` a folder of fixtures, `assets/` a
// sibling folder.
const root = mkdtempSync(join(tmpdir(), 'canopy-vitest-config-'));
const src = join(root, 'src');
const test = join(src, 'look.test.ts');
const styles = join(src, 'styles.css');
const fixtures = [join(src, 'fixture', 'a.json'), join(src, 'fixture', 'deep', 'b.json')];
const logo = join(root, 'assets', 'logo.svg');
for (const file of [test, styles, ...fixtures, logo]) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, '');
}

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const read = (code: string): string[] => filesReadBy(code, test).sort();

describe('filesReadBy', () => {
  it('names a file the test names in its own folder (T4-37)', () => {
    expect(read("readFileSync(new URL('styles.css', import.meta.url))")).toEqual([styles]);
    expect(read("const name = 'styles.css';")).toEqual([styles]);
  });

  it('follows join and resolve of the test’s own folder (T4-43)', () => {
    expect(read("join(import.meta.dirname, 'fixture', 'a.json')")).toEqual([fixtures[0]]);
    expect(read("resolve(__dirname, '..', 'assets')")).toEqual([logo]);
  });

  it('follows new URL of a path beside the test, a folder or above it (T4-53)', () => {
    expect(read("new URL('fixture/a.json', import.meta.url)")).toEqual([fixtures[0]]);
    expect(read('new URL("../assets/logo.svg", import.meta.url)')).toEqual([logo]);
    expect(read("new URL(\n  'fixture/',\n  import.meta.url,\n)")).toEqual([...fixtures].sort());
  });

  it('leaves out what it can’t read, or what would lead every change to the test', () => {
    expect(read('new URL(name, import.meta.url)')).toEqual([]);
    expect(read("new URL('fixture/missing.json', import.meta.url)")).toEqual([]);
    expect(read("new URL('fixture/a.json', base)")).toEqual([]);
    expect(read("new URL('./', import.meta.url)")).toEqual([]);
    expect(read("new URL('../', import.meta.url)")).toEqual([]);
  });
});

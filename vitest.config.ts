import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * A path a test builds from its own folder and string literals alone: `join(import.meta.dirname, '..', 'fixture')`, or
 * `resolve(__dirname, 'fixture')` (T4-43). Any other argument (a variable, a template) leaves it out.
 */
const BUILT_PATH =
  /\b(?:join|resolve)\(\s*(?:import\.meta\.dirname|__dirname)((?:\s*,\s*(?:'[^'\n]*'|"[^"\n]*"))*)\s*,?\s*\)/g;

/** The files under `folder`, at any depth, but none under `node_modules` or `.git`. */
function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter(
      (file) =>
        !relative(folder, file)
          .split(sep)
          .some((part) => part === 'node_modules' || part === '.git'),
    );
}

/**
 * A path a test builds from its own module's URL and one string literal: `new URL('styles.css', import.meta.url)`, or
 * `new URL('../fixture/', import.meta.url)` (T4-53). A variable or a template in its place leaves it out.
 */
const URL_PATH = /\bnew URL\(\s*(?:'([^'\n]*)'|"([^"\n]*)")\s*,\s*import\.meta\.url\s*,?\s*\)/g;

/**
 * The files a test at `id` reads from disk, as its code names them: each quoted file name that exists in the test's
 * own folder (T4-37), and each path it builds from its own folder and literals (`join`, `resolve`: T4-43; `new URL`:
 * T4-53): a file as itself, and a folder as every file under it, unless the folder holds the test (a repo's root, a
 * source folder), which would make every change lead to it.
 */
export function filesReadBy(code: string, id: string): string[] {
  const folder = dirname(id);
  const files = new Set<string>();
  for (const [, name = ''] of code.matchAll(/['"`]([\w.-]+\.\w+)['"`]/g)) {
    const file = join(folder, name);
    if (existsSync(file) && statSync(file).isFile()) files.add(file);
  }
  const built = [
    ...[...code.matchAll(BUILT_PATH)].map(([, args = '']) =>
      [...args.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2] ?? ''),
    ),
    ...[...code.matchAll(URL_PATH)].map((m) => [m[1] ?? m[2] ?? '']),
  ];
  for (const parts of built) {
    const path = resolve(folder, ...parts);
    if (!existsSync(path)) continue;
    if (statSync(path).isFile()) {
      files.add(path);
    } else if (relative(path, folder).startsWith('..')) {
      for (const file of filesUnder(path)) files.add(file);
    }
  }
  return [...files];
}

/**
 * `vitest related` finds a test through the module graph, so a file the test reads from disk (a fixture, or a source
 * read as text) never leads to it: a changed `checks.fixture.json` found "No affected test files" (T4-37). This adds
 * each file `filesReadBy` names as a watched file of the test, which `related` walks as an edge. The test's code is
 * unchanged.
 */
function readFilesAsEdges(): Plugin {
  return {
    name: 'canopy:read-files-as-edges',
    transform(code, id) {
      if (!id.endsWith('.test.ts')) return null;
      for (const file of filesReadBy(code, id)) this.addWatchFile(file);
      return null;
    },
  };
}

export default defineConfig({
  plugins: [readFilesAsEdges()],
  test: {
    include: ['src/**/*.test.ts', 'tools/*/src/**/*.test.ts', 'scripts/*.test.ts'],
  },
});

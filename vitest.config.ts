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
 * `vitest related` finds a test through the module graph, so a file the test reads from disk (a fixture, or a source
 * read as text) never leads to it: a changed `checks.fixture.json` found "No affected test files" (T4-37). This adds
 * each file a test names by a quoted literal, and that exists in the test's own folder, as a watched file of the test,
 * which `related` walks as an edge. A path the test builds from its own folder and literals (T4-43) counts too: a file
 * as itself, and a folder as every file under it, unless the folder holds the test (a repo's root, a source folder),
 * which would make every change lead to it. The test's code is unchanged.
 */
function readFilesAsEdges(): Plugin {
  return {
    name: 'canopy:read-files-as-edges',
    transform(code, id) {
      if (!id.endsWith('.test.ts')) return null;
      const folder = dirname(id);
      for (const [, name = ''] of code.matchAll(/['"`]([\w.-]+\.\w+)['"`]/g)) {
        const file = join(folder, name);
        if (existsSync(file) && statSync(file).isFile()) this.addWatchFile(file);
      }
      for (const [, args = ''] of code.matchAll(BUILT_PATH)) {
        const parts = [...args.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2] ?? '');
        const path = resolve(folder, ...parts);
        if (!existsSync(path)) continue;
        if (statSync(path).isFile()) {
          this.addWatchFile(path);
        } else if (relative(path, folder).startsWith('..')) {
          for (const file of filesUnder(path)) this.addWatchFile(file);
        }
      }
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

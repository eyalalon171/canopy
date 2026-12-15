import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * `vitest related` finds a test through the module graph, so a file the test reads from disk (a fixture, or a source
 * read as text) never leads to it: a changed `checks.fixture.json` found "No affected test files" (T4-37). This adds
 * each file a test names by a quoted literal, and that exists in the test's own folder, as a watched file of the test,
 * which `related` walks as an edge. The test's code is unchanged.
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

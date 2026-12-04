/**
 * node-pty's macOS prebuilds ship `spawn-helper` without the execute bit, so every spawn fails with
 * "posix_spawnp failed" (T1-2, sprint 0.2 Log). Runs after install; restores the bit, or says why it couldn't.
 */
import { chmodSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

if (process.platform === 'darwin') {
  const require = createRequire(import.meta.url);
  let root: string | undefined;
  try {
    root = dirname(require.resolve('node-pty/package.json'));
  } catch {
    // node-pty isn't installed (e.g. a production install without it): nothing to fix.
  }
  for (const arch of root === undefined ? [] : ['darwin-arm64', 'darwin-x64']) {
    const helper = join(root ?? '', 'prebuilds', arch, 'spawn-helper');
    if (!existsSync(helper)) continue;
    const mode = statSync(helper).mode;
    if ((mode & 0o111) === 0o111) continue;
    try {
      chmodSync(helper, mode | 0o755);
      console.log(`canopy: made node-pty's ${arch}/spawn-helper executable`);
    } catch (error) {
      console.error(
        `canopy: couldn't make ${helper} executable (${String(error)}); terminals won't start. Run: chmod +x "${helper}"`,
      );
      process.exitCode = 1;
    }
  }
}

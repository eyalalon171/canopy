/**
 * Runs the end-to-end tests against the packaged app in `dist/` instead of `out/` (sprint 4.1, P8): the build
 * `pnpm dist` made for this machine. Extra arguments go to Playwright, e.g. `pnpm e2e:packaged --grep shells`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '..', 'dist');
const executable =
  process.platform === 'darwin'
    ? join(
        dist,
        process.arch === 'arm64' ? 'mac-arm64' : 'mac',
        'Canopy.app',
        'Contents',
        'MacOS',
        'Canopy',
      )
    : join(dist, process.arch === 'arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked', 'canopy');

if (!existsSync(executable)) {
  console.error(`canopy: no packaged app at ${executable}. Run \`pnpm dist\` first.`);
  process.exit(1);
}
const result = spawnSync('pnpm', ['exec', 'playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, CANOPY_E2E_APP: executable },
});
process.exit(result.status ?? 1);

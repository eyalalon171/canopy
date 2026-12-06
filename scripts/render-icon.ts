/**
 * Renders `build/icon.svg` into `build/icon.png` (1024 px, Linux and the source electron-builder falls back on) and, on
 * macOS, `build/icon.icns` (sprint 4.1, P11). Run by hand after changing the drawing; both files are committed.
 * Uses Playwright's Chromium (`pnpm exec playwright install chromium`), or the one in `CHROMIUM` if set.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { chromium } from '@playwright/test';

const build = resolve(import.meta.dirname, '..', 'build');
const svg = readFileSync(join(build, 'icon.svg'), 'utf8');
const executablePath = process.env['CHROMIUM'];
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });

async function render(size: number, path: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${String(size)}px;height:${String(size)}px}</style>${svg}`,
  );
  await page.screenshot({ path, omitBackground: true });
  await page.close();
}

await render(1024, join(build, 'icon.png'));
if (process.platform === 'darwin') {
  const work = mkdtempSync(join(tmpdir(), 'canopy-icon-'));
  const iconset = join(work, 'icon.iconset');
  execFileSync('mkdir', [iconset]);
  for (const size of [16, 32, 128, 256, 512]) {
    await render(size, join(iconset, `icon_${String(size)}x${String(size)}.png`));
    await render(size * 2, join(iconset, `icon_${String(size)}x${String(size)}@2x.png`));
  }
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', join(build, 'icon.icns')]);
  rmSync(work, { recursive: true, force: true });
}
await browser.close();

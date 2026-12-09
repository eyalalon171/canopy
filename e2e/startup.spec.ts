/**
 * A failed startup says why and quits (T1-13), rather than running on with no window and nothing logged. The built
 * app is started hidden with an app data folder too long for its hook socket (sprint 5.2's failure): it has to exit
 * with an error, naming the step. Started directly rather than through Playwright, which waits for a window that never
 * comes; hidden, so Canopy writes to stderr only and no error box opens on the screen.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { PACKAGED, ROOT } from './app';

let work = '';

test.beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'cnp-start-'));
});

test.afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

interface Exit {
  readonly code: number | null;
  readonly stderr: string;
}

/** Starts the built app with `env` added, and resolves when it exits; rejects if it is still running after `ms`. */
function runUntilExit(env: Record<string, string>, ms: number): Promise<Exit> {
  const inherited: Record<string, string> = {};
  // As `launchCanopy`: never a running Canopy's dev server, nor Claude Code's own variables.
  for (const [key, value] of Object.entries(process.env)) {
    if (
      value !== undefined &&
      key !== 'CLAUDECODE' &&
      !key.startsWith('CLAUDE_CODE_') &&
      key !== 'ELECTRON_RENDERER_URL' &&
      key !== 'ELECTRON_RUN_AS_NODE'
    )
      inherited[key] = value;
  }
  const electron = createRequire(import.meta.url)('electron') as string;
  const child =
    PACKAGED === ''
      ? spawn(electron, ['.'], { cwd: ROOT, env: { ...inherited, ...env } })
      : spawn(PACKAGED, [], { env: { ...inherited, ...env } });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Canopy was still running after ${String(ms)} ms. stderr:\n${stderr}`));
    }, ms);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

test('startup: an app data folder too long for the hook socket says why and quits', async () => {
  // Past the 103 bytes a Unix socket's path may take, once `run/hooks-<pid>.sock` is added.
  const data = join(work, 'a'.repeat(100));
  mkdirSync(data);
  const { code, stderr } = await runUntilExit(
    { CANOPY_USER_DATA_DIR: data, CANOPY_HIDE_WINDOW: '1', SHELL: '/bin/sh' },
    30_000,
  );
  expect(code).toBe(1);
  expect(stderr).toContain("Canopy couldn't start.");
  expect(stderr).toContain(
    'While opening the hook socket: hook socket path is too long for a Unix socket',
  );
});

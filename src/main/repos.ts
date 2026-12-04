import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';

import type { PickRepoResult } from '../shared/api';

const run = promisify(execFile);

/** A folder is accepted when git says it's inside a working tree; the repo is that tree's top folder. */
export async function checkRepo(folder: string): Promise<PickRepoResult> {
  try {
    const { stdout } = await run('git', ['-C', folder, 'rev-parse', '--show-toplevel'], {
      timeout: 5000,
    });
    const path = stdout.trim();
    return { kind: 'picked', repo: { path, name: basename(path) } };
  } catch {
    return { kind: 'refused', reason: `${basename(folder)} isn't a git repository.` };
  }
}

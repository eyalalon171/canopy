/** The workflow plugin through the Claude adapter (sprint 5.3): `--plugin-dir` only for a repo that has it on. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { checkClaudeArgs } from './args';
import { createClaudeAdapter } from './index';

const SESSION = 'b6f1c7e2-5d3a-4c1e-9f0a-2b8d4e6f8a10';

describe('the workflow plugin in the Claude adapter', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  });

  const prepared = async (workflowPlugin: string | undefined) => {
    dir = mkdtempSync(join(tmpdir(), 'canopy-workflow-'));
    const adapter = createClaudeAdapter({ registryDir: dir });
    await adapter.prepare({
      runDir: dir,
      socketPath: join(dir, 'h.sock'),
      ...(workflowPlugin === undefined ? {} : { workflowPlugin }),
    });
    return adapter;
  };

  it('passes --plugin-dir to new and reopened sessions of a repo with it on', async () => {
    const adapter = await prepared('/app/plugin');
    const fresh = adapter.launch(SESSION, {}, { workflow: true }).args;
    expect(fresh.slice(4, 6)).toEqual(['--plugin-dir', '/app/plugin']);
    const reopened = adapter.launch(SESSION, {}, { resume: 'c1', workflow: true }).args;
    expect(reopened).toEqual([
      '--settings',
      expect.any(String),
      '--resume',
      'c1',
      '--plugin-dir',
      '/app/plugin',
    ]);
  });

  it('passes nothing when the repo has it off, or when the run has no plugin', async () => {
    const adapter = await prepared('/app/plugin');
    expect(adapter.launch(SESSION, {}).args).not.toContain('--plugin-dir');
    expect(adapter.launch(SESSION, {}, { workflow: false }).args).not.toContain('--plugin-dir');
    const without = await prepared(undefined);
    expect(without.launch(SESSION, {}, { workflow: true }).args).not.toContain('--plugin-dir');
  });

  it("allows the user's own --plugin-dir in the extra arguments", () => {
    expect(checkClaudeArgs(['--plugin-dir', '/mine'])).toBeUndefined();
  });
});

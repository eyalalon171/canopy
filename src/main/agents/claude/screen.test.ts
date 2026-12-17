import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { screenRequest } from './screen';

// Sprint 7.4 (P4): each rule with cases on both sides, in a real folder so symlinks resolve as they do for a session.
let root: string;
let worktree: string;
let elsewhere: string;

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'canopy-screen-')));
  worktree = join(root, 'repo-wt');
  elsewhere = join(root, 'other');
  mkdirSync(join(worktree, 'src'), { recursive: true });
  mkdirSync(join(worktree, '.git'), { recursive: true });
  mkdirSync(elsewhere);
  writeFileSync(join(worktree, 'src', 'a.ts'), 'a');
  writeFileSync(join(elsewhere, 'secret.txt'), 's');
  symlinkSync(elsewhere, join(worktree, 'out-link')); // a link that leads out
  symlinkSync(join(worktree, 'src'), join(elsewhere, 'in-link')); // a link from outside that leads in
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function req(tool: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    hook_event_name: 'PermissionRequest',
    tool_name: tool,
    tool_input: input,
    cwd: worktree,
    ...extra,
  };
}

const inside = (tool: string, input: Record<string, unknown>, extra?: Record<string, unknown>) =>
  screenRequest(req(tool, input, extra), worktree).inside;

const reason = (tool: string, input: Record<string, unknown>) => {
  const s = screenRequest(req(tool, input), worktree);
  return s.inside ? undefined : s.reason;
};

describe('the screen: file tools', () => {
  it('lets a path inside the worktree in, relative or absolute, new or not', () => {
    expect(inside('Edit', { file_path: join(worktree, 'src', 'a.ts') })).toBe(true);
    expect(inside('Write', { file_path: join(worktree, 'src', 'new', 'b.ts') })).toBe(true);
    expect(inside('Read', { file_path: 'src/a.ts' })).toBe(true);
    expect(inside('NotebookEdit', { notebook_path: join(worktree, 'n.ipynb') })).toBe(true);
    expect(inside('Glob', { pattern: '**/*.ts' })).toBe(true); // no path: the session's folder
    expect(inside('Grep', { pattern: 'x', path: 'src' })).toBe(true);
  });

  it('keeps a path outside, in .git, through a symlink out, or by a .. that leaves', () => {
    expect(reason('Edit', { file_path: join(elsewhere, 'secret.txt') })).toContain(
      'outside the session',
    );
    expect(reason('Write', { file_path: join(worktree, '.git', 'config') })).toContain('.git');
    expect(reason('Read', { file_path: join(worktree, 'out-link', 'secret.txt') })).toContain(
      'outside',
    );
    expect(reason('Edit', { file_path: join(worktree, 'out-link', 'new.txt') })).toContain(
      'outside',
    );
    expect(reason('Read', { file_path: '../other/secret.txt' })).toContain('outside');
    expect(reason('Grep', { pattern: 'x', path: '/etc' })).toContain('outside');
    expect(reason('Read', { file_path: '~/.ssh/id_rsa' })).toContain('home folder');
    expect(reason('Edit', {})).toContain('names no path');
  });

  it('follows a link from outside that leads in', () => {
    expect(inside('Read', { file_path: join(elsewhere, 'in-link', 'a.ts') })).toBe(true);
  });

  it('keeps a .. that stays inside in', () => {
    expect(inside('Read', { file_path: 'src/../src/a.ts' })).toBe(true);
  });
});

describe('the screen: Bash', () => {
  const bash = (command: string) => screenRequest(req('Bash', { command }), worktree);

  it('lets a local command in', () => {
    for (const command of [
      'pnpm exec vitest related --run src/a.ts',
      'pnpm test',
      'git status && git diff --stat',
      'git add -A && git commit -m "fix: a thing"',
      'ls -la src | head -20',
      'rm src/a.ts',
      'node scripts/x.mjs > out.txt 2>&1',
      'cat src/a.ts 2>/dev/null',
      `cd ${worktree}/src && ls`,
      'A=1 pnpm build',
      'git -C . log --oneline -5',
    ])
      expect(bash(command), command).toEqual({ inside: true });
  });

  it('keeps the network out', () => {
    for (const [command, words] of [
      ['git push origin HEAD', 'git push'],
      ['git status; git fetch', 'git fetch'],
      ['git pull --rebase', 'git pull'],
      ['git remote -v', 'git remote'],
      ['git -C . push', 'git push'],
      ['gh pr view 1', 'gh'],
      ['glab mr list', 'glab'],
      ['curl -s https://example.com', 'curl'],
      ['wget x', 'wget'],
      ['ssh host', 'ssh'],
      ['scp a b:', 'scp'],
      ['rsync -a a b', 'rsync'],
      ['nc -l 1', 'nc'],
      ['npm publish', 'npm publish'],
      ['pnpm install', 'pnpm install'],
      ['pnpm add left-pad', 'pnpm add'],
      ['yarn add x', 'yarn add'],
      ['ls && /usr/bin/curl x', 'curl'],
    ] as const)
      expect(bash(command), command).toMatchObject({
        inside: false,
        reason: expect.stringContaining(words) as unknown,
      });
  });

  it('keeps the destructive commands out', () => {
    for (const command of [
      'sudo ls',
      'rm -rf src',
      'rm -f src/a.ts',
      'rm -r src',
      'rm --recursive src',
      'git reset --hard HEAD~1',
      'git clean -fdx',
      'git branch -D old',
      'git push --force',
      'git worktree remove ../x',
      'chmod +x a.sh',
      'chown me a',
    ])
      expect(bash(command).inside, command).toBe(false);
  });

  it('keeps a path outside the worktree out', () => {
    expect(bash('cat /etc/passwd')).toMatchObject({ inside: false });
    expect(bash('ls ~')).toMatchObject({
      inside: false,
      reason: expect.stringContaining('home') as unknown,
    });
    expect(bash('cat ../other/secret.txt')).toMatchObject({ inside: false });
    expect(bash('cp src/a.ts --target-directory=/tmp')).toMatchObject({ inside: false });
    expect(bash('echo hi > /tmp/x')).toMatchObject({ inside: false });
    expect(bash('echo hi >> ../x')).toMatchObject({ inside: false });
    expect(bash('cat out-link/secret.txt')).toMatchObject({ inside: false }); // an existing file through a link out
    expect(bash('cat ./out-link/../src/a.ts')).toMatchObject({ inside: false }); // a .. through a link out
  });

  it("keeps what it can't read out", () => {
    for (const command of [
      'echo $(git push)',
      'echo `whoami`',
      'eval "git push"',
      'bash -c "git push"',
      'sh -c ls',
      'cat <<EOF\nx\nEOF',
      'diff <(ls) <(ls src)',
      'echo $HOME',
      'xargs rm < list',
      'echo "unclosed',
    ])
      expect(bash(command).inside, command).toBe(false);
  });
});

describe('the screen: the rest', () => {
  it('lets a question in', () => {
    expect(inside('AskUserQuestion', { questions: [] })).toBe(true);
  });

  it('keeps a plan, the web, MCP tools, a subagent and unknown tools out', () => {
    expect(reason('ExitPlanMode', { plan: 'x' })).toContain('plan');
    expect(reason('WebFetch', { url: 'https://x' })).toContain('network');
    expect(reason('WebSearch', { query: 'x' })).toContain('network');
    expect(reason('mcp__canopy__merge', {})).toContain('MCP');
    expect(reason('Frobnicate', {})).toContain("doesn't know");
    expect(inside('Read', { file_path: 'src/a.ts' }, { agent_id: 'a1' })).toBe(false);
  });

  it('keeps a session whose folder is outside its worktree out', () => {
    expect(inside('Read', { file_path: 'a.ts' }, { cwd: elsewhere })).toBe(false);
  });
});

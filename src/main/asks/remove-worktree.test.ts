import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { commit, sh, useTempRepo } from '../test-git';
import { copyLocalFiles } from '../worktree-local-files';
import { listWorktrees } from '../worktrees';
import { ranBy, type AskHow } from './list';
import {
  checkRemovable,
  DELETE_BRANCH,
  DELETE_REMOTE,
  gitRun,
  linksInto,
  ORIGIN_GONE,
  pushSaid,
  rebuildable,
  removeAsk,
  sameIn,
  type PrMerged,
  type RemoveWorld,
} from './remove-worktree';

const paths = useTempRepo();
const BRANCH = 'task-t1-thing';

/** A linked worktree on BRANCH with one commit of its own; `merged` moves origin/main onto it. */
function worktree(merged: boolean): string {
  const folder = join(paths.dir, `app-${BRANCH}`);
  sh(paths.repo, 'worktree', 'add', '-q', '-b', BRANCH, folder);
  commit(folder, 'work');
  const base = sh(paths.repo, 'rev-parse', 'main');
  sh(
    paths.repo,
    'update-ref',
    'refs/remotes/origin/main',
    merged ? sh(folder, 'rev-parse', 'HEAD') : base,
  );
  writeFileSync(join(paths.repo, '.gitignore'), '');
  return folder;
}

function world(overrides: Partial<RemoveWorld> = {}) {
  const ended: string[] = [];
  /** T5-104: how the ask ran, as each end heard it. */
  const hows: (AskHow | undefined)[] = [];
  const forgotten: string[] = [];
  const asked: string[] = [];
  const w: RemoveWorld = {
    listWorktrees,
    git: gitRun,
    linksInto,
    prMerged: (_repo, branch): Promise<PrMerged> => {
      asked.push(branch);
      return Promise.resolve('off');
    },
    running: () => Promise.resolve([]),
    endSession: (id, how) => {
      ended.push(id);
      hows.push(how);
      return Promise.resolve();
    },
    forget: (_repo, folder) => {
      forgotten.push(folder);
      return Promise.resolve();
    },
    ...overrides,
  };
  return { w, ended, hows, forgotten, asked };
}

describe('remove_worktree: its checks, in order', () => {
  it('refuses a worktree with uncommitted changes', async () => {
    const folder = worktree(true);
    writeFileSync(join(folder, 'work'), 'changed');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain(
      'uncommitted or untracked changes (work)',
    );
  });

  it('refuses a worktree with an untracked file', async () => {
    const folder = worktree(true);
    writeFileSync(join(folder, 'notes.txt'), 'mine');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(notes.txt)');
  });

  it('refuses a tracked file’s edit hidden from git status by skip-worktree or assume-unchanged, naming it (T5-60)', async () => {
    const folder = worktree(true);
    sh(folder, 'update-index', '--skip-worktree', 'work');
    writeFileSync(join(folder, 'work'), 'changed, unseen');
    expect(sh(folder, 'status', '--porcelain', '--untracked-files=all')).toBe('');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain(
      'marked skip-worktree or assume-unchanged (work): their edits would be lost',
    );

    sh(folder, 'update-index', '--no-skip-worktree', 'work');
    sh(folder, 'checkout', '--', 'work');
    commit(folder, 'two');
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
    sh(folder, 'update-index', '--assume-unchanged', 'two');
    writeFileSync(join(folder, 'two'), 'changed, unseen');
    expect(sh(folder, 'status', '--porcelain', '--untracked-files=all')).toBe('');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(two)');
  });

  it('takes a skip-worktree file a sparse checkout left off the disk (T5-60)', async () => {
    const folder = worktree(true);
    sh(folder, 'update-index', '--skip-worktree', 'work');
    rmSync(join(folder, 'work'));
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toMatchObject({ folder });
  });

  it('refuses a branch not merged, saying the PR is not asked when Issues is off', async () => {
    worktree(false);
    const { w, asked } = world();
    const reason = await checkRemovable(w, paths.repo, BRANCH);
    expect(reason).toContain(`${BRANCH} isn’t merged: its head isn’t in origin/main`);
    // T5-165: named as Canopy's own setting, which a session must not read as GitHub's.
    expect(reason).toContain(
      ' Its pull request isn’t asked about: Canopy’s own Issues setting for this repo is off (in Canopy’s window: Settings → the repo → Issues; not GitHub’s or GitLab’s issues).',
    );
    expect(asked).toEqual([BRANCH]);
  });

  it('takes a merged pull request when its head is not in origin/main (a squash merge)', async () => {
    worktree(false);
    const { w } = world({ prMerged: () => Promise.resolve('merged') });
    const checked = await checkRemovable(w, paths.repo, BRANCH);
    expect(checked).toMatchObject({
      merged: 'a pull request from it merged into main at its head',
    });
  });

  it('refuses when the pull request is not merged, or can’t be read', async () => {
    worktree(false);
    expect(
      await checkRemovable(
        world({ prMerged: () => Promise.resolve('not-merged') }).w,
        paths.repo,
        BRANCH,
      ),
    ).toContain('No pull request from it merged at its head');
    expect(
      await checkRemovable(
        world({ prMerged: () => Promise.resolve('unknown') }).w,
        paths.repo,
        BRANCH,
      ),
    ).toContain('couldn’t be read');
  });

  it('asks no pull request when git already says merged', async () => {
    worktree(true);
    const { w, asked } = world();
    expect(await checkRemovable(w, paths.repo, BRANCH)).toMatchObject({
      merged: 'its head is in origin/main',
    });
    expect(asked).toEqual([]);
  });

  it('refuses an ignored file outside the rebuildable list', async () => {
    const folder = worktree(true);
    writeFileSync(join(folder, '.gitignore'), '.env\nnode_modules/\n');
    sh(folder, 'add', '.gitignore');
    sh(folder, 'commit', '-q', '-m', 'ignore');
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
    writeFileSync(join(folder, '.env'), 'SECRET=1');
    mkdirSync(join(folder, 'node_modules'));
    writeFileSync(join(folder, 'node_modules', 'x.js'), '');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain(
      'ignored files the repo’s own folder lacks or holds with different content (.env)',
    );
  });

  it('takes rebuildable ignored files and links back to the repo’s own folder', async () => {
    const folder = worktree(true);
    writeFileSync(join(folder, '.gitignore'), 'node_modules/\nout/\n.env\n');
    sh(folder, 'add', '.gitignore');
    sh(folder, 'commit', '-q', '-m', 'ignore');
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
    mkdirSync(join(folder, 'node_modules'));
    writeFileSync(join(folder, 'node_modules', 'x.js'), '');
    mkdirSync(join(folder, 'out'));
    writeFileSync(join(paths.repo, '.env'), 'SECRET=1');
    symlinkSync(join(paths.repo, '.env'), join(folder, '.env'));
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toMatchObject({ folder });
  });

  it('takes a Python repo’s caches and virtualenv, each ignoring itself (T5-87)', async () => {
    const folder = worktree(true);
    // As uv, ruff, mypy and pytest write them: a `.gitignore` of `*` inside, none in the repo's own.
    for (const cache of ['.venv', '.ruff_cache', '.mypy_cache', '.pytest_cache']) {
      mkdirSync(join(folder, cache, 'sub'), { recursive: true });
      writeFileSync(join(folder, cache, '.gitignore'), '*\n');
      writeFileSync(join(folder, cache, 'sub', 'x'), '');
    }
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toMatchObject({ folder });
  });

  it('refuses the repo’s own folder and a branch no worktree has', async () => {
    worktree(true);
    expect(await checkRemovable(world().w, paths.repo, 'main')).toContain('never removed');
    expect(await checkRemovable(world().w, paths.repo, 'nope')).toContain(
      'No worktree of this repo has nope',
    );
  });
});

/** A worktree whose commit ignores `runs/` and `.env`, merged; the same tree of ignored files in both folders. */
function withIgnoredCopies(): string {
  const folder = worktree(true);
  writeFileSync(join(folder, '.gitignore'), 'runs/\n.env\nnode_modules/\n');
  sh(folder, 'add', '.gitignore');
  sh(folder, 'commit', '-q', '-m', 'ignore');
  sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
  for (const root of [folder, paths.repo]) {
    mkdirSync(join(root, 'runs', 'a'), { recursive: true });
    writeFileSync(join(root, 'runs', 'a', 'report.json'), '{"verdict":"PASS"}');
    writeFileSync(join(root, 'runs', 'top.log'), 'one\ntwo\n');
    writeFileSync(join(root, '.env'), 'SECRET=1');
  }
  // Rebuildable entries inside a copy are left out of the comparison.
  mkdirSync(join(folder, 'runs', 'node_modules'));
  writeFileSync(join(folder, 'runs', 'node_modules', 'x.js'), '');
  return folder;
}

describe('remove_worktree: ignored files the repo’s own folder holds the same (T5-46, ADR 0005 step 2)', () => {
  it('takes them, and the ask names them', async () => {
    withIgnoredCopies();
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect([...checked.copies].sort()).toEqual(['.env', 'runs/']);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect((spec.notes ?? []).join('\n')).toContain(
      'Ignored, and the same in the repo’s own folder: .env, runs/.',
    );
  });

  it('takes a worktree Canopy made, whose ignored `.claude/` holds its link to the local settings (T5-58)', async () => {
    const folder = worktree(true);
    writeFileSync(join(folder, '.gitignore'), '.claude/settings.local.json\n');
    sh(folder, 'add', '.gitignore');
    sh(folder, 'commit', '-q', '-m', 'ignore');
    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
    mkdirSync(join(paths.repo, '.claude'));
    writeFileSync(join(paths.repo, '.claude', 'settings.local.json'), '{}');
    // As T5-45 links it: inside a folder of the worktree's own, so the ignored entry is the folder.
    mkdirSync(join(folder, '.claude'));
    symlinkSync(
      join(paths.repo, '.claude', 'settings.local.json'),
      join(folder, '.claude', 'settings.local.json'),
    );
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toMatchObject({ folder });
  });

  it('refuses a file whose copy differs, is missing, or is another kind', async () => {
    const folder = withIgnoredCopies();
    writeFileSync(join(paths.repo, 'runs', 'a', 'report.json'), '{"verdict":"FAIL"}');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(runs/)');

    writeFileSync(join(paths.repo, 'runs', 'a', 'report.json'), '{"verdict":"PASS"}');
    writeFileSync(join(folder, 'runs', 'a', 'only-here.txt'), 'mine');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(runs/)');

    writeFileSync(join(paths.repo, 'runs', 'a', 'only-here.txt'), 'mine');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toMatchObject({ folder });

    // The main folder's copy a link to the same bytes: not the same kind, so the worktree's file is its own.
    rmSync(join(paths.repo, '.env'));
    writeFileSync(join(paths.dir, 'elsewhere.env'), 'SECRET=1');
    symlinkSync(join(paths.dir, 'elsewhere.env'), join(paths.repo, '.env'));
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(.env)');
  });

  it('checks again on Confirm, and removes nothing when a copy changed meanwhile', async () => {
    const folder = withIgnoredCopies();
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    appendFileSync(join(folder, 'runs', 'top.log'), 'three\n');
    await expect(spec.act(new Set())).rejects.toThrow('(runs/)');
    expect(existsSync(folder)).toBe(true);
  });
});

/** A fixture value of the test's own, which no ask may show (T5-54). */
const VALUE = 'FIXTURE_VALUE_NEVER_SHOWN';

/**
 * A merged worktree whose commit ignores `patterns`, with the repo folder's `.env` and `.claude/settings.local.json`
 * copied in: the first as a new worktree gets it (T5-54), the second as T5-54's builds copied it, which T5-140 ended.
 */
async function withLocalCopies(patterns: string[]): Promise<string> {
  const folder = worktree(true);
  sh(folder, 'config', 'core.excludesFile', '/dev/null');
  writeFileSync(join(folder, '.gitignore'), patterns.join('\n') + '\n');
  sh(folder, 'add', '.gitignore');
  sh(folder, 'commit', '-q', '-m', 'ignore');
  sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', sh(folder, 'rev-parse', 'HEAD'));
  mkdirSync(join(paths.repo, '.claude'));
  writeFileSync(join(paths.repo, '.claude', 'settings.local.json'), `{"v":"${VALUE}"}`);
  writeFileSync(join(paths.repo, '.env'), `A=${VALUE}`);
  expect(await copyLocalFiles(paths.repo, folder)).toEqual(['.env']);
  mkdirSync(join(folder, '.claude'));
  copyFileSync(
    join(paths.repo, '.claude', 'settings.local.json'),
    join(folder, '.claude', 'settings.local.json'),
  );
  return folder;
}

/** Every line an ask shows or tells, joined. */
function shown(spec: Exclude<Awaited<ReturnType<typeof removeAsk>>, string>): string {
  return [spec.title, ...spec.details, ...(spec.notes ?? [])].join('\n');
}

describe('remove_worktree: a changed copy of a local file (T5-54)', () => {
  it('takes unchanged copies as the same as the repo folder’s', async () => {
    await withLocalCopies(['.env', '.claude/']);
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect(checked.differing).toEqual([]);
    expect([...checked.copies].sort()).toEqual(['.claude/', '.env']);
  });

  it('names changed copies in view, never their content, and removes them on Confirm, the repo folder’s kept', async () => {
    const folder = await withLocalCopies(['.env', '.claude/']);
    // The ignored `.claude/` holds another file too, the same in both folders: only the settings are named.
    for (const root of [folder, paths.repo])
      writeFileSync(join(root, '.claude', 'notes.md'), 'same');
    appendFileSync(join(folder, '.env'), `\nB=${VALUE}`);
    writeFileSync(join(folder, '.claude', 'settings.local.json'), `{"v":"${VALUE}","w":1}`);
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect([...checked.differing].sort()).toEqual(['.claude/settings.local.json', '.env']);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(spec.differing.length).toBe(2);
    expect(spec.details.join('\n')).toContain(
      'Changed here, and different from the repo’s own folder:',
    );
    expect(spec.details.join('\n')).toContain('Decline keeps them.');
    expect(spec.title).toContain('differ from the repo folder’s');
    expect(shown(spec)).not.toContain(VALUE);
    const outcome = await spec.act(new Set());
    expect(outcome).not.toContain(VALUE);
    expect(existsSync(folder)).toBe(false);
    expect(readFileSync(join(paths.repo, '.env'), 'utf8')).toBe(`A=${VALUE}`);
    expect(readFileSync(join(paths.repo, '.claude', 'settings.local.json'), 'utf8')).toBe(
      `{"v":"${VALUE}"}`,
    );
  });

  it('names one under an ignored settings path too, not only under an ignored folder', async () => {
    const folder = await withLocalCopies(['.env', '.claude/settings.local.json']);
    writeFileSync(join(folder, '.claude', 'settings.local.json'), '{}');
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect(checked.differing).toEqual(['.claude/settings.local.json']);
  });

  it('still refuses a local file the repo folder lacks, and anything else in `.claude/` that differs', async () => {
    const folder = await withLocalCopies(['.env*', '.claude/']);
    writeFileSync(join(folder, '.env.only-here'), 'x');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(.env.only-here)');
    rmSync(join(folder, '.env.only-here'));
    writeFileSync(join(folder, '.claude', 'other.json'), 'x');
    expect(await checkRemovable(world().w, paths.repo, BRANCH)).toContain('(.claude/)');
  });

  it('removes nothing on Confirm when another copy changed while the ask waited', async () => {
    const folder = await withLocalCopies(['.env', '.claude/']);
    appendFileSync(join(folder, '.env'), '\nB=2');
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(spec.differing).toEqual(['.env']);
    writeFileSync(join(folder, '.claude', 'settings.local.json'), '{}');
    await expect(spec.act(new Set())).rejects.toThrow(
      '.claude/settings.local.json changed in the worktree on',
    );
    expect(existsSync(folder)).toBe(true);
  });
});

describe('remove_worktree: a stale copy of the local settings (T5-140)', () => {
  /** The repo folder's settings as Claude Code writes them, with `allow`. */
  const rules = (...allow: string[]) =>
    JSON.stringify({ permissions: { allow: [`Bash(echo ${VALUE})`, ...allow] } }, null, 2) + '\n';

  it('removes a copy the repo folder’s only grew from, with no ask of the user’s and a note', async () => {
    const folder = await withLocalCopies(['.env', '.claude/']);
    for (const root of [folder, paths.repo])
      writeFileSync(join(root, '.claude', 'settings.local.json'), rules());
    // A session's "don't ask again", in this worktree or any other, saves its rule in the repo folder's file.
    writeFileSync(join(paths.repo, '.claude', 'settings.local.json'), rules('Bash(git commit *)'));
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect(checked.differing).toEqual([]);
    expect(checked.stale).toEqual(['.claude/settings.local.json']);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(spec.differing).toEqual([]);
    expect(spec.details.join('\n')).not.toContain('Changed here');
    expect((spec.notes ?? []).join('\n')).toContain(
      '.claude/settings.local.json: an older copy of the repo folder’s, which only gained lines since',
    );
    expect(shown(spec)).not.toContain(VALUE);
    await spec.act(new Set());
    expect(existsSync(folder)).toBe(false);
    expect(readFileSync(join(paths.repo, '.claude', 'settings.local.json'), 'utf8')).toBe(
      rules('Bash(git commit *)'),
    );
  });

  it('still names a copy with a rule the repo folder’s lacks', async () => {
    const folder = await withLocalCopies(['.env', '.claude/settings.local.json']);
    writeFileSync(join(paths.repo, '.claude', 'settings.local.json'), rules());
    writeFileSync(join(folder, '.claude', 'settings.local.json'), rules('Bash(only here)'));
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect(checked.differing).toEqual(['.claude/settings.local.json']);
    expect(checked.stale).toEqual([]);
  });

  it('never takes a stale .env: only the local settings grow in the repo folder', async () => {
    await withLocalCopies(['.env', '.claude/']);
    appendFileSync(join(paths.repo, '.env'), '\nB=2');
    const checked = await checkRemovable(world().w, paths.repo, BRANCH);
    if (typeof checked === 'string') throw new Error(checked);
    expect(checked.differing).toEqual(['.env']);
    expect(checked.stale).toEqual([]);
  });
});

describe('sameIn', () => {
  it('compares links by their target, never following them', () => {
    const a = join(paths.dir, 'a');
    const b = join(paths.dir, 'b');
    writeFileSync(join(paths.dir, 'one'), 'same');
    writeFileSync(join(paths.dir, 'two'), 'same');
    symlinkSync('one', a);
    symlinkSync('two', b);
    return Promise.all([
      expect(sameIn(a, b)).resolves.toBe(false),
      expect(sameIn(a, a)).resolves.toBe(true),
      expect(sameIn(a, join(paths.dir, 'none'))).resolves.toBe(false),
    ]);
  });

  it('takes a link to the original itself, in a folder too, and no other link (T5-58)', () => {
    // As a worktree Canopy made holds `.claude/settings.local.json` (T5-45): a link to the repo folder's own file.
    const original = join(paths.dir, 'main', '.claude');
    const copy = join(paths.dir, 'wt', '.claude');
    mkdirSync(original, { recursive: true });
    mkdirSync(copy, { recursive: true });
    writeFileSync(join(original, 'settings.local.json'), '{}');
    writeFileSync(join(paths.dir, 'other.json'), '{}');
    symlinkSync(join(original, 'settings.local.json'), join(copy, 'settings.local.json'));
    symlinkSync(join(paths.dir, 'other.json'), join(copy, 'other.json'));
    symlinkSync(join(paths.dir, 'other.json'), join(original, 'other.json'));
    const elsewhere = join(paths.dir, 'elsewhere');
    symlinkSync(join(paths.dir, 'other.json'), elsewhere);
    return Promise.all([
      expect(
        sameIn(join(copy, 'settings.local.json'), join(original, 'settings.local.json')),
      ).resolves.toBe(true),
      expect(sameIn(copy, original)).resolves.toBe(true),
      // Same bytes, another file: not the original.
      expect(sameIn(elsewhere, join(original, 'settings.local.json'))).resolves.toBe(false),
    ]);
  });
});

describe('remove_worktree: the ask', () => {
  it('removes nothing until Confirm, then ends sessions there, removes it unforced and keeps the branch', async () => {
    const folder = worktree(true);
    const { w, ended, hows, forgotten } = world({
      running: () => Promise.resolve([{ id: 's9', name: 'app-t1' }]),
    });
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(spec.details.join('\n')).toContain(
      'Ends first: app-t1, running there. The checks then run again, and if one fails the worktree is kept and it stays ended.',
    );
    expect((spec.notes ?? []).join('\n')).toContain('~/.claude/projects/');
    expect(spec.choices).toEqual([
      {
        id: DELETE_BRANCH,
        label: `Also delete the branch ${BRANCH} (only if its head is in origin/main)`,
        on: false,
      },
    ]);
    expect(existsSync(folder)).toBe(true);
    const outcome = await spec.act(new Set());
    expect(existsSync(folder)).toBe(false);
    expect(ended).toEqual(['s9']);
    expect(hows).toEqual([undefined]); // T5-104: no how given, none passed on
    expect(forgotten).toEqual([folder]);
    expect(sh(paths.repo, 'branch', '--list', '--format=%(refname:short)', BRANCH)).toBe(BRANCH);
    expect(outcome).toContain(`Its branch ${BRANCH} is kept.`);
  });

  it('deletes a branch in origin/main when ticked, though the repo’s own folder lags (T5-29)', async () => {
    worktree(true);
    sh(paths.repo, 'config', `branch.${BRANCH}.remote`, 'origin');
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    // The folder's own main is behind origin/main, where `git branch -d` would have refused.
    expect(() => sh(paths.repo, 'merge-base', '--is-ancestor', BRANCH, 'main')).toThrow();
    const outcome = await spec.act(new Set([DELETE_BRANCH]));
    expect(outcome).toContain(`Its branch ${BRANCH} is deleted.`);
    expect(sh(paths.repo, 'branch', '--list', BRANCH)).toBe('');
    expect(sh(paths.repo, 'config', '--list')).not.toContain(`branch.${BRANCH}.`);
  });

  it('keeps a branch merged only by its pull request (a squash merge), saying why', async () => {
    worktree(false);
    const w = world({ prMerged: () => Promise.resolve('merged') }).w;
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    const outcome = await spec.act(new Set([DELETE_BRANCH]));
    expect(outcome).toContain('is removed.');
    expect(outcome).toContain(`Its branch ${BRANCH} is kept: its head isn’t in origin/main`);
    expect(sh(paths.repo, 'branch', '--list', '--format=%(refname:short)', BRANCH)).toBe(BRANCH);
  });

  it('keeps a branch that moved, or was checked out again, by the time it is deleted', async () => {
    worktree(true);
    const moved = commit(paths.repo, 'elsewhere');
    // The removal itself sees the checked worktree; the branch then moves before its delete runs.
    const w = world({
      forget: () => {
        sh(paths.repo, 'update-ref', `refs/heads/${BRANCH}`, moved);
        return Promise.resolve();
      },
    }).w;
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(await spec.act(new Set([DELETE_BRANCH]))).toContain(
      `Its branch ${BRANCH} is kept: git update-ref said`,
    );
    expect(sh(paths.repo, 'rev-parse', BRANCH)).toBe(moved);

    sh(paths.repo, 'update-ref', 'refs/remotes/origin/main', moved);
    sh(paths.repo, 'worktree', 'add', '-q', join(paths.dir, 'again'), BRANCH);
    const other = join(paths.dir, 'other');
    const again = await removeAsk(
      world({
        forget: () => {
          sh(paths.repo, 'worktree', 'add', '-q', other, BRANCH);
          return Promise.resolve();
        },
      }).w,
      { name: 'app', path: paths.repo },
      BRANCH,
    );
    if (typeof again === 'string') throw new Error(again);
    expect(await again.act(new Set([DELETE_BRANCH]))).toContain(
      `Its branch ${BRANCH} is kept: it is checked out in ${other}.`,
    );
    expect(sh(paths.repo, 'branch', '--list', '--format=%(refname:short)', BRANCH)).toBe(BRANCH);
  });

  it("passes a full-auto lead's run on to each session it ends, for its *Activity* line (T5-104, T5-154)", async () => {
    const folder = worktree(true);
    const { w, ended, hows } = world({
      running: () => Promise.resolve([{ id: 's9', name: 'app-t1' }]),
    });
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    // T5-154: a full-auto lead's, by its own mode.
    const outcome = await spec.act(new Set(), 'full-auto');
    expect(outcome?.startsWith(`${ranBy('full-auto')}: `)).toBe(true);
    expect(outcome).not.toContain('semi-auto');
    expect(existsSync(folder)).toBe(false);
    expect(ended).toEqual(['s9']);
    expect(hows).toEqual(['full-auto']);
  });

  it('ends the sessions there before it checks again, and refuses with the reason, the sessions staying ended (T5-61)', async () => {
    const folder = worktree(true);
    const order: string[] = [];
    const { w, forgotten } = world({
      running: () => Promise.resolve([{ id: 's9', name: 'app-t1' }]),
      git: (dir, args) => {
        order.push(`git ${args[0] ?? ''}`);
        return gitRun(dir, args);
      },
      // The session's last write, as it ends: after the ask's check, before the removal's.
      endSession: (id) => {
        order.push(`end ${id}`);
        writeFileSync(join(folder, 'late.txt'), 'written as the session ended');
        return Promise.resolve();
      },
    });
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    order.length = 0;
    const refused = spec.act(new Set());
    await expect(refused).rejects.toThrow('(late.txt)');
    await expect(refused).rejects.toThrow('app-t1 ended first, and stays ended.');
    expect(order[0]).toBe('end s9');
    expect(order.slice(1)).toContain('git status');
    expect(order).not.toContain('git worktree');
    expect(existsSync(join(folder, 'late.txt'))).toBe(true);
    expect(forgotten).toEqual([]);
  });

  it('checks again on Confirm, and removes nothing when the worktree changed meanwhile', async () => {
    const folder = worktree(true);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    writeFileSync(join(folder, 'late.txt'), 'written while the ask waited');
    await expect(spec.act(new Set())).rejects.toThrow('(late.txt)');
    expect(existsSync(folder)).toBe(true);
  });
});

describe('remove_worktree: the branch’s copy on origin (T5-56)', () => {
  /** A bare `origin` holding the worktree's branch, pushed from it; the repo's origin/main as `worktree` set it. */
  function onOrigin(folder: string): string {
    const bare = join(paths.dir, 'origin.git');
    sh(paths.dir, 'init', '-q', '--bare', '-b', 'main', bare);
    sh(paths.repo, 'remote', 'add', 'origin', bare);
    sh(folder, 'push', '-q', 'origin', BRANCH);
    return bare;
  }
  const remoteChoice = (spec: { choices?: readonly { id: string }[] }) =>
    spec.choices?.find((c) => c.id === DELETE_REMOTE);

  it('offers its own tick for a merged copy, keeps it unticked, and deletes it with git push when ticked', async () => {
    const folder = worktree(true);
    const head = sh(folder, 'rev-parse', 'HEAD');
    const bare = onOrigin(folder);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(remoteChoice(spec)).toEqual({
      id: DELETE_REMOTE,
      label: `Also delete its copy on origin with git push --delete (only while origin has it at ${head.slice(0, 7)}, merged)`,
      on: false,
    });
    const outcome = await spec.act(new Set([DELETE_REMOTE]));
    expect(outcome).toContain('Its copy on origin is deleted.');
    expect(sh(bare, 'branch', '--list', BRANCH)).toBe('');
    // The push drops the tracking ref too; the local branch has its own tick, left off.
    expect(sh(paths.repo, 'branch', '--remotes', '--list', `origin/${BRANCH}`)).toBe('');
    expect(outcome).toContain(`Its branch ${BRANCH} is kept.`);
  });

  it('keeps the copy on origin when its tick is off, the local branch deleted on its own tick', async () => {
    const folder = worktree(true);
    const bare = onOrigin(folder);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    const outcome = await spec.act(new Set([DELETE_BRANCH]));
    expect(outcome).toContain(`Its branch ${BRANCH} is deleted.`);
    expect(outcome).toContain('Its copy on origin is kept.');
    expect(sh(bare, 'branch', '--list', '--format=%(refname:short)', BRANCH)).toBe(BRANCH);
  });

  it('keeps a copy someone pushed to after the ask, saying what git said without its URL', async () => {
    const folder = worktree(true);
    const bare = onOrigin(folder);
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    // Another clone pushes onto it while the ask waits.
    const other = join(paths.dir, 'other');
    sh(paths.dir, 'clone', '-q', '-b', BRANCH, bare, other);
    const moved = commit(other, 'later');
    sh(other, 'push', '-q', 'origin', BRANCH);
    const outcome = await spec.act(new Set([DELETE_REMOTE]));
    expect(outcome).toContain('Its copy on origin is kept: git push said');
    expect(outcome).toContain('stale info');
    expect(outcome).not.toContain(bare);
    expect(sh(bare, 'rev-parse', BRANCH)).toBe(moved);
  });

  it('words a copy origin’s host deleted already as gone, not kept (T5-88)', async () => {
    const folder = worktree(true);
    const head = sh(folder, 'rev-parse', 'HEAD');
    const bare = onOrigin(folder);
    const pushes: string[] = [];
    const { w } = world({
      git: (dir, args) => {
        if (args[0] === 'push') pushes.push(args[1] ?? '');
        return gitRun(dir, args);
      },
    });
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    // The host deletes the merged branch itself (GitLab's *delete source branch*); the last fetch still has it.
    sh(bare, 'branch', '-q', '-D', BRANCH);
    const outcome = await spec.act(new Set([DELETE_REMOTE]));
    expect(outcome).toContain(ORIGIN_GONE.trim());
    expect(outcome).not.toContain('kept: git push said');
    expect(outcome).not.toContain('stale info');
    // Leased on the commit the ask showed, then on no copy at all; the stale tracking ref goes with it.
    expect(pushes).toEqual([
      `--force-with-lease=refs/heads/${BRANCH}:${head}`,
      `--force-with-lease=refs/heads/${BRANCH}:`,
    ]);
    expect(sh(paths.repo, 'branch', '--remotes', '--list', `origin/${BRANCH}`)).toBe('');
  });

  it('leaves a URL out of what a refused push said', () => {
    expect(
      pushSaid(
        "fatal: unable to access 'https://user:secret@example.com/r.git/': The requested URL returned error: 403",
      ),
    ).toBe('fatal: unable to access <origin’s URL> The requested URL returned error: 403');
  });

  it('offers no tick for a copy with commits that aren’t merged, and says it is kept', async () => {
    const folder = worktree(true);
    const bare = onOrigin(folder);
    commit(folder, 'unmerged');
    sh(folder, 'push', '-q', 'origin', BRANCH);
    sh(folder, 'reset', '-q', '--hard', 'HEAD~1');
    const spec = await removeAsk(world().w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(remoteChoice(spec)).toBeUndefined();
    expect((spec.notes ?? []).join('\n')).toContain(
      'Its copy on origin has commits that aren’t merged, as the last fetch left it: it is kept.',
    );
    // A tick sent anyway (an id the ask didn't offer) deletes nothing.
    expect(await spec.act(new Set([DELETE_REMOTE]))).toContain('Its copy on origin is kept.');
    expect(sh(bare, 'branch', '--list', '--format=%(refname:short)', BRANCH)).toBe(BRANCH);
  });

  it('offers it for a copy at the head a squashed pull request merged', async () => {
    const folder = worktree(false);
    onOrigin(folder);
    const w = world({ prMerged: () => Promise.resolve('merged') }).w;
    const spec = await removeAsk(w, { name: 'app', path: paths.repo }, BRANCH);
    if (typeof spec === 'string') throw new Error(spec);
    expect(remoteChoice(spec)).toBeDefined();
  });
});

describe('rebuildable', () => {
  it('takes what a build or install makes, nested too, and nothing else', () => {
    for (const entry of [
      'node_modules/',
      'packages/x/node_modules/',
      'out/',
      '.DS_Store',
      'tsconfig.tsbuildinfo',
      '.venv/',
      '.venv/.gitignore',
      'services/api/.venv/lib/',
      '.ruff_cache/',
      '.mypy_cache/',
      '.pytest_cache/',
      '.import_linter_cache/',
      'src/pkg/__pycache__/',
      'src/pkg/mod.pyc',
    ])
      expect(rebuildable(entry)).toBe(true);
    for (const entry of [
      '.env',
      'notes/',
      '.claude/settings.local.json',
      'notes/.gitignore',
      'venv-notes/',
    ])
      expect(rebuildable(entry)).toBe(false);
  });
});

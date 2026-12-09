import { describe, expect, it } from 'vitest';

import type { Repo, RepoWorktree } from '../../shared/api';
import { NO_PANEL, type SessionEntry } from './model';
import { folderLabel, groupLight, hiddenWorktrees, rowLabel, worktreeRows } from './worktree-rows';

const REPO: Repo = {
  path: '/r/app',
  name: 'app',
  worktrees: 'ask',
  found: 'show',
  collapsed: false,
  collapsedGroups: [],
  plan: { kind: 'none' },
};

function worktree(name: string, mark: RepoWorktree['mark'], extra: Partial<RepoWorktree> = {}) {
  return { path: `/r/app-${name}`, name: `app-${name}`, branch: name, mark, ...extra };
}

function session(folder: string, extra: Partial<SessionEntry> = {}): SessionEntry {
  return {
    key: folder,
    repoPath: REPO.path,
    folder,
    number: 1,
    sharesFolder: false,
    branch: 'from-session',
    detached: false,
    since: 0,
    unseen: false,
    hasTurn: false,
    closed: false,
    openAtClose: false,
    gone: false,
    shells: [],
    panel: NO_PANEL,
    tab: 'claude',
    nextShell: 1,
    ...extra,
  };
}

describe('worktreeRows', () => {
  it('shows added worktrees as rows and new ones greyed, in git order, and never dismissed ones', () => {
    const listed = [
      worktree('new', 'new'),
      worktree('fix', 'added'),
      worktree('old', 'dismissed'),
      worktree('detached', 'added', { branch: undefined }),
    ];
    const rows = worktreeRows(REPO, listed, []);
    expect(rows.map((r) => [rowLabel(r), r.kind, r.gone])).toEqual([
      ['new', 'new', false],
      ['fix', 'added', false],
      ['app-detached', 'added', false],
    ]);
  });

  it('shows no new ones when the repo is set not to, and no gone ones', () => {
    const listed = [worktree('new', 'new'), worktree('gone', 'new', { missing: true })];
    expect(worktreeRows(REPO, listed, [])).toEqual([
      { path: '/r/app-new', name: 'app-new', branch: 'new', gone: false, kind: 'new' },
    ]);
    expect(worktreeRows({ ...REPO, found: 'hide' }, listed, [])).toEqual([]);
  });

  it('keeps an added worktree that is gone, so it can be seen and dismissed', () => {
    expect(worktreeRows(REPO, [worktree('fix', 'added', { missing: true })], [])).toMatchObject([
      { kind: 'added', gone: true },
    ]);
  });

  it('gives a row to every worktree a session runs in, whatever its mark or whether git lists it', () => {
    const listed = [worktree('old', 'dismissed'), worktree('new', 'new')];
    const sessions = [
      session('/r/app'),
      session('/r/app-old'),
      session('/r/app-new'),
      session('/r/app-elsewhere', { branch: 'b' }),
      session('/r/other-x', { repoPath: '/r/other' }),
    ];
    expect(worktreeRows(REPO, listed, sessions)).toEqual([
      { path: '/r/app-old', name: 'app-old', branch: 'old', gone: false, kind: 'added' },
      { path: '/r/app-new', name: 'app-new', branch: 'new', gone: false, kind: 'added' },
      // Not in git's list: gone once the list has come.
      { path: '/r/app-elsewhere', name: 'app-elsewhere', branch: 'b', gone: true, kind: 'added' },
    ]);
    // Before it has, the session says whether its folder is gone.
    expect(worktreeRows(REPO, undefined, [session('/r/app-x', { gone: false })])).toMatchObject([
      { path: '/r/app-x', gone: false },
    ]);
  });
});

describe('hiddenWorktrees', () => {
  it('offers dismissed ones, and new ones while the repo hides them, but none that are shown or gone', () => {
    const listed = [
      worktree('old', 'dismissed'),
      worktree('busy', 'dismissed'),
      worktree('new', 'new'),
      worktree('gone', 'dismissed', { missing: true }),
      worktree('fix', 'added'),
    ];
    const sessions = [session('/r/app-busy')];
    expect(hiddenWorktrees(REPO, listed, sessions).map((w) => w.name)).toEqual(['app-old']);
    expect(
      hiddenWorktrees({ ...REPO, found: 'hide' }, listed, sessions).map((w) => w.name),
    ).toEqual(['app-old', 'app-new']);
  });
});

describe('groupLight and folderLabel (sprint 2.4, P13)', () => {
  it('gives the most urgent light of a group, so collapsing never hides a session waiting on the user', () => {
    const working = session('/r/app', { id: 'a', state: 'working' });
    const seen = session('/r/app', { id: 'b', state: 'turn_ended', hasTurn: true });
    const finished = session('/r/app', { id: 'c', state: 'turn_ended', unseen: true });
    const asking = session('/r/app', { id: 'd', state: 'needs_you' });
    const idle = session('/r/app', { id: 'e', state: 'idle' });
    expect(groupLight([seen, working])).toBe('working');
    expect(groupLight([seen, working, finished])).toBe('finished');
    // Seen sits between finished and idle (sprint 2.14, P4).
    expect(groupLight([idle, seen])).toBe('seen');
    expect(groupLight([seen, finished])).toBe('finished');
    expect(groupLight([finished, asking, working])).toBe('needs_you');
    expect(groupLight([])).toBeUndefined();
  });

  it("labels the repo's own folder by its sessions' branch, else detached or the folder's name", () => {
    expect(folderLabel(REPO, [session('/r/app', { branch: 'main' })])).toBe('main');
    expect(folderLabel(REPO, [session('/r/app', { branch: undefined, detached: true })])).toBe(
      'detached',
    );
    expect(folderLabel(REPO, [session('/r/app-x', { branch: 'x' })])).toBe('app');
  });
});

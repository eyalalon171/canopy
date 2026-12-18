/**
 * The only surface the window can reach (ADR 0007): the preload exposes exactly this as `window.canopy`, and every
 * call goes through a named IPC channel the main process validates.
 */
import type { RepoIssues } from './issues';
import type { KeyedPlanPath, PlanSource, RepoPlan } from './plan';
import type { PlanItemRef, StartIn } from './start';
import type { RepoBatch } from './batch'; // sprint 5.7
import type { Ask } from './asks'; // sprint 5.11
import type { DoneAsk, Mode, RepoMode } from './modes'; // sprint 7.6
import type { FirstRunCheckId, FirstRunChecks } from './first-run'; // sprint 4.3
import type { ActivityRow } from './activity'; // sprint 5.19
import type { PermissionMode, RepoPermissionMode, SetSpendFigureResult } from './project-settings'; // sprint 7.5
import type { SpendMark } from './project-settings'; // T7-4
import type { FlyLine, FlySnapshot } from './fly'; // sprint 7.1
import type { FlyAnswerResult, FlyChoice, FlySendResult } from './fly'; // sprint 7.2
import type { FlyCardAction, FlyVia } from './fly'; // T7-20
import type { FlyRunning } from './fly'; // T7-21

/** Whether a second session on a repo gets a worktree: ask each time, always, or never (brief decision 4). */
export type WorktreeChoice = 'ask' | 'always' | 'never';

/**
 * What Canopy does with a worktree it finds in a repo's git that the user hasn't added or dismissed (sprint 2.4, P8):
 * show it greyed in the sidebar, add it at once, or not show it.
 */
export type FoundWorktrees = 'show' | 'add' | 'hide';

export interface Repo {
  readonly path: string;
  readonly name: string;
  readonly worktrees: WorktreeChoice;
  readonly found: FoundWorktrees;
  /** Collapsed in the sidebar (sprint 2.4, P13). */
  readonly collapsed: boolean;
  /** The folders whose sessions are collapsed under the repo: its own, or a worktree's. */
  readonly collapsedGroups: readonly string[];
  /** Where the repo's plan comes from (sprint 5.1, P4; ADR 0018). */
  readonly plan: PlanSource;
  // Several plans (sprint 5.13, P2)
  /** Its roadmaps beyond the first, each with its key; absent when none. Read only while `plan` is on. */
  readonly morePlans?: readonly KeyedPlanPath[];
  /** The folder inside the repo where Canopy looks for roadmaps to offer; absent: the whole repo. */
  readonly planSearch?: string;
  /** Its sessions load Canopy's workflow plugin (sprint 5.3): set per repo; absent or false means off. */
  readonly workflow?: boolean;
  /** Its open issues are read through `gh` or `glab` and shown in *Plans* (sprint 5.8): absent or false means off. */
  readonly issues?: boolean;
  /** Where this repo's sprints and tasks start from *Plans*, when it differs from the app-wide choice (sprint 5.2). */
  readonly startIn?: { readonly sprints?: StartIn; readonly tasks?: StartIn };
  /**
   * The script each new worktree Canopy makes runs (sprint 5.2, P8): a path inside the repo's folder. Absent: none.
   */
  readonly setupScript?: string;
  /** The folder is gone (moved or deleted since it was added); no session can start in it. */
  readonly missing?: true;
  /** T5-28: it has an `origin` remote, so a running session's card offers to make it the repo's lead. */
  readonly origin?: true;
}

export interface RepoList {
  readonly repos: readonly Repo[];
  /** Something the user should know about the saved list (set aside, or from a newer Canopy). */
  readonly warning?: string;
}

export type PickRepoResult =
  | {
      readonly kind: 'picked';
      readonly repo: Repo;
      /** Something to tell the user: the folder was a worktree of `repo`, or `repo` was listed already. */
      readonly note?: string;
    }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refused'; readonly reason: string };

export interface StartSessionRequest {
  readonly repoPath: string;
  /** Where to run: the repo's own folder (the default) or one of its worktrees. */
  readonly folder?: string;
  readonly cols: number;
  readonly rows: number;
  /**
   * Started from this item of the repo's plan (sprint 5.2): main finds it in the plan again and types its prompt once
   * the session is ready for input, never sending it.
   */
  readonly item?: PlanItemRef;
  /**
   * Started by *Add to plan* on this issue of the repo (sprint 5.8, P7): main types the workflow's add step for it once
   * the session is ready, never sending it.
   */
  readonly issue?: number;
  /**
   * Started by *Start a plan* (sprint 5.9, P4), in the repo's own folder: main types the workflow plugin's
   * `/canopy:plan-init` once the session is ready, never sending it, when the repo's *Workflow plugin* is on.
   */
  readonly planInit?: true;
  /**
   * A start main asked the window for (sprint 5.11, P2): the ticket it sent, which names the start main keeps. Main
   * checks the repo and folder against it, names the session and types its prompt, never sending it.
   */
  readonly fromMain?: string;
  /** Its *Session N* in the sidebar (sprint 5.10, P1): main names it so until it has a label. */
  readonly number: number;
}

/** Reopens a saved session with `--resume` in the folder it was saved with (sprint 1.5). */
export interface ReopenSessionRequest {
  readonly sessionId: string;
  readonly cols: number;
  readonly rows: number;
  /** Its *Session N* in the sidebar (sprint 5.10, P1). */
  readonly number: number;
}

export type StartSessionResult =
  | {
      readonly kind: 'started';
      readonly sessionId: string;
      readonly folder: string;
      /** The branch checked out in `folder`; undefined when HEAD is detached. */
      readonly branch: string | undefined;
      /** A new worktree Canopy made, whose repo has a setup script: open its *Setup* tab (sprint 5.2, P9). */
      readonly setup?: true;
      /** The name Canopy gave it with the agent (`-n`), which its card shows before its label (sprint 5.11). */
      readonly name?: string;
      /** An ask's first command, Claude's prompt once its setup script passes: the card's setup mark says so (5.17, P6). */
      readonly sendsAfterSetup?: true;
    }
  | { readonly kind: 'failed'; readonly reason: string };

/** One of a repo's linked worktrees (sprint 1.4). */
export interface WorktreeInfo {
  readonly path: string;
  /** The folder's name. */
  readonly name: string;
  /** Undefined when HEAD is detached. */
  readonly branch: string | undefined;
  /** The folder is gone; no session can start in it. */
  readonly missing?: true;
}

/**
 * A linked worktree of a repo, with what the user made of it (sprint 2.4, P8): `added` to the sidebar, `dismissed`,
 * or `new` — found in git and not yet either. An added worktree git no longer lists is still given, `missing`.
 */
export interface RepoWorktree extends WorktreeInfo {
  readonly mark: 'added' | 'dismissed' | 'new';
}

/** Where a new worktree's branch starts (ADR 0009): shown in the dialog, and passed back to create it. */
export interface WorktreeBase {
  /** `origin/main`, `main`, `master`, or the repo folder's branch (`HEAD` when detached). */
  readonly label: string;
  readonly commit: string;
  readonly short: string;
  /** Committer time, seconds since 1970. */
  readonly time: number;
}

export interface WorktreeOptions {
  /** The repo's linked worktrees, in git's order (the repo's own folder is not among them). */
  readonly worktrees: readonly WorktreeInfo[];
  /** Undefined when the repo has no commits, so no worktree can be made. */
  readonly base?: WorktreeBase;
  /** A free `session-<n>`, for the name field. */
  readonly suggestedName: string;
}

export interface CreateWorktreeRequest {
  readonly repoPath: string;
  readonly name: string;
  /** The base commit the dialog showed. */
  readonly baseCommit: string;
}

export type CreateWorktreeResult =
  | { readonly kind: 'created'; readonly worktree: WorktreeInfo }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * A session Canopy remembers across restarts (sprint 1.5): one that had a prompt, so `--resume` has a conversation to
 * open. Kept in `sessions.json` (ADR 0008).
 */
export interface SavedSession {
  /** Canopy's id for the session: also the agent's id for its first conversation. */
  readonly id: string;
  /**
   * The conversation to resume, when the session switched to another (`/resume` or `/clear` inside Claude Code;
   * sprint 2.1, P13). Absent: `id`.
   */
  readonly conversationId?: string;
  /** The adapter that ran it, e.g. `claude`. */
  readonly agent: string;
  readonly repoPath: string;
  /** Where it ran: the repo's own folder or one of its worktrees. */
  readonly folder: string;
  /** From its first prompt (`labelFromPrompt`). */
  readonly label: string;
  /** The name Canopy gave it with the agent (sprint 5.4, P5): a session from the plan's, `<repo>-<item id>`. */
  readonly name?: string;
  /**
   * Its *Session N*, as the window numbered it (T5-23), so main and the window name it the same once it's closed and
   * after a restart. Absent from a file an older Canopy wrote until the load numbers it.
   */
  readonly number?: number;
  /** The branch last read in its folder; absent when detached or unknown. */
  readonly branch?: string;
  /** When it started, in ms since 1970: the list's order. */
  readonly startedAt: number;
  /** When its state last changed as far as the file knows: its last turn's end, its exit, or Canopy closing. */
  readonly since: number;
  /** It was running when last saved. After a restart: it was still open when Canopy quit or crashed. */
  readonly open: boolean;
}

/** A remembered session as the window gets it: with whether it can still be reopened where it ran. */
export interface ListedSession extends SavedSession {
  /** Its folder, or its repo's, is gone: it can't be reopened (sprint 1.5, P5). */
  readonly gone?: true;
}

/** The sessions remembered from earlier runs that aren't running now (sprint 1.5). */
export interface SavedSessionList {
  readonly sessions: readonly ListedSession[];
  /** Why the list may be empty or won't be saved, for the user. */
  readonly warning?: string;
}

export interface SessionExit {
  readonly sessionId: string;
  readonly exitCode: number;
  readonly signal: number | undefined;
}

/**
 * A session's state as its agent adapter reports it (ADR 0003, ADR 0004). The window splits `turn_ended` into the
 * *finished* and *seen* lights by whether the user has looked at the session since (sprint 2.14); `idle` is *idle*
 * or *seen* by whether its conversation has had a turn, which the conversation's start says (T2-29).
 */
export type SessionState =
  'idle' | 'working' | 'background' | 'needs_you' | 'turn_ended' | 'exited';

export interface SessionStateNotice {
  readonly sessionId: string;
  readonly state: SessionState;
}

export interface SessionPromptNotice {
  readonly sessionId: string;
  readonly text: string;
}

/** The branch a session's folder has checked out, re-read at the end of each turn (Claude can switch branches). */
export interface SessionBranchNotice {
  readonly sessionId: string;
  readonly branch: string | undefined;
}

/**
 * A session's own usage (sprint 2.1, P10, ADR 0011): how full its context is, as the agent counts it (Claude Code: of
 * its auto-compact limit), and its estimated cost so far. Absent while unknown, e.g. before the first reply.
 */
export interface SessionUsage {
  readonly contextPercent?: number;
  /** An estimate at list price; not what a subscription bills. */
  readonly costUsd?: number;
  /**
   * The conversation `costUsd` counts for (sprint 2.8, ADR 0017): an agent may keep a total per conversation that a
   * switch (Claude Code's `/clear`, `/resume`) moves up or down, so main counts each one's increase on its own.
   */
  readonly conversationId?: string;
  /**
   * Where the session compacts its context on its own, on the same scale as `contextPercent` (sprint 2.11, P9): the
   * context bar's tick, and the point its levels are read against. Absent while unknown.
   */
  readonly compactPercent?: number;
  /** The open pull request (or merge request) for the session's branch, as the agent shows it (sprint 2.11, P6). */
  readonly pullRequest?: SessionPullRequest;
}

/** A review state of an open pull request (sprint 2.11, P6), as Claude Code's status line names them. */
export type ReviewState = 'draft' | 'pending' | 'approved' | 'changes_requested';

/**
 * A session's open pull request (sprint 2.11, P6). Its URL stays in main, which opens it when asked
 * (`openPullRequest`); the window never sends one.
 */
export interface SessionPullRequest {
  readonly number: number;
  /** `mr` for a GitLab merge request, shown as `!<number>`. */
  readonly kind: 'pr' | 'mr';
  /** Absent when the agent doesn't say. */
  readonly reviewState?: ReviewState;
}

export interface SessionUsageNotice {
  readonly sessionId: string;
  readonly usage: SessionUsage;
}

// Session links (sprint 2.12): what a session made that lives elsewhere, such as a published artifact.
/**
 * A link a session made, as the agent reports it (sprint 2.12, P2): today a Claude artifact it published, the latest
 * only. Its address stays in main, which opens it when asked (`openSessionLink`); the window never sends one.
 */
export interface SessionLink {
  readonly kind: 'artifact';
  /** Shown in the badge's tooltip. */
  readonly title: string;
}

export interface SessionLinkNotice {
  readonly sessionId: string;
  readonly link: SessionLink;
}

/** One of the plan's usage windows. */
export interface PlanLimit {
  /** 0–100. */
  readonly usedPercent: number;
  /** When the window resets, in ms since 1970. */
  readonly resetsAt: number;
}

/** The plan's limits for the whole account (sprint 2.1, P11): the 5-hour window and the week. Each may be absent. */
export interface PlanLimits {
  readonly fiveHour?: PlanLimit;
  readonly week?: PlanLimit;
}

/**
 * The lights a session's time is counted in (sprint 2.8, P5, ADR 0017). Main sees the agent's states, so *idle* holds
 * *finished*, *seen* and *idle* alike: Claude is waiting either way.
 */
export const USAGE_LIGHTS = ['working', 'background', 'needs_you', 'idle'] as const;
export type UsageLight = (typeof USAGE_LIGHTS)[number];

/** Time in each light, in ms. */
export type LightTime = Readonly<Record<UsageLight, number>>;

/** How far back the Usage view looks: a number of days up to today, or everything recorded. */
export type UsageRange = 7 | 30 | 90 | 'all';

/** Spend (an estimate at list price) and time. */
export interface UsageTotal {
  readonly costUsd: number;
  readonly time: LightTime;
}

/** One local day, `YYYY-MM-DD`. */
export interface UsageDay extends UsageTotal {
  readonly day: string;
}

export interface UsageRepoTotal extends UsageTotal {
  readonly repoPath: string;
}

export interface UsageSessionTotal extends UsageTotal {
  readonly sessionId: string;
  readonly repoPath: string;
  /** From its first prompt; absent for a session that never had one. */
  readonly label?: string;
  /** The first and last days in the range it has anything on. */
  readonly firstDay: string;
  readonly lastDay: string;
}

/** What the Usage view shows for a range (sprint 2.8, P7, P8), computed in main from `usage.json`. */
export interface UsageSummary {
  /** Every day of the range, oldest first, zeros included. */
  readonly days: readonly UsageDay[];
  /** Repos and sessions with anything in the range, the costliest first. */
  readonly repos: readonly UsageRepoTotal[];
  readonly sessions: readonly UsageSessionTotal[];
  /** Canopy's own session (sprint 7.5, P7), apart from every repo: absent when it has nothing in the range. */
  readonly canopy?: UsageTotal;
  /** Why nothing is recorded or saved (the file was set aside, or is from a newer Canopy). */
  readonly warning?: string;
}

/** Opens a shell in a session's folder (sprint 2.1). The folder is the session's own: main looks it up. */
export interface OpenShellRequest {
  readonly sessionId: string;
  readonly cols: number;
  readonly rows: number;
  /** The session's *Setup* tab (sprint 5.2, P9): main runs the repo's setup script in it, once, not a shell. */
  readonly setup?: true;
}

/** A shell opened, or why it couldn't be. */
export type ShellOpened =
  | { readonly kind: 'opened'; readonly shellId: string }
  | { readonly kind: 'failed'; readonly reason: string };

export type OpenShellResult =
  | ShellOpened
  /** A *Setup* tab whose script isn't the version the user turned on: it waits on their answer (T5-63). */
  | { readonly kind: 'asks'; readonly change: SetupChange }
  /** A *Setup* tab the user skipped: its script didn't run (T5-63). */
  | { readonly kind: 'skipped' };

/**
 * A setup script whose file isn't the version the user turned on or last trusted (T5-63, ADR 0015 amended), as its
 * *Setup* tab's ask shows it: `trusted` is that version's text, absent when Canopy kept none (turned on before
 * T5-63); `current` the file's text now, absent when it can't be shown, with `unshowable` saying why.
 */
export interface SetupChange {
  /** Its path inside the repo. */
  readonly script: string;
  readonly trusted?: string;
  readonly current?: string;
  readonly unshowable?: string;
}

/** The user's answer to a *Setup* tab's ask (T5-63): run this file once, trust and run it, or run nothing. */
export type SetupAnswer = 'once' | 'trust' | 'skip';

/** A *Setup* tab's answer, with its terminal's size for the script's run (T5-63). */
export interface SetupAnswerRequest {
  readonly sessionId: string;
  readonly answer: SetupAnswer;
  readonly cols: number;
  readonly rows: number;
}

export interface ShellExit {
  readonly shellId: string;
  /** The session the shell belonged to. */
  readonly sessionId: string;
  readonly exitCode: number;
  readonly signal: number | undefined;
}

/** The program running in a shell changed: its name (`node`, `vim`), or undefined at the shell's prompt. */
export interface ShellProgramNotice {
  readonly shellId: string;
  readonly program: string | undefined;
}

/** A menu command: the *Session* menu's (sprint 2.1, P7), for the selected session's tabs, and *Settings…* (2.4). */
export type MenuCommand =
  | { readonly kind: 'settings' }
  | { readonly kind: 'newShell' }
  | { readonly kind: 'closeTab' }
  /** Shows or hides the shells' panel (sprint 2.10, P2). */
  | { readonly kind: 'togglePanel' }
  | { readonly kind: 'tabAt'; readonly index: number }
  | { readonly kind: 'tabStep'; readonly delta: 1 | -1 }
  /** T7-59: *Window* → *Fly*, or its key caught in main: opens Fly, or goes back from it to the session. */
  | { readonly kind: 'fly' };

/**
 * Where a changed file is listed in the *Changes* tab (sprint 2.2), as VS Code's Source Control groups them:
 * `staged` is `HEAD` against the index, `unstaged` the index against the working tree (untracked files included),
 * `conflicts` a merge's unresolved files.
 */
export type ChangeGroup = 'staged' | 'unstaged' | 'conflicts';

/**
 * A changed file's letter, as VS Code shows it: Modified, Added, Deleted, Renamed, Copied, Type changed (e.g. a file
 * became a link), Untracked, and `!` for a conflict.
 */
export type ChangeLetter = 'M' | 'A' | 'D' | 'R' | 'C' | 'T' | 'U' | '!';

export interface ChangedFile {
  readonly group: ChangeGroup;
  readonly letter: ChangeLetter;
  /** Relative to the session's folder, `/` between folders. */
  readonly path: string;
  /** A rename's or copy's old path. */
  readonly oldPath?: string;
  /** A submodule: listed, with no text diff. */
  readonly submodule?: true;
}

/** The session's uncommitted changes (sprint 2.2, P3). */
export type ChangeList =
  | {
      readonly kind: 'listed';
      /** At most `CHANGE_LIST_CAP`, staged first, then unstaged, then conflicts. */
      readonly files: readonly ChangedFile[];
      /** How many changed files the cap left out. */
      readonly more: number;
    }
  /** Nothing to list: the folder isn't in git, is gone, or the session isn't known. */
  | { readonly kind: 'none'; readonly reason: 'not-git' | 'gone' | 'unknown' };

/** The most files the *Changes* tab lists (sprint 2.2, P3). */
export const CHANGE_LIST_CAP = 1000;

/** Which file's diff: a row of the last list (ADR 0013). */
export interface FileDiffRequest {
  readonly sessionId: string;
  readonly group: ChangeGroup;
  readonly path: string;
}

/**
 * The two sides of a changed file (sprint 2.2, P4). A side that doesn't exist (an added file's old side) is empty.
 * No text diff for a binary file, a side over `DIFF_SIZE_CAP`, a submodule or a conflict; `stale` when the file is
 * no longer in the list.
 */
export type FileDiff =
  | { readonly kind: 'text'; readonly original: string; readonly modified: string }
  | {
      readonly kind: 'none';
      readonly reason: 'binary' | 'too-large' | 'submodule' | 'conflict' | 'stale';
    };

/** The largest side, in bytes, shown as text (sprint 2.2, P4). */
export const DIFF_SIZE_CAP = 1024 * 1024;

/** Why there's no git history or push status to show (sprint 2.5). */
export type NoHistoryReason = 'not-git' | 'gone' | 'unknown' | 'empty';

/**
 * The branch's upstream, from local refs only: counts are as of the last fetch, and Canopy never fetches (sprint 2.5,
 * P2). `none` is a branch that isn't published; `gone` an upstream set up whose remote branch no longer exists.
 */
export type Upstream =
  | {
      readonly kind: 'none';
      /** Commits on no remote's branch, the ones a first push would send; undefined when the repo has no remote. */
      readonly unpushed?: number;
    }
  | { readonly kind: 'gone'; readonly name: string }
  | {
      readonly kind: 'tracking';
      /** Short, as git shows it: `origin/main`. */
      readonly name: string;
      /** Commits to push. */
      readonly ahead: number;
      /** Commits to pull. */
      readonly behind: number;
    };

/** Whether the session's branch is pushed (sprint 2.5, P2). */
export type PushStatus =
  | {
      readonly kind: 'branch';
      readonly branch: string;
      readonly upstream: Upstream;
      /** When the repo last fetched, from any of its worktrees (ms since 1970); undefined if it never has. */
      readonly fetchedAt?: number;
    }
  | { readonly kind: 'detached'; readonly fetchedAt?: number }
  | { readonly kind: 'none'; readonly reason: NoHistoryReason };

/** A ref pointing at a commit, by its full name (`refs/heads/main`, `refs/remotes/origin/main`, `refs/tags/v1`). */
export interface CommitRef {
  readonly name: string;
  readonly kind: 'branch' | 'remote' | 'tag';
}

/** One commit of the *Graph* (sprint 2.5, P4). */
export interface Commit {
  readonly hash: string;
  readonly parents: readonly string[];
  readonly author: string;
  /** Author time, seconds since 1970. */
  readonly time: number;
  readonly subject: string;
  /** The whole message, capped at `COMMIT_MESSAGE_CAP` characters, for the hover. */
  readonly message: string;
  readonly refs: readonly CommitRef[];
}

/**
 * The *Graph*'s commits (sprint 2.5, P4): VS Code's *Auto* refs, `HEAD`, its upstream and the base branch, newest
 * first in topological order.
 */
export type History =
  | {
      readonly kind: 'listed';
      readonly commits: readonly Commit[];
      /** Whether there are older commits than these. */
      readonly more: boolean;
      /** The commit checked out. */
      readonly head: string;
      /** The branch checked out, as a full ref; undefined when detached. */
      readonly current?: string;
      /** Its upstream, as a full ref, and the commit it points at, when it has one that exists. */
      readonly upstream?: { readonly ref: string; readonly commit: string };
      /** The base branch, as a full ref, when it isn't the branch itself. */
      readonly base?: string;
      /** Where `HEAD` and its upstream last met, for the *Incoming* and *Outgoing* rows. */
      readonly mergeBase?: string;
      readonly status: PushStatus;
    }
  | { readonly kind: 'none'; readonly reason: NoHistoryReason };

/** The *Graph* loads this many commits at first, and this many more each time (sprint 2.5, P4). */
export const HISTORY_PAGE = 50;
/** The most commits the *Graph* lists. */
export const HISTORY_CAP = 2000;
/** The longest commit message sent to the window. */
export const COMMIT_MESSAGE_CAP = 4000;

/** A file a commit changed, against its first parent (sprint 2.5, P6). */
export interface CommitFile {
  readonly letter: Exclude<ChangeLetter, 'U' | '!'>;
  readonly path: string;
  /** A rename's or copy's old path. */
  readonly oldPath?: string;
  readonly submodule?: true;
}

/** A commit's changed files (sprint 2.5, P6); `stale` for a commit the window wasn't shown. */
export type CommitFiles =
  | {
      readonly kind: 'listed';
      readonly files: readonly CommitFile[];
      /** How many changed files the cap left out. */
      readonly more: number;
    }
  | { readonly kind: 'none'; readonly reason: 'stale' };

/** Which file's diff in a commit: a row of that commit's last list (ADR 0013, amended in sprint 2.5). */
export interface CommitDiffRequest {
  readonly sessionId: string;
  readonly hash: string;
  readonly path: string;
}

/** One entry of a folder in the *Files* tab (sprint 2.3). */
export interface FolderEntry {
  readonly name: string;
  readonly kind: 'file' | 'folder';
  /**
   * A link: what it points to is `kind`; `outside` when that is outside the session's folder, `git` when it is in its
   * `.git` (T5-77): neither is followed.
   */
  readonly link?: 'inside' | 'outside' | 'git' | 'broken';
  /** git ignores it: shown dimmed. */
  readonly ignored?: true;
}

/** A folder's entries (sprint 2.3, P2), folders first, then files, by name ignoring case. */
export type FolderListing =
  | {
      readonly kind: 'listed';
      /** At most `FOLDER_LIST_CAP`. */
      readonly entries: readonly FolderEntry[];
      /** How many entries the cap left out. */
      readonly more: number;
    }
  | { readonly kind: 'none'; readonly reason: 'gone' | 'unknown' | 'refused' };

/** The most entries one folder lists (sprint 2.3, P2). */
export const FOLDER_LIST_CAP = 5000;

/**
 * A file's text for the editor (sprint 2.3, P3), with the hash of its bytes: a save writes only over the file it
 * read (ADR 0014). No text for a binary, a non-UTF-8 or a too-large file, or one that's gone.
 */
export type FileText =
  | { readonly kind: 'text'; readonly text: string; readonly hash: string }
  | {
      readonly kind: 'none';
      readonly reason: 'binary' | 'not-utf8' | 'too-large' | 'gone' | 'refused';
    };

export interface SaveFileRequest {
  readonly sessionId: string;
  readonly path: string;
  readonly text: string;
  /** The hash of the bytes the editor opened; null for a file that was gone when opened. */
  readonly baseHash: string | null;
  /** An untitled tab saved under a name (T2-33): a file already there is asked about as one that exists. */
  readonly asNew?: true;
}

/**
 * How a save went. `cancelled`: the file had changed or gone on disk, and the user chose not to overwrite or recreate
 * it when main asked.
 */
export type SaveFileResult =
  | { readonly kind: 'saved'; readonly hash: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refused'; readonly reason: string };

/** An untitled tab's text, kept across a restart (T2-33, ADR 0008 amended): *Untitled-<number>*. */
export interface UntitledText {
  readonly number: number;
  readonly text: string;
}

/** A session's kept untitled tabs, by its id. */
export interface KeptUntitled {
  readonly sessionId: string;
  readonly tabs: readonly UntitledText[];
}

export type KeepUntitledResult =
  { readonly kind: 'kept' } | { readonly kind: 'refused'; readonly reason: string };

/** Changes to a session's folder from the *Files* tab (sprint 2.3, P5). Paths are relative to the folder. */
export type FileChange =
  | { readonly kind: 'newFile' | 'newFolder'; readonly sessionId: string; readonly path: string }
  | {
      readonly kind: 'rename';
      readonly sessionId: string;
      readonly from: string;
      readonly to: string;
    }
  | { readonly kind: 'trash'; readonly sessionId: string; readonly path: string };

/** `done`, or why not; `cancelled` when the user said no to the Trash. */
export type FileChangeResult =
  | { readonly kind: 'done' }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'refused'; readonly reason: string };

/** What to do with unsaved edits before they'd be lost (sprint 2.3, P6). */
export type UnsavedChoice = 'save' | 'discard' | 'cancel';

export type Unsubscribe = () => void;

export interface CanopyApi {
  /** The saved repos (ADR 0008), each checked for a folder that's gone. */
  listRepos(): Promise<RepoList>;
  /** Picks a folder and, if it's in a git repository, saves that repo (a worktree's repo, for a worktree). */
  pickRepo(): Promise<PickRepoResult>;
  /**
   * Removes a repo from the list; its folder and worktrees are never touched. Refused while a session runs in it or
   * one of its worktrees.
   */
  removeRepo(path: string): Promise<boolean>;
  /** Sets whether a second session on the repo gets a worktree. False when the repo isn't listed. */
  setWorktrees(repoPath: string, choice: WorktreeChoice): Promise<boolean>;
  /** What the New session dialog offers for a listed repo; undefined when it isn't listed or its folder is gone. */
  worktreeOptions(repoPath: string): Promise<WorktreeOptions | undefined>;
  /** Why a name can't be used for a new worktree, or undefined when it can. */
  checkWorktreeName(repoPath: string, name: string): Promise<string | undefined>;
  /** Creates a worktree beside the repo on a new branch. Never overwrites a folder or a branch. */
  createWorktree(request: CreateWorktreeRequest): Promise<CreateWorktreeResult>;
  /**
   * A repo's linked worktrees, read from its git, each with its mark (sprint 2.4, P8); undefined when the repo isn't
   * listed or its folder is gone. A repo set to add found worktrees at once has its new ones added first.
   */
  repoWorktrees(repoPath: string): Promise<readonly RepoWorktree[] | undefined>;
  /** Adds one of the repo's worktrees to the sidebar, or dismisses it. False when it isn't one of them. */
  markWorktree(repoPath: string, path: string, mark: 'added' | 'dismissed'): Promise<boolean>;
  /** Sets what Canopy does with worktrees it finds in the repo. */
  setFoundWorktrees(repoPath: string, found: FoundWorktrees): Promise<boolean>;
  /**
   * Collapses or expands a repo in the sidebar, or with `group` one of its folders' sessions: the repo's own folder or
   * one of its worktrees (sprint 2.4, P13). Remembered across restarts.
   */
  setCollapsed(repoPath: string, collapsed: boolean, group?: string): Promise<boolean>;
  startSession(request: StartSessionRequest): Promise<StartSessionResult>;
  /**
   * Reopens a saved session in its own folder, under its own id. Refused when it isn't saved, runs already (in Canopy
   * or another terminal), or its folder is gone.
   */
  reopenSession(request: ReopenSessionRequest): Promise<StartSessionResult>;
  write(sessionId: string, data: string): void;
  resize(sessionId: string, cols: number, rows: number): void;
  /** Asks the user to confirm, then ends the session. Resolves true if it was ended. */
  stopSession(sessionId: string): Promise<boolean>;
  /** Sessions remembered from earlier runs (sprint 1.5), oldest first, without those running now. */
  listSessions(): Promise<SavedSessionList>;
  /** Forgets a remembered session (its row was removed). Refused while it runs. */
  forgetSession(sessionId: string): Promise<boolean>;
  /** The offer to reopen sessions left open by the last quit or crash was dismissed: they count as ended now. */
  dismissReopen(): Promise<void>;
  onData(listener: (sessionId: string, data: string) => void): Unsubscribe;
  onState(listener: (notice: SessionStateNotice) => void): Unsubscribe;
  onPrompt(listener: (notice: SessionPromptNotice) => void): Unsubscribe;
  onBranch(listener: (notice: SessionBranchNotice) => void): Unsubscribe;
  onExit(listener: (exit: SessionExit) => void): Unsubscribe;
  /**
   * Opens the user's login shell in a session's folder (sprint 2.1). Refused for a session not started in this run
   * (reopen it first) or whose folder is gone.
   */
  openShell(request: OpenShellRequest): Promise<OpenShellResult>;
  /**
   * Answers a session's *Setup* tab that asks (T5-63): main checks the file again, and runs it (`opened`), asks again
   * when it changed since it was shown, or with `skip` runs nothing (`skipped`).
   */
  answerSetup(request: SetupAnswerRequest): Promise<OpenShellResult>;
  writeShell(shellId: string, data: string): void;
  resizeShell(shellId: string, cols: number, rows: number): void;
  /**
   * Ends a shell. If a command is running in it, asks the user first, naming the command and `label` (the tab's
   * name, e.g. "Shell 2"). Resolves true if it was ended.
   */
  closeShell(shellId: string, label: string): Promise<boolean>;
  onShellData(listener: (shellId: string, data: string) => void): Unsubscribe;
  onShellExit(listener: (exit: ShellExit) => void): Unsubscribe;
  onShellProgram(listener: (notice: ShellProgramNotice) => void): Unsubscribe;
  onMenu(listener: (command: MenuCommand) => void): Unsubscribe;
  /** A session's usage changed (sprint 2.1, P10). */
  onUsage(listener: (notice: SessionUsageNotice) => void): Unsubscribe;
  /** The plan's limits, as one session last saw them: the window keeps the freshest (sprint 2.1, P11). */
  onLimits(listener: (limits: PlanLimits) => void): Unsubscribe;
  /** The chosen *Open in…* editor's name, or undefined when it wasn't found (sprint 2.1, P6; 2.4, P5). */
  editorName(): Promise<string | undefined>;
  /** Opens a session's folder in the chosen editor. Resolves false when it isn't found or the session isn't known. */
  openInEditor(sessionId: string): Promise<boolean>;
  /** Canopy's settings (sprint 2.4, ADR 0015), and why some saved ones couldn't be used, if any. */
  getSettings(): Promise<{ readonly settings: Settings; readonly warning?: string }>;
  /** Checks and saves one setting; main refuses a value it can't use, with the reason. */
  setSetting<K extends SettingKey>(key: K, value: SettingValues[K]): Promise<SetSettingResult>;
  /** What Settings shows about this machine: the editors and the `claude` found. */
  settingsInfo(): Promise<SettingsInfo>;
  /** Spend and session time over `range`, from Canopy's own records (sprint 2.8, P8, ADR 0017). */
  usageSummary(range: UsageRange): Promise<UsageSummary>;
  /** The settings changed. */
  onSettings(listener: (settings: Settings) => void): Unsubscribe;
  /** The session's uncommitted changes, read from git in its own folder (sprint 2.2, ADR 0013). */
  listChanges(sessionId: string): Promise<ChangeList>;
  /** A file's two sides, for a row of the session's last list (ADR 0013); `stale` for any other file. */
  fileDiff(request: FileDiffRequest): Promise<FileDiff>;
  /** Whether the session's branch is pushed, against the last fetch (sprint 2.5, P2). Nothing is fetched. */
  pushStatus(sessionId: string): Promise<PushStatus>;
  /** The session's history for the *Graph*: its newest `limit` commits (sprint 2.5, P4). */
  readHistory(sessionId: string, limit: number): Promise<History>;
  /** A commit's changed files, for a commit of the session's last history (ADR 0013, amended in sprint 2.5). */
  commitFiles(sessionId: string, hash: string): Promise<CommitFiles>;
  /** A file's two sides in a commit, for a row of that commit's last list; `stale` for any other. */
  commitDiff(request: CommitDiffRequest): Promise<FileDiff>;
  /** A folder of the session's own folder, `''` for its top (sprint 2.3, ADR 0014). */
  listFolder(sessionId: string, path: string): Promise<FolderListing>;
  /** A file's text in the session's folder, to edit. */
  readFile(sessionId: string, path: string): Promise<FileText>;
  /** Saves the editor's text; if the file changed or went on disk since it was read, main asks the user first. */
  saveFile(request: SaveFileRequest): Promise<SaveFileResult>;
  /** New, rename or move, or delete (to the Trash, after main asks). Never overwrites anything. */
  changeFile(change: FileChange): Promise<FileChangeResult>;
  /** Asks the user what to do with unsaved edits to `name` (a native dialog in main). */
  askUnsaved(name: string): Promise<UnsavedChoice>;
  /** Tells main which sessions have unsaved edits, so quitting can ask (sprint 2.3, P6). */
  setUnsaved(names: readonly string[]): void;
  /** The untitled tabs kept from the last run, by session (T2-33, ADR 0008 amended). */
  loadUntitled(): Promise<readonly KeptUntitled[]>;
  /**
   * A session's untitled tabs that have text, each time they change (T2-33): main keeps them across a restart. `[]`
   * drops them. Refused when the session isn't one main knows, or the text is too large to keep.
   */
  keepUntitled(sessionId: string, tabs: readonly UntitledText[]): Promise<KeepUntitledResult>;
  /**
   * A right-click menu of `items` at the pointer; resolves the chosen item's id, or undefined. An item with `enabled`
   * false is shown greyed, and can't be chosen (sprint 5.7: a branch's reason).
   */
  popupMenu(
    items: readonly { readonly id: string; readonly label: string; readonly enabled?: boolean }[],
  ): Promise<string | undefined>;

  // Links and drops in the terminals (sprint 2.9, ADR 0019).
  /**
   * What a path a terminal printed names, as main resolves it against the session's folder: a file or folder inside
   * it, for *Files*; a file outside it, which only the editor opens; or nothing.
   */
  resolveTerminalPath(sessionId: string, text: string): Promise<TerminalPath>;
  /** Opens a file outside the session's folder, named as the terminal printed it, in the chosen editor. */
  openPathInEditor(sessionId: string, text: string): Promise<OpenPathResult>;
  /** Opens an `http` or `https` URL in the default browser; main refuses any other and resolves false. */
  openLink(url: string): Promise<boolean>;
  /** A file dropped on the window: its path on disk, from Electron, or `''` when it has none. Reads nothing. */
  pathForFile(file: File): string;

  // Plans (sprint 5.1, P8; ADR 0018): the window names a repo, never a folder, branch or path, and reads no file.
  /** Every repo with a plan source on, its plan read now, with each open branch's rows over the default branch's. */
  plans(): Promise<readonly RepoPlan[]>;
  /** Sent with every repo's plan when one changes: an edit in a folder Canopy knows, or a commit on a branch. */
  onPlans(listener: (plans: readonly RepoPlan[]) => void): Unsubscribe;
  /** Sets a repo's *Plan source*, checked in main. Resolves why it was refused, or undefined when it was saved. */
  setPlanSource(repoPath: string, source: PlanSource): Promise<string | undefined>;
  /** True when the repo's source is off and its `docs/roadmap.md` has the format's headings: offer to turn it on. */
  suggestPlan(repoPath: string): Promise<boolean>;
  // Several plans (sprint 5.13, P2; ADR 0013, amended): checked in main, as *Plan source* is.
  /** Sets the repo's roadmaps beyond the first, each with its key. Resolves why it was refused, or undefined. */
  setMorePlans(repoPath: string, plans: readonly KeyedPlanPath[]): Promise<string | undefined>;
  /** Sets where Canopy looks for roadmaps to offer: a folder inside the repo, or undefined for the whole repo. */
  setPlanSearch(repoPath: string, folder: string | undefined): Promise<string | undefined>;
  /**
   * The tracked Markdown files on the repo's default branch that have the format's *Phase overview* and *Execution
   * queue* headings, under its `planSearch` folder (all of them when it has none): paths only, at most 20.
   */
  planFiles(repoPath: string): Promise<readonly string[]>;

  // Session cards (sprint 2.11, P7; ADR 0011, amended): the window names a session, never a URL.
  /**
   * Opens the session's open pull request in the default browser, at the address main holds from the agent's report.
   * Resolves false when the session has none, or its address isn't `http` or `https`.
   */
  openPullRequest(sessionId: string): Promise<boolean>;

  // Session links (sprint 2.12): the window names a session and a kind, never a URL.
  /** A session made a link, such as a published artifact: the latest of its kind replaces the one before. */
  onSessionLink(listener: (notice: SessionLinkNotice) => void): Unsubscribe;
  /**
   * Opens the session's latest link of `kind` in the default browser, at the address main holds from the agent's
   * report. Resolves false when the session has none, or its address isn't `https`.
   */
  openSessionLink(sessionId: string, kind: SessionLink['kind']): Promise<boolean>;

  // The workflow plugin (sprint 5.3).
  /**
   * Turns a repo's *Workflow plugin* on or off, for its sessions started or reopened from then on. Resolves false when
   * the repo isn't listed.
   */
  setWorkflowPlugin(repoPath: string, on: boolean): Promise<boolean>;

  // Issues (sprint 5.8): the window names a repo and an issue's number, never a command, host or URL. Main reads
  // them through the user's own `gh` or `glab`, only for a repo with *Issues* on.
  /** Every repo with *Issues* on and an `origin` Canopy can name, its issues as last read. Reads nothing. */
  issues(): Promise<readonly RepoIssues[]>;
  /** Sent with every such repo's issues when a read starts or ends. */
  onIssues(listener: (issues: readonly RepoIssues[]) => void): Unsubscribe;
  /** Reads a repo's issues now (the refresh button), or every such repo's. */
  refreshIssues(repoPath?: string): Promise<void>;
  /** *Plans* opened or closed: issues are read as it opens, and every 5 minutes while it shows. */
  setIssuesShown(shown: boolean): void;
  /** Turns a repo's *Issues* on or off. Resolves false when the repo isn't listed. */
  setIssues(repoPath: string, on: boolean): Promise<boolean>;
  /**
   * `origin`'s host when *Plans* should offer to turn *Issues* on: it's off and the host is GitHub's or gitlab.com.
   * Undefined otherwise. Runs only git, which reads the remote locally.
   */
  suggestIssues(repoPath: string): Promise<string | undefined>;
  /** Opens one of a repo's issues in the browser, at the page main read for it. Resolves false when it has none. */
  openIssue(repoPath: string, number: number): Promise<boolean>;

  // Start from the plan (sprint 5.2): the window names a repo and an item's id; main finds the item in the repo's plan
  // and derives its branch name and prompt itself.
  /** Where an item of a repo's plan can start, and where it starts by default. */
  planPlaces(repoPath: string, item: PlanItemRef): Promise<PlanPlacesResult>;
  /**
   * Makes ready the folder an item starts in: a new worktree on the item's branch (or the name the user typed), the
   * worktree already on that branch, or the repo's folder. The session itself is then started with the item.
   */
  preparePlanStart(request: PlanStartRequest): Promise<PlanStartResult>;
  /** Sets where a repo's sprints or tasks start, or with undefined follows the app-wide choice. */
  setRepoStartIn(repoPath: string, kind: PlanItemRef['kind'], value?: StartIn): Promise<boolean>;
  /** Sets a repo's setup script, checked in main, or with undefined turns it off. Resolves why it was refused. */
  setSetupScript(repoPath: string, path?: string): Promise<string | undefined>;

  // Start a plan (sprint 5.9): the window names a repo, never a path; main looks only at the default plan path.
  /**
   * What a repo's plan path holds in its own folder, for a repo *Plans* has no plan for: the source's path when it's
   * on (its file missing), else `docs/roadmap.md`. Undefined when the repo isn't listed or its folder is gone. With
   * the source on and a file there, main reads the plan again.
   */
  noPlanState(repoPath: string): Promise<NoPlanState | undefined>;
}

/**
 * A repo with no plan, by what its plan path holds (sprint 5.9): a roadmap in Canopy's format (offer to turn the
 * source on), another file (*Start a plan* would refuse to overwrite it), or nothing (*Start a plan*).
 */
export type NoPlanState = 'format' | 'other' | 'none';

/** Where an item can start (sprint 5.2, P2). */
export type PlanPlacesResult =
  | {
      readonly kind: 'places';
      /** The item's id and title, for the menu. */
      readonly label: string;
      /** The format's branch name for the item, or the branch already open for it. */
      readonly branch: string;
      /**
       * Sprint 5.5 (P5): the name of the folder a new worktree on that branch gets beside the repo, from the item's id
       * (`canopy-t1-11`, `canopy-5.5`), as `/worktree` names it. A name typed over the branch's names the folder too.
       */
      readonly folder: string;
      /** The worktree already on that branch, if any. */
      readonly existing?: WorktreeInfo;
      /** The branch exists with no worktree: a new worktree checks it out rather than cutting it again. */
      readonly branchExists: boolean;
      /**
       * Sprint 5.5: the folder name of a worktree that still holds the branch though its folder is gone, until
       * `git worktree prune`. The branch can't be checked out again until then; a typed name still makes a new one.
       */
      readonly staleFolder?: string;
      /** Where a new branch would start; undefined when the repo has no commits. */
      readonly base?: WorktreeBase;
      /** Where *Start* puts it without asking, or `ask`. */
      readonly place: PlanPlace | 'ask';
      /** T5-82: `origin` already has the item's new branch, as last fetched; *Start* then opens the menu. */
      readonly origin?: PlanOriginClash;
    }
  | { readonly kind: 'refused'; readonly reason: string };

/** Where an item starts. */
export type PlanPlace = 'worktree' | 'existing' | 'folder';

export interface PlanStartRequest {
  readonly repoPath: string;
  readonly item: PlanItemRef;
  readonly place: PlanPlace;
  /** For a new worktree: the name the user typed (the branch's, by default). */
  readonly name?: string;
  /** For a new worktree on a new branch: the base commit the menu showed. */
  readonly baseCommit?: string;
  /** T5-82: the merged copy on `origin` the menu showed, ticked to be deleted: its commit, the push's lease. */
  readonly deleteOrigin?: string;
}

export type PlanStartResult =
  | { readonly kind: 'ready'; readonly folder: string; readonly worktree?: WorktreeInfo }
  | { readonly kind: 'refused'; readonly reason: string };

/** What a path in a terminal names (sprint 2.9, ADR 0019). The window never learns an outside file's path. */
export type TerminalPath =
  /** Inside the session's folder: `path` relative to it, `''` for the folder itself. */
  | { readonly kind: 'files'; readonly path: string; readonly folder: boolean }
  /** A file outside the folder, opened in the editor: its name, or undefined when none is found. */
  | { readonly kind: 'editor'; readonly editor: string | undefined }
  | { readonly kind: 'none' };

export type OpenPathResult =
  { readonly kind: 'opened' } | { readonly kind: 'failed'; readonly reason: string };

/** Where a new worktree's branch starts (sprint 2.4, ADR 0009): the repo's default branch, or its folder's branch. */
export type WorktreeBaseRule = 'default-branch' | 'folder-branch';

/** The editors *Open in…* knows (sprint 2.4), and a command of the user's own. */
export type EditorChoice = 'vscode' | 'cursor' | 'zed' | 'custom';

/**
 * Canopy's settings (sprint 2.4, ADR 0015), kept in `settings.json`. Missing ones take today's behaviour. Nothing here
 * is a Claude Code setting: `agents.claude` holds what Canopy passes when it starts `claude`.
 */
export interface Settings {
  readonly worktrees: {
    /** What a newly added repo's *Second session* choice starts as. */
    readonly newRepoChoice: WorktreeChoice;
    readonly base: WorktreeBaseRule;
  };
  readonly editor: {
    readonly choice: EditorChoice;
    /** For `custom`: a program and its arguments; the session's folder is added last. */
    readonly command: string;
  };
  readonly terminal: {
    readonly fontFamily: string;
    readonly fontSize: number;
    readonly scrollback: number;
    /** Monaco's, for *Changes* and *Files*. */
    readonly editorFontSize: number;
    /** Whether *Files*' editor wraps long lines (T2-16); *Changes*' diffs never do. */
    readonly editorWrap: boolean;
  };
  readonly agents: {
    readonly claude: {
      /** The `claude` to run; empty for the one on the login shell's PATH. */
      readonly path: string;
      /** Extra arguments for every session started or reopened, as typed. */
      readonly args: string;
      /** Sprint 7.1 (P10): Claude's task tools turned on for every session Canopy starts, or left as found. */
      readonly taskTools: TaskTools;
    };
  };
  /** Where *Plans*' *Start* puts a sprint's or a task's session (sprint 5.2, P3); a repo may choose otherwise. */
  readonly plans: {
    readonly sprintsStartIn: StartIn;
    readonly tasksStartIn: StartIn;
  };
  /**
   * Sprint 7.6, P2: the mode a batch's start tick is pre-set to, as a global default and each repo's own, by its folder
   * (a repo not listed takes the default). Neither acts on its own.
   */
  readonly modes: {
    readonly default: Mode;
    readonly repos: Readonly<Record<string, Mode>>;
  };
  /**
   * Sprint 7.5 (P1, P5): each repo's own settings, by its folder. The permission mode its sessions start in (a repo not
   * listed starts them in the user's own default), and its spend figure a day in dollars (none when not listed).
   */
  readonly projects: {
    readonly permissionModes: Readonly<Record<string, PermissionMode>>;
    readonly spendFigures: Readonly<Record<string, number>>;
    /**
     * T5-116: the repos with *Ask with options* off, by their folder: their sessions get no ask line. A repo not listed
     * has it on, the default.
     */
    readonly askInText: Readonly<Record<string, true>>;
  };
  /**
   * T5-120: Canopy's own session, which belongs to no repo. With `askWithOptions` (on by default) it gets the adapter's
   * ask line, as a repo's sessions do with T5-116's *Ask with options*.
   */
  readonly canopySession: {
    readonly askWithOptions: boolean;
  };
}

/** One setting, by its place in `Settings`, and the value it takes. */
export interface SettingValues {
  'worktrees.newRepoChoice': WorktreeChoice;
  'worktrees.base': WorktreeBaseRule;
  'editor.choice': EditorChoice;
  'editor.command': string;
  'terminal.fontFamily': string;
  'terminal.fontSize': number;
  'terminal.scrollback': number;
  'terminal.editorFontSize': number;
  'terminal.editorWrap': boolean;
  'agents.claude.path': string;
  'agents.claude.args': string;
  'agents.claude.taskTools': TaskTools; // sprint 7.1, P10
  'plans.sprintsStartIn': StartIn;
  'plans.tasksStartIn': StartIn;
  'modes.default': Mode; // sprint 7.6, P2
  'canopySession.askWithOptions': boolean; // T5-120
}

export type SettingKey = keyof SettingValues;

/**
 * Sprint 7.1 (P10; ADR 0015 amended): `on`, Canopy turns on Claude's task tools in each session it starts, unless the
 * user's environment already sets them; `when-present`, Canopy sets nothing, and only a session whose environment or
 * settings turn them on has them. Fly's feed shows the tasks of a session that has them.
 */
export type TaskTools = 'on' | 'when-present';
export const TASK_TOOLS: readonly TaskTools[] = ['on', 'when-present'];

export type SetSettingResult =
  | { readonly kind: 'saved'; readonly settings: Settings }
  /** The value wasn't saved; `reason` is shown next to the field. */
  | { readonly kind: 'refused'; readonly reason: string };

/** What Settings shows beside the fields: what Canopy found on this machine. */
export interface SettingsInfo {
  /** Each editor's name, and whether it was found. `custom` is always "found". */
  readonly editors: readonly {
    readonly id: EditorChoice;
    readonly name: string;
    readonly found: boolean;
  }[];
  /** The `claude` found on the login shell's PATH, if any, and its version. */
  readonly claude: { readonly found?: string; readonly version?: string };
  /** Why the saved settings couldn't all be used, for the user (a file set aside, or from a newer Canopy). */
  readonly warning?: string;
}

/** IPC channel names, shared by main and preload so they can't drift apart. */
export const CHANNELS = {
  listRepos: 'repo:list',
  pickRepo: 'repo:pick',
  removeRepo: 'repo:remove',
  setWorktrees: 'repo:set-worktrees',
  worktreeOptions: 'worktree:options',
  checkWorktreeName: 'worktree:check-name',
  createWorktree: 'worktree:create',
  repoWorktrees: 'worktree:list',
  markWorktree: 'worktree:mark',
  setFoundWorktrees: 'repo:set-found-worktrees',
  setCollapsed: 'repo:set-collapsed',
  startSession: 'session:start',
  reopenSession: 'session:reopen',
  write: 'session:write',
  resize: 'session:resize',
  stopSession: 'session:stop',
  listSessions: 'session:list-saved',
  forgetSession: 'session:forget',
  dismissReopen: 'session:dismiss-reopen',
  data: 'session:data',
  state: 'session:state',
  prompt: 'session:prompt',
  branch: 'session:branch',
  exit: 'session:exit',
  openShell: 'shell:open',
  answerSetup: 'shell:answer-setup', // T5-63
  writeShell: 'shell:write',
  resizeShell: 'shell:resize',
  closeShell: 'shell:close',
  shellData: 'shell:data',
  shellExit: 'shell:exit',
  shellProgram: 'shell:program',
  menu: 'app:menu',
  usage: 'session:usage',
  limits: 'app:limits',
  editorName: 'editor:name',
  openInEditor: 'editor:open',
  getSettings: 'settings:get',
  setSetting: 'settings:set',
  settingsInfo: 'settings:info',
  usageSummary: 'usage:summary',
  settings: 'settings:changed',
  listChanges: 'changes:list',
  fileDiff: 'changes:diff',
  pushStatus: 'history:push-status',
  readHistory: 'history:read',
  commitFiles: 'history:files',
  commitDiff: 'history:diff',
  listFolder: 'files:list',
  readFile: 'files:read',
  saveFile: 'files:save',
  changeFile: 'files:change',
  askUnsaved: 'files:ask-unsaved',
  setUnsaved: 'files:set-unsaved',
  loadUntitled: 'files:load-untitled',
  keepUntitled: 'files:keep-untitled',
  popupMenu: 'app:popup-menu',
  // Links and drops in the terminals (sprint 2.9).
  resolveTerminalPath: 'links:resolve-path',
  openPathInEditor: 'links:open-in-editor',
  openLink: 'links:open-url',

  // Plans (sprint 5.1)
  plans: 'plans:list',
  plansChanged: 'plans:changed',
  setPlanSource: 'plans:set-source',
  suggestPlan: 'plans:suggest',
  // Several plans (sprint 5.13)
  setMorePlans: 'plans:set-more',
  setPlanSearch: 'plans:set-search',
  planFiles: 'plans:files',

  // Session cards (sprint 2.11)
  openPullRequest: 'session:open-pull-request',
  // Session links (sprint 2.12)
  sessionLink: 'session:link',
  openSessionLink: 'session:open-link',
  // The workflow plugin (sprint 5.3)
  setWorkflowPlugin: 'workflow:set',
  // Issues (sprint 5.8)
  issues: 'issues:list',
  issuesChanged: 'issues:changed',
  refreshIssues: 'issues:refresh',
  setIssuesShown: 'issues:shown',
  setIssues: 'issues:set',
  suggestIssues: 'issues:suggest',
  openIssue: 'issues:open',
  // Start from the plan (sprint 5.2)
  planPlaces: 'plans:places',
  preparePlanStart: 'plans:prepare-start',
  setRepoStartIn: 'repo:set-start-in',
  setSetupScript: 'repo:set-setup-script',
  // Start a plan (sprint 5.9)
  noPlanState: 'plans:no-plan-state',
  // T7-20: a Fly card action, a row in Activity
  flyLogAction: 'fly:log-action',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.6: messages between sessions (ADR 0022). Main keeps the log; the window reads it, follows it, and answers
// the two questions only the user may: a message from another repo, and the ones waiting for a closed session.

/** What became of a message (ADR 0022). */
export type MessageStatus =
  /** Posted to the receiver's inbox. */
  | 'delivered'
  /** From another repo: it waits for the user's *Deliver* or *Decline* in the window. */
  | 'held'
  /** Cleared to go: posted as soon as the receiver's inbox takes it. */
  | 'pending'
  /** For a session that isn't running: the user chooses on reopening it. */
  | 'queued'
  /** The user declined it, or didn't choose it on reopening the session. */
  | 'declined';

/** A session as a message names it. */
export interface MessageParty {
  /** Canopy's id for the session. */
  readonly sessionId: string;
  /** Its name as Canopy shows it: the name Canopy gave it, else its label. */
  readonly name: string;
  readonly repoPath: string;
  readonly branch?: string;
}

/** One message in the log. */
export interface MessageEntry {
  readonly id: string;
  /** When it was sent. */
  readonly at: number;
  readonly from: MessageParty;
  readonly to: MessageParty;
  readonly text: string;
  readonly status: MessageStatus;
  /** When it was delivered or declined. */
  readonly settledAt?: number;
  /** Why a cleared message hasn't gone yet, for the log. */
  readonly note?: string;
  /** A link the sender offers the user with `show` (sprint 5.11, P5): the entry goes to the user, not a session. */
  readonly link?: MessageLink;
}

/**
 * What `show` links to (sprint 5.11, P5), opened only when the user clicks it: a file in the sender's *Files*, at a
 * line; a changed file's diff in its *Changes*; a sprint or task in *Plans*. Paths are relative to its folder, checked
 * in main (ADR 0013).
 */
export type MessageLink =
  | { readonly kind: 'file'; readonly path: string; readonly line?: number }
  | { readonly kind: 'diff'; readonly path: string }
  | { readonly kind: 'plan'; readonly item: string };

/** The log: every message, newest first. */
export interface MessageLog {
  readonly entries: readonly MessageEntry[];
  /** Why the log won't be kept on disk, for the user (a file set aside, or from a newer Canopy). */
  readonly warning?: string;
}

export interface CanopyApi {
  // sprint 5.6: messages between sessions. The window names a message by its id, never a session's inbox.
  /** The whole log, newest first (entries settled more than 30 days ago are dropped at startup). */
  messageLog(): Promise<MessageLog>;
  /** Each entry added or changed. */
  onMessage(listener: (entry: MessageEntry) => void): Unsubscribe;
  /** Delivers a message held for the user (from another repo). Resolves false when it isn't held. */
  deliverMessage(id: string): Promise<boolean>;
  /** Declines a held message: nothing is posted. Resolves false when it isn't held. */
  declineMessage(id: string): Promise<boolean>;
  /**
   * The user's choice among the messages queued for a session they reopened: those named are delivered, the others
   * declined. Resolves false when the session has none queued.
   */
  answerQueued(sessionId: string, deliver: readonly string[]): Promise<boolean>;
}

/** sprint 5.6: the IPC channels of messages. */
export const MESSAGE_CHANNELS = {
  log: 'messages:log',
  changed: 'messages:changed',
  deliver: 'messages:deliver',
  decline: 'messages:decline',
  answerQueued: 'messages:answer-queued',
} as const;

// T2-29: the conversation a session holds from its start, for the light.

/**
 * The conversation a session holds from its start, as its agent adapter reports it: `new`, with no turn yet (a new
 * session, Claude Code's `/clear`), or `resumed`, one with turns (a reopen, Claude Code's `/resume`). The window's
 * light reads it: *idle* for a new one, *seen* for a resumed one until its next turn.
 */
export type ConversationStart = 'new' | 'resumed';

export interface SessionConversationNotice {
  readonly sessionId: string;
  readonly start: ConversationStart;
}

export interface CanopyApi {
  // T2-29: each conversation a session starts holding (the launch, `/resume`, `/clear`); not `/compact`.
  onConversationStart(listener: (notice: SessionConversationNotice) => void): Unsubscribe;
}

/** T2-29: the IPC channel of a session's conversation start. */
export const CONVERSATION_CHANNELS = {
  started: 'session:conversation-started',
} as const;

// T2-30: the session API's light in the window's words.

/**
 * A running session's light at rest, as the window shows it (sprint 2.14): *idle* before any turn, *finished* until the
 * user looks at a turn that ended, *seen* after. Only the window knows which, as only it knows what the user looked at.
 */
export type RestingLight = 'idle' | 'finished' | 'seen';

export interface CanopyApi {
  // T2-30: the window tells main what it shows, so the sessions tool answers in the window's words.
  /**
   * The light the window shows for a running session at rest, with main's state it worked it out from. Main keeps it
   * only while its own state is that one, and resolves false when it isn't (a newer state is on its way).
   */
  reportLight(sessionId: string, state: SessionState, light: RestingLight): Promise<boolean>;
}

/** T2-30: the IPC channel of the window's light. */
export const LIGHT_CHANNELS = {
  report: 'sessions:report-light',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.7: a batch's merge order (ADR 0023). The window names a repo and a branch its batch listed; main checks both.

export interface CanopyApi {
  /** Every repo's batch, as of its last check. */
  batches(): Promise<readonly RepoBatch[]>;
  /** A repo's batch changed, or emptied (no branches). */
  onBatch(listener: (batch: RepoBatch) => void): Unsubscribe;
  /**
   * The user's hold (no *clear* until released) or put-ahead (clear first once its own conditions are met) on a branch
   * in a repo's batch. Resolves false when the branch isn't in it.
   */
  markBatch(
    repoPath: string,
    branch: string,
    what: 'hold' | 'ahead',
    on: boolean,
  ): Promise<boolean>;
  /**
   * Sprint 5.12, P3: makes a running session its repo's coordinator, which gets the repo's notices in place of each
   * session concerned; `null` clears it. Kept in memory only. Resolves false when the session doesn't run in that repo,
   * or the repo has no batch.
   */
  setCoordinator(repoPath: string, sessionId: string | null): Promise<boolean>;
}

/** sprint 5.7: the sender's id on a notice from Canopy itself (P4); no session has it, so none can be answered. */
export const CANOPY_SENDER = 'canopy';

/** sprint 5.11, P5: the receiver's id on a link a session shows the user; no session has it. */
export const USER_RECEIVER = 'user';

/** sprint 5.7: the IPC channels of the batch. */
export const BATCH_CHANNELS = {
  list: 'batch:list',
  changed: 'batch:changed',
  mark: 'batch:mark',
  /** Sprint 5.12, P3: a repo's coordinator, or none. */
  coordinator: 'batch:coordinator',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.11: a session's asks, each waiting for the user's *Confirm* in the window (P1; plans brief, decision 12).

export interface CanopyApi {
  /** The asks waiting for the user, oldest first. */
  asks(): Promise<readonly Ask[]>;
  /** The list changed: an ask added, answered, or dropped when its caller ended. */
  onAsks(listener: (asks: readonly Ask[]) => void): Unsubscribe;
  /**
   * The user's *Confirm* of an ask, with the ids of its choices they left on: main runs it and tells the caller.
   * Resolves false when no such ask waits.
   */
  confirmAsk(id: string, on: readonly string[]): Promise<boolean>;
  /** The user's *Decline*: nothing runs, and the caller is told. Resolves false when no such ask waits. */
  declineAsk(id: string): Promise<boolean>;
}

/** sprint 5.11: the IPC channels of the asks. */
export const ASK_CHANNELS = {
  list: 'asks:list',
  changed: 'asks:changed',
  confirm: 'asks:confirm',
  decline: 'asks:decline',
} as const;

// sprint 5.11, P2: a session main wants started (a confirmed `start_session`; sprint 5.14's added worktrees).

/** What main asks the window to start: the window starts it as any other, handing `ticket` back as `fromMain`. */
export interface MainStartRequest {
  readonly repoPath: string;
  readonly folder: string;
  readonly ticket: string;
  /** `false`: the new card leaves the selection where it is. */
  readonly select?: false;
}

/** sprint 5.11, P5: a session renamed itself with `rename_session`. */
export interface SessionRenamed {
  readonly sessionId: string;
  readonly name: string;
}

export interface CanopyApi {
  /** Main wants a session started: the window adds its card and starts it. */
  onStartRequested(listener: (request: MainStartRequest) => void): Unsubscribe;
  /** A session's new name (P5). */
  onSessionRenamed(listener: (renamed: SessionRenamed) => void): Unsubscribe;
}

/** sprint 5.11: the IPC channel of a start main asks for, and of a rename. */
export const MAIN_START_CHANNELS = {
  requested: 'sessions:start-requested',
  renamed: 'sessions:renamed',
} as const;

// T5-89: a worktree a session's ask removed (confirmed, or a semi-auto batch's with no *Confirm*).

/**
 * The removed worktree's ended sessions, which main forgot as a card's *Remove* does: the window drops their cards and
 * reads the repo's worktrees again, so the worktree's group goes from the sidebar (maintainer, 2026-12-13).
 */
export interface WorktreeRemoved {
  readonly repoPath: string;
  readonly sessionIds: readonly string[];
}

export interface CanopyApi {
  /** A session's ask removed one of a repo's worktrees (T5-89). */
  onWorktreeRemoved(listener: (removed: WorktreeRemoved) => void): Unsubscribe;
}

/** T5-89: the IPC channel of a removed worktree. */
export const WORKTREE_REMOVED_CHANNEL = 'worktrees:removed';

// ---------------------------------------------------------------------------------------------------------------------
// sprint 4.3: first-run checks (P3, P4), shown in the empty pane while no repo is listed.

export interface CanopyApi {
  /**
   * Runs the first-run checks, `claude` installed and signed in, git and `gh`, and gives what each found. Read-only:
   * fixed commands main chose, and nothing installed. The window asks only while no repo is listed, or on *Check
   * again*.
   */
  firstRunChecks(): Promise<FirstRunChecks>;
  /**
   * Puts a failed check's own fix command, from main's last run of the checks, on the clipboard. The window names the
   * check, never the text. False when that check passed or has no command.
   */
  copyFirstRunFix(id: FirstRunCheckId): Promise<boolean>;
}

/** sprint 4.3: the IPC channels of the first-run checks. */
export const FIRST_RUN_CHANNELS = {
  checks: 'first-run:checks',
  copyFix: 'first-run:copy-fix',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// T4-31: the window's changes read, 3 s unless the end-to-end test shortens it (`shared/changes-poll.ts`).

export interface CanopyApi {
  /** How often a shown session's changes, history and file tree are read, in ms: 3 s outside a test. No IPC. */
  changesPollMs(): number;
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-82: *Start* from *Plans* on a branch name `origin` has, as a session's start checks it (sprint 5.24, P10).

/** The item's new branch on `origin`, as last fetched: what the menu shows before anything is made. */
export interface PlanOriginClash {
  /** The copy's commit, sent back as `deleteOrigin` when the user ticks the tick. */
  readonly commit: string;
  readonly merged: boolean;
  /** The name the session starts on unless a merged copy is deleted. */
  readonly fallback: string;
  /** What happens, in one line, as a session's start says it. */
  readonly line: string;
  /** A merged copy's tick, off until the user ticks it. */
  readonly tick?: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.26: the setup script's trust from the repo's settings (P2–P4), and one trust answering each waiting ask for
// the same text (P1).

/**
 * A repo's setup script as its settings page shows it (sprint 5.26, P2), read when the page opens: turned off; the
 * version the user turned on or last trusted; changed since, with the change as the *Setup* tab shows it (`trusted`
 * absent when Canopy kept no copy, before T5-63); or a file that can't be run or shown, with why.
 */
export type SetupState =
  | { readonly kind: 'off' }
  | { readonly kind: 'trusted'; readonly script: string }
  | { readonly kind: 'changed'; readonly change: SetupChange & { readonly current: string } }
  | { readonly kind: 'unreadable'; readonly script: string; readonly reason: string };

/**
 * A trust from the repo's settings (P3): kept, with how many waiting *Setup* tabs it answered; refused, the file
 * changed since the page read it, with its state now; or refused for another reason.
 */
export type SetupTrustResult =
  | { readonly kind: 'trusted'; readonly answered: number }
  | { readonly kind: 'changed'; readonly state: SetupState }
  | { readonly kind: 'refused'; readonly reason: string };

/** A *Setup* tab another tab's trust answered (P1): main checked and ran it, and sends the result an answer gets. */
export interface SetupAnswered {
  readonly sessionId: string;
  readonly result: OpenShellResult;
}

export interface CanopyApi {
  /** The repo's setup script, read now: for a listed repo only, its path from the repo's own settings (P4). */
  setupState(repoPath: string): Promise<SetupState>;
  /**
   * Trusts `text` as the repo's setup script `script` (P3), runs nothing, and answers each *Setup* tab waiting on that
   * text. Refused unless the repo is listed, `script` is its setup script, and the file still holds `text`.
   */
  trustSetupScript(repoPath: string, script: string, text: string): Promise<SetupTrustResult>;
  /** A *Setup* tab answered by a trust given elsewhere (P1). */
  onSetupAnswered(listener: (answered: SetupAnswered) => void): Unsubscribe;
}

/** sprint 5.26: the IPC channels of the setup script's trust. */
export const SETUP_TRUST_CHANNELS = {
  state: 'setup:state',
  trust: 'setup:trust',
  answered: 'setup:answered',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 7.3: Canopy's own session (P2), pinned at the top of the sidebar. It belongs to no repo.

/** Whether this run has Canopy's session, and the folder it runs in (its card's `repoPath` and `folder`). */
export type CanopySessionInfo =
  { readonly on: true; readonly folder: string; readonly name: string } | { readonly on: false };

export interface CanopyApi {
  /** Whether Canopy's session runs in this launch, and where. */
  canopySession(): Promise<CanopySessionInfo>;
  /**
   * Starts Canopy's session at the terminal's size: its kept conversation resumed, or a new one. When it already runs
   * (a reloaded window), its id. Main picks the folder and the conversation; the window names neither.
   */
  startCanopySession(cols: number, rows: number): Promise<StartSessionResult>;
}

/** sprint 7.3: the IPC channels of Canopy's session. */
export const CANOPY_SESSION_CHANNELS = {
  info: 'canopy-session:info',
  start: 'canopy-session:start',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 7.6: the modes. A batch's mode is the user's tick on its start ask; a semi-auto batch's lead's asks about its
// own batch run with no *Confirm*, shown *done*. The window sets a repo's own mode and drops batches to manual.

export interface CanopyApi {
  /** Sets a repo's own mode (P2), by its folder; `default` follows the global default. Resolves false if refused. */
  setRepoMode(repoPath: string, mode: RepoMode): Promise<boolean>;
  /** Sets a repo's batch to manual (P5): its lead's next asks wait for *Confirm*. False when it has no semi-auto batch. */
  setBatchManual(repoPath: string): Promise<boolean>;
  /** *All to manual* (P5): every batch, every repo's own mode and the global default. */
  allToManual(): Promise<void>;
  /** The asks that ran with no *Confirm* in the last minute (P4), newest last. */
  doneAsks(): Promise<readonly DoneAsk[]>;
  onDoneAsks(listener: (done: readonly DoneAsk[]) => void): Unsubscribe;
}

/** sprint 7.6: the IPC channels of the modes. */
export const MODE_CHANNELS = {
  setRepoMode: 'modes:set-repo',
  setBatchManual: 'modes:batch-manual',
  allToManual: 'modes:all-manual',
  done: 'modes:done',
  doneChanged: 'modes:done-changed',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.19: *Activity* (ADR 0025), every turn, session-API call and action of the window's own, kept 30 days, a file
// a day. The window names a day and a turn, never a file.

export interface CanopyApi {
  /** The days with activity, newest first, within the 30 kept. */
  activityDays(): Promise<readonly string[]>;
  /** A day's rows (`YYYY-MM-DD`, one of `activityDays`), newest first; none for a day past keeping. */
  activityRows(day: string): Promise<readonly ActivityRow[]>;
  /** Each new row, and a turn's row again when it changes (same id), as main makes it. */
  onActivity(listener: (row: ActivityRow) => void): Unsubscribe;
  /** A turn's whole reply, while it is its session's last turn; undefined otherwise. */
  turnReply(sessionId: string, turnId: string): Promise<string | undefined>;
}

/** sprint 5.19: the IPC channels of *Activity*. */
export const ACTIVITY_CHANNELS = {
  days: 'activity:days',
  rows: 'activity:rows',
  row: 'activity:row',
  reply: 'activity:reply',
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// sprint 7.5: project settings. A repo's permission mode for the sessions it starts, and its spend figure a day, set
// on its settings page; both checked in main, by a listed repo's folder.

export interface CanopyApi {
  /** Sets the permission mode a repo's sessions start in (P1); `default` passes none. Resolves false if refused. */
  setRepoPermissionMode(repoPath: string, mode: RepoPermissionMode): Promise<boolean>;
  /** Sets a repo's spend figure a day, in dollars (P5); `null` clears it. */
  setRepoSpendFigure(repoPath: string, figure: number | null): Promise<SetSpendFigureResult>;
}

/** sprint 7.5: the IPC channels of project settings. */
export const PROJECT_CHANNELS = {
  setPermissionMode: 'projects:set-permission-mode',
  setSpendFigure: 'projects:set-spend-figure',
} as const;

// sprint 7.1: Fly (P9; ADR 0007), the page of everything waiting on the user. Main keeps Claude's cards, the *Later*
// fold, the feed and each session's last reply, and sends their text as it sends a light: never a path to read or a
// command to run. Canopy's own items are answered through 5.25's calls, unchanged.

export interface CanopyApi {
  /** Fly as main holds it now: the cards, *Later*, the feed (newest first) and each running session's last reply. */
  fly(): Promise<FlySnapshot>;
  /** Each change of the cards, *Later* or the last replies: the whole of them, the feed left out. */
  onFlyQueue(listener: (queue: Omit<FlySnapshot, 'feed'>) => void): Unsubscribe;
  /** Each new feed line. */
  onFlyLine(listener: (line: FlyLine) => void): Unsubscribe;
  /** *Not yet* (P5): a card, or a Canopy item by its key, to *Later*. Resolves false when nothing has the id. */
  flyNotYet(id: string): Promise<boolean>;
  /** Picks a card from *Later* back into the queue. Resolves false when it isn't there. */
  flyPick(id: string): Promise<boolean>;
}

/** sprint 7.1: the IPC channels of Fly. */
export const FLY_CHANNELS = {
  read: 'fly:read',
  queue: 'fly:queue',
  line: 'fly:line',
  notYet: 'fly:not-yet',
  pick: 'fly:pick',
} as const;

// T7-4: a repo past its spend figure today, marked in the sidebar and *Fly* from main's check (the one *Activity*'s
// spend row comes from). Main sends the list, never a path to read.

export interface CanopyApi {
  /** The repos past their spend figure today, as main holds them now. */
  spendMarks(): Promise<readonly SpendMark[]>;
  /** Each change of that list: the whole of it, sent again at local midnight. */
  onSpendMarks(listener: (marks: readonly SpendMark[]) => void): Unsubscribe;
}

/** T7-4: the IPC channels of the spend marks. */
export const SPEND_CHANNELS = {
  read: 'spend:read',
  changed: 'spend:changed',
} as const;

// T7-13: a *turn ended* card's *Open* and *Mark seen* drop it in main whatever its session does now: the window's
// *seen* light, which drops it too, comes only at rest. The window names the card, never a session to mark.

export interface CanopyApi {
  /** A *turn ended* card's *Open* or *Mark seen*: it goes, its turn looked at. Resolves false when no such card waits. */
  flySeen(id: string): Promise<boolean>;
}

/** T7-13: the IPC channel of a card's *Open* and *Mark seen*. */
export const FLY_SEEN_CHANNELS = {
  seen: 'fly:seen',
} as const;

// Sprint 7.2: answering from Fly (ADR 0026). The window names a card, the request it showed and a choice, or a card
// and the prompt typed on it; main checks each against the card (the race rule, P8) and never takes a hook reply or a
// key sequence from the window (P9).

export interface CanopyApi {
  /** Answers a *needs you* card's dialog with `choice`, for the `request` it showed. Refused with why, and nothing sent. */
  flyAnswer(cardId: string, request: string, choice: FlyChoice): Promise<FlyAnswerResult>;
  /** Sends the next prompt from a *turn ended* card: typed, submitted and confirmed, or typed and not sent. */
  flySendPrompt(cardId: string, text: string): Promise<FlySendResult>;
}

/** Sprint 7.2: the IPC channels of Fly's answers. */
export const FLY_ANSWER_CHANNELS = {
  answer: 'fly:answer',
  send: 'fly:send',
} as const;

// T7-20: each Fly card action a row in *Activity*. The window names the card, the action and how it was given, after the
// action's own call answered; main writes what it did from its own record of that call.

export interface CanopyApi {
  /**
   * Logs a card action, by key or click, once its own call (`flyAnswer`, `flySendPrompt`, `flySeen`, `flyNotYet`)
   * answered; an *Open* that calls nothing in main right away. Resolves false, and logs nothing, for a card main
   * doesn't know.
   */
  flyLogAction(cardId: string, action: FlyCardAction, via: FlyVia): Promise<boolean>;
}

// T5-116: a repo's *Ask with options*, set on its settings page and checked in main by a listed repo's folder. On, its
// sessions get the adapter's ask line, so a question with a few answers comes as the agent's question tool, which Fly
// answers with a key; the line's text is the adapter's, never the window's.

export interface CanopyApi {
  /** Turns a repo's *Ask with options* on or off, for the sessions it starts or reopens next. Resolves false if refused. */
  setRepoAskWithOptions(repoPath: string, on: boolean): Promise<boolean>;
}

/** T5-116: the IPC channel of a repo's *Ask with options*. */
export const ASK_WITH_OPTIONS_CHANNELS = {
  set: 'projects:set-ask-with-options',
} as const;

// T7-28: ⌘. leaves *Fly*'s lent terminal, and ⌘Esc where it arrives. Main catches either in `before-input-event`,
// ahead of the page, xterm and the menu, and tells the window. A real ⌘Esc never reached Canopy on a Mac in T7-28's
// check (T4-47's walk, 2026-12-16), which Playwright's key, sent straight into the page past main, never showed.

export interface CanopyApi {
  /** Calls `listener` each time ⌘. or ⌘Esc is pressed in the window, caught in main before the page sees it. */
  onLeaveKey(listener: () => void): () => void;
}

/** T7-28: the IPC channel of the leave key. */
export const LEAVE_KEY_CHANNELS = {
  pressed: 'fly:leave-key',
} as const;

// T7-21 (#226): the tools each session runs now, for *Fly*'s pop-out band and the HUD's head while its turn is open.
// Main keeps them in memory for the open turn only, and sends a session's whole list each time it changes; a path is
// relative to the session's folder, and one outside it is left out.

export interface CanopyApi {
  /** Every session's running tools now; a session with none isn't listed. */
  flyRunning(): Promise<readonly FlyRunning[]>;
  /** Calls `listener` with a session's running tools each time they change; none once its turn ends. */
  onFlyRunning(listener: (running: FlyRunning) => void): Unsubscribe;
}

/** T7-21: the IPC channels of the running tools. */
export const FLY_RUNNING_CHANNELS = {
  read: 'fly:running-read',
  changed: 'fly:running',
} as const;

// T5-120: Canopy's own session's *New conversation*, on its card. Main ends the running one, after the user's yes, and
// the next start, which the window asks for at once, is a new conversation that the next launch resumes in its place.
// The window names no conversation: main keeps which one is resumed.

export interface CanopyApi {
  /**
   * Makes Canopy's session start a new conversation next: a running one ends first, once the user confirms. Resolves
   * true when the window should start it again, false when the user cancelled or it's off in this run.
   */
  newCanopyConversation(): Promise<boolean>;
}

/** T5-120: the IPC channel of Canopy's session's *New conversation*. */
export const CANOPY_NEW_CONVERSATION_CHANNELS = {
  start: 'canopy-session:new-conversation',
} as const;

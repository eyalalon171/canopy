/**
 * The window's model of its sessions, as a pure reducer so the light rules are testable without a DOM.
 *
 * Lights (sprint 1.2): *working*, *background*, *needs you* and *exited* come straight from the adapter; a turn that
 * ended is *finished* until the user looks at the session (selected while the window has focus), then *seen* (sprint
 * 2.14). *Idle* is left for a conversation with no turn yet: a new session, or one after `/clear`; a `/resume`d
 * conversation, which has turns, is *seen* until its next turn (T2-29).
 *
 * Folders (sprint 1.4): a session runs in its repo's own folder or in one of the repo's worktrees; its row shows the
 * branch, the worktree and how long since its light last changed (`stamp`).
 *
 * Saved sessions (sprint 1.5): sessions remembered from an earlier run come back as *closed* rows, not running.
 *
 * Tabs (sprint 2.1): each session's pane has *Claude* and its shells; the row remembers which is open, and a click on
 * the row opens *Claude* (T2-27). A finished turn is seen only once *Claude* is shown.
 *
 * Usage (sprint 2.1, P10-P11): each session's context and cost, and the plan's limits for the whole account, as the
 * agent's status line last reported them.
 */
import type {
  ConversationStart,
  ListedSession,
  PlanLimit,
  PlanLimits,
  Repo,
  SessionExit,
  SessionLink,
  SessionState,
  SessionUsage,
} from '../../shared/api';
import { labelFromPrompt, shownName } from '../../shared/label';
import { withOptional } from '../../shared/optional';
import type { PlanItemRef } from '../../shared/start';

import { reordered } from './tab-drag';

export type Light =
  | 'starting'
  | 'working'
  | 'background'
  | 'needs_you'
  | 'finished'
  | 'seen'
  | 'idle'
  | 'exited'
  | 'closed';

/** The *Claude* tab's id. */
export const CLAUDE_TAB = 'claude';

/** The *Changes* tab's id (sprint 2.2): right after *Claude*. */
export const CHANGES_TAB = 'changes';

/** The *Files* tab's id (sprint 2.3): after *Changes*, the last of the top tabs. */
export const FILES_TAB = 'files';

/**
 * The *Messages* tab's id (sprint 5.6, spike C): its repo's message log, after *Files*. Not one of `TOP_TABS`, so
 * ⌘1…⌘3 and stepping through the tabs stay as they were.
 */
export const MESSAGES_TAB = 'messages';

/** One of a session's shells (sprint 2.1, P3). */
export interface ShellTab {
  /** The window's own key, known before the shell has an id. */
  readonly key: string;
  /** 1, 2, … per session, never reused: "Shell N". */
  readonly number: number;
  /** Main's id, once it has started. */
  readonly id?: string;
  /** The program running in it, or undefined at its prompt. */
  readonly program?: string;
  /**
   * The session's *Setup* tab (sprint 5.2, P9): it runs the repo's setup script, out of the way while it runs; it closes
   * itself on success, and stays, shown, on a failure (sprint 5.17, P5).
   */
  readonly setup?: true;
  /** A *Setup* tab whose script ended: its exit code; -1 when it couldn't start. */
  readonly ended?: number;
  /** A *Setup* tab: an ask's first command is sent once it passes (sprint 5.17, P6). */
  readonly sendsAfter?: true;
  /** A *Setup* tab whose script changed since the user trusted it, waiting on their answer (T5-63). */
  readonly asks?: true;
  /** A *Setup* tab the user skipped: its script didn't run (T5-63). */
  readonly skipped?: true;
}

/** A session's shells' panel (sprint 2.10, T2-15). */
export interface Panel {
  readonly shown: boolean;
  readonly shell?: string;
  /** Focus was last in the panel: a switch back to the session focuses its shell, not the tab above. */
  readonly focus: boolean;
  readonly height: number;
}

/** The panel's height when it first opens, and the most and least it can take (P2), as shares of the pane. */
export const PANEL_HEIGHT = { start: 0.35, min: 0.12, max: 0.85 } as const;

export const NO_PANEL: Panel = { shown: false, focus: false, height: PANEL_HEIGHT.start };

export interface SessionEntry {
  /** The window's own key, known before the session has an id. */
  readonly key: string;
  readonly repoPath: string;
  /** Where it runs: the repo's own folder or one of its worktrees. */
  readonly folder: string;
  /** 1, 2, … per repo, for the "Session N" label. */
  readonly number: number;
  /** The branch checked out in its folder, once known; undefined when unknown or detached (see `detached`). */
  readonly branch: string | undefined;
  readonly detached: boolean;
  /** When its light last changed, in ms since 1970 (0 until stamped). */
  readonly since: number;
  readonly id?: string;
  readonly label?: string;
  readonly state?: SessionState;
  /** The last turn ended and the user hasn't looked since. */
  readonly unseen: boolean;
  /**
   * Its conversation has had a turn (sprint 2.14, P3): set by a turn's end. A reopened row starts with it: it was
   * saved only once it had a prompt (ADR 0010). Since T2-29 the conversation start main reports sets it too, or clears
   * it: a resumed one (`/resume`, a reopen) has turns, a new one (`/clear`, a new session) has none. Main's `idle`
   * notice no longer clears it: main starts every session at `idle` and reports only changes, so a `/clear` before any
   * turn sends no notice, and `/resume` and `/clear` send the same one.
   */
  readonly hasTurn: boolean;
  readonly exit?: SessionExit;
  /** The user ended it with Stop, so its exit code says nothing worth showing. */
  readonly stopped?: boolean;
  /** Remembered from an earlier run and not running in this one (sprint 1.5). */
  readonly closed: boolean;
  /** Closed, and it was still open when Canopy last quit or crashed: offered for reopening. */
  readonly openAtClose: boolean;
  /** Set when the row was reopened: the saved id its terminal resumes, instead of starting a new session. */
  readonly resumeId?: string;
  /** Closed, and its folder (or its repo's) is gone, so it can't be reopened (sprint 1.5, P5). */
  readonly gone: boolean;
  /** Its open shells, in tab order (sprint 2.1), in the panel under the tabs (sprint 2.10). */
  readonly shells: readonly ShellTab[];
  /** The open top tab: `CLAUDE_TAB`, `CHANGES_TAB` or `FILES_TAB`. */
  readonly tab: string;
  /**
   * The shells' panel under the top tabs (sprint 2.10, T2-15), the same under each: whether it shows, the shell it
   * shows (a key in `shells`), whether the user last worked in it, and its height as a share of the pane.
   */
  readonly panel: Panel;
  /** The number the next shell gets. */
  readonly nextShell: number;
  /** Its usage as last reported in this run (sprint 2.1, P10). */
  readonly usage?: SessionUsage;
  /** The latest artifact it published in this run (sprint 2.12, P3): a badge that opens it. Gone once it exits. */
  readonly artifact?: SessionLink;
  /** Started from this item of its repo's plan (sprint 5.2): main types the item's prompt into it. */
  readonly item?: PlanItemRef;
  /** Started by *Add to plan* on this issue of its repo (sprint 5.8, P7). */
  readonly issue?: number;
  /** Started by *Start a plan* (sprint 5.9, P4): main types `/canopy:plan-init` into it. */
  readonly planInit?: true;
  /** Started by main (sprint 5.11, P2): the ticket its start hands back, for main's name and typed prompt. */
  readonly ticket?: string;
  /** The name Canopy gave it with the agent (`-n`; sprint 5.11): shown before its label. */
  readonly name?: string;
  /**
   * Canopy's own session (sprint 7.3, P2): pinned at the top of the sidebar, in no repo's group. Its `repoPath` and
   * `folder` are its own folder, which no repo has.
   */
  readonly canopy?: true;
}

export interface Model {
  readonly repos: readonly Repo[];
  readonly sessions: readonly SessionEntry[];
  readonly selected: string | undefined;
  readonly focused: boolean;
  /** States and prompts that arrived before their session's id was known. */
  readonly early: Readonly<
    Record<string, { state?: SessionState; label?: string; start?: ConversationStart }>
  >;
  readonly nextKey: number;
  /** The plan's limits: each window the freshest any session reported (sprint 2.1, P11). */
  readonly limits?: PlanLimits;
}

export const initialModel: Model = {
  repos: [],
  sessions: [],
  selected: undefined,
  focused: true,
  early: {},
  nextKey: 1,
};

export type Action =
  | { readonly type: 'reposLoaded'; readonly repos: readonly Repo[] }
  | { readonly type: 'repoAdded'; readonly repo: Repo }
  | { readonly type: 'repoRemoved'; readonly path: string }
  | { readonly type: 'repoChanged'; readonly repo: Repo }
  | {
      readonly type: 'sessionRequested';
      readonly repoPath: string;
      readonly folder?: string;
      readonly item?: PlanItemRef;
      readonly issue?: number;
      readonly planInit?: true;
      /** sprint 5.11: a start main asked for. */
      readonly ticket?: string;
      /** sprint 5.11: `false` leaves the selection where it is (a start the user didn't just ask for). */
      readonly select?: false;
    }
  | {
      /**
       * sprint 7.3, P2: Canopy's own session, at launch or on its card's *Restart*: its card replaces an ended one, and
       * keeps the selection when that one had it.
       */
      readonly type: 'canopyRequested';
      readonly folder: string;
      readonly name: string;
      /**
       * T5-120: its card's *New conversation*, after main ended the running one: its card is replaced even while its
       * exit is still on the way.
       */
      readonly fresh?: true;
    }
  | {
      /** T5-89: a removed worktree's ended sessions, which main forgot: their cards go, as each one's *Remove*. */
      readonly type: 'worktreeRemoved';
      readonly ids: readonly string[];
    }
  | {
      /** sprint 5.11, P5: a session renamed itself. */
      readonly type: 'sessionRenamed';
      readonly id: string;
      readonly name: string;
    }
  | {
      readonly type: 'sessionStarted';
      readonly key: string;
      readonly id: string;
      readonly branch?: string | undefined;
      /** Main has a setup script for it to run: a *Setup* tab is added (sprint 5.2, P9). */
      readonly setup?: boolean;
      /** The name main gave it (sprint 5.11). */
      readonly name?: string | undefined;
      /** An ask's first command waits on the setup script (sprint 5.17, P6). */
      readonly sendsAfterSetup?: boolean;
    }
  | { readonly type: 'branch'; readonly id: string; readonly branch: string | undefined }
  | { readonly type: 'sessionFailed'; readonly key: string }
  | { readonly type: 'state'; readonly id: string; readonly state: SessionState }
  /** T2-29: the conversation a session holds from its start, new or resumed. */
  | { readonly type: 'conversationStart'; readonly id: string; readonly start: ConversationStart }
  | { readonly type: 'prompt'; readonly id: string; readonly text: string }
  | { readonly type: 'exited'; readonly exit: SessionExit }
  | { readonly type: 'stopping'; readonly key: string; readonly stopping: boolean }
  | { readonly type: 'select'; readonly key: string }
  | { readonly type: 'remove'; readonly key: string }
  | { readonly type: 'focus'; readonly focused: boolean }
  | { readonly type: 'savedLoaded'; readonly sessions: readonly ListedSession[] }
  | { readonly type: 'reopenDismissed' }
  | { readonly type: 'reopenRequested'; readonly key: string }
  | { readonly type: 'reopenFailed'; readonly key: string }
  /** A top tab, or a shell's key: that shell shown in the panel (sprint 2.10). */
  | { readonly type: 'tab'; readonly key: string; readonly tab: string }
  | { readonly type: 'panel'; readonly key: string; readonly shown: boolean }
  | { readonly type: 'panelFocus'; readonly key: string; readonly focus: boolean }
  | { readonly type: 'panelHeight'; readonly key: string; readonly height: number }
  /** `tabs`: the ones the session shows (`shownTabs`, T7-2); `TOP_TABS` when left out. */
  | { readonly type: 'tabAt'; readonly index: number; readonly tabs?: readonly string[] }
  | { readonly type: 'usage'; readonly id: string; readonly usage: SessionUsage }
  | { readonly type: 'link'; readonly id: string; readonly link: SessionLink }
  | { readonly type: 'limits'; readonly limits: PlanLimits }
  | { readonly type: 'tabStep'; readonly delta: 1 | -1; readonly tabs?: readonly string[] }
  | { readonly type: 'shellRequested'; readonly key: string }
  | { readonly type: 'shellOpened'; readonly shellKey: string; readonly id: string }
  | { readonly type: 'shellFailed'; readonly shellKey: string }
  | { readonly type: 'shellExited'; readonly id: string; readonly exitCode?: number }
  /** A *Setup* tab asks before its changed script runs, or the user skipped it (T5-63). */
  | { readonly type: 'setupAsks'; readonly shellKey: string }
  | { readonly type: 'setupSkipped'; readonly shellKey: string }
  /** An ended *Setup* tab closed (sprint 5.2). */
  | { readonly type: 'shellDismissed'; readonly shellKey: string }
  /** A shell's tab dragged beside another of its session's, before it or after it (T2-21). */
  | {
      readonly type: 'shellMoved';
      readonly from: string;
      readonly to: string;
      readonly after: boolean;
    }
  | { readonly type: 'shellProgram'; readonly id: string; readonly program: string | undefined }
  /** T7-10: Fly's *Mark seen* on a *turn ended* card: the session's ended turn counts as looked at. */
  | { readonly type: 'markSeen'; readonly id: string };

export { labelFromPrompt };

export function lightOf(entry: SessionEntry): Light {
  if (entry.closed) return 'closed';
  if (entry.exit !== undefined) return 'exited';
  switch (entry.state) {
    case undefined:
      if (entry.id === undefined) return 'starting';
      return entry.hasTurn ? 'seen' : 'idle';
    case 'idle':
      return entry.hasTurn ? 'seen' : 'idle';
    case 'turn_ended':
      return entry.unseen ? 'finished' : 'seen';
    default:
      return entry.state;
  }
}

/**
 * What a card and the window call a session: its name, else *Session N* (T5-23), as messages, the session API and
 * Canopy's notices name it (`shownName`).
 */
export function sessionLabel(entry: SessionEntry): string {
  return shownName(entry);
}

/**
 * A session's label from the user's prompt, on its own line of the card's tooltip (sprint 5.11): every labelled
 * session's since T5-23, as the card shows only its name or *Session N*.
 */
export function labelLine(entry: SessionEntry): string {
  return entry.label === undefined || entry.label === sessionLabel(entry) ? '' : `\n${entry.label}`;
}

/** The last part of a path: a folder's name. */
export function folderName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Whether the session runs in one of its repo's worktrees rather than the repo's own folder. */
export function inWorktree(entry: SessionEntry): boolean {
  return entry.folder !== entry.repoPath;
}

/** A short age: "now", "4 min", "2 h", "3 d". */
export function ageText(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h`;
  return `${String(Math.floor(hours / 24))} d`;
}

/** "just now", "4 min ago". */
export function agoText(ms: number): string {
  const age = ageText(ms);
  return age === 'now' ? 'just now' : `${age} ago`;
}

/** Where a session runs: its branch (or "detached"), and the worktree's folder when it isn't the repo's own. */
export function whereText(entry: SessionEntry): string {
  // Sprint 7.3: Canopy's own session runs in no repo.
  if (entry.canopy === true) return 'every repo';
  const parts: string[] = [];
  if (entry.branch !== undefined) parts.push(entry.branch);
  else if (entry.detached) parts.push('detached');
  if (inWorktree(entry)) parts.push(folderName(entry.folder));
  return parts.join(' · ');
}

/**
 * Where a session runs and how long since its light changed, as one line (sprint 1.4, P7): the card's tooltip. A
 * folder that's gone says so first (sprint 1.5, P5).
 */
export function sessionDetail(entry: SessionEntry, now: number): string {
  const where = entry.gone
    ? ['folder gone', whereText(entry)].filter((p) => p !== '').join(' · ')
    : whereText(entry);
  if (entry.since === 0) return where;
  return where === '' ? ageText(now - entry.since) : `${where} · ${ageText(now - entry.since)}`;
}

/** A session card's second line (sprint 2.11, P2, P3): what it shows besides the context bar. */
export interface CardDetail {
  /** The folder is gone: said first, where a narrow card doesn't cut it off (sprint 1.5, P5). */
  readonly gone: boolean;
  /** Its branch (or "detached"), unless it's the branch of the title the card sits under. */
  readonly branch?: string;
  /** How long since its light changed. */
  readonly age?: string;
}

/**
 * A card's second line (sprint 2.11, spike): its branch, the bar and the age. The worktree's folder name has gone,
 * since the card sits under that worktree's own title; the branch goes too when it's the title's (`titleBranch`),
 * so it shows only when the session's branch differs, e.g. after a switch inside it.
 */
export function cardDetail(
  entry: SessionEntry,
  titleBranch: string | undefined,
  now: number,
): CardDetail {
  // Sprint 7.3: Canopy's own session's folder isn't a repo, so it has no branch, detached or not.
  const branch =
    entry.canopy === true ? undefined : (entry.branch ?? (entry.detached ? 'detached' : undefined));
  return {
    gone: entry.gone,
    ...(branch === undefined || branch === titleBranch ? {} : { branch }),
    ...(entry.since === 0 ? {} : { age: ageText(now - entry.since) }),
  };
}

/** Whether a session is running (or starting) in this run: not ended, and not a closed row from an earlier one. */
export function isRunning(entry: SessionEntry): boolean {
  return !entry.closed && entry.exit === undefined;
}

/** Sessions still running in `folder`. */
export function runningIn(model: Model, folder: string): SessionEntry[] {
  return model.sessions.filter((s) => s.folder === folder && isRunning(s));
}

/**
 * Whether the header notes that another session runs in this one's folder: it is running, and so is another session
 * there. Worked out from the sessions now, not stored when it started, so it clears when the other ends and shows on a
 * session already in the folder when a second joins (T5-34).
 */
export function sharesFolder(model: Model, entry: SessionEntry): boolean {
  return isRunning(entry) && runningIn(model, entry.folder).some((s) => s.key !== entry.key);
}

/**
 * Whether Reopen is offered: the session isn't running and has a conversation to resume. Main saves a session at its
 * first prompt, which is also what gives it a label.
 */
export function canReopen(entry: SessionEntry): boolean {
  return !isRunning(entry) && !entry.gone && entry.id !== undefined && entry.label !== undefined;
}

/**
 * Closed sessions that were still open when Canopy last quit or crashed and can be reopened: what the bar's Reopen all
 * reopens.
 */
export function openAtClose(model: Model): SessionEntry[] {
  return model.sessions.filter((s) => s.closed && s.openAtClose && !s.gone);
}

/** Closed sessions that were open when Canopy closed but whose folder is gone: the bar says Reopen all skips them. */
export function goneAtClose(model: Model): SessionEntry[] {
  return model.sessions.filter((s) => s.closed && s.openAtClose && s.gone);
}

/**
 * The reducer with the time: each session whose light changed (or that is new) gets `since = now`. Kept apart so
 * `reduce` stays free of the clock.
 */
export function stamp(before: Model, after: Model, now: number): Model {
  if (before === after) return after;
  const old = new Map(before.sessions.map((s) => [s.key, lightOf(s)]));
  // A new row is stamped only when it has no time yet: a saved session keeps the one it was saved with.
  const stale = (s: SessionEntry) => {
    const was = old.get(s.key);
    return s.since === 0 || (was !== undefined && was !== lightOf(s));
  };
  if (!after.sessions.some(stale)) return after;
  return {
    ...after,
    sessions: after.sessions.map((s) => (stale(s) ? { ...s, since: now } : s)),
  };
}

/**
 * How full a usage bar is (maintainer, 2026-12-05): under 75% is fine, up to 90% high, above that critical. A context
 * bar with a compaction point (sprint 2.11, P10) is read against the point instead: under 80% of the way to it fine,
 * under 95% high, then critical.
 */
export type UsageLevel = 'ok' | 'high' | 'critical';

export function usageLevel(percent: number, point?: number): UsageLevel {
  if (point !== undefined && point > 0) {
    const way = percent / point;
    if (way < 0.8) return 'ok';
    if (way < 0.95) return 'high';
    return 'critical';
  }
  if (percent < 75) return 'ok';
  if (percent <= 90) return 'high';
  return 'critical';
}

/** A session's usage line (sprint 2.1, P10): its context % (shown as a bar) and its cost, e.g. "$0.16". */
export interface UsageParts {
  readonly contextPercent?: number;
  /** Where the session compacts on its own, on the bar's scale (sprint 2.11, P10). */
  readonly compactPercent?: number;
  readonly cost?: string;
}

/**
 * A session's usage line, or undefined until its first reply, when Claude Code starts reporting context (before it,
 * the cost is 0 and the context unknown).
 */
export function usageParts(usage: SessionUsage | undefined): UsageParts | undefined {
  if (usage === undefined) return undefined;
  const context = usage.contextPercent;
  const cost =
    usage.costUsd !== undefined && (context !== undefined || usage.costUsd > 0)
      ? `$${usage.costUsd.toFixed(2)}`
      : undefined;
  if (context === undefined && cost === undefined) return undefined;
  const point = context === undefined ? undefined : usage.compactPercent;
  return {
    ...(context === undefined ? {} : { contextPercent: context }),
    ...(point === undefined ? {} : { compactPercent: point }),
    ...(cost === undefined ? {} : { cost }),
  };
}

/** How a reset time is written: a time of day for the 5-hour window, a day and time for the week. */
export interface ResetFormat {
  readonly time: (ms: number) => string;
  readonly dayAndTime: (ms: number) => string;
}

export const localResetFormat: ResetFormat = {
  time: (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  dayAndTime: (ms) =>
    new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
};

/** One window of the plan line, e.g. { label: '5-hour', percent: 65, resets: '15:30' }. */
export interface LimitPart {
  readonly label: string;
  readonly percent: number;
  readonly resets: string;
}

/**
 * The freshest of two reports of one window. Each session reports the limits as of its own last reply, and re-sends
 * them unchanged on a refresh or a `/clear` (trial on 2.1.337, sprint 2.1 Log), so the latest report can be stale.
 * Within a window usage only grows, and a new window resets later: a later reset time wins, then a higher %.
 */
export function freshestLimit(
  known: PlanLimit | undefined,
  reported: PlanLimit | undefined,
): PlanLimit | undefined {
  if (reported === undefined) return known;
  if (known === undefined || reported.resetsAt > known.resetsAt) return reported;
  if (reported.resetsAt < known.resetsAt) return known;
  return reported.usedPercent >= known.usedPercent ? reported : known;
}

/** The plan's limits after a report: each window the freshest seen (sprint 2.1, P11). */
export function freshestLimits(known: PlanLimits | undefined, reported: PlanLimits): PlanLimits {
  const fiveHour = freshestLimit(known?.fiveHour, reported.fiveHour);
  const week = freshestLimit(known?.week, reported.week);
  return {
    ...(fiveHour === undefined ? {} : { fiveHour }),
    ...(week === undefined ? {} : { week }),
  };
}

/**
 * The plan line's windows (sprint 2.1, P11): the 5-hour window and the week, each with its % used and reset time. A
 * window whose reset time has passed is dropped, as Claude Code drops it.
 */
export function limitParts(
  limits: PlanLimits | undefined,
  now: number,
  format: ResetFormat = localResetFormat,
): LimitPart[] {
  const parts: LimitPart[] = [];
  const add = (label: string, limit: PlanLimit | undefined, resets: (ms: number) => string) => {
    if (limit === undefined || limit.resetsAt <= now) return;
    parts.push({ label, percent: Math.round(limit.usedPercent), resets: resets(limit.resetsAt) });
  };
  add('5-hour', limits?.fiveHour, format.time);
  add('week', limits?.week, format.dayAndTime);
  return parts;
}

/** A shell tab's label: "Shell 2", or "Shell 2 · node" while a program runs in it (sprint 2.1, P3). */
export function shellLabel(shell: ShellTab): string {
  if (shell.setup === true) {
    if (shell.asks === true) return 'Setup · changed'; // T5-63
    if (shell.skipped === true) return 'Setup · skipped';
    if (shell.ended !== undefined)
      return shell.ended === 0
        ? 'Setup · done'
        : shell.ended === -1
          ? 'Setup · didn’t start' // sprint 5.17, P5
          : `Setup · exit ${String(shell.ended)}`;
    return shell.program === undefined ? 'Setup' : `Setup · ${shell.program}`;
  }
  const name = `Shell ${String(shell.number)}`;
  return shell.program === undefined ? name : `${name} · ${shell.program}`;
}

/** What a shell's tab is called in its close button and main's question: *Setup* or *Shell N*. */
export function shellName(shell: ShellTab): string {
  return shell.setup === true ? 'Setup' : `Shell ${String(shell.number)}`;
}

/**
 * Whether a shell can be opened for a session (sprint 2.1, P3): it was started in this run (running or exited), so
 * main knows its folder. A closed row from an earlier run is reopened first.
 */
export function canOpenShell(entry: SessionEntry): boolean {
  return !entry.closed && entry.id !== undefined;
}

/** A shell tab with its running program set, or cleared at its prompt. */
function withProgram(shell: ShellTab, program: string | undefined): ShellTab {
  return withOptional(shell, 'program', program);
}

/**
 * A session that starts in a worktree Canopy just made, whose repo has a setup script, gets a *Setup* tab in its panel
 * (sprint 5.2, P9). It stays out of the way while the script runs (sprint 5.17, P5): the panel isn't opened for it,
 * and its tab isn't selected; the card's mark says it runs (P6).
 */
function withSetupTab(setup: boolean, sendsAfter: boolean, entry: SessionEntry): SessionEntry {
  if (!setup) return entry;
  const key = `${entry.key}-shell${String(entry.nextShell)}`;
  return {
    ...entry,
    shells: [
      ...entry.shells,
      { key, number: entry.nextShell, setup: true, ...(sendsAfter ? { sendsAfter: true } : {}) },
    ],
    nextShell: entry.nextShell + 1,
  };
}

/**
 * A *Setup* tab's script ended (sprint 5.17, P5): on 0 its tab closes, and the panel stays as the user left it; on a
 * failure, or a script that couldn't start (-1), the tab stays with how it ended, and the panel opens on it.
 */
function setupEnded(entry: SessionEntry, shell: ShellTab, exitCode: number): SessionEntry {
  if (exitCode === 0) return withoutShell(entry, shell.key);
  return {
    ...entry,
    shells: entry.shells.map((sh) =>
      sh === shell ? { ...withProgram(sh, undefined), ended: exitCode } : sh,
    ),
    panel: { ...entry.panel, shown: true, shell: shell.key, focus: false },
  };
}

/** What a session's *Setup* tab shows on its card (sprint 5.17, P6; `asks`, T5-63). */
export interface SetupMark {
  readonly kind: 'running' | 'failed' | 'asks';
  readonly shell: ShellTab;
}

/** The card's setup mark's tooltip (sprint 5.17, P6): the script, and what waits on it. */
export function setupMarkTitle(mark: SetupMark, script: string | undefined): string {
  const name =
    script === undefined
      ? 'The setup script'
      : `The setup script, ${script.split('/').pop() ?? script},`;
  if (mark.kind === 'asks')
    return mark.shell.sendsAfter === true
      ? `${name} changed since you trusted it: it runs only once you choose, and its first command waits. Click to see the change.`
      : `${name} changed since you trusted it: it runs only once you choose. Click to see the change.`;
  if (mark.kind === 'running')
    return mark.shell.sendsAfter === true
      ? `${name} is running. Its first command is sent when setup finishes. Click to watch it.`
      : `${name} is running. Click to watch it.`;
  const how =
    mark.shell.ended === -1 ? 'couldn’t start' : `ended with exit code ${String(mark.shell.ended)}`;
  return mark.shell.sendsAfter === true
    ? `${name} ${how}: its first command was typed, not sent. Click to see it.`
    : `${name} ${how}. Click to see it.`;
}

/**
 * A session's *Setup* tab, while it asks (T5-63) or runs, or once it failed: what the card's mark shows (sprint 5.17,
 * P6). A skipped one shows none: the user chose it.
 */
export function setupMark(entry: SessionEntry): SetupMark | undefined {
  const shell = entry.shells.find((sh) => sh.setup === true);
  if (shell === undefined || shell.skipped === true) return undefined;
  if (shell.asks === true) return { kind: 'asks', shell };
  if (shell.ended === undefined) return { kind: 'running', shell };
  return shell.ended === 0 ? undefined : { kind: 'failed', shell };
}

/** The session whose shell has this key. */
function ownerOfShell(model: Model, shellKey: string): SessionEntry | undefined {
  return model.sessions.find((s) => s.shells.some((sh) => sh.key === shellKey));
}

/**
 * Removes a shell tab (sprint 2.1, P4); if the panel showed it, the shell to its left shows, or else the one to its
 * right; with none left the panel hides (sprint 2.10, P2).
 */
function withoutShell(entry: SessionEntry, shellKey: string): SessionEntry {
  const index = entry.shells.findIndex((sh) => sh.key === shellKey);
  if (index < 0) return entry;
  const shells = entry.shells.filter((sh) => sh.key !== shellKey);
  if (entry.panel.shell !== shellKey) return { ...entry, shells };
  const next = shells[index - 1] ?? shells[index];
  const { height } = entry.panel;
  const panel: Panel =
    next === undefined
      ? { shown: false, focus: false, height }
      : { ...entry.panel, shell: next.key };
  return { ...entry, shells, panel };
}

/** The top tabs in order (⌘1…⌘3, Ctrl+Tab); the shells are in the panel (sprint 2.10). */
export const TOP_TABS: readonly string[] = [CLAUDE_TAB, CHANGES_TAB, FILES_TAB];

/**
 * The top tabs a session shows (T7-2). Canopy's own session's folder is no repo, so it has no *Changes*, and *Files*
 * only once its folder holds something: Canopy writes nothing there.
 */
export function shownTabs(
  entry: Pick<SessionEntry, 'canopy'>,
  folderHasFiles: boolean,
): readonly string[] {
  if (entry.canopy !== true) return TOP_TABS;
  return folderHasFiles ? [CLAUDE_TAB, FILES_TAB] : [CLAUDE_TAB];
}

/** The shell the panel shows, if it shows one. */
export function panelShell(entry: SessionEntry): ShellTab | undefined {
  return entry.panel.shown ? entry.shells.find((sh) => sh.key === entry.panel.shell) : undefined;
}

/** Whether the user is looking at `key`'s Claude terminal right now. */
function looking(model: Model, key: string): boolean {
  return (
    model.focused &&
    model.selected === key &&
    model.sessions.some((s) => s.key === key && s.tab === CLAUDE_TAB)
  );
}

/** Marks the selected session as seen, if the user is looking at its Claude terminal. */
function see(model: Model): Model {
  if (!model.focused || model.selected === undefined) return model;
  const key = model.selected;
  if (!model.sessions.some((s) => s.key === key && s.unseen && s.tab === CLAUDE_TAB)) return model;
  return {
    ...model,
    sessions: model.sessions.map((s) => (s.key === key ? { ...s, unseen: false } : s)),
  };
}

function withState(model: Model, entry: SessionEntry, state: SessionState): SessionEntry {
  return {
    ...entry,
    state,
    unseen: state === 'turn_ended' ? !looking(model, entry.key) : false,
    hasTurn: state === 'turn_ended' || entry.hasTurn,
  };
}

function update(model: Model, id: string, change: (entry: SessionEntry) => SessionEntry): Model {
  return {
    ...model,
    sessions: model.sessions.map((s) => (s.id === id ? change(s) : s)),
  };
}

export function reduce(model: Model, action: Action): Model {
  switch (action.type) {
    case 'reposLoaded':
      return { ...model, repos: action.repos };

    case 'repoRemoved': {
      // Only once nothing runs there (main refuses otherwise); its ended and closed sessions go with it.
      if (model.sessions.some((s) => s.repoPath === action.path && isRunning(s))) return model;
      const sessions = model.sessions.filter((s) => s.repoPath !== action.path);
      return {
        ...model,
        repos: model.repos.filter((r) => r.path !== action.path),
        sessions,
        selected: sessions.some((s) => s.key === model.selected)
          ? model.selected
          : sessions.at(-1)?.key,
      };
    }

    case 'repoAdded':
      return model.repos.some((r) => r.path === action.repo.path)
        ? model
        : { ...model, repos: [...model.repos, action.repo] };

    case 'repoChanged':
      return {
        ...model,
        repos: model.repos.map((r) => (r.path === action.repo.path ? action.repo : r)),
      };

    case 'sessionRequested': {
      const mine = model.sessions.filter((s) => s.repoPath === action.repoPath);
      const folder = action.folder ?? action.repoPath;
      const key = `s${String(model.nextKey)}`;
      const entry: SessionEntry = {
        key,
        repoPath: action.repoPath,
        folder,
        number: Math.max(0, ...mine.map((s) => s.number)) + 1,
        branch: undefined,
        detached: false,
        unseen: false,
        hasTurn: false,
        since: 0,
        closed: false,
        openAtClose: false,
        gone: false,
        shells: [],
        panel: NO_PANEL,
        tab: CLAUDE_TAB,
        nextShell: 1,
        ...(action.item === undefined ? {} : { item: action.item }),
        ...(action.issue === undefined ? {} : { issue: action.issue }),
        ...(action.planInit === true ? { planInit: true as const } : {}),
        ...(action.ticket === undefined ? {} : { ticket: action.ticket }),
      };
      return {
        ...model,
        sessions: [...model.sessions, entry],
        selected: action.select === false ? model.selected : key,
        nextKey: model.nextKey + 1,
      };
    }

    case 'canopyRequested': {
      const old = model.sessions.find((s) => s.canopy === true);
      if (old !== undefined && isRunning(old) && action.fresh !== true) return model;
      const key = `s${String(model.nextKey)}`;
      const entry: SessionEntry = {
        key,
        repoPath: action.folder,
        folder: action.folder,
        number: 1,
        branch: undefined,
        detached: false,
        unseen: false,
        hasTurn: false,
        since: 0,
        closed: false,
        openAtClose: false,
        gone: false,
        shells: [],
        panel: NO_PANEL,
        tab: CLAUDE_TAB,
        nextShell: 1,
        name: action.name,
        canopy: true,
      };
      const others = model.sessions.filter((s) => s !== old);
      return {
        ...model,
        sessions: [entry, ...others],
        selected: old !== undefined && model.selected === old.key ? key : model.selected,
        nextKey: model.nextKey + 1,
      };
    }

    case 'sessionRenamed':
      return {
        ...model,
        sessions: model.sessions.map((s) => (s.id === action.id ? { ...s, name: action.name } : s)),
      };
    case 'sessionStarted': {
      const { [action.id]: early, ...rest } = model.early;
      // `branch: undefined` given means detached; no `branch` at all means not known.
      const branch = {
        branch: action.branch,
        detached: 'branch' in action && action.branch === undefined,
      };
      const next: Model = {
        ...model,
        early: rest,
        sessions: model.sessions.map((s) =>
          s.key === action.key
            ? withSetupTab(action.setup === true, action.sendsAfterSetup === true, {
                ...s,
                id: action.id,
                ...branch,
                ...(action.name === undefined ? {} : { name: action.name }), // 5.11
              })
            : s,
        ),
      };
      if (early === undefined) return next;
      const { label, state, start } = early;
      const labelled = update(next, action.id, (s) => ({
        ...s,
        ...(label === undefined ? {} : { label }),
        ...(start === undefined ? {} : { hasTurn: start === 'resumed' }),
      }));
      return state === undefined
        ? labelled
        : update(labelled, action.id, (s) => withState(labelled, s, state));
    }

    case 'sessionFailed': {
      // Sprint 7.3 (P2): Canopy's own card stays, ended, so it offers *Restart*.
      if (model.sessions.some((s) => s.key === action.key && s.canopy === true))
        return {
          ...model,
          sessions: model.sessions.map((s) =>
            s.key === action.key
              ? { ...s, exit: { sessionId: '', exitCode: 1, signal: undefined } }
              : s,
          ),
        };
      const sessions = model.sessions.filter((s) => s.key !== action.key);
      return {
        ...model,
        sessions,
        selected: model.selected === action.key ? sessions.at(-1)?.key : model.selected,
      };
    }

    case 'state': {
      if (!model.sessions.some((s) => s.id === action.id)) {
        return {
          ...model,
          early: {
            ...model.early,
            [action.id]: { ...model.early[action.id], state: action.state },
          },
        };
      }
      return update(model, action.id, (s) => withState(model, s, action.state));
    }

    case 'conversationStart': {
      if (!model.sessions.some((s) => s.id === action.id)) {
        return {
          ...model,
          early: {
            ...model.early,
            [action.id]: { ...model.early[action.id], start: action.start },
          },
        };
      }
      return update(model, action.id, (s) => ({ ...s, hasTurn: action.start === 'resumed' }));
    }

    case 'prompt': {
      const label = labelFromPrompt(action.text);
      if (label === undefined) return model;
      if (!model.sessions.some((s) => s.id === action.id)) {
        const early = model.early[action.id];
        if (early?.label !== undefined) return model;
        return { ...model, early: { ...model.early, [action.id]: { ...early, label } } };
      }
      return update(model, action.id, (s) => (s.label === undefined ? { ...s, label } : s));
    }

    case 'branch':
      return update(model, action.id, (s) => ({
        ...s,
        branch: action.branch,
        detached: action.branch === undefined,
      }));

    case 'exited':
      // Main forgets an ended session's links (sprint 2.12), so its badge goes too.
      return update(model, action.exit.sessionId, (s) =>
        withOptional<SessionEntry, 'artifact'>(
          { ...s, exit: action.exit, state: 'exited', unseen: false },
          'artifact',
          undefined,
        ),
      );

    case 'stopping':
      return {
        ...model,
        sessions: model.sessions.map((s) =>
          s.key === action.key && s.exit === undefined ? { ...s, stopped: action.stopping } : s,
        ),
      };

    case 'select':
      // A click on a session opens its *Claude* tab (T2-27), so a finished turn is seen; its shells, panel and
      // open files stay as they were.
      return see({
        ...model,
        selected: action.key,
        sessions: model.sessions.map((s) =>
          s.key === action.key && s.tab !== CLAUDE_TAB ? { ...s, tab: CLAUDE_TAB } : s,
        ),
      });

    case 'remove': {
      const entry = model.sessions.find((s) => s.key === action.key);
      // Only an ended or closed session can be removed; a running one is stopped first.
      if (entry === undefined || isRunning(entry)) return model;
      const sessions = model.sessions.filter((s) => s.key !== action.key);
      const index = model.sessions.indexOf(entry);
      const selected =
        model.selected === action.key
          ? sessions[Math.min(index, sessions.length - 1)]?.key
          : model.selected;
      return see({ ...model, sessions, selected });
    }

    case 'worktreeRemoved':
      // Each as its card's *Remove*, which leaves a running one be.
      return model.sessions
        .filter((s) => s.id !== undefined && action.ids.includes(s.id))
        .reduce((m, s) => reduce(m, { type: 'remove', key: s.key }), model);

    case 'focus':
      return see({ ...model, focused: action.focused });

    case 'savedLoaded': {
      // Each keeps the number it was saved with (T5-23), unless a row of its repo already has it; one without, or
      // with a taken one, is numbered after the repo's rows. A session already listed (a second load) is skipped.
      const highest = new Map<string, number>();
      for (const s of [...model.sessions, ...action.sessions]) {
        if (s.number !== undefined)
          highest.set(s.repoPath, Math.max(highest.get(s.repoPath) ?? 0, s.number));
      }
      const own = new Set<string>();
      let nextKey = model.nextKey;
      const added: SessionEntry[] = [];
      for (const saved of action.sessions) {
        if (model.sessions.some((s) => s.id === saved.id)) continue;
        const wanted = saved.number;
        const free =
          wanted !== undefined &&
          !own.has(`${saved.repoPath}\u0000${String(wanted)}`) &&
          !model.sessions.some((s) => s.repoPath === saved.repoPath && s.number === wanted);
        let number: number;
        if (free) number = wanted;
        else {
          number = (highest.get(saved.repoPath) ?? 0) + 1;
          highest.set(saved.repoPath, number);
        }
        own.add(`${saved.repoPath}\u0000${String(number)}`);
        added.push({
          key: `s${String(nextKey)}`,
          repoPath: saved.repoPath,
          folder: saved.folder,
          number,
          branch: saved.branch,
          detached: false,
          since: saved.since,
          id: saved.id,
          label: saved.label,
          ...(saved.name === undefined ? {} : { name: saved.name }), // 5.11
          unseen: false,
          hasTurn: true,
          closed: true,
          openAtClose: saved.open,
          gone: saved.gone === true,
          shells: [],
          panel: NO_PANEL,
          tab: CLAUDE_TAB,
          nextShell: 1,
        });
        nextKey += 1;
      }
      if (added.length === 0) return model;
      return { ...model, sessions: [...model.sessions, ...added], nextKey };
    }

    case 'reopenRequested': {
      const entry = model.sessions.find((s) => s.key === action.key);
      if (entry === undefined || !canReopen(entry) || entry.id === undefined) return model;
      // A new key, so the row gets a fresh terminal; the id comes back when the reopened session starts.
      const key = `s${String(model.nextKey)}`;
      const reopened: SessionEntry = {
        key,
        repoPath: entry.repoPath,
        folder: entry.folder,
        number: entry.number,
        branch: entry.branch,
        detached: entry.detached,
        since: 0,
        unseen: false,
        // Saved or listed only once it had a prompt (`canReopen`), so its conversation has had a turn (P3).
        hasTurn: true,
        closed: false,
        // Kept, so a refused reopen leaves it offered; it only counts while the row is closed.
        openAtClose: entry.openAtClose,
        gone: false,
        // A session that exited in this run may have shells open; they stay with it (main keys them by its id).
        shells: entry.shells,
        panel: entry.panel,
        tab: CLAUDE_TAB,
        nextShell: entry.nextShell,
        resumeId: entry.id,
        ...(entry.label === undefined ? {} : { label: entry.label }),
      };
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s.key === action.key ? reopened : s)),
        selected:
          model.selected === action.key || model.selected === undefined ? key : model.selected,
        nextKey: model.nextKey + 1,
      });
    }

    case 'reopenFailed': {
      // Back to a closed row, under its saved id.
      return {
        ...model,
        sessions: model.sessions.map((s) => {
          if (s.key !== action.key || s.resumeId === undefined) return s;
          const { resumeId, ...rest } = s;
          return { ...rest, id: resumeId, closed: true };
        }),
      };
    }

    case 'tab': {
      const entry = model.sessions.find((s) => s.key === action.key);
      if (entry === undefined) return model;
      let changed: SessionEntry;
      if (entry.shells.some((sh) => sh.key === action.tab)) {
        // A shell's tab, or a drop on it (sprint 2.9): shown in the panel, which takes the focus.
        changed = {
          ...entry,
          panel: { ...entry.panel, shown: true, shell: action.tab, focus: true },
        };
      } else if (TOP_TABS.includes(action.tab) || action.tab === MESSAGES_TAB) {
        if (entry.tab === action.tab && !entry.panel.focus) return model;
        changed = { ...entry, tab: action.tab, panel: { ...entry.panel, focus: false } };
      } else {
        return model;
      }
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s === entry ? changed : s)),
      });
    }

    case 'panel':
    case 'panelFocus':
    case 'panelHeight': {
      const entry = model.sessions.find((s) => s.key === action.key);
      if (entry === undefined) return model;
      const { panel } = entry;
      let next: Panel;
      if (action.type === 'panel') {
        // Shown only with a shell to show: with none, the window opens one instead (P2).
        if (action.shown && panel.shell === undefined) return model;
        next = { ...panel, shown: action.shown, focus: action.shown };
      } else if (action.type === 'panelFocus') {
        if (panel.focus === action.focus || (action.focus && !panel.shown)) return model;
        next = { ...panel, focus: action.focus };
      } else {
        const height = Math.min(PANEL_HEIGHT.max, Math.max(PANEL_HEIGHT.min, action.height));
        if (height === panel.height) return model;
        next = { ...panel, height };
      }
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s === entry ? { ...s, panel: next } : s)),
      });
    }

    case 'tabAt':
    case 'tabStep': {
      // The selected session's top tab by position (⌘1…⌘3), or the next or previous one, wrapping (sprint 2.1, P7;
      // the shells left the top tabs in sprint 2.10).
      const entry = model.sessions.find((s) => s.key === model.selected);
      if (entry === undefined) return model;
      const tabs = action.tabs ?? TOP_TABS;
      const tab =
        action.type === 'tabAt'
          ? tabs[action.index]
          : tabs[(tabs.indexOf(entry.tab) + action.delta + tabs.length) % tabs.length];
      return tab === undefined ? model : reduce(model, { type: 'tab', key: entry.key, tab });
    }

    case 'usage':
      return update(model, action.id, (s) => ({ ...s, usage: action.usage }));

    // Sprint 2.12, P3: the latest replaces the one before.
    case 'link':
      return update(model, action.id, (s) => ({ ...s, artifact: action.link }));

    case 'limits':
      return { ...model, limits: freshestLimits(model.limits, action.limits) };

    case 'shellRequested': {
      const entry = model.sessions.find((s) => s.key === action.key);
      if (entry === undefined || !canOpenShell(entry)) return model;
      const shellKey = `${entry.key}-shell${String(entry.nextShell)}`;
      const shell: ShellTab = { key: shellKey, number: entry.nextShell };
      return {
        ...model,
        sessions: model.sessions.map((s) =>
          s === entry
            ? {
                ...s,
                shells: [...s.shells, shell],
                panel: { ...s.panel, shown: true, shell: shellKey, focus: true },
                nextShell: s.nextShell + 1,
              }
            : s,
        ),
      };
    }

    case 'shellOpened':
    case 'shellFailed': {
      const owner = ownerOfShell(model, action.shellKey);
      if (owner === undefined) return model;
      const failed = owner.shells.find((sh) => sh.key === action.shellKey);
      const changed =
        action.type === 'shellFailed'
          ? // A setup script that couldn't start is a failed setup (sprint 5.17, P5): its tab stays, shown.
            failed?.setup === true
            ? setupEnded(owner, failed, -1)
            : withoutShell(owner, action.shellKey)
          : {
              ...owner,
              shells: owner.shells.map((sh) =>
                sh.key === action.shellKey
                  ? { ...withOptional(sh, 'asks', undefined), id: action.id }
                  : sh,
              ),
            };
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s === owner ? changed : s)),
      });
    }

    case 'shellExited': {
      const owner = model.sessions.find((s) => s.shells.some((sh) => sh.id === action.id));
      const shell = owner?.shells.find((sh) => sh.id === action.id);
      if (owner === undefined || shell === undefined) return model;
      // A *Setup* tab closes on success, and stays, shown, on a failure (sprint 5.17, P5; 5.2, P9).
      const changed =
        shell.setup === true
          ? setupEnded(owner, shell, action.exitCode ?? -1)
          : withoutShell(owner, shell.key);
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s === owner ? changed : s)),
      });
    }

    // T5-63: a *Setup* tab that asks opens, as a failed one does, since nothing runs until the user answers; one
    // skipped stays as it is, saying so.
    case 'setupAsks':
    case 'setupSkipped': {
      const owner = ownerOfShell(model, action.shellKey);
      if (owner === undefined) return model;
      const asking = action.type === 'setupAsks';
      const changed: SessionEntry = {
        ...owner,
        shells: owner.shells.map((sh) =>
          sh.key === action.shellKey
            ? asking
              ? { ...sh, asks: true as const }
              : { ...withOptional(sh, 'asks', undefined), skipped: true as const }
            : sh,
        ),
        ...(asking
          ? { panel: { ...owner.panel, shown: true, shell: action.shellKey, focus: false } }
          : {}),
      };
      return see({
        ...model,
        sessions: model.sessions.map((s) => (s === owner ? changed : s)),
      });
    }

    case 'shellDismissed': {
      const owner = ownerOfShell(model, action.shellKey);
      if (owner === undefined) return model;
      return see({
        ...model,
        sessions: model.sessions.map((s) =>
          s === owner ? withoutShell(owner, action.shellKey) : s,
        ),
      });
    }

    case 'shellMoved': {
      const owner = ownerOfShell(model, action.from);
      if (owner === undefined) return model;
      const shells = reordered(owner.shells, (sh) => sh.key, action.from, action.to, action.after);
      if (shells === owner.shells) return model;
      return {
        ...model,
        sessions: model.sessions.map((s) => (s === owner ? { ...owner, shells } : s)),
      };
    }

    case 'shellProgram':
      return {
        ...model,
        sessions: model.sessions.map((s) =>
          s.shells.some((sh) => sh.id === action.id)
            ? {
                ...s,
                shells: s.shells.map((sh) =>
                  sh.id === action.id ? withProgram(sh, action.program) : sh,
                ),
              }
            : s,
        ),
      };

    case 'reopenDismissed':
      return {
        ...model,
        sessions: model.sessions.map((s) => (s.openAtClose ? { ...s, openAtClose: false } : s)),
      };

    case 'markSeen':
      // T7-10: as a look at it does (`see`): the light turns *seen*. The card itself goes by its own call (T7-13), as a
      // working session's light has no *seen* to report.
      if (!model.sessions.some((s) => s.id === action.id && s.unseen)) return model;
      return {
        ...model,
        sessions: model.sessions.map((s) => (s.id === action.id ? { ...s, unseen: false } : s)),
      };
  }
}

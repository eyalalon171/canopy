import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useState } from 'react';

import type {
  FoundWorktrees,
  MainStartRequest,
  MenuCommand,
  Repo,
  MessageEntry,
  Settings,
  SettingsInfo,
  WorktreeChoice,
  WorktreeOptions,
  WorktreeRemoved,
} from '../../shared/api';
import type { KeyedPlanPath, PlanSource } from '../../shared/plan';
import type { BatchBranch } from '../../shared/batch'; // sprint 5.7
import { setLook } from './appearance';
import { Light, LightEdge, LightLegend, LightPill, lightTitle } from './Light';
import {
  canOpenShell,
  canReopen,
  CHANGES_TAB,
  CLAUDE_TAB,
  FILES_TAB,
  MESSAGES_TAB,
  goneAtClose,
  initialModel,
  isRunning,
  lightOf,
  openAtClose,
  panelShell,
  reduce,
  setupMark,
  setupMarkTitle,
  runningIn,
  sharesFolder,
  shownTabs,
  limitParts,
  cardDetail,
  sessionDetail,
  sessionLabel,
  labelLine,
  shellName,
  stamp,
  usageParts,
  type UsageParts,
  whereText,
  type Action,
  type Model,
  type SessionEntry,
  type ShellTab,
} from './model';
import { useLightReports } from './light-reports';
import { changeCount } from './changes-view';
import { ChangesPane } from './ChangesPane';
import { NEW_CHANGES_VIEW, pushMark, pushTitle, type ChangesViewState } from './history-view';
import { anyDirty, changeTints, isDirty, nameOf, tabName } from './files-view';
import { EMPTY_FILES, FilesPane, withGoTo, withNaming, type FilesState } from './FilesPane';
import { useKeptUntitled } from './useKeptUntitled'; // T2-33
import { NewSessionDialog } from './NewSessionDialog';
import { repoTintStyle } from './repo-tint';
import { SettingsView, type SettingsPage } from './SettingsView';
import { ShellPane } from './ShellPane';
import { ShellPanel } from './ShellPanel';
import { UsageBar } from './UsageBar';
import {
  ArtifactBadge,
  ContextBar,
  contextTitle,
  PullRequestBadge,
  PullRequestDot,
} from './session-badges'; // sprint 7.7: shared with Fly
import { UsageView } from './UsageView';
import { ActivityView, type ActivityFocus } from './ActivityView'; // sprint 5.19
import { PlansView, type PlansFocus } from './PlansView';
import { withOptional } from '../../shared/optional';
import { withStartIn, type PlanItemRef, type StartIn } from '../../shared/start';
import { TerminalPane } from './TerminalPane';
import { holdTerminals } from './terminal'; // sprint 7.8
import { tabDropHandlers, type FilesTarget } from './terminal-linker';
import { useChangeList } from './useChangeList';
import { useGitHistory } from './useGitHistory';
import { useFolders } from './useFolders';
import { useFolderHasFiles } from './useFolderHasFiles'; // T7-2
import { useRepoWorktrees } from './useRepoWorktrees';
// Sprint 5.6: messages between sessions.
import { FirstRunPane } from './FirstRunChecks'; // sprint 4.3
import { useAsks } from './useAsks'; // sprint 5.11
// Sprint 5.25: what waits on the user, docked under its session's Claude tab, and the sidebar's pointer to it.
import { waitingFor, waitingItems } from './waiting';
import { WaitingDock } from './WaitingDock';
import type { WaitingAnswers } from './WaitingPanel';
import { FlyView, useDoneChip, useFly } from './FlyView'; // sprint 7.1, in place of 5.25's and T7-3's pointers
import { flyQueue } from './fly-view'; // sprint 7.1
import { FLY_KEY } from './fly-key-label'; // T7-59
import { MessagesLog } from './MessagesLog';
import { heldCount, queuedFor, repoLog, sessionLog } from './messages-view';
import { useMessages } from './useMessages';
import {
  batchBranch,
  batchMenu,
  chipClass,
  cardMenu,
  chipText,
  isCoordinator,
  waitingMark,
} from './batch-view'; // sprint 5.7, 5.12; chipClass, sprint 5.18
import { useBatches } from './useBatches'; // sprint 5.7
import { AllToManual, DoneDock, ModeChip, semiAutoRepos, useDoneAsks } from './ModeViews'; // sprint 7.6
import { SpendMark, useSpendMarks } from './SpendMark'; // T7-4
import { folderLabel, groupLight, hiddenWorktrees, rowLabel, worktreeRows } from './worktree-rows';
import { SIDEBAR_MAX, SIDEBAR_MIN, useSidebarWidth } from './sidebar-width'; // sprint 1.7

/** The reducer, with each light change stamped with the time (for the row's age). */
function reduceNow(model: Model, action: Action): Model {
  return stamp(model, reduce(model, action), Date.now());
}

/** What the header's usage line means (sprint 2.1, P10). */
function usageTitle(parts: UsageParts): string {
  return `${contextTitle(parts)} The cost is an estimate at list price: not what a subscription bills.`;
}

/** The header's usage: a context bar with its %, then the cost (sprint 2.1, P10); the cost is only here (2.11). */
function SessionUsageLine({ parts, className }: { parts: UsageParts; className: string }) {
  return (
    <span className={className} title={usageTitle(parts)}>
      {parts.contextPercent !== undefined && (
        <>
          <span className="usage-label">ctx</span>
          <ContextBar parts={parts} />
        </>
      )}
      {parts.contextPercent !== undefined && parts.cost !== undefined && <span>·</span>}
      {parts.cost !== undefined && <span>{parts.cost}</span>}
    </span>
  );
}

/** A branch's merge chip's tooltip: why it's in its state, and what its right-click offers (sprint 5.7, 5.18). */
function chipTitle(b: BatchBranch): string {
  return b.batched === true
    ? `${b.reason}\nRight-click for the train and Hold`
    : `${b.reason}\nRight-click for Hold and Put ahead`;
}

/** The ⚠ before a repo or worktree title whose folder is gone (sprint 2.11, P5). */
function GoneMark() {
  return (
    <span className="gone-mark" aria-hidden="true">
      ⚠{' '}
    </span>
  );
}

/** How often the rows' ages are redrawn. */
const AGE_TICK_MS = 30_000;

/** T7-17: a plan limit's label on Fly's 56 px rail, as `limitParts` names them. */
const RAIL_LIMIT: Readonly<Record<string, string>> = { '5-hour': '5h', week: 'wk' };
/** Sprint 5.19 (P6): a session card's menu item that opens *Activity* filtered to it. */
const ACTIVITY_ITEM = { id: 'activity', label: 'Activity — its turns and calls' } as const;

function exitText(entry: SessionEntry): string | undefined {
  if (entry.exit === undefined) return undefined;
  if (entry.stopped === true) return 'stopped';
  return entry.exit.signal === undefined
    ? `exited with code ${String(entry.exit.exitCode)}`
    : `ended by signal ${String(entry.exit.signal)}`;
}

/** The ▾/▸ before a repo or a group in the sidebar (sprint 2.4, P13). */
function Disclosure({
  name,
  collapsed,
  onToggle,
}: {
  readonly name: string;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="disclosure"
      aria-expanded={!collapsed}
      aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${name}`}
      title={collapsed ? 'Show its sessions' : 'Hide its sessions'}
      onClick={onToggle}
    >
      {collapsed ? '▸' : '▾'}
    </button>
  );
}

/** A collapsed group's light: its most urgent session's, so none waiting on the user is hidden (P13). */
function GroupLight({ sessions }: { readonly sessions: readonly SessionEntry[] }) {
  const light = groupLight(sessions);
  return light === undefined ? null : <Light light={light} />;
}

export function App() {
  const [model, dispatch] = useReducer(reduceNow, initialModel);
  // T2-30: main learns the light each session shows at rest, for the session API.
  useLightReports(model.sessions);
  const [message, setMessage] = useState<string>();
  /** Information rather than a problem, e.g. that a picked folder was a worktree. */
  const [notice, setNotice] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<{ repo: Repo; options: WorktreeOptions }>();
  /** The chosen *Open in…* editor's name; undefined when it isn't found (sprint 2.4, P5). */
  const [editorName, setEditorName] = useState<string>();
  const [settings, setSettings] = useState<Settings>();
  const [settingsInfo, setSettingsInfo] = useState<SettingsInfo>();
  /** Settings cover the session pane while open; sessions stay as they were underneath (sprint 2.4, P1). */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The Usage view, over the session pane as Settings is; one of the two at a time (sprint 2.8, P7). */
  const [usageOpen, setUsageOpen] = useState(false);
  /** The Plans view, over the session pane as Usage is (sprint 5.1, P7); kept mounted once opened, so it keeps its place. */
  const [plansOpen, setPlansOpen] = useState(false);
  const [plansMounted, setPlansMounted] = useState(false);
  /** Sprint 5.19 (P6): *Activity*, over the session pane as Usage is; kept mounted once opened, as Plans is. */
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityMounted, setActivityMounted] = useState(false);
  const [activityFocus, setActivityFocus] = useState<ActivityFocus>();
  /** Sprint 7.1 (P8): Fly, over the session pane as *Activity* is; kept mounted once opened, so it keeps its place. */
  const [flyOpen, setFlyOpen] = useState(false);
  const [flyMounted, setFlyMounted] = useState(false);
  /**
   * T7-24, T7-33: the session in Fly's HUD's centre, else its overview's focused tile, which the rail marks as the
   * sidebar marks the selected one.
   */
  const [flyMark, setFlyMark] = useState<string>();
  /** A repo's message log, over the session pane as Plans is, opened from its row (sprint 5.6, P7). */
  const [messagesRepo, setMessagesRepo] = useState<string>();
  // Another view opened over it hides the repo's log until that view closes.
  const messagesShown =
    messagesRepo !== undefined &&
    !settingsOpen &&
    !usageOpen &&
    !plansOpen &&
    !activityOpen &&
    !flyOpen; // 7.1
  const covered =
    settingsOpen || usageOpen || plansOpen || activityOpen || flyOpen || messagesShown;
  const messagesOf = (path: string) => messagesShown && messagesRepo === path;
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('general');
  /** Hide whitespace-only changes in diffs (maintainer, 2026-12-05): the default, until Canopy quits. */
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  /** Each session's *Changes* tab: the open diff, open commits, the *Graph*'s scroll and length (sprint 2.5, P8). */
  const [changeViews, setChangeViews] = useState<Readonly<Record<string, ChangesViewState>>>({});
  /** Which of *Changes*' sections are open, for every session (sprint 2.5). */
  const [changeSections, setChangeSections] = useState({ changes: true, graph: true });
  /** Each session's *Files* tab: open folders and the open file with its unsaved text (sprint 2.3). */
  const [filesStates, setFilesStates] = useState<Readonly<Record<string, FilesState>>>({});
  // T2-33: untitled tabs come back after a restart, and main keeps their text as it changes.
  useKeptUntitled(model.sessions, filesStates, setFilesStates);
  /** Bumped by ⌘W in *Files*: it closes the shown file's tab (sprint 2.10, P8). */
  const [closeFileTab, setCloseFileTab] = useState(0);
  /** Each repo's worktrees as main last listed them, with their marks (sprint 2.4, P8). */
  const worktrees = useRepoWorktrees(model.repos, model.focused);
  /** Sprint 4.3: the saved repos have been read, so an empty list means none, and the first-run checks may run. */
  const [reposLoaded, setReposLoaded] = useState(false);
  // Sprint 7.3 (P2): Canopy's own session, when this launch has it: its card's *Restart* starts it again.
  const [canopyInfo, setCanopyInfo] = useState<{ folder: string; name: string }>();
  /** Sprint 1.7: the sidebar's width, dragged by its border, and the compact look below 180 px. */
  const sidebar = useSidebarWidth(() => document.querySelector<HTMLElement>('main.pane'));
  const compact = sidebar.compact;

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, AGE_TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const offState = window.canopy.onState(({ sessionId, state }) => {
      dispatch({ type: 'state', id: sessionId, state });
    });
    const offPrompt = window.canopy.onPrompt(({ sessionId, text }) => {
      dispatch({ type: 'prompt', id: sessionId, text });
    });
    const offExit = window.canopy.onExit((exit) => {
      dispatch({ type: 'exited', exit });
    });
    const offBranch = window.canopy.onBranch(({ sessionId, branch }) => {
      dispatch({ type: 'branch', id: sessionId, branch });
    });
    const offShellExit = window.canopy.onShellExit(({ shellId, exitCode }) => {
      dispatch({ type: 'shellExited', id: shellId, exitCode });
    });
    const offShellProgram = window.canopy.onShellProgram(({ shellId, program }) => {
      dispatch({ type: 'shellProgram', id: shellId, program });
    });
    const offUsage = window.canopy.onUsage(({ sessionId, usage }) => {
      dispatch({ type: 'usage', id: sessionId, usage });
    });
    // Sprint 2.12, P3.
    const offSessionLink = window.canopy.onSessionLink(({ sessionId, link }) => {
      dispatch({ type: 'link', id: sessionId, link });
    });
    const offLimits = window.canopy.onLimits((limits) => {
      dispatch({ type: 'limits', limits });
    });
    // T2-29: the conversation a session holds from its start, for the light.
    const offConversationStart = window.canopy.onConversationStart(({ sessionId, start }) => {
      dispatch({ type: 'conversationStart', id: sessionId, start });
    });
    const applySettings = (next: Settings) => {
      setSettings(next);
      setLook(next.terminal);
      void window.canopy.editorName().then(setEditorName);
    };
    void window.canopy.getSettings().then(({ settings: saved, warning }) => {
      applySettings(saved);
      if (warning !== undefined) setMessage(warning);
    });
    const offSettings = window.canopy.onSettings(applySettings);
    const onFocus = () => {
      dispatch({ type: 'focus', focused: true });
    };
    const onBlur = () => {
      dispatch({ type: 'focus', focused: false });
    };
    void window.canopy.listRepos().then(({ repos, warning }) => {
      dispatch({ type: 'reposLoaded', repos });
      setReposLoaded(true); // sprint 4.3
      if (warning !== undefined) setMessage(warning);
    });
    void window.canopy.listSessions().then(({ sessions, warning }) => {
      dispatch({ type: 'savedLoaded', sessions });
      if (warning !== undefined) setMessage(warning);
    });
    // Sprint 7.3 (P2): Canopy's own session starts with the window, pinned at the top of the sidebar.
    void window.canopy.canopySession().then((info) => {
      if (!info.on) return;
      setCanopyInfo({ folder: info.folder, name: info.name });
      dispatch({ type: 'canopyRequested', folder: info.folder, name: info.name });
    });
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    dispatch({ type: 'focus', focused: document.hasFocus() });
    return () => {
      offState();
      offPrompt();
      offExit();
      offBranch();
      offShellExit();
      offShellProgram();
      offUsage();
      offSessionLink();
      offLimits();
      offConversationStart();
      offSettings();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const addRepo = async () => {
    const result = await window.canopy.pickRepo();
    setNotice(undefined);
    if (result.kind === 'refused') setMessage(result.reason);
    if (result.kind !== 'picked') return;
    setMessage(undefined);
    setNotice(result.note);
    dispatch({ type: 'repoAdded', repo: result.repo });
  };

  const setWorktrees = async (repo: Repo, worktrees: WorktreeChoice) => {
    if (await window.canopy.setWorktrees(repo.path, worktrees)) {
      dispatch({ type: 'repoChanged', repo: { ...repo, worktrees } });
    }
  };

  /** Adds one of a repo's worktrees to the sidebar, or dismisses it (sprint 2.4, P8). */
  const markWorktree = async (repo: Repo, path: string, mark: 'added' | 'dismissed') => {
    if (!(await window.canopy.markWorktree(repo.path, path, mark))) {
      setMessage("That folder isn't one of the repo's worktrees any more.");
    }
    worktrees.refresh();
  };

  /** What the repo does with worktrees found in its git; the sidebar reads them again as the repo changes. */
  const setFoundWorktrees = async (repo: Repo, found: FoundWorktrees) => {
    if (await window.canopy.setFoundWorktrees(repo.path, found)) {
      dispatch({ type: 'repoChanged', repo: { ...repo, found } });
    }
  };

  /** Sets the repo's plan source (sprint 5.1, P4); main checks it. Resolves why it was refused. */
  const setPlanSource = async (repo: Repo, source: PlanSource): Promise<string | undefined> => {
    const reason = await window.canopy.setPlanSource(repo.path, source);
    if (reason === undefined) dispatch({ type: 'repoChanged', repo: { ...repo, plan: source } });
    return reason;
  };

  // Several plans (sprint 5.13, P2): main checks each; the repo follows what was saved.
  const setMorePlans = async (repo: Repo, plans: readonly KeyedPlanPath[]) => {
    const reason = await window.canopy.setMorePlans(repo.path, plans);
    if (reason === undefined) {
      const morePlans = plans.length === 0 ? undefined : plans;
      dispatch({ type: 'repoChanged', repo: withOptional(repo, 'morePlans', morePlans) });
    }
    return reason;
  };
  const setPlanSearch = async (repo: Repo, folder: string | undefined) => {
    const reason = await window.canopy.setPlanSearch(repo.path, folder);
    if (reason === undefined) {
      const saved = folder?.trim().replace(/\/+$/, '');
      dispatch({ type: 'repoChanged', repo: withOptional(repo, 'planSearch', saved) });
    }
    return reason;
  };

  /** Turns the repo's workflow plugin on or off (sprint 5.3), for sessions started from then on. */
  const setWorkflowPlugin = async (repo: Repo, on: boolean): Promise<boolean> => {
    const saved = await window.canopy.setWorkflowPlugin(repo.path, on);
    if (saved) dispatch({ type: 'repoChanged', repo: { ...repo, workflow: on } });
    return saved;
  };

  /** Turns reading the repo's open issues on or off (sprint 5.8). */
  const setIssues = async (repo: Repo, on: boolean): Promise<boolean> => {
    const saved = await window.canopy.setIssues(repo.path, on);
    if (saved) dispatch({ type: 'repoChanged', repo: { ...repo, issues: on } });
    return saved;
  };

  /** A repo's own *Sprints/Tasks start in* (sprint 5.2, P3); undefined follows *General*. */
  const setRepoStartIn = async (repo: Repo, kind: PlanItemRef['kind'], value?: StartIn) => {
    if (!(await window.canopy.setRepoStartIn(repo.path, kind, value))) return;
    dispatch({
      type: 'repoChanged',
      repo: withOptional(repo, 'startIn', withStartIn(repo.startIn, kind, value)),
    });
  };

  /** A repo's setup script (sprint 5.2, P8), checked in main; undefined turns it off. */
  const setSetupScript = async (repo: Repo, path?: string): Promise<string | undefined> => {
    const reason = await window.canopy.setSetupScript(repo.path, path);
    if (reason === undefined)
      dispatch({ type: 'repoChanged', repo: withOptional(repo, 'setupScript', path) });
    return reason;
  };

  /** Collapses or expands a repo, or with `group` one of its folders' sessions (sprint 2.4, P13). */
  const setCollapsed = async (repo: Repo, collapsed: boolean, group?: string) => {
    if (!(await window.canopy.setCollapsed(repo.path, collapsed, group))) return;
    const others = repo.collapsedGroups.filter((g) => g !== group);
    dispatch({
      type: 'repoChanged',
      repo:
        group === undefined
          ? { ...repo, collapsed }
          : { ...repo, collapsedGroups: collapsed ? [...others, group] : others },
    });
  };

  /** A session starting or reopening in `folder` is never out of sight: its repo and group expand. */
  const expandFor = (repoPath: string, folder: string) => {
    const repo = model.repos.find((r) => r.path === repoPath);
    if (repo === undefined) return;
    if (repo.collapsed || repo.collapsedGroups.includes(folder)) {
      const expanded = {
        ...repo,
        collapsed: false,
        collapsedGroups: repo.collapsedGroups.filter((g) => g !== folder),
      };
      dispatch({ type: 'repoChanged', repo: expanded });
      if (repo.collapsed) void window.canopy.setCollapsed(repo.path, false);
      if (repo.collapsedGroups.includes(folder)) {
        void window.canopy.setCollapsed(repo.path, false, folder);
      }
    }
  };

  const startIn = (repo: Repo, folder: string) => {
    setDialog(undefined);
    expandFor(repo.path, folder);
    dispatch({ type: 'sessionRequested', repoPath: repo.path, folder });
  };

  /**
   * A session on an item of the plan (sprint 5.2, P6, P7): its folder is ready, so it starts there with the item, whose
   * prompt main types. Its row shows under its folder, selected, with the view closed.
   */
  const startFromPlan = (repoPath: string, folder: string, item: PlanItemRef) => {
    setMessage(undefined);
    setNotice(undefined);
    setPlansOpen(false);
    expandFor(repoPath, folder);
    dispatch({ type: 'sessionRequested', repoPath, folder, item });
    if (folder !== repoPath) worktrees.refresh();
  };

  /** *Add to plan* on an issue (sprint 5.8, P7): a session in the repo's folder, the add step typed by main. */
  const addIssueToPlan = (repoPath: string, issue: number) => {
    setMessage(undefined);
    setNotice(undefined);
    setPlansOpen(false);
    expandFor(repoPath, repoPath);
    dispatch({ type: 'sessionRequested', repoPath, folder: repoPath, issue });
  };

  /** *Start a plan* (sprint 5.9, P4): a session in the repo's own folder, `/canopy:plan-init` typed by main. */
  const startPlanInit = (repoPath: string) => {
    setMessage(undefined);
    setNotice(undefined);
    setPlansOpen(false);
    expandFor(repoPath, repoPath);
    dispatch({ type: 'sessionRequested', repoPath, folder: repoPath, planInit: true });
  };

  /**
   * New session (sprint 1.4, P1, P4): straight into the repo's folder when nothing else is going on in the repo (or
   * the repo is set to *never*); straight into a new worktree when the repo's folder is taken and it's set to
   * *always*; otherwise the dialog.
   */
  const newSession = async (repo: Repo) => {
    setMessage(undefined);
    setNotice(undefined);
    if (repo.worktrees === 'never') {
      startIn(repo, repo.path);
      return;
    }
    const repoBusy = runningIn(model, repo.path).length > 0;
    const anyRunning = model.sessions.some((s) => s.repoPath === repo.path && isRunning(s));
    const options = await window.canopy.worktreeOptions(repo.path);
    if (options === undefined) {
      setMessage(`${repo.name} isn't available: its folder may be gone.`);
      return;
    }
    const others = options.worktrees.some((w) => w.missing !== true);
    if (repo.worktrees === 'always') {
      if (!repoBusy) {
        startIn(repo, repo.path);
        return;
      }
      if (options.base !== undefined) {
        const result = await window.canopy.createWorktree({
          repoPath: repo.path,
          name: options.suggestedName,
          baseCommit: options.base.commit,
        });
        if (result.kind === 'created') {
          startIn(repo, result.worktree.path);
          return;
        }
      }
    } else if (!anyRunning && !others) {
      startIn(repo, repo.path);
      return;
    }
    setDialog({ repo, options });
  };

  const removeRepo = async (path: string) => {
    if (await window.canopy.removeRepo(path)) dispatch({ type: 'repoRemoved', path });
  };

  const stop = async (entry: SessionEntry) => {
    if (entry.id === undefined) return;
    // Marked before the exit arrives, so the header never flashes the hang-up's exit code.
    dispatch({ type: 'stopping', key: entry.key, stopping: true });
    if (!(await window.canopy.stopSession(entry.id))) {
      dispatch({ type: 'stopping', key: entry.key, stopping: false });
    }
  };

  /**
   * Asks about each of a session's files with unsaved edits before they'd be lost (sprint 2.3, P6; one per tab since
   * 2.10); true when it's fine to go on.
   */
  const settleFiles = async (entry: SessionEntry): Promise<boolean> => {
    const sessionId = entry.id;
    if (sessionId === undefined) return true;
    for (const file of filesStates[entry.key]?.tabs ?? []) {
      if (!isDirty(file)) continue;
      const choice = await window.canopy.askUnsaved(tabName(file));
      if (choice === 'cancel') return false;
      if (choice === 'discard') continue;
      if (file.untitled !== undefined) {
        // An untitled tab needs a name first (T2-33): its session's *Files* shows its name box, and nothing is removed.
        setFilesStates((all) => ({
          ...all,
          [entry.key]: withNaming(all[entry.key] ?? EMPTY_FILES, file.path),
        }));
        dispatch({ type: 'select', key: entry.key });
        dispatch({ type: 'tab', key: entry.key, tab: FILES_TAB });
        return false;
      }
      const saved = await window.canopy.saveFile({
        sessionId,
        path: file.path,
        text: file.buffer,
        baseHash: file.base?.hash ?? null,
      });
      if (saved.kind !== 'saved') return false;
    }
    return true;
  };

  /** Removes an ended or closed row, and forgets its saved session. */
  const removeSession = async (entry: SessionEntry) => {
    if (!(await settleFiles(entry))) return;
    dispatch({ type: 'remove', key: entry.key });
    if (entry.id !== undefined) void window.canopy.forgetSession(entry.id);
  };

  const reopen = (entry: SessionEntry) => {
    setMessage(undefined);
    expandFor(entry.repoPath, entry.folder);
    dispatch({ type: 'reopenRequested', key: entry.key });
  };

  const reopenAll = () => {
    setMessage(undefined);
    for (const entry of openAtClose(model)) {
      expandFor(entry.repoPath, entry.folder);
      dispatch({ type: 'reopenRequested', key: entry.key });
    }
  };

  const dismissReopen = () => {
    dispatch({ type: 'reopenDismissed' });
    void window.canopy.dismissReopen();
  };

  const newShell = (entry: SessionEntry) => {
    setMessage(undefined);
    dispatch({ type: 'shellRequested', key: entry.key });
  };

  /** ⌘J or the *Shells* toggle (sprint 2.10, P2): with no shell yet, it opens one. */
  const togglePanel = (entry: SessionEntry) => {
    if (entry.shells.length === 0) {
      if (canOpenShell(entry)) newShell(entry);
      return;
    }
    dispatch({ type: 'panel', key: entry.key, shown: !entry.panel.shown });
  };

  /** Asks main to end a shell; it asks the user first if a command runs there. The tab goes when the shell ends. */
  const closeShell = (shell: ShellTab) => {
    // An ended or skipped (T5-63) *Setup* tab (sprint 5.2) has no shell left in main: it just goes.
    if (shell.ended !== undefined || shell.skipped === true)
      dispatch({ type: 'shellDismissed', shellKey: shell.key });
    else if (shell.id !== undefined) void window.canopy.closeShell(shell.id, shellName(shell));
  };

  /**
   * Sprint 5.19 (P6): opens *Activity* (or closes it), mounting it as its button does; from a session's menu, filtered
   * to that session (CLAUDE.md: *A new way into an existing view*).
   */
  const openActivity = (on: boolean, sessionId?: string) => {
    setSettingsOpen(false);
    setUsageOpen(false);
    setPlansOpen(false);
    setFlyOpen(false); // 7.1
    if (sessionId !== undefined) setActivityFocus((f) => ({ sessionId, at: (f?.at ?? 0) + 1 }));
    setActivityMounted(true);
    setActivityOpen(on);
  };

  /** Sprint 7.1 (P8): opens Fly (or closes it), mounting it as *Activity*'s button does. */
  const openFly = (on: boolean) => {
    setSettingsOpen(false);
    setUsageOpen(false);
    setPlansOpen(false);
    setActivityOpen(false);
    setFlyMounted(true);
    setFlyOpen(on);
  };

  const openSettings = (page?: SettingsPage) => {
    if (page !== undefined) setSettingsPage(page);
    setUsageOpen(false);
    setActivityOpen(false); // 5.19
    setFlyOpen(false); // 7.1
    setPlansOpen(false);
    setSettingsOpen(true);
    // What was found on this machine may have changed since (an editor installed): ask again each time.
    void window.canopy.settingsInfo().then(setSettingsInfo);
  };

  // T7-2: whether Canopy's own session's folder holds anything, while it's selected (its *Files* tab).
  const canopySelected = model.sessions.find((s) => s.key === model.selected && s.canopy === true);
  const canopyHasFiles = useFolderHasFiles(
    canopySelected?.id,
    canopySelected?.state,
    canopySelected !== undefined,
  );

  /** A menu command: *Settings…* (sprint 2.4), or a *Session* one (sprint 2.1, P7) for the selected session. */
  const onMenu = useEffectEvent((command: MenuCommand) => {
    if (command.kind === 'settings') {
      if (settingsOpen) setSettingsOpen(false);
      else openSettings();
      return;
    }
    // T7-59: *Window* → *Fly*, or its key: opens Fly as its button does, or goes back to the session as Esc does.
    if (command.kind === 'fly') {
      if (flyOpen) setFlyOpen(false);
      else openFly(true);
      return;
    }
    const entry = model.sessions.find((s) => s.key === model.selected);
    if (entry === undefined) return;
    switch (command.kind) {
      case 'newShell':
        if (canOpenShell(entry)) newShell(entry);
        return;
      case 'closeTab': {
        // The shell the user is in, else the shown file's tab (sprint 2.10, P3); never more, so ⌘W never quits.
        const shell = panelShell(entry);
        if (shell !== undefined && entry.panel.focus) closeShell(shell);
        else if (entry.tab === FILES_TAB) setCloseFileTab((n) => n + 1);
        return;
      }
      case 'togglePanel':
        togglePanel(entry);
        return;
      case 'tabAt':
        dispatch({
          type: 'tabAt',
          index: command.index,
          tabs: shownTabs(entry, canopyHasFiles === true),
        }); // T7-2
        return;
      case 'tabStep':
        dispatch({
          type: 'tabStep',
          delta: command.delta,
          tabs: shownTabs(entry, canopyHasFiles === true),
        });
        return;
    }
  });

  useEffect(() => window.canopy.onMenu(onMenu), []);

  // sprint 5.11, P2: a session main wants started (a confirmed ask), started as any other with main's ticket.
  const onStartRequested = useEffectEvent((request: MainStartRequest) => {
    setMessage(undefined);
    setNotice(undefined);
    expandFor(request.repoPath, request.folder);
    dispatch({
      type: 'sessionRequested',
      repoPath: request.repoPath,
      folder: request.folder,
      ticket: request.ticket,
      ...(request.select === false ? { select: false as const } : {}),
    });
    if (request.folder !== request.repoPath) worktrees.refresh();
  });
  useEffect(() => window.canopy.onStartRequested(onStartRequested), []);
  // T5-89: a worktree an ask removed goes from the sidebar with its ended cards, which main forgot.
  const onWorktreeRemoved = useEffectEvent((removed: WorktreeRemoved) => {
    dispatch({ type: 'worktreeRemoved', ids: removed.sessionIds });
    worktrees.refresh();
  });
  useEffect(() => window.canopy.onWorktreeRemoved(onWorktreeRemoved), []);
  // P5: a session renamed itself.
  useEffect(
    () =>
      window.canopy.onSessionRenamed((renamed) => {
        dispatch({ type: 'sessionRenamed', id: renamed.sessionId, name: renamed.name });
      }),
    [],
  );

  const openInEditor = async (entry: SessionEntry) => {
    if (entry.id === undefined) return;
    if (!(await window.canopy.openInEditor(entry.id))) {
      setMessage(`Couldn't open ${editorName ?? 'the editor'}.`);
    }
  };

  const selected = model.sessions.find((s) => s.key === model.selected);
  // T7-2: Canopy's own session's folder is no repo: no *Changes*, and *Files* only once its folder holds something.
  const selectedTabs = selected === undefined ? [] : shownTabs(selected, canopyHasFiles === true);
  // A hidden tab reached another way (a diff link, a folder emptied) shows *Claude* (state adjusted while rendering).
  if (
    selected?.canopy === true &&
    (selected.tab === CHANGES_TAB || (selected.tab === FILES_TAB && canopyHasFiles === false))
  ) {
    dispatch({ type: 'tab', key: selected.key, tab: CLAUDE_TAB });
  }
  const messages = useMessages(selected?.id);
  const asks = useAsks(); // sprint 5.11
  const batches = useBatches(); // sprint 5.7
  const spendMarks = useSpendMarks(); // T7-4
  const doneAsks = useDoneAsks(); // sprint 7.6, P4
  /** The held messages the selected session's *Messages* tab shows (sprint 5.10). */
  const selectedHeld =
    selected?.id === undefined
      ? 0
      : sessionLog(messages.log, selected.id).filter((e) => e.status === 'held').length;
  const changes = useChangeList(
    selected?.id,
    selected?.state,
    selected?.tab === CHANGES_TAB || selected?.tab === FILES_TAB,
  );
  const tints = useMemo(() => changeTints(changes.list), [changes.list]);
  const selectedKey = selected?.key;
  const selectedView =
    (selectedKey === undefined ? undefined : changeViews[selectedKey]) ?? NEW_CHANGES_VIEW;
  const git = useGitHistory(
    selected?.id,
    selected?.state,
    selected?.tab === CHANGES_TAB,
    selectedView.limit,
  );
  const pushed = pushMark(git.status);
  const selectedFiles =
    (selectedKey === undefined ? undefined : filesStates[selectedKey]) ?? EMPTY_FILES;
  const updateFiles = (update: (files: FilesState) => FilesState) => {
    if (selectedKey === undefined) return;
    setFilesStates((all) => ({ ...all, [selectedKey]: update(all[selectedKey] ?? EMPTY_FILES) }));
  };
  // A path ⌘-clicked in a session's terminal (sprint 2.9, P3): its *Files* tab, showing the path.
  const openInFiles = (key: string, target: FilesTarget) => {
    setFilesStates((all) => ({ ...all, [key]: withGoTo(all[key] ?? EMPTY_FILES, target) }));
    dispatch({ type: 'tab', key, tab: FILES_TAB });
  };

  // sprint 5.11, P5: a link a session showed, opened on the user's click. A diff waits for the session's change list.
  const [plansFocus, setPlansFocus] = useState<PlansFocus>();
  const [diffTo, setDiffTo] = useState<{ readonly key: string; readonly path: string }>();
  const openLink = (entry: MessageEntry): (() => void) | undefined => {
    const link = entry.link;
    if (link === undefined) return undefined;
    if (link.kind === 'plan') {
      return () => {
        setSettingsOpen(false);
        setUsageOpen(false);
        setActivityOpen(false); // 5.19
        setFlyOpen(false); // 7.1
        setMessagesRepo(undefined);
        setPlansFocus({ repoPath: entry.from.repoPath, item: link.item, at: Date.now() });
        setPlansMounted(true);
        setPlansOpen(true);
      };
    }
    const target = model.sessions.find((s) => s.id === entry.from.sessionId && isRunning(s));
    if (target === undefined) return undefined;
    return () => {
      setSettingsOpen(false);
      setUsageOpen(false);
      setActivityOpen(false); // 5.19
      setFlyOpen(false); // 7.1
      setPlansOpen(false);
      setMessagesRepo(undefined);
      dispatch({ type: 'select', key: target.key });
      if (link.kind === 'file') {
        openInFiles(target.key, {
          path: link.path,
          folder: false,
          ...(link.line === undefined ? {} : { line: link.line }),
        });
      } else {
        setDiffTo({ key: target.key, path: link.path });
        dispatch({ type: 'tab', key: target.key, tab: CHANGES_TAB });
      }
    };
  };
  // The diff's file selected once the session's list is read (state adjusted while rendering); a file no longer
  // changed leaves *Changes* on its list.
  if (diffTo !== undefined && selected?.key === diffTo.key && changes.list !== undefined) {
    setDiffTo(undefined);
    const files = changes.list.kind === 'listed' ? changes.list.files : [];
    const row = files.find((f) => f.path === diffTo.path);
    if (row !== undefined) {
      setChangeViews((views) => ({
        ...views,
        [diffTo.key]: {
          ...(views[diffTo.key] ?? NEW_CHANGES_VIEW),
          selection: { kind: 'change', row },
        },
      }));
    }
  }
  const folders = useFolders(
    selected?.id,
    selectedFiles.open,
    selected?.state,
    selected?.tab === FILES_TAB,
  );
  // Main asks before a quit loses unsaved edits (sprint 2.3, P6).
  // Untitled tabs aren't among them: main keeps their text, and names the ones a quit loses (T2-33).
  const unsavedNames = model.sessions.flatMap((entry) =>
    (filesStates[entry.key]?.tabs ?? [])
      .filter((file) => isDirty(file) && file.untitled === undefined)
      .map((file) => nameOf(file.path)),
  );
  const unsavedKey = unsavedNames.join('\0');
  useEffect(() => {
    window.canopy.setUnsaved(unsavedKey === '' ? [] : unsavedKey.split('\0'));
  }, [unsavedKey]);
  const changed = changeCount(changes.list);
  const limits = limitParts(model.limits, now);
  const selectedRepo = model.repos.find((r) => r.path === selected?.repoPath);
  const reopenable = openAtClose(model);
  // Sprint 5.25 (P1): everything that waits on the user, each under the session it's for. A reopened session's queued
  // messages are among them (P10), in place of 5.6's dialog.
  const waiting = waitingItems(
    asks,
    messages.log,
    model.sessions.map((s) => ({ id: s.id, running: isRunning(s) })),
  );
  /** Whether a session's dock is in view: it's selected, on its Claude tab, and nothing covers the workspace (P8). */
  const dockInView = (sessionId: string) =>
    !covered && selected?.id === sessionId && selected.tab === CLAUDE_TAB;
  const docked = selected?.id === undefined ? [] : waitingFor(waiting, selected.id);
  // Sprint 7.1 (P8): Fly's count is the one count of what waits, in place of 5.25's pointer: every card in its queue,
  // *Later* left out. T7-3's *done* lines out of view are the *✓ N* beside it, Fly's page counting as in view.
  const fly = useFly();
  // Sprint 7.8 (P10): the workspace under Fly keeps its terminals' sizes, held before the sidebar folds to the rail.
  useLayoutEffect(() => {
    holdTerminals(flyOpen);
  }, [flyOpen]);
  const flyCount = flyQueue(fly.cards, waiting, fly.later).queue.length;
  const doneChip = useDoneChip(
    doneAsks,
    model.sessions.map((s) => ({ id: s.id, running: isRunning(s) })),
    (sessionId) => flyOpen || dockInView(sessionId),
  );
  const answers: WaitingAnswers = {
    confirmAsk: (id, on) => void window.canopy.confirmAsk(id, on),
    declineAsk: (id) => void window.canopy.declineAsk(id),
    deliver: (id) => void window.canopy.deliverMessage(id),
    declineMessage: (id) => void window.canopy.declineMessage(id),
    answerQueued: (sessionId, ids) => void window.canopy.answerQueued(sessionId, ids),
  };
  /**
   * Opens a session the way a click on its card does (CLAUDE.md: *A new way into an existing view*): the covering view
   * closes and it's selected. The pointer's *Show* (P8) also unfolds its rows and opens its Claude tab.
   */
  const showSession = (entry: SessionEntry) => {
    setSettingsOpen(false);
    setUsageOpen(false);
    setActivityOpen(false); // 5.19
    setFlyOpen(false); // 7.1
    setPlansOpen(false);
    setMessagesRepo(undefined);
    dispatch({ type: 'select', key: entry.key });
  };
  /** The pointers' *Show*: a session's rows unfolded, it selected, on its Claude tab (P8; T7-3 for a done line). */
  const showDockOf = (sessionId: string) => {
    const entry = model.sessions.find((s) => s.id === sessionId);
    if (entry === undefined) return;
    expandFor(entry.repoPath, entry.folder);
    showSession(entry);
    dispatch({ type: 'tab', key: entry.key, tab: CLAUDE_TAB });
  };
  /** Sprint 7.1 (P4): a *setup failed* card's *Open*, as the card's setup mark opens its *Setup* tab. */
  const showSetupOf = (sessionId: string) => {
    const entry = model.sessions.find((s) => s.id === sessionId);
    if (entry === undefined) return;
    const setup = setupMark(entry);
    showDockOf(sessionId);
    if (setup !== undefined) dispatch({ type: 'tab', key: entry.key, tab: setup.shell.key });
  };
  const goneOnes = goneAtClose(model);

  /**
   * A session's card in the sidebar, under its repo or its worktree (sprint 2.11, P2): its label, then its branch (when
   * it isn't the title's, `titleBranch`), the context bar and the age, and a third line while its branch waits in the
   * merge order (T5-17). The select button covers the card, so the PR
   * badge and the actions sit above it as buttons of their own, never inside it.
   */
  // Sprint 5.7 (P5): a worktree title row's menu in the merge order; main checks the branch is in the repo's batch.
  // Sprint 5.18 (P12): a branch in a lead's batch shows the train's commit and order there.
  const batchRowMenu = async (repoPath: string, b: BatchBranch): Promise<void> => {
    const chosen = await window.canopy.popupMenu(batchMenu(b, batches.get(repoPath)?.train));
    if (chosen === 'hold' || chosen === 'release') {
      await window.canopy.markBatch(repoPath, b.branch, 'hold', chosen === 'hold');
    } else if (chosen === 'ahead' || chosen === 'not-ahead') {
      await window.canopy.markBatch(repoPath, b.branch, 'ahead', chosen === 'ahead');
    }
  };

  // T5-28: the card menu's lead items show in a repo with an `origin`, batch or not.
  const hasOrigin = (repoPath: string): boolean =>
    model.repos.find((r) => r.path === repoPath)?.origin === true;
  // Sprint 5.12 (P3): a running session card's menu: *Canopy's notices go here*, or its undo. Main checks the session
  // runs in that repo. Sprint 5.18: it makes the session the repo's lead.
  const sessionMenu = async (entry: SessionEntry): Promise<void> => {
    const items = cardMenu(
      batches,
      entry.repoPath,
      entry.id,
      isRunning(entry),
      hasOrigin(entry.repoPath),
    );
    if (entry.id === undefined) return;
    const chosen = await window.canopy.popupMenu([...(items ?? []), ACTIVITY_ITEM]); // 5.19
    if (chosen === 'coordinator') await window.canopy.setCoordinator(entry.repoPath, entry.id);
    else if (chosen === 'not-coordinator') await window.canopy.setCoordinator(entry.repoPath, null);
    else if (chosen === 'activity') openActivity(true, entry.id); // 5.19
  };

  const canopyCard = model.sessions.find((s) => s.canopy === true); // sprint 7.3
  const restartCanopy = () => {
    if (canopyInfo !== undefined) dispatch({ type: 'canopyRequested', ...canopyInfo });
  };
  // T5-120: a new conversation for Canopy's session. Main ends the running one once the user says yes, and makes its
  // next start a new one; the card is then replaced, and its terminal starts it.
  const newCanopyConversation = async () => {
    const info = canopyInfo;
    if (info === undefined || !(await window.canopy.newCanopyConversation())) return;
    dispatch({ type: 'canopyRequested', ...info, fresh: true });
  };
  // Sprint 1.7 (P2): the compact card's menu: its own actions (*Stop*, or *Reopen* and *Remove*), which would cut its
  // name on the card, the lead's items, its branch's place in the merge order, and what its worktree's heading offered
  // (a new session there, *Hide*), as the heading isn't shown.
  const compactMenu = async (entry: SessionEntry): Promise<void> => {
    // Sprint 7.3 (P2): Canopy's own card has no *Stop*, and *Restart* once it ended.
    if (entry.canopy === true) {
      if (canopyInfo === undefined) return;
      const chosen = await window.canopy.popupMenu([
        ...(isRunning(entry)
          ? []
          : [{ id: 'restart', label: "Restart — resume Canopy's conversation" }]),
        { id: 'new', label: 'New conversation — start Canopy’s session fresh' }, // T5-120
      ]);
      if (chosen === 'restart') restartCanopy();
      if (chosen === 'new') void newCanopyConversation();
      return;
    }
    const repo = model.repos.find((r) => r.path === entry.repoPath);
    if (repo === undefined) return;
    const inBatch = batchBranch(batches, entry.repoPath, entry.branch);
    const own = entry.folder === repo.path;
    const where = own ? repo.name : (entry.branch ?? entry.folder.split('/').pop() ?? entry.folder);
    const startable = repo.missing !== true && !entry.gone;
    const running = isRunning(entry);
    const chosen = await window.canopy.popupMenu([
      ...(running
        ? [{ id: 'stop', label: 'Stop — end this session', enabled: entry.id !== undefined }]
        : [
            ...(canReopen(entry) ? [{ id: 'reopen', label: 'Reopen' }] : []),
            { id: 'remove', label: 'Remove from the list' },
          ]),
      ...(cardMenu(batches, entry.repoPath, entry.id, running, repo.origin === true) ?? []),
      ...(inBatch === undefined ? [] : batchMenu(inBatch.branch, inBatch.batch.train)),
      ...(startable ? [{ id: 'new-session', label: `New session in ${where}` }] : []),
      ...(own
        ? []
        : [
            { id: 'hide', label: 'Hide this worktree — remove its sessions first', enabled: false },
          ]),
      ...(entry.id === undefined ? [] : [ACTIVITY_ITEM]), // 5.19
    ]);
    if (chosen === 'stop') {
      await stop(entry);
    } else if (chosen === 'reopen') {
      reopen(entry);
    } else if (chosen === 'remove') {
      await removeSession(entry);
    } else if (chosen === 'coordinator' && entry.id !== undefined) {
      await window.canopy.setCoordinator(entry.repoPath, entry.id);
    } else if (chosen === 'not-coordinator') {
      await window.canopy.setCoordinator(entry.repoPath, null);
    } else if (chosen === 'hold' || chosen === 'release') {
      if (inBatch !== undefined) {
        await window.canopy.markBatch(repo.path, inBatch.branch.branch, 'hold', chosen === 'hold');
      }
    } else if (chosen === 'ahead' || chosen === 'not-ahead') {
      if (inBatch !== undefined) {
        await window.canopy.markBatch(
          repo.path,
          inBatch.branch.branch,
          'ahead',
          chosen === 'ahead',
        );
      }
    } else if (chosen === 'activity' && entry.id !== undefined) {
      openActivity(true, entry.id); // 5.19
    } else if (chosen === 'new-session') {
      setMessage(undefined);
      setNotice(undefined);
      if (own) await newSession(repo);
      else startIn(repo, entry.folder);
    }
  };

  const sessionRow = (entry: SessionEntry, titleBranch: string | undefined) => {
    const light = lightOf(entry);
    const label = sessionLabel(entry);
    const detail = cardDetail(entry, titleBranch, now);
    const parts = usageParts(entry.usage);
    const pr = isRunning(entry) ? entry.usage?.pullRequest : undefined;
    const artifact = isRunning(entry) ? entry.artifact : undefined;
    // Sprint 5.6 (P6, P8): what waits for a closed session, and what a running one got since it was last selected.
    const queued =
      entry.id !== undefined && !isRunning(entry) ? queuedFor(messages.log, entry.id).length : 0;
    const fresh = entry.id === undefined ? 0 : messages.unseen(entry.id);
    // Sprint 5.25 (P7): something waits on the user's answer under this session.
    const asksYou = waitingFor(waiting, entry.id).length > 0;
    // Sprint 5.7 (P6): what its branch waits on in the merge order; the light is unchanged.
    const inBatch = batchBranch(batches, entry.repoPath, entry.branch);
    const mark =
      inBatch === undefined ? undefined : waitingMark(inBatch.branch, inBatch.batch.base);
    // Sprint 1.7 (P2): the compact card's merge label, the worktree heading's chip.
    const chip =
      inBatch === undefined
        ? undefined
        : chipText(inBatch.branch, inBatch.batch.base, inBatch.batch.train);
    // Sprint 5.12 (P3): the repo's notices go to this session.
    const coordinating = isCoordinator(batches, entry.repoPath, entry.id);
    // Sprint 5.17 (P6): the setup script running out of sight, or failed.
    const setup = setupMark(entry);
    const setupScript = model.repos.find((r) => r.path === entry.repoPath)?.setupScript;
    const hasMenu =
      compact ||
      entry.id !== undefined || // 5.19: *Activity*
      cardMenu(batches, entry.repoPath, entry.id, isRunning(entry), hasOrigin(entry.repoPath)) !==
        undefined;
    const openSetup = (event: { stopPropagation: () => void }) => {
      if (setup === undefined) return;
      event.stopPropagation();
      dispatch({ type: 'select', key: entry.key });
      dispatch({ type: 'tab', key: entry.key, tab: setup.shell.key });
    };
    // Sprint 1.7 (P2): what the compact card leaves out goes in its tooltip.
    const compactNotes = compact
      ? [
          coordinating ? "\nThis repo's lead" : '',
          fresh > 0 ? `\n${String(fresh)} new messages` : '',
          queued > 0 ? `\n${String(queued)} messages waiting` : '',
          artifact !== undefined ? `\nArtifact: ${artifact.title}` : '',
        ].join('')
      : '';
    return (
      <li
        key={entry.key}
        className={entry.key === model.selected ? 'session selected' : 'session'}
        data-session-key={entry.key}
        data-light={light}
        onContextMenu={
          hasMenu
            ? (event) => {
                event.preventDefault();
                void (compact ? compactMenu(entry) : sessionMenu(entry));
              }
            : undefined
        }
      >
        <LightEdge light={light} />
        <button
          type="button"
          className="session-select"
          aria-label={label}
          title={`${label} · ${lightTitle(light)}${labelLine(entry)}\n${sessionDetail(entry, now)}${compactNotes}`}
          onClick={() => {
            showSession(entry);
          }}
        />
        <Light light={light} />
        <span className="session-card">
          <span className="session-line">
            <span className="session-label">{label}</span>
            {/* Sprint 1.7 (P3, T5-83): a red dot after the name, so an asking card keeps its name. */}
            {asksYou && (
              <button
                type="button"
                className="mark-dot asks-dot"
                aria-label="Asks you"
                title="Asks you: something waits for your answer, docked under its Claude tab"
                onClick={() => {
                  showSession(entry);
                  dispatch({ type: 'tab', key: entry.key, tab: CLAUDE_TAB });
                }}
              />
            )}
            {pr !== undefined &&
              entry.id !== undefined &&
              (compact ? (
                <PullRequestDot sessionId={entry.id} pr={pr} />
              ) : (
                <PullRequestBadge sessionId={entry.id} pr={pr} />
              ))}
            {!compact && artifact !== undefined && entry.id !== undefined && (
              <ArtifactBadge sessionId={entry.id} artifact={artifact} />
            )}
            {compact && setup?.kind === 'asks' && (
              <button
                type="button"
                className="mark-dot setup-dot"
                aria-label="Setup changed"
                title={setupMarkTitle(setup, setupScript)}
                onClick={openSetup}
              />
            )}
            {entry.canopy === true ? (
              // Sprint 7.3 (P2): no *Stop*; once it ended, *Restart*, which the next launch does on its own; T5-120: *New
              // conversation*, ended or not. In the compact look they're in the card's right-click menu, as 1.7 puts a
              // card's actions.
              !compact &&
              canopyInfo !== undefined && (
                <>
                  {!isRunning(entry) && (
                    <button
                      type="button"
                      className="session-action"
                      aria-label="Restart"
                      title="Start Canopy's session again, resuming its conversation"
                      onClick={restartCanopy}
                    >
                      {/* T5-120: ↻ alone at the narrowest width, as T5-115's *Reopen*, beside *New*. */}
                      <span className="reopen-word">Restart</span>
                      <span className="reopen-glyph" aria-hidden="true">
                        ↻
                      </span>
                    </button>
                  )}
                  {/* T5-120: a fresh conversation, which the next launch resumes; /clear still works too. */}
                  <button
                    type="button"
                    className="session-action"
                    aria-label="New conversation"
                    title="Start Canopy's session in a new conversation, which the next launch resumes. The old one stays with Claude Code: /resume finds it."
                    onClick={() => void newCanopyConversation()}
                  >
                    <span className="new-conversation-word">New</span>
                    <span className="new-conversation-glyph" aria-hidden="true">
                      +
                    </span>
                  </button>
                </>
              )
            ) : /* Sprint 1.7 (P2): in the compact look these are in the card's right-click menu. */
            compact ? null : isRunning(entry) ? (
              <button
                type="button"
                className="session-action"
                title="End this session"
                disabled={entry.id === undefined}
                onClick={() => void stop(entry)}
              >
                Stop
              </button>
            ) : (
              <>
                {canReopen(entry) && (
                  <button
                    type="button"
                    className="session-action"
                    aria-label="Reopen"
                    title="Reopen this session's conversation in its folder"
                    onClick={() => {
                      reopen(entry);
                    }}
                  >
                    {/* T5-115: ↻ alone at the narrowest full width, so the name keeps its room. */}
                    <span className="reopen-word">Reopen</span>
                    <span className="reopen-glyph" aria-hidden="true">
                      ↻
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="session-action session-remove"
                  aria-label="Remove"
                  title="Remove from the list (its conversation stays with Claude Code)"
                  onClick={() => {
                    void removeSession(entry);
                  }}
                >
                  ×
                </button>
              </>
            )}
          </span>
          {compact ? (
            // Sprint 1.7 (P2): the context as a % on the left, the branch's merge label on the right.
            <span className="session-detail compact-detail">
              {detail.gone ? (
                <span className="session-gone">folder gone</span>
              ) : (
                parts?.contextPercent !== undefined && (
                  <span className="usage-percent" title={contextTitle(parts)}>
                    {Math.round(parts.contextPercent)}%
                  </span>
                )
              )}
              {chip !== undefined && inBatch !== undefined && (
                <span
                  className={`batch-chip ${chipClass(inBatch.branch, inBatch.batch.train)}`}
                  data-batch-state={inBatch.branch.state}
                  title={chipTitle(inBatch.branch)}
                >
                  {chip}
                </span>
              )}
            </span>
          ) : (
            <span className="session-detail">
              {detail.gone && <span className="session-gone">folder gone</span>}
              {detail.branch !== undefined && (
                <span className="session-branch">{detail.branch}</span>
              )}
              {fresh > 0 && (
                <span
                  className="messages-new"
                  title="Messages delivered since you last looked at it"
                >
                  ✉ {fresh} new
                </span>
              )}
              <span
                className="session-usage"
                title={parts === undefined ? undefined : contextTitle(parts)}
              >
                {parts !== undefined && <ContextBar parts={parts} />}
                {detail.age !== undefined && <span className="session-age">{detail.age}</span>}
              </span>
            </span>
          )}
          {/* T5-115: on a line of its own, as the marks below: beside the name, with *Reopen* and ×, it left one
              letter of the name at 240 px. */}
          {!compact && queued > 0 && (
            <span
              className="messages-waiting"
              title="Messages sent while it was closed: you choose which to deliver when you reopen it"
            >
              {queued} waiting
            </span>
          )}
          {/* T5-17: on a line of its own, so the context bar keeps its % and age (picked from four). */}
          {!compact && mark !== undefined && inBatch !== undefined && (
            <span className={`batch-mark ${inBatch.branch.state}`} title={inBatch.branch.reason}>
              {mark}
            </span>
          )}
          {/* Sprint 5.12 (P3): a line of its own, as the waiting mark's (picked from four; maintainer). */}
          {!compact && coordinating && (
            <span
              className="coordinator-mark"
              title="This repo's lead: its batch's events come to this session, and its batch merges as a train. Right-click to clear it."
            >
              Lead of this repo&apos;s batch
            </span>
          )}
          {/* Sprint 5.17 (P6): a line of its own, as the marks above; a click opens the *Setup* tab. */}
          {setup !== undefined && !(compact && setup.kind === 'asks') && (
            <button
              type="button"
              className={`setup-mark ${setup.kind}`}
              title={setupMarkTitle(setup, setupScript)}
              onClick={openSetup}
            >
              {setup.kind === 'running'
                ? 'setting up'
                : setup.kind === 'asks'
                  ? 'setup changed' // T5-63
                  : 'setup failed'}
            </button>
          )}
        </span>
      </li>
    );
  };

  /** Sprint 7.1 (P8): Fly's button, with the count of what waits on the user; sprint 7.7 (P9): on the rail too. */
  const flyButton = (rail: boolean) => (
    <>
      {/* Sprint 7.1 (P8): Fly, with the count of what waits on the user and a semi-auto lead's done lines. */}
      <button
        type="button"
        className={flyOpen ? 'settings-button fly-button on' : 'settings-button fly-button'}
        aria-pressed={flyOpen}
        aria-label={`Fly: ${String(flyCount)} waiting${doneChip > 0 ? `, ${String(doneChip)} done in semi-auto` : ''}`}
        title={`Everything waiting on you, every session's progress, and what just happened (${FLY_KEY})`} // T7-59
        onClick={() => {
          openFly(!flyOpen);
        }}
      >
        <span aria-hidden="true">✈</span>{' '}
        <span className={rail ? 'visually-hidden' : undefined}>Fly</span>
        {(flyCount > 0 || doneChip > 0) && (
          <span className="fly-badges" aria-hidden="true">
            {doneChip > 0 && (
              <span className="fly-done-chip" data-testid="fly-done">
                ✓ {doneChip}
              </span>
            )}
            {flyCount > 0 && (
              <span className="fly-count" data-testid="fly-count">
                {flyCount}
              </span>
            )}
          </span>
        )}
      </button>
    </>
  );
  /** The sidebar's foot: *Plans*, *Usage*, *Activity* and *Settings*; sprint 7.7 (P9): icons on the rail. */
  const footButtons = (rail: boolean) => (
    <>
      <button
        type="button"
        className={plansOpen ? 'settings-button plans-button on' : 'settings-button plans-button'}
        aria-pressed={plansOpen}
        title="Each repo's plan, across its open branches"
        onClick={() => {
          setSettingsOpen(false);
          setUsageOpen(false);
          setActivityOpen(false); // 5.19
          setFlyOpen(false); // 7.1
          setPlansMounted(true);
          setPlansOpen(!plansOpen);
        }}
      >
        <span aria-hidden="true">☰</span>{' '}
        <span className={rail ? 'visually-hidden' : undefined}>Plans</span>
      </button>
      <button
        type="button"
        className={usageOpen ? 'settings-button usage-button on' : 'settings-button usage-button'}
        aria-pressed={usageOpen}
        title="Spend and session time over time"
        onClick={() => {
          setSettingsOpen(false);
          setPlansOpen(false);
          setActivityOpen(false); // 5.19
          setFlyOpen(false); // 7.1
          setUsageOpen(!usageOpen);
        }}
      >
        <span aria-hidden="true">▦</span>{' '}
        <span className={rail ? 'visually-hidden' : undefined}>Usage</span>
      </button>
      {/* Sprint 5.19 (P6): *Activity*, beside *Usage* and *Plans*. */}
      <button
        type="button"
        className={
          activityOpen ? 'settings-button activity-button on' : 'settings-button activity-button'
        }
        aria-pressed={activityOpen}
        title="Every turn, session-API call and window action, kept 30 days"
        onClick={() => {
          openActivity(!activityOpen);
        }}
      >
        <span aria-hidden="true">◷</span>{' '}
        <span className={rail ? 'visually-hidden' : undefined}>Activity</span>
      </button>
      <button
        type="button"
        className={settingsOpen ? 'settings-button on' : 'settings-button'}
        aria-pressed={settingsOpen}
        title="Settings (⌘,)"
        onClick={() => {
          if (settingsOpen) setSettingsOpen(false);
          else openSettings();
        }}
      >
        <span aria-hidden="true">⚙</span>{' '}
        <span className={rail ? 'visually-hidden' : undefined}>Settings</span>
      </button>
    </>
  );
  const navButtons = (rail: boolean) => (
    <>
      {flyButton(rail)}
      {footButtons(rail)}
    </>
  );

  return (
    <div className={sidebar.dragging ? 'app resizing' : 'app'}>
      {/* Sprint 7.7 (P9): while Fly shows, the sidebar folds to a rail of lights; kept mounted, at its saved width. */}
      {flyOpen && (
        <aside className="sidebar-rail" aria-label="Sessions">
          {flyButton(true)}
          <div className="rail-list">
            {model.repos.map((repo) => {
              const lit = model.sessions.filter(
                (s) => s.repoPath === repo.path && s.canopy !== true && !s.closed,
              );
              if (lit.length === 0) return null;
              return (
                <div key={repo.path} className="rail-repo" style={repoTintStyle(repo.path)}>
                  <span className="rail-repo-name" title={repo.name}>
                    {repo.name.slice(0, 4)}
                  </span>
                  {lit.map((s) => {
                    const light = lightOf(s);
                    const label = sessionLabel(s);
                    const centred = s.key === flyMark; // T7-24, T7-33
                    return (
                      <button
                        key={s.key}
                        type="button"
                        className={centred ? 'rail-light centred' : 'rail-light'}
                        aria-current={centred ? 'true' : undefined}
                        data-session-key={s.key}
                        aria-label={`${label}, ${repo.name}: ${lightTitle(light)}`}
                        title={`${label} · ${repo.name}\n${lightTitle(light)}`}
                        onClick={() => {
                          // As Fly's *Open* does: the session shows, Fly closes and the sidebar comes back.
                          if (s.id !== undefined) showDockOf(s.id);
                          else showSession(s);
                        }}
                      >
                        <span className={`light light-${light}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="rail-foot">
            {footButtons(true)}
            {/* T7-17: the plan's limits, short, as the full sidebar's footer has them; none while none is reported. */}
            {limits.length > 0 && (
              <div className="rail-usage" role="group" aria-label="Plan usage">
                {limits.map((part) => (
                  <span
                    key={part.label}
                    className="rail-limit"
                    title={`${part.label} limit: ${String(part.percent)}% used · resets ${part.resets}`}
                  >
                    <span className="rail-limit-text">
                      {RAIL_LIMIT[part.label] ?? part.label} {part.percent}%
                    </span>
                    <UsageBar percent={part.percent} label={`${part.label} limit used`} />
                  </span>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}
      <aside
        className={compact ? 'sidebar compact' : 'sidebar'}
        style={{ width: sidebar.width }}
        data-width={sidebar.width}
        hidden={flyOpen}
      >
        {/* Sprint 1.7 (P1): the right border drags the sidebar from 150 to 360 px; a double-click puts back 240. */}
        <div
          className="sidebar-border"
          role="separator"
          aria-orientation="vertical"
          aria-label="Sidebar width"
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          aria-valuenow={sidebar.width}
          tabIndex={0}
          title="Drag to resize the sidebar; double-click for its usual width"
          {...sidebar.border}
        />
        <div className="sidebar-list">
          <div className="sidebar-title">
            <h1>Canopy</h1>
            <LightLegend />
          </div>
          <button
            type="button"
            className="primary add-repo"
            aria-label="Add repository…"
            title={compact ? 'Add repository…' : undefined}
            onClick={() => void addRepo()}
          >
            {compact ? '+ Add' : 'Add repository…'}
          </button>
          {message !== undefined && <p className="message">{message}</p>}
          {notice !== undefined && <p className="notice">{notice}</p>}
          {/* Sprint 7.6 (P5): only while a batch is semi-auto. */}
          <AllToManual count={semiAutoRepos(batches).length} compact={compact} />
          {reopenable.length + goneOnes.length > 0 && (
            <div className="reopen-bar" role="region" aria-label="Sessions to reopen">
              <p>
                {reopenable.length + goneOnes.length === 1
                  ? '1 session was open when Canopy closed.'
                  : `${String(reopenable.length + goneOnes.length)} sessions were open when Canopy closed.`}
                {goneOnes.length > 0 &&
                  (goneOnes.length === 1
                    ? ' 1 can’t be reopened: its folder is gone.'
                    : ` ${String(goneOnes.length)} can’t be reopened: their folders are gone.`)}
              </p>
              {reopenable.length > 0 && (
                <button type="button" className="primary" onClick={reopenAll}>
                  Reopen all
                </button>
              )}
              <button type="button" onClick={dismissReopen}>
                Dismiss
              </button>
            </div>
          )}
          {/* Sprint 7.3 (P2): Canopy's own session, above every repo. */}
          {canopyCard !== undefined && (
            <ul className="sessions canopy-pinned" aria-label="Canopy's own session">
              {sessionRow(canopyCard, undefined)}
            </ul>
          )}
          <ul className="repos">
            {model.repos.map((repo) => {
              const busy = model.sessions.some((s) => s.repoPath === repo.path && isRunning(s));
              const rows = worktreeRows(repo, worktrees.listed[repo.path], model.sessions);
              const inRepo = model.sessions.filter((s) => s.repoPath === repo.path);
              const own = inRepo.filter((s) => s.folder === repo.path);
              // The repo's own sessions get a row to collapse once worktrees sit beside them (P13).
              const ownRow = rows.length > 0 && own.length > 0;
              const ownLabel = folderLabel(repo, model.sessions);
              return (
                <li
                  key={repo.path}
                  className="repo"
                  data-repo={repo.path}
                  style={repoTintStyle(repo.path)}
                >
                  <div
                    className="repo-row"
                    title={
                      repo.missing === true
                        ? `${repo.path} — the folder is gone. Remove the repo to clear it from the list${busy ? ' (stop its sessions first)' : ''}.`
                        : repo.path
                    }
                  >
                    <Disclosure
                      name={repo.name}
                      collapsed={repo.collapsed}
                      onToggle={() => void setCollapsed(repo, !repo.collapsed)}
                    />
                    <span className={repo.missing === true ? 'repo-name missing' : 'repo-name'}>
                      {repo.missing === true && <GoneMark />}
                      {repo.name}
                    </span>
                    {/* T7-4: past its spend figure today. */}
                    <SpendMark repoName={repo.name} mark={spendMarks.get(repo.path)} />
                    {/* Sprint 7.6 (P5): the batch's mode, and its switch to manual. */}
                    <ModeChip
                      repoName={repo.name}
                      batch={batches.get(repo.path)}
                      compact={compact}
                    />
                    {repo.missing === true && <span className="gone-chip">folder gone</span>}
                    {repo.collapsed && <GroupLight sessions={inRepo} />}
                    <button
                      type="button"
                      className="repo-remove"
                      title={
                        busy
                          ? 'Stop its sessions first'
                          : `Remove ${repo.name} from the list (the folder isn't touched)`
                      }
                      disabled={busy}
                      onClick={() => void removeRepo(repo.path)}
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className={messagesOf(repo.path) ? 'repo-messages on' : 'repo-messages'}
                      aria-label={`Messages in ${repo.name}`}
                      aria-pressed={messagesOf(repo.path)}
                      title={`Messages between ${repo.name}'s sessions, and with other repos`}
                      onClick={() => {
                        setSettingsOpen(false);
                        setUsageOpen(false);
                        setActivityOpen(false); // 5.19
                        setFlyOpen(false); // 7.1
                        setPlansOpen(false);
                        setMessagesRepo(messagesOf(repo.path) ? undefined : repo.path);
                      }}
                    >
                      ✉
                      {heldCount(messages.log, repo.path) > 0 && (
                        <span className="repo-messages-held">
                          {heldCount(messages.log, repo.path)}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="new-session"
                      // A + as on worktree rows, so a long repo name keeps its room (sprint 2.6, P6).
                      aria-label={`New session in ${repo.name}`}
                      title={
                        repo.missing === true ? 'The folder is gone' : `New session in ${repo.name}`
                      }
                      disabled={repo.missing === true}
                      onClick={() => void newSession(repo)}
                    >
                      +
                    </button>
                  </div>
                  {/* Sprint 1.7 (P2): the compact look has no worktree headings; each card carries its label. */}
                  {!repo.collapsed && (!ownRow || compact) && (
                    <ul className="sessions">{own.map((e) => sessionRow(e, undefined))}</ul>
                  )}
                  {!repo.collapsed && rows.length > 0 && (
                    <ul className="worktrees">
                      {ownRow && !compact && (
                        <li className="worktree own" data-worktree={repo.path}>
                          <div
                            className="worktree-row"
                            title={`${repo.path} — the repo's own folder`}
                          >
                            <Disclosure
                              name={ownLabel}
                              collapsed={repo.collapsedGroups.includes(repo.path)}
                              onToggle={() =>
                                void setCollapsed(
                                  repo,
                                  !repo.collapsedGroups.includes(repo.path),
                                  repo.path,
                                )
                              }
                            />
                            <span className="worktree-name">{ownLabel}</span>
                            {repo.collapsedGroups.includes(repo.path) && (
                              <GroupLight sessions={own} />
                            )}
                          </div>
                          {!repo.collapsedGroups.includes(repo.path) && (
                            <ul className="sessions">{own.map((e) => sessionRow(e, ownLabel))}</ul>
                          )}
                        </li>
                      )}
                      {rows.map((row) => {
                        const label = rowLabel(row);
                        const inRow = model.sessions.filter(
                          (s) => s.repoPath === repo.path && s.folder === row.path,
                        );
                        // A row with no sessions has nothing to collapse.
                        const rowCollapsed =
                          inRow.length > 0 && repo.collapsedGroups.includes(row.path);
                        if (row.kind === 'new') {
                          return (
                            <li key={row.path} className="worktree found" data-worktree={row.path}>
                              <div className="worktree-row" title={`${row.path} — found in git`}>
                                <span className="disclosure-space" />
                                <span className="worktree-name">{label}</span>
                                <button
                                  type="button"
                                  aria-label={`Add ${label}`}
                                  title="Add this worktree to the sidebar, to start sessions in it"
                                  onClick={() => void markWorktree(repo, row.path, 'added')}
                                >
                                  Add
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Dismiss ${label}`}
                                  title="Don't show this worktree (it isn't touched; Settings can add it back)"
                                  onClick={() => void markWorktree(repo, row.path, 'dismissed')}
                                >
                                  Dismiss
                                </button>
                              </div>
                            </li>
                          );
                        }
                        // Sprint 1.7 (P2): in the compact look a worktree with sessions shows its cards alone.
                        if (compact && inRow.length > 0) {
                          return (
                            <li
                              key={row.path}
                              className="worktree headless"
                              data-worktree={row.path}
                            >
                              <ul className="sessions">
                                {inRow.map((e) => sessionRow(e, row.branch))}
                              </ul>
                            </li>
                          );
                        }
                        // Sprint 5.7 (P5): its place and state in the merge order, and its menu.
                        const inBatch = batchBranch(batches, repo.path, row.branch);
                        const chip =
                          inBatch === undefined
                            ? undefined
                            : chipText(inBatch.branch, inBatch.batch.base, inBatch.batch.train);
                        return (
                          <li key={row.path} className="worktree" data-worktree={row.path}>
                            <div
                              className="worktree-row"
                              onContextMenu={
                                inBatch === undefined
                                  ? undefined
                                  : (event) => {
                                      event.preventDefault();
                                      void batchRowMenu(repo.path, inBatch.branch);
                                    }
                              }
                              title={
                                row.gone
                                  ? `${row.path} — the folder is gone. ${inRow.length > 0 ? 'Remove its sessions, then hide it (×)' : 'Hide it (×)'} to clear it from the sidebar.`
                                  : row.path
                              }
                            >
                              {inRow.length > 0 ? (
                                <Disclosure
                                  name={label}
                                  collapsed={rowCollapsed}
                                  onToggle={() => void setCollapsed(repo, !rowCollapsed, row.path)}
                                />
                              ) : (
                                <span className="disclosure-space" />
                              )}
                              <span
                                className={row.gone ? 'worktree-name missing' : 'worktree-name'}
                              >
                                {row.gone && <GoneMark />}
                                {label}
                              </span>
                              {row.gone && <span className="gone-chip">folder gone</span>}
                              {chip !== undefined && inBatch !== undefined && (
                                <span
                                  className={`batch-chip ${chipClass(inBatch.branch, inBatch.batch.train)}`}
                                  data-batch-state={inBatch.branch.state}
                                  title={chipTitle(inBatch.branch)}
                                >
                                  {chip}
                                </span>
                              )}
                              {rowCollapsed && <GroupLight sessions={inRow} />}
                              <button
                                type="button"
                                className="worktree-hide"
                                aria-label={`Hide ${label}`}
                                title={
                                  inRow.length > 0
                                    ? 'Remove its sessions first'
                                    : "Hide this worktree from the sidebar (it isn't touched)"
                                }
                                disabled={inRow.length > 0}
                                onClick={() => void markWorktree(repo, row.path, 'dismissed')}
                              >
                                ×
                              </button>
                              {/* None on a gone folder (sprint 2.11): the name needs the room. */}
                              {!row.gone && (
                                <button
                                  type="button"
                                  className="worktree-new-session"
                                  aria-label={`Start a session in ${label}`}
                                  title={`New session in ${row.path}`}
                                  onClick={() => {
                                    setMessage(undefined);
                                    setNotice(undefined);
                                    startIn(repo, row.path);
                                  }}
                                >
                                  +
                                </button>
                              )}
                            </div>
                            {!rowCollapsed && (
                              <ul className="sessions">
                                {inRow.map((e) => sessionRow(e, row.branch))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        {navButtons(false)}
        {limits.length > 0 && (
          <footer
            className="plan-usage"
            aria-label="Plan usage"
            title="Your plan's usage limits, as Claude Code last reported them"
          >
            {limits.map((part) => (
              <span key={part.label} className="plan-limit">
                <span className="plan-limit-text">
                  <span>
                    {part.label} · resets {part.resets}
                  </span>
                  <span>{part.percent}%</span>
                </span>
                <UsageBar percent={part.percent} label={`${part.label} limit used`} />
              </span>
            ))}
          </footer>
        )}
      </aside>
      <main
        className="pane"
        style={
          sidebar.paneWidth === undefined ? undefined : { flex: 'none', width: sidebar.paneWidth }
        }
      >
        {selected === undefined ? (
          // Sprint 4.3: the first-run checks while no repo is listed (P4), and a hint that says what's next (P2).
          <div className="pane-empty">
            {!reposLoaded ? null : model.repos.length === 0 ? (
              <FirstRunPane />
            ) : (
              <p className="empty">
                {model.sessions.length > 0
                  ? 'Select a session, or start a new one.'
                  : 'Click + beside a repository to start a Claude session in it.'}
              </p>
            )}
          </div>
        ) : (
          <header className="pane-header">
            <LightPill light={lightOf(selected)} />
            <span>{selectedRepo?.name}</span>
            {whereText(selected) !== '' && (
              <span className="pane-where" title={selected.folder}>
                {whereText(selected)}
              </span>
            )}
            <span className="pane-label">{sessionLabel(selected)}</span>
            {usageParts(selected.usage) !== undefined && (
              <SessionUsageLine parts={usageParts(selected.usage) ?? {}} className="pane-usage" />
            )}
            {selected.closed ? (
              <span className="closed-status">{selected.gone ? 'folder gone' : 'not running'}</span>
            ) : (
              exitText(selected) !== undefined && (
                <span className="exited">{exitText(selected)}</span>
              )
            )}
            {sharesFolder(model, selected) && (
              <span className="note">
                Another session is running in this folder; both edit the same files.
              </span>
            )}
            <span className="spacer" />
            <button
              type="button"
              className="open-vscode"
              title={
                editorName === undefined
                  ? 'No editor found: choose one in Settings'
                  : canOpenShell(selected)
                    ? `Open ${selected.folder} in ${editorName}`
                    : 'Reopen this session to open its folder'
              }
              disabled={editorName === undefined || !canOpenShell(selected)}
              onClick={() => void openInEditor(selected)}
            >
              {editorName === undefined ? 'Open in…' : `Open in ${editorName}`}
            </button>
          </header>
        )}
        {selected !== undefined && (
          <div className="tabs" role="tablist" aria-label="Session tabs">
            <button
              type="button"
              role="tab"
              // Sprint 5.25 (P6): open into the dock below it while one shows, like a folder's tab.
              className={docked.length > 0 && dockInView(selected.id ?? '') ? 'tab docked' : 'tab'}
              aria-selected={selected.tab === CLAUDE_TAB}
              onClick={() => {
                dispatch({ type: 'tab', key: selected.key, tab: CLAUDE_TAB });
              }}
              {...tabDropHandlers(selected.key, () => {
                dispatch({ type: 'tab', key: selected.key, tab: CLAUDE_TAB });
              })}
            >
              <Light light={lightOf(selected)} />
              Claude
              {/* Sprint 5.25 (P7): something waits under this tab, shown on any of its tabs. */}
              {docked.length > 0 && (
                <span
                  className="tab-dot"
                  role="img"
                  aria-label="asks you"
                  title="Something waits for your answer here"
                />
              )}
            </button>
            {selectedTabs.includes(CHANGES_TAB) && (
              <button
                type="button"
                role="tab"
                className="tab"
                aria-selected={selected.tab === CHANGES_TAB}
                title="What this session changed and isn't committed yet"
                onClick={() => {
                  dispatch({ type: 'tab', key: selected.key, tab: CHANGES_TAB });
                }}
              >
                Changes
                {changed !== undefined && changed > 0 && (
                  <>
                    {' '}
                    <span className="tab-count">{changed.toLocaleString()}</span>
                  </>
                )}
                {pushed !== undefined && (
                  <>
                    {' '}
                    <span className="tab-push" title={pushTitle(git.status)}>
                      {pushed}
                    </span>
                  </>
                )}
              </button>
            )}
            {selectedTabs.includes(FILES_TAB) && (
              <button
                type="button"
                role="tab"
                className="tab"
                aria-selected={selected.tab === FILES_TAB}
                title="The session's folder: browse and lightly edit its files"
                onClick={() => {
                  dispatch({ type: 'tab', key: selected.key, tab: FILES_TAB });
                }}
              >
                Files
                {anyDirty(selectedFiles) && <span className="unsaved-dot" aria-label="unsaved" />}
              </button>
            )}
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={selected.tab === MESSAGES_TAB}
              title="What this session sent and received"
              onClick={() => {
                dispatch({ type: 'tab', key: selected.key, tab: MESSAGES_TAB });
              }}
            >
              Messages
              {/* Sprint 5.10: the held messages its tab shows, this session's; the repo row counts the repo's. */}
              {selectedHeld > 0 && (
                <>
                  {' '}
                  <span className="tab-count held">{selectedHeld}</span>
                </>
              )}
            </button>
            <span className="spacer" />
            <button
              type="button"
              className={selected.panel.shown ? 'tab-new panel-toggle on' : 'tab-new panel-toggle'}
              aria-pressed={selected.panel.shown}
              title={
                selected.shells.length > 0 || canOpenShell(selected)
                  ? `${selected.panel.shown ? 'Hide' : 'Show'} the shells (⌘J)`
                  : 'Reopen this session to open a shell in its folder'
              }
              disabled={selected.shells.length === 0 && !canOpenShell(selected)}
              onClick={() => {
                togglePanel(selected);
              }}
            >
              Shells
              {selected.shells.length > 0 && (
                <span className="tab-count">{selected.shells.length.toLocaleString()}</span>
              )}
            </button>
          </div>
        )}
        <div className="session-body">
          {/* Sprint 5.25 (P5): between the tabs and the terminal, which it pushes down; only on the Claude tab. */}
          {selected !== undefined && selected.id !== undefined && dockInView(selected.id) && (
            <WaitingDock items={docked} answers={answers} closed={!isRunning(selected)} />
          )}
          {/* Sprint 7.6 (P4): what the lead's semi-auto batch ran with no Confirm, a minute each. */}
          {selected !== undefined && selected.id !== undefined && dockInView(selected.id) && (
            <DoneDock
              done={doneAsks}
              sessionId={selected.id}
              onMessages={(repoPath) => {
                setSettingsOpen(false);
                setUsageOpen(false);
                setActivityOpen(false); // 5.19
                setFlyOpen(false); // 7.1
                setPlansOpen(false);
                setMessagesRepo(repoPath);
              }}
            />
          )}
          <div
            className="terminals"
            onFocus={() => {
              if (selected?.panel.focus === true)
                dispatch({ type: 'panelFocus', key: selected.key, focus: false });
            }}
          >
            {selected?.closed === true && selected.tab === CLAUDE_TAB && (
              <div className="closed-note">
                <p>
                  {selected.openAtClose
                    ? 'This session was open when Canopy closed.'
                    : "This session isn't running."}
                </p>
                {selected.gone && (
                  <p>
                    Its folder is gone, so it can’t be reopened there. Remove it when you no longer
                    need it in the list.
                  </p>
                )}
                {canReopen(selected) && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      reopen(selected);
                    }}
                  >
                    Reopen
                  </button>
                )}
              </div>
            )}
            {selected?.tab === CHANGES_TAB && selected.id !== undefined && (
              <ChangesPane
                key={selected.key}
                sessionId={selected.id}
                list={changes.list}
                history={git.history}
                status={git.status}
                view={selectedView}
                onView={(update) => {
                  setChangeViews((views) => ({
                    ...views,
                    [selected.key]: update(views[selected.key] ?? NEW_CHANGES_VIEW),
                  }));
                }}
                sections={changeSections}
                onSections={setChangeSections}
                ignoreWhitespace={ignoreWhitespace}
                onIgnoreWhitespace={setIgnoreWhitespace}
                onRefresh={() => {
                  changes.refresh();
                  git.refresh();
                }}
                now={now}
              />
            )}
            {selected?.tab === FILES_TAB && selected.id !== undefined && (
              <FilesPane
                key={selected.key}
                sessionId={selected.id}
                folder={selected.folder}
                files={selectedFiles}
                onFiles={updateFiles}
                listings={folders.listings}
                onRefresh={() => {
                  folders.refresh();
                  changes.refresh();
                }}
                tints={tints}
                sessionState={selected.state}
                closeRequest={closeFileTab}
              />
            )}
            {selected?.tab === MESSAGES_TAB && (
              <div className="messages-pane">
                {/* Sprint 5.10, P5: only this session's messages; the repo row's ✉ shows the repo's. */}
                <MessagesLog
                  title={`Messages of ${sessionLabel(selected)}`}
                  {...(selected.branch === undefined ? {} : { detail: selected.branch })}
                  sub="What this session sent and received. The ✉ on its repo's row shows every session's."
                  entries={selected.id === undefined ? [] : sessionLog(messages.log, selected.id)}
                  repoPath={selected.repoPath}
                  sessionId={selected.id ?? ''}
                  {...(messages.warning === undefined ? {} : { warning: messages.warning })}
                  onDeliver={(id) => void window.canopy.deliverMessage(id)}
                  onDecline={(id) => void window.canopy.declineMessage(id)}
                  onOpenLink={openLink}
                />
              </div>
            )}
            {model.sessions
              .filter((entry) => !entry.closed)
              .map((entry) => (
                <TerminalPane
                  key={entry.key}
                  sessionKey={entry.key}
                  repoPath={entry.repoPath}
                  folder={entry.folder}
                  resumeId={entry.resumeId}
                  item={entry.item}
                  issue={entry.issue}
                  planInit={entry.planInit}
                  ticket={entry.ticket}
                  number={entry.number}
                  canopy={entry.canopy}
                  active={!covered && entry.key === model.selected && entry.tab === CLAUDE_TAB}
                  focused={!entry.panel.focus}
                  onStarted={(id, branch, setup, name, sendsAfterSetup) => {
                    dispatch({
                      type: 'sessionStarted',
                      key: entry.key,
                      id,
                      branch,
                      setup,
                      name,
                      sendsAfterSetup,
                    });
                    // Main adds a worktree a session starts in to the sidebar.
                    if (entry.folder !== entry.repoPath) worktrees.refresh();
                  }}
                  onFailed={(reason) => {
                    setMessage(reason);
                    dispatch({
                      type: entry.resumeId === undefined ? 'sessionFailed' : 'reopenFailed',
                      key: entry.key,
                    });
                  }}
                  onOpenInFiles={(target) => {
                    openInFiles(entry.key, target);
                  }}
                />
              ))}
          </div>
          <ShellPanel
            entry={covered ? undefined : selected}
            onShow={(shellKey) => {
              if (selected !== undefined)
                dispatch({ type: 'tab', key: selected.key, tab: shellKey });
            }}
            onClose={closeShell}
            onMove={(from, to, after) => {
              dispatch({ type: 'shellMoved', from, to, after });
            }}
            onNew={() => {
              if (selected !== undefined) newShell(selected);
            }}
            onHide={() => {
              if (selected !== undefined)
                dispatch({ type: 'panel', key: selected.key, shown: false });
            }}
            onHeight={(height) => {
              if (selected !== undefined)
                dispatch({ type: 'panelHeight', key: selected.key, height });
            }}
            onFocus={() => {
              if (selected !== undefined && !selected.panel.focus)
                dispatch({ type: 'panelFocus', key: selected.key, focus: true });
            }}
          >
            {model.sessions.flatMap((entry) =>
              entry.id === undefined
                ? []
                : entry.shells.map((shell) => (
                    <ShellPane
                      key={shell.key}
                      shellKey={shell.key}
                      sessionId={entry.id ?? ''}
                      setup={shell.setup === true}
                      active={
                        !covered &&
                        entry.key === model.selected &&
                        entry.panel.shown &&
                        entry.panel.shell === shell.key
                      }
                      focused={entry.panel.focus}
                      onOpened={(id) => {
                        dispatch({ type: 'shellOpened', shellKey: shell.key, id });
                      }}
                      onFailed={(reason) => {
                        setMessage(reason);
                        dispatch({ type: 'shellFailed', shellKey: shell.key });
                      }}
                      onAsks={() => {
                        dispatch({ type: 'setupAsks', shellKey: shell.key }); // T5-63
                      }}
                      onSkipped={() => {
                        dispatch({ type: 'setupSkipped', shellKey: shell.key });
                      }}
                      onOpenInFiles={(target) => {
                        openInFiles(entry.key, target);
                      }}
                    />
                  )),
            )}
          </ShellPanel>
        </div>
        {plansMounted && (
          <PlansView
            repos={model.repos}
            sessions={model.sessions.filter(isRunning).map((entry) => ({
              key: entry.key,
              repoPath: entry.repoPath,
              branch: entry.branch,
              light: lightOf(entry),
              label: sessionLabel(entry),
              ...(entry.item === undefined ? {} : { item: entry.item }),
            }))}
            hidden={!plansOpen}
            focus={plansFocus}
            now={now}
            onStart={startFromPlan}
            onShowSession={(key) => {
              setPlansOpen(false);
              dispatch({ type: 'select', key });
            }}
            onClose={() => {
              setPlansOpen(false);
            }}
            onSettings={(repo) => {
              const first = repo ?? model.repos[0];
              openSettings(first === undefined ? undefined : `repo:${first.path}`);
            }}
            onRepoIssues={setIssues}
            onAddIssue={addIssueToPlan}
            onStartPlan={startPlanInit}
            onRepoWorkflow={setWorkflowPlugin}
            onPlanSource={setPlanSource}
          />
        )}
        {messagesShown && (
          <div
            className="settings-overlay messages-overlay"
            role="region"
            aria-label="Repo messages"
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.defaultPrevented) setMessagesRepo(undefined);
            }}
          >
            <div className="settings-body messages-body">
              <button
                type="button"
                className="settings-close"
                aria-label="Close messages"
                onClick={() => {
                  setMessagesRepo(undefined);
                }}
              >
                ×
              </button>
              <MessagesLog
                title={`Messages in ${model.repos.find((r) => r.path === messagesRepo)?.name ?? ''}`}
                sub="Every message between this repo's sessions, and with other repos. Kept 30 days."
                entries={repoLog(messages.log, messagesRepo)}
                repoPath={messagesRepo}
                {...(messages.warning === undefined ? {} : { warning: messages.warning })}
                onDeliver={(id) => void window.canopy.deliverMessage(id)}
                onDecline={(id) => void window.canopy.declineMessage(id)}
                onOpenLink={openLink}
              />
            </div>
          </div>
        )}
        {flyMounted && (
          <FlyView
            fly={fly}
            waiting={waiting}
            answers={answers}
            sessions={model.sessions}
            repos={model.repos}
            batches={batches}
            spendMarks={spendMarks}
            messages={messages.log}
            hidden={!flyOpen}
            onOpen={showDockOf}
            onOpenSetup={showSetupOf}
            onMarkSeen={(id) => {
              dispatch({ type: 'markSeen', id });
            }}
            onOpenActivity={() => {
              openActivity(true); // 7.7, P6: as Activity's own button does
            }}
            onClose={() => {
              setFlyOpen(false);
            }}
            onRailMark={setFlyMark}
            unseen={messages.unseen} // T7-41
          />
        )}
        {activityMounted && (
          <ActivityView
            repos={model.repos}
            hidden={!activityOpen}
            focus={activityFocus}
            messages={messages.log}
            onClose={() => {
              setActivityOpen(false);
            }}
          />
        )}
        {usageOpen && (
          <UsageView
            repos={model.repos}
            onClose={() => {
              setUsageOpen(false);
              setActivityOpen(false); // 5.19
              setFlyOpen(false); // 7.1
            }}
          />
        )}
        {settingsOpen && settings !== undefined && (
          <SettingsView
            settings={settings}
            info={settingsInfo}
            repos={model.repos}
            page={settingsPage}
            onPage={setSettingsPage}
            onRepoWorktrees={(repo, choice) => void setWorktrees(repo, choice)}
            onRepoFound={(repo, found) => void setFoundWorktrees(repo, found)}
            hidden={(repo) => hiddenWorktrees(repo, worktrees.listed[repo.path], model.sessions)}
            onAddWorktree={(repo, path) => void markWorktree(repo, path, 'added')}
            onRepoPlan={setPlanSource}
            onRepoMorePlans={setMorePlans}
            onRepoPlanSearch={setPlanSearch}
            onRepoWorkflow={setWorkflowPlugin}
            onRepoIssues={setIssues}
            onRepoStartIn={(repo, kind, value) => void setRepoStartIn(repo, kind, value)}
            onRepoSetupScript={setSetupScript}
            coordinator={(repo) => {
              const id = batches.get(repo.path)?.coordinator;
              const session = model.sessions.find((s) => s.id !== undefined && s.id === id);
              return session === undefined ? undefined : sessionLabel(session);
            }}
            onClearCoordinator={(repo) => void window.canopy.setCoordinator(repo.path, null)}
            onRepoMode={(repo, mode) => void window.canopy.setRepoMode(repo.path, mode)} // 7.6
            onClose={() => {
              setSettingsOpen(false);
            }}
          />
        )}
      </main>
      {dialog !== undefined && (
        <NewSessionDialog
          repo={dialog.repo}
          options={dialog.options}
          busyFolders={new Set(model.sessions.filter(isRunning).map((s) => s.folder))}
          now={now}
          onStart={(folder) => {
            startIn(dialog.repo, folder);
          }}
          onCancel={() => {
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}

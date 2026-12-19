/**
 * Canopy's main process: owns the window, the sessions and the hook socket. Security baseline in ADR 0007.
 */
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  app,
  BrowserWindow,
  clipboard, // sprint 4.3
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';

import {
  CHANNELS,
  CONVERSATION_CHANNELS,
  LIGHT_CHANNELS,
  MAIN_START_CHANNELS, // sprint 5.11
  MODE_CHANNELS, // sprint 7.6
  PROJECT_CHANNELS, // sprint 7.5
  ASK_WITH_OPTIONS_CHANNELS, // T5-116
  SPEND_CHANNELS, // T7-4
  LEAVE_KEY_CHANNELS, // T7-28
  type MainStartRequest, // sprint 5.11
  type SessionRenamed, // sprint 5.11
  WORKTREE_REMOVED_CHANNEL, // T5-89
  type WorktreeRemoved, // T5-89
  CANOPY_SESSION_CHANNELS, // sprint 7.3
  type CanopySessionInfo, // sprint 7.3
  type ChangeList,
  type CommitDiffRequest,
  type CommitFiles,
  type CreateWorktreeResult,
  type FileChange,
  type FileChangeResult,
  type FileDiff,
  type FileDiffRequest,
  type FileText,
  type FolderListing,
  type History,
  type PushStatus,
  type SaveFileRequest,
  type KeepUntitledResult,
  type SaveFileResult,
  type UnsavedChoice,
  type OpenShellRequest,
  type OpenShellResult,
  type SetupAnswer,
  type SetupAnswerRequest,
  type PickRepoResult,
  type ReopenSessionRequest,
  type RepoList,
  type RepoWorktree,
  type SavedSessionList,
  type SetSettingResult,
  type Settings,
  type SettingsInfo,
  type UsageSummary,
  type OpenPathResult,
  type TerminalPath,
  type StartSessionRequest,
  type StartSessionResult,
  type WorktreeOptions,
  SETUP_TRUST_CHANNELS, // sprint 5.26
  type SetupAnswered, // sprint 5.26
} from '../shared/api';
import { userDataFolder } from './app-data';
import { defaultAdapter } from './agents';
import { ChangeReader } from './changes';
import { HistoryReader } from './history';
import { splitArgs } from './args';
import {
  customLaunch,
  EDITORS,
  editorLaunch,
  editorName,
  findEditor,
  isExecutableFile,
  launch,
  type FoundEditor,
  type KnownEditor,
  type Launch,
} from './editor';
import { FileWorkspace } from './files';
import { findExecutable, loginShellPath, needsLoginShellPath } from './find-executable';
import { listenForHooks, type HookListener } from './hook-listener';
// 5.4: the session API.
import { SessionApi, sessionName, worktreeSessionName } from './api/session-api';
import { freeName, takenNames } from './api/directory';
import { menuTemplate } from './menu';
import { isFlyKey } from '../shared/fly-key'; // T7-59
import type { MenuCommand } from '../shared/api'; // T7-59
import { currentBranch } from './git';
import { checkReopen, savedForWindow } from './reopen';
import { isFoundWorktrees, isWorktreeChoice, RepoStore } from './repo-store';
import {
  addFromFolder,
  addWorktreeRow,
  checkWorktreeName,
  createWorktreeFor,
  forgetWorktree,
  inFolder,
  isCreateWorktreeRequest,
  markWorktree,
  repoWorktrees,
  sessionFolder,
  setCollapsed,
  worktreeOptions,
} from './repos';
import { SessionStore } from './session-store';
import { Sessions, type AgentLaunchSettings } from './sessions';
import { DEFAULT_SETTINGS, SettingsStore, type MachineCheck } from './settings-store';
import { CHANGES_POLL_ARG, checkedPollMs } from '../shared/changes-poll'; // T4-31
import { namedIssues, type Issue } from '../shared/issues';
import { isSessionNumber, labelFromPrompt, shownName } from '../shared/label';
import { markQuit, quitQuestion, takeCause, withUnsaved } from './quit';
import { isUsageRange, UsageStore } from './usage-store';
import { shellEnv, Shells } from './shells';
import {
  checkName,
  createWorktree,
  defaultBase,
  listWorktrees,
  localBranches,
  resolveRepo,
  worktreeFolder,
} from './worktrees';
import { browserUrl, resolveTerminalPath } from './terminal-links';
// Plans (sprint 5.1)
import { addPrompt } from './issues/add';
import { runCli } from './issues/cli';
import { registerIssues } from './issues/ipc';
import type { IssuesService } from './issues/service';
import { registerPlans, suggestsPlan } from './plans/ipc';
import { noPlanState, planInitPromptFor } from './plans/init'; // sprint 5.9
import {
  hasTaskCommand,
  promptFor,
  registerPlanStart,
  type PlanStartHost,
} from './plans/start-ipc';
import { REPO_PATH_VARIABLE, checkSetup } from './setup-script';
// Sprint 5.26: one trust answers every ask for its text; the trust from the repo's settings.
import { registerSetupTrust, SetupAsks } from './setup-trust';
import { withOptional } from '../shared/optional';
import { keyedId } from '../shared/plan';
import { isPlanItemRef } from '../shared/start';
import type { PlansService } from './plans/service';
// Session cards (sprint 2.11)
import { PullRequestLinks } from './pull-requests';
import { SessionLinks } from './session-links';
// The workflow plugin (sprint 5.3)
import { findWorkflowPlugin, loadWorkflowSkills } from './workflow-plugin'; // T5-134: its skills
import { startupFailure } from './startup-failure';
import { registerMessages, type MessageDeps, type Messages } from './messages/ipc'; // sprint 5.6
import { runningSessions } from './messages/center'; // T4-59
import { UntitledKeeper } from './untitled'; // T2-33
import type { ApiClosedSession, MessageAnswer } from './api/tools'; // sprint 5.6
import { registerBatch, type Batch } from './batch/ipc'; // sprint 5.7
import type { BatchMember } from './batch/service'; // sprint 5.7
import { gitExit, gitMaybe } from './git'; // sprint 5.7; gitExit, sprint 5.18
import { registerAsks } from './asks/ipc'; // sprint 5.11
import { presetMode } from '../shared/modes'; // sprint 7.6
import type { SetSpendFigureResult } from '../shared/project-settings'; // sprint 7.5
import { spendPastText, type SpendMark } from '../shared/project-settings'; // T7-4
import { firstCommandMessage, FirstCommands } from './asks/first-command'; // sprint 5.17
import { endCause, type AskHow, type AskList } from './asks/list'; // sprint 5.11; T5-104
import { MainStarts, type MainStart, type MainStartOutcome } from './main-starts'; // sprint 5.11
import type { StartWorld } from './asks/start-session'; // sprint 5.11
import { gitRun, linksInto, type RemoveWorld } from './asks/remove-worktree'; // sprint 5.11
import type { ShowWorld } from './asks/show'; // sprint 5.11
import { readPrMerged } from './issues/merged'; // sprint 5.11
import { firstRunChecks, registerFirstRun } from './first-run'; // sprint 4.3
import { originRemote } from './issues/remote'; // sprint 5.11
// sprint 5.19: *Activity*.
import { registerActivity, type Activity } from './activity/ipc';
import type { WindowAction } from '../shared/activity';
// sprint 7.3: Canopy's own session.
import {
  CANOPY_SESSION_NAME,
  CanopySessionStore,
  canopySessionFolder,
  canopySessionOn,
  makeCanopySessionFolder,
} from './canopy-session';
// sprint 7.1: Fly.
import { registerFly, type Fly } from './fly/ipc';
import type { FlyBy } from '../shared/fly';
import {
  ASK_CHANNELS,
  CANOPY_SENDER,
  MESSAGE_CHANNELS,
  type MessageEntry,
  type RestingLight,
} from '../shared/api';
import type { Ask } from '../shared/asks';
import { stopAsked } from './stop-session'; // T7-20 (T5-119)
import { isLeaveKey } from './leave-key'; // T7-28
import { FLY_RUNNING_CHANNELS } from '../shared/api'; // T7-21
import { RunningTools } from './fly/running'; // T7-21
// T5-120: Canopy's own session's *New conversation*.
import { CANOPY_NEW_CONVERSATION_CHANNELS } from '../shared/api';
// Sprint 7.4: full-auto (the mode menu, `merge`, `propose` and the shadow count).
import type { Mode } from '../shared/modes';
import { mergeCar } from './issues/merge';
import { MERGE_ISSUES_OFF } from './issues/setting'; // T5-165

// Development runs keep their data in `canopy-dev`, and tests and checks in a folder of their own, packaged or not
// (sprint 1.2, P10; sprint 4.1, ADR 0016).
const dataFolder = userDataFolder(process.env, app.isPackaged, app.getPath('appData'));
if (dataFolder !== undefined) app.setPath('userData', dataFolder);

// The end-to-end test runs the window hidden, so it never takes the screen or the keyboard from whoever runs it
// (no Dock icon on macOS, so the app never becomes active). Playwright drives and screenshots it all the same.
// Honoured when packaged too, so a build can be checked the same way (sprint 4.1, ADR 0016).
const hideWindow = process.env['CANOPY_HIDE_WINDOW'] === '1';
if (hideWindow && process.platform === 'darwin') app.setActivationPolicy('accessory');

// The end-to-end test widens the moment between a session's start and the window learning its id, so keys typed in
// it are tested (T2-7). Ignored when packaged.
const startDelayMs = app.isPackaged ? 0 : Number(process.env['CANOPY_START_DELAY_MS'] ?? 0) || 0;

// The end-to-end test shortens main's 10 s reads, the batch check and the focused plan read, so a test that shows a
// read starts nothing waits for two of them, not for 12 s (sprint 4.4, P8). Ignored when packaged, as above.
const e2eReadMs = app.isPackaged
  ? undefined
  : Number(process.env['CANOPY_E2E_READ_MS'] ?? 0) || undefined;

// T4-31: the end-to-end test shortens the window's 3 s changes read the same way, so a test that waits for several git
// changes waits a fraction of 3 s for each. Checked here and again in the preload; ignored when packaged, as above.
const e2eChangesPollMs = app.isPackaged
  ? undefined
  : checkedPollMs(process.env['CANOPY_E2E_CHANGES_MS']);

// Opened from the Finder or the Dock, Canopy reads the PATH the user's terminal has while Electron starts (sprint 4.1,
// P7). Everything started later (sessions, shells, the editor) inherits it.
const loginPath = needsLoginShellPath(process.env)
  ? loginShellPath(process.env)
  : Promise.resolve(undefined);

let window: BrowserWindow | undefined;
/** Canopy's settings (sprint 2.4, ADR 0015); loaded before the window opens. */
let settings: SettingsStore | undefined;
let hooks: HookListener | undefined;
let repos: RepoStore | undefined;
let loadedRepos: Promise<RepoList> | undefined;
/** Every repo's plan, kept fresh for the window (sprint 5.1). */
let plans: PlansService | undefined;
/** Open issues of the repos with *Issues* on, read while *Plans* shows (sprint 5.8). */
let issues: IssuesService | undefined;
/** The sessions remembered across restarts (sprint 1.5). */
let saved: SessionStore | undefined;
/** Spend and session time over time (sprint 2.8, ADR 0017); loaded before the window opens. */
let usageStore: UsageStore | undefined;
/** Every turn, session-API call and action of the window's own, kept 30 days (sprint 5.19, ADR 0025). */
let activity: Activity | undefined;
/** Fly's queue, feed and last replies, in memory (sprint 7.1); registered before any session starts. */
let fly: Fly | undefined;
/**
 * Sprint 5.19 (P4): why a session is ending, when the window, an ask or a quit (T5-127) ended it, for its *Activity*
 * line.
 */
const endedBy = new Map<string, string>();

/** Saving a session is best effort: a failed write never stops the session itself. */
function remember(write: Promise<void> | undefined): void {
  write?.catch((error: unknown) => {
    console.error('Canopy: could not save sessions.json:', error);
  });
}

function send(channel: string, ...args: unknown[]): void {
  if (window !== undefined && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

/** Each running session's repo and folder, and the branch last read there. */
const running = new Map<string, { repoPath: string; folder: string; branch: string | undefined }>();

/**
 * At a turn's end: re-reads the session's branch (Claude can switch branches during a turn), tells the window if it
 * changed, and saves the session's branch and age.
 */
async function turnEnded(sessionId: string): Promise<void> {
  const entry = running.get(sessionId);
  if (entry === undefined) return;
  const branch = await currentBranch(entry.folder);
  if (running.get(sessionId) !== entry) return;
  if (branch !== entry.branch) {
    entry.branch = branch;
    sessionApi.directory.branch(sessionId, branch); // 5.4
    send(CHANNELS.branch, { sessionId, branch });
  }
  await saved?.turnEnded(sessionId, branch, Date.now());
}

/**
 * The folder of each session started or reopened in this run, kept after it exits until its row is removed: shells
 * open there (sprint 2.1, P3), and *Open in VS Code* opens it.
 */
const folders = new Map<string, string>();

/**
 * The *Changes* tab's reads (sprint 2.2, ADR 0013): in a session's own folder, this run's or, for a closed row, the
 * one it was saved with. Never a folder the window names.
 */
const changes = new ChangeReader((id) => folders.get(id) ?? saved?.get(id)?.folder);
/** The *Changes* tab's push status and *Graph* (sprint 2.5, ADR 0013 amended), in the same folders. */
const history = new HistoryReader((id) => folders.get(id) ?? saved?.get(id)?.folder);

/** A native question with `yes` and Cancel, Cancel the default (sprint 2.3). */
async function ask(question: { message: string; detail?: string; yes: string }): Promise<boolean> {
  const options = {
    type: 'question' as const,
    buttons: [question.yes, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: question.message,
    ...(question.detail === undefined ? {} : { detail: question.detail }),
  };
  const { response } =
    window === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window, options);
  return response === 0;
}

/**
 * The *Files* tab's reads and writes (sprint 2.3, ADR 0014), in the same folders as *Changes*. Delete asks here, in
 * main, and goes to the system Trash.
 */
const files = new FileWorkspace({
  folderOf: (id) => folders.get(id) ?? saved?.get(id)?.folder,
  confirm: ask,
  trash: (full) => shell.trashItem(full),
});

/** The files with unsaved edits in the window, for the quit question (sprint 2.3, P6). */
let unsaved: readonly string[] = [];
/** The text of the sessions' untitled tabs, kept across a restart (T2-33, ADR 0008 amended); loaded with sessions. */
let untitled: UntitledKeeper | undefined;
/** Whether a session has a saved row a restart brings back (ADR 0010). */
const isSaved = (sessionId: string): boolean => saved?.get(sessionId) !== undefined;

function isSaveFileRequest(value: unknown): value is SaveFileRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['path'] === 'string' &&
    typeof v['text'] === 'string' &&
    (typeof v['baseHash'] === 'string' || v['baseHash'] === null) &&
    (v['asNew'] === undefined || v['asNew'] === true)
  );
}

function isFileChange(value: unknown): value is FileChange {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v['sessionId'] !== 'string') return false;
  switch (v['kind']) {
    case 'newFile':
    case 'newFolder':
    case 'trash':
      return typeof v['path'] === 'string';
    case 'rename':
      return typeof v['from'] === 'string' && typeof v['to'] === 'string';
    default:
      return false;
  }
}

function isMenuItems(value: unknown): value is { id: string; label: string; enabled?: boolean }[] {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>)['id'] === 'string' &&
        typeof (item as Record<string, unknown>)['label'] === 'string' &&
        ['undefined', 'boolean'].includes(typeof (item as Record<string, unknown>)['enabled']),
    )
  );
}

/** A right-click menu at the pointer; resolves the clicked item's id, or undefined when it closes without one. */
function popupMenu(
  items: readonly { id: string; label: string; enabled?: boolean }[],
): Promise<string | undefined> {
  return new Promise((resolve) => {
    let chosen: string | undefined;
    const menu = Menu.buildFromTemplate(
      items.map((item) => ({
        // A disabled item says something (sprint 5.7: why a branch is in its state), so it may run longer.
        label: item.label.slice(0, item.enabled === false ? 120 : 60),
        enabled: item.enabled !== false,
        click: () => {
          chosen = item.id;
        },
      })),
    );
    menu.popup({
      ...(window === undefined ? {} : { window }),
      // Called when the menu closes; a click's handler may run just after.
      callback: () => {
        setImmediate(() => {
          resolve(chosen);
        });
      },
    });
  });
}

async function askUnsaved(name: string): Promise<UnsavedChoice> {
  const options = {
    type: 'question' as const,
    buttons: ['Save', 'Don’t Save', 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    message: `Save your changes to “${name}”?`,
    detail: 'They’re lost if you don’t save them.',
  };
  const { response } =
    window === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window, options);
  return response === 0 ? 'save' : response === 1 ? 'discard' : 'cancel';
}

function isCommitDiffRequest(value: unknown): value is CommitDiffRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['hash'] === 'string' &&
    typeof v['path'] === 'string'
  );
}

function isFileDiffRequest(value: unknown): value is FileDiffRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['path'] === 'string' &&
    (v['group'] === 'staged' || v['group'] === 'unstaged' || v['group'] === 'conflicts')
  );
}

const shells = new Shells({
  data: (shellId, data) => {
    send(CHANNELS.shellData, shellId, data);
  },
  exit: (exit) => {
    send(CHANNELS.shellExit, exit);
    // Sprint 5.17, P4: a *Setup* tab's end lets its session's first command go, or keeps it typed.
    const setupOf = setupShells.get(exit.shellId);
    if (setupOf !== undefined) {
      setupShells.delete(exit.shellId);
      const { signal } = exit;
      const code = signal !== undefined && signal !== 0 ? 128 + signal : exit.exitCode;
      firstCommands.setupEnded(setupOf, code);
      if (code === 0)
        fly?.queue.setupPassed(setupOf); // 7.1, P4
      else fly?.queue.setupFailed(setupOf);
    }
  },
  program: (shellId, program) => {
    send(CHANNELS.shellProgram, { shellId, program });
  },
});

const adapter = defaultAdapter();
/** Each running session's PR address, which the window never gets (sprint 2.11, P7). */
const pullRequests = new PullRequestLinks();
// 5.4: what sessions may ask Canopy (sprint 5.4): told what main knows of each session, in memory only.
const sessionApi = new SessionApi();
/** Each running session's latest link of each kind, such as a published artifact; never sent (sprint 2.12, P3). */
const sessionLinks = new SessionLinks();
const sessions = new Sessions(
  adapter,
  {
    data: (sessionId, data) => {
      send(CHANNELS.data, sessionId, data);
    },
    state: (sessionId, state) => {
      send(CHANNELS.state, { sessionId, state });
      sessionApi.directory.state(sessionId, state); // 5.4
      usageStore?.ledger.state(sessionId, state, Date.now());
      if (state === 'turn_ended') remember(turnEnded(sessionId));
      fly?.queue.state(sessionId, state); // 7.1, P4
      fly?.answers.state(sessionId, state); // 7.2, P12: a dialog gone closes its waiting hook
    },
    usage: (sessionId, usage, limits, pullRequestUrl) => {
      pullRequests.record(sessionId, pullRequestUrl);
      sessionApi.directory.pullRequest(sessionId, usage.pullRequest, pullRequestUrl); // 5.4
      send(CHANNELS.usage, { sessionId, usage });
      if (usage.costUsd !== undefined && usage.conversationId !== undefined) {
        usageStore?.ledger.cost(sessionId, usage.conversationId, usage.costUsd, Date.now());
        watchSpend(sessionId); // 7.5, P6
      }
      if (limits !== undefined) send(CHANNELS.limits, limits);
    },
    conversation: (sessionId, conversationId) => {
      remember(saved?.conversation(sessionId, conversationId));
      void canopySession?.store.conversation(sessionId, conversationId).catch(keptFailed); // 7.3
    },
    // 5.4: the session's inbox, kept for 5.6's messages.
    inbox: (sessionId, path) => {
      sessionApi.directory.inbox(sessionId, path);
      void messages?.center.inboxKnown(sessionId); // 5.6: what's cleared for it goes now
    },
    // Sprint 2.12, P3: main keeps the address, the window gets the kind and title.
    link: (sessionId, link, url) => {
      if (sessionLinks.record(sessionId, link, url))
        send(CHANNELS.sessionLink, { sessionId, link });
    },
    // T2-29: the conversation a session holds from its start, for the window's light.
    conversationStart: (sessionId, start) => {
      send(CONVERSATION_CHANNELS.started, { sessionId, start });
      canopySession?.store.conversationStarted(sessionId); // 7.3: a resume found its conversation
    },
    // 5.12, P2: an edit about to happen, checked against the other open branches' `touches`.
    edit: (sessionId, path) => {
      void batch?.service.edited(sessionId, path);
    },
    // 5.19, P2: a turn's record, for *Activity*.
    turn: (sessionId, record) => {
      activity?.log.turn(sessionId, record);
      // 7.1, P4 and P6: a card for the user's ended turn, a feed line, the session's last reply.
      fly?.feed.turn(sessionId, record);
      fly?.queue.turn(sessionId, record);
      fly?.changed();
    },
    // 7.1, P3: a dialog the session waits on, or a task it made or finished.
    fly: (sessionId, event) => {
      if (event.type === 'running') {
        runningTools.set(sessionId, event.calls); // T7-21: memory only, for the open turn
        return;
      }
      if (event.type === 'dialog')
        fly?.queue.dialog(sessionId, event.dialog, event.request); // 7.2, P8: with its request
      else if (event.type === 'turn-start') {
        // 7.7, P12: what started the turn, for Fly's detail; memory only.
        fly?.feed.turnStart(sessionId, {
          turnId: event.turnId,
          from: event.from,
          ...(event.sender === undefined ? {} : { sender: event.sender }),
          ...(event.prompt === undefined ? {} : { prompt: event.prompt }),
          ...(event.cut === undefined ? {} : { cut: event.cut }),
        });
        fly?.changed();
      } else if (event.type === 'answers') {
        fly?.feed.answers(sessionId, event.answers); // 7.7, P12
        fly?.changed();
      } else {
        fly?.feed.task(sessionId, event.done, event.subject);
        fly?.queue.activity(sessionId);
      }
    },
    // 7.2 (P3): an answering hook waits for Fly's answer; with no Fly yet, it gets none.
    waiting: (sessionId, request, waiter) => {
      if (fly === undefined) waiter.reply();
      else fly.answers.waiting(sessionId, request, waiter);
    },
    prompt: (sessionId, text) => {
      send(CHANNELS.prompt, { sessionId, text });
      fly?.answers.prompted(sessionId); // 7.2, P7: a card's prompt is confirmed by it
      sessionApi.directory.prompt(sessionId, text); // 5.4
      remember(saved?.prompted(sessionId, text, Date.now()));
      void canopySession?.store.prompted(sessionId).catch(keptFailed); // 7.3
      messages?.center.userTurn(sessionId); // 7.3, P5: the loop guard counts again
      fly?.queue.prompt(sessionId); // 7.1, P4: the user's turn answers its *turn ended* card
      const label = labelFromPrompt(text);
      if (label !== undefined) usageStore?.ledger.labelled(sessionId, label);
    },
    exit: (exit) => {
      // 5.19, P4: logged while the session API still knows its name.
      const by = takeCause(endedBy, exit.sessionId); // T5-127: a quit's own, a Stop's or an ask's
      windowAction('ended', `Session ended: ${by}`, exit.sessionId);
      running.delete(exit.sessionId);
      pullRequests.ended(exit.sessionId);
      sessionApi.ended(exit.sessionId); // 5.4
      messages?.center.ended(exit.sessionId); // 5.6
      void batch?.service.ended(exit.sessionId); // 5.7
      asks?.ended(exit.sessionId); // 5.11
      firstCommands.sessionEnded(exit.sessionId); // 5.17
      fly?.queue.ended(exit.sessionId); // 7.1
      fly?.answers.ended(exit.sessionId); // 7.2
      fly?.feed.forget(exit.sessionId);
      setupAsks.delete(exit.sessionId); // T5-63
      sessionLinks.ended(exit.sessionId);
      usageStore?.ledger.ended(exit.sessionId, Date.now());
      send(CHANNELS.exit, exit);
      remember(saved?.exited(exit.sessionId, Date.now()));
      void canopySession?.store.exited(exit.sessionId).catch(keptFailed); // 7.3
    },
  },
  findExecutable,
  process.env,
  () => agentLaunchSettings(),
  sessionApi.callers, // 5.4
);

/** Each running *Setup* tab's shell, by its session (sprint 5.17, P4). */
const setupShells = new Map<string, string>();
/** An ask's first command, Claude's launch prompt once its setup passed (sprint 5.17, P4; sprint 5.21, P2). */
const firstCommands = new FirstCommands({
  launch: (sessionId, prompt) => sessions.launch(sessionId, prompt), // 5.21, P2
  whenReady: (sessionId) => sessions.whenReady(sessionId),
  typeInto: (sessionId, text) => sessions.typeInto(sessionId, text),
});

/**
 * What a held session's terminal shows until its agent starts (sprint 5.21, P2): dim, as the window's own
 * *[session ended]* line is.
 */
const HELD_LINE = `\x1b[2m${adapter.name} starts with its first command once the setup script has passed (the Setup tab).\x1b[0m\r\n`;

/**
 * Sends an ask's first command (P4) and, when it wasn't sent, tells the repo's lead if it has one, or else the session
 * that asked (P4a).
 */
async function sendFirstCommand(
  sessionId: string,
  start: { readonly repoPath: string; readonly folder: string; readonly askedBy?: string },
  prompt: string,
): Promise<void> {
  const outcome = await firstCommands.send(sessionId, prompt);
  if (start.askedBy === undefined) return;
  const members = batchMembers();
  const nameOf = (id: string) => members.find((m) => m.sessionId === id)?.name ?? id;
  const message = firstCommandMessage(
    outcome,
    { name: nameOf(sessionId), folder: start.folder },
    { askedBy: start.askedBy, lead: batch?.service.coordinatorOf(start.repoPath), nameOf },
  );
  if (message === undefined) return;
  await messages?.center.notify(message.to, message.text).catch((error: unknown) => {
    console.error('Canopy: could not tell a session its first command wasn’t sent:', error);
  });
}

/** The `claude` and extra arguments Settings name (sprint 2.4, P7), checked when they were saved or loaded. */
function agentLaunchSettings(): AgentLaunchSettings {
  const agent = settings?.settings.agents.claude;
  if (agent === undefined) return {};
  const split = splitArgs(agent.args);
  const extraArgs =
    split.kind === 'ok' && adapter.checkArgs(split.args) === undefined ? split.args : [];
  return {
    ...(agent.path === '' ? {} : { executable: agent.path }),
    ...(extraArgs.length === 0 ? {} : { extraArgs }),
    ...(agent.taskTools === 'when-present' ? {} : { taskTools: true }), // 7.1, P10
  };
}

/** What depends on this machine, for a setting about to be saved (sprint 2.4, P2). */
const machineCheck: MachineCheck = async (key, value) => {
  switch (key) {
    case 'editor.choice': {
      if (value === 'custom') return undefined;
      const found = await lookUpEditor(value as KnownEditor);
      return editorLaunch(process.platform, found, '/') === undefined
        ? `${editorName(value as KnownEditor)} wasn't found.`
        : undefined;
    }
    case 'editor.command': {
      if (value === '') return undefined;
      const custom = await customLaunch(value as string, '/', findExecutable);
      return custom.kind === 'error' ? custom.reason : undefined;
    }
    case 'agents.claude.path': {
      const path = value as string;
      if (path === '') return undefined;
      if (!isAbsolute(path)) return 'Give the full path to claude.';
      return (await isExecutableFile(path)) ? undefined : `${path} isn't a program Canopy can run.`;
    }
    case 'agents.claude.args': {
      const split = splitArgs(value as string);
      if (split.kind === 'error') return split.reason;
      return adapter.checkArgs(split.args);
    }
    default:
      return undefined;
  }
};

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'Canopy',
    backgroundColor: '#1e1e1e',
    show: !hideWindow,
    webPreferences: {
      // A hidden window would otherwise be throttled like one in the background.
      backgroundThrottling: !hideWindow,
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      // T4-31: the test's changes read, as one argument the preload reads back; none outside a test.
      additionalArguments:
        e2eChangesPollMs === undefined ? [] : [`${CHANGES_POLL_ARG}${String(e2eChangesPollMs)}`],
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl !== undefined && !app.isPackaged) void win.loadURL(devUrl);
  else void win.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));
  return win;
}

/** Only our own window may call in. */
function fromOurWindow(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  return window !== undefined && event.sender === window.webContents;
}

function isStartRequest(value: unknown): value is StartSessionRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['repoPath'] === 'string' &&
    (v['folder'] === undefined || typeof v['folder'] === 'string') &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number' &&
    (v['item'] === undefined || isPlanItemRef(v['item'])) &&
    (v['issue'] === undefined || isIssueNumber(v['issue'])) &&
    (v['planInit'] === undefined || v['planInit'] === true) && // sprint 5.9
    (v['fromMain'] === undefined || typeof v['fromMain'] === 'string') && // sprint 5.11
    isSessionNumber(v['number']) // sprint 5.10
  );
}

/** An issue's number as the window may send it (sprint 5.8). */
function isIssueNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 1e9;
}

/** The issue main read, as `addPrompt` takes it: absent when main has none. */
function withIssue(issue: Issue | undefined): { issue?: Issue } {
  return issue === undefined ? {} : { issue };
}

// Start from the plan (sprint 5.2).

/** Worktrees Canopy made this run whose first session hasn't started yet: that session runs the setup script (P9). */
const madeWorktrees = new Set<string>();
/** Sessions whose *Setup* tab hasn't opened yet, with the script to run in it, once. */
const pendingSetup = new Map<string, { readonly repoPath: string; readonly script: string }>();
/**
 * T5-63: sessions whose *Setup* tab asks, its script's file not the version the user turned on, with the text shown
 * (absent when it couldn't be): an answer runs that text only. Sprint 5.26, P1: a trust takes each that showed its text.
 */
const setupAsks = new SetupAsks();
let planStart: PlanStartHost | undefined;

/**
 * The setup script a session starting in `folder` runs in its *Setup* tab, or undefined when it runs none: the folder
 * is a worktree Canopy just made. Read before the start, since a first command waits on it (sprint 5.21, P2).
 */
async function setupFor(
  repoPath: string,
  folder: string,
): Promise<{ readonly repoPath: string; readonly script: string } | undefined> {
  if (!madeWorktrees.delete(folder)) return undefined;
  const repo = await repos?.get(repoPath);
  if (repo?.setupScript === undefined) return undefined;
  return { repoPath: repo.path, script: repo.setupScript };
}

/** A session started from an item: main finds the item again and types its prompt once the session is ready (P4). */
async function typeStartPrompt(sessionId: string, request: StartSessionRequest): Promise<void> {
  if (request.planInit === true) return typePlanInit(sessionId, request); // sprint 5.9
  // *Add to plan* on an issue (sprint 5.8, P7): the add step, picked as *Start* picks its prompt.
  if (request.issue !== undefined) {
    const folder = request.folder ?? request.repoPath;
    // Sprint 5.13: a repo with several plans names them, so the step asks which.
    const repo = await repos?.get(request.repoPath);
    const plans =
      repo?.plan.kind === 'canopy'
        ? [repo.plan.path, ...(repo.morePlans ?? []).map((p) => p.path)]
        : [];
    const prompt = addPrompt(request.issue, {
      plugin: repos?.workflow(request.repoPath) === true,
      taskCommand: await hasTaskCommand(folder).catch(() => false),
      ...withIssue(issues?.issue(request.repoPath, request.issue)),
      ...(plans.length > 1 ? { plans } : {}),
    });
    sessions.typeWhenReady(sessionId, prompt);
    return;
  }
  if (request.item === undefined || planStart === undefined) return;
  const prompt = await promptFor(
    planStart,
    request.repoPath,
    request.item,
    request.folder ?? request.repoPath,
  ).catch(() => undefined);
  if (prompt !== undefined) sessions.typeWhenReady(sessionId, prompt);
}

/**
 * A session that finished starting after the user chose to quit: Canopy already ended the others, so it ends this one
 * too, and none outlives the window.
 */
async function endStartedLate(sessionId: string): Promise<StartSessionResult> {
  await sessions.stop(sessionId);
  return { kind: 'failed', reason: 'Canopy is quitting.' };
}

/** T5-59: each started session's join of its asker's batch, until its start's outcome is settled. */
const joining = new Map<string, Promise<string | undefined>>();

async function startSession(request: StartSessionRequest): Promise<StartSessionResult> {
  const result = await startSessionAt(request);
  const join = result.kind === 'started' ? joining.get(result.sessionId) : undefined;
  if (result.kind === 'started') joining.delete(result.sessionId);
  // 5.17, P3: whoever waits on a start main asked for hears how it went.
  if (request.fromMain !== undefined) {
    const joinsNoBatch = await join?.catch((error: unknown) => {
      console.error('Canopy: joining the batch failed:', error);
      return 'joining failed';
    });
    mainStarts.settle(
      request.fromMain,
      result.kind === 'started'
        ? {
            kind: 'started',
            sessionId: result.sessionId,
            ...(result.name === undefined ? {} : { name: result.name }),
            ...(joinsNoBatch === undefined ? {} : { joinsNoBatch }),
          }
        : { kind: 'failed', reason: result.reason },
    );
  }
  return result;
}

async function startSessionAt(request: StartSessionRequest): Promise<StartSessionResult> {
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  if (repos === undefined) return { kind: 'failed', reason: 'The repo list is not loaded.' };
  // 5.11: a start main asked for, handed back by the window for the repo and folder main named.
  const fromMain = request.fromMain === undefined ? undefined : mainStarts.take(request.fromMain);
  if (request.fromMain !== undefined) {
    if (fromMain === undefined)
      return { kind: 'failed', reason: 'This start is no longer waiting.' };
    if (
      fromMain.repoPath !== request.repoPath ||
      fromMain.folder !== (request.folder ?? request.repoPath)
    )
      return { kind: 'failed', reason: 'Bad request.' };
  }
  const place = await sessionFolder(repos, request.repoPath, request.folder);
  if (place.kind === 'refused') return { kind: 'failed', reason: place.reason };
  // A session in a worktree gives it a row in the sidebar (sprint 2.4, P8).
  if (place.folder !== request.repoPath)
    await repos.mark(request.repoPath, [place.folder], 'added');
  // 5.4: a session from a plan item is named after it (P5); 5.14: any other in a linked worktree after its branch (P2).
  const repoName = (await repos.get(request.repoPath))?.name;
  const picked =
    fromMain?.name ?? // 5.11
    (repoName === undefined
      ? undefined
      : request.item !== undefined
        ? sessionName(repoName, request.item)
        : place.folder !== request.repoPath
          ? worktreeSessionName(repoName, place.branch) // 5.14
          : undefined);
  // T5-19: never a name another running session in the repo is shown by.
  const name =
    picked === undefined
      ? undefined
      : freeName(picked, takenNames(sessionApi.directory.list(), request.repoPath));
  // 5.21: an ask's first command is Claude's launch prompt (P1), and with a setup script the session is held until the
  // script passed (P2), when `sendFirstCommand` launches it.
  const setupScript = await setupFor(request.repoPath, place.folder);
  const firstCommand = fromMain?.send === true ? fromMain.prompt : undefined;
  const holds = firstCommand !== undefined && setupScript !== undefined;
  const started = await sessions.start({
    cwd: place.folder,
    cols: request.cols,
    rows: request.rows,
    workflow: repos.workflow(request.repoPath),
    ...permissionModeFor(request.repoPath), // 7.5, P2
    ...askWithOptionsFor(request.repoPath), // T5-116
    ...(name === undefined ? {} : { name }),
    ...(holds
      ? { hold: true as const }
      : firstCommand === undefined
        ? {}
        : { prompt: firstCommand }), // 5.21
  });
  if (started.kind !== 'started') return started;
  if (holds) send(CHANNELS.data, started.sessionId, HELD_LINE); // 5.21, P2
  if (quitting) return endStartedLate(started.sessionId);
  usageStore?.ledger.started(started.sessionId, request.repoPath, Date.now());
  running.set(started.sessionId, {
    repoPath: request.repoPath,
    folder: place.folder,
    branch: place.branch,
  });
  // 5.4
  sessionApi.directory.started(started.sessionId, {
    repoPath: request.repoPath,
    folder: place.folder,
    branch: place.branch,
    ...(request.item === undefined ? {} : { item: request.item }),
    ...(name === undefined ? {} : { name }),
    number: request.number, // 5.10
  });
  windowAction(
    'started',
    fromMain === undefined ? 'Session started' : 'Session started from a confirmed ask',
    started.sessionId,
  ); // 5.19
  folders.set(started.sessionId, place.folder);
  remember(
    saved?.started({
      id: started.sessionId,
      agent: adapter.id,
      repoPath: request.repoPath,
      folder: place.folder,
      branch: place.branch,
      startedAt: Date.now(),
      ...(name === undefined ? {} : { name }), // 5.4
      number: request.number, // T5-23
    }),
  );
  const setup = setupScript !== undefined;
  if (setupScript !== undefined) pendingSetup.set(started.sessionId, setupScript);
  if (holds) firstCommands.setupRuns(started.sessionId); // 5.17, P4; 5.21, P2
  // 5.18: a session a lead's ask started for a plan item joins that lead's batch, and its branch rides in the train.
  // T5-59: the start's outcome says why when it joins none.
  if (fromMain?.joinsBatchOf !== undefined && place.branch !== undefined && batch !== undefined) {
    joining.set(
      started.sessionId,
      batch.service.join(request.repoPath, place.branch, fromMain.joinsBatchOf),
    );
  }
  // 5.11: main's own prompt for a start it asked for, typed; an ask's is Claude's launch prompt (5.21, P1), at once or
  // once its setup passed (P2).
  if (fromMain?.prompt !== undefined) {
    if (fromMain.send === true) {
      if (holds)
        void sendFirstCommand(
          started.sessionId,
          {
            repoPath: request.repoPath,
            folder: place.folder,
            ...(fromMain.askedBy === undefined ? {} : { askedBy: fromMain.askedBy }),
          },
          fromMain.prompt,
        );
    } else sessions.typeWhenReady(started.sessionId, fromMain.prompt);
  } else void typeStartPrompt(started.sessionId, request);
  return {
    ...started,
    folder: place.folder,
    branch: place.branch,
    ...(setup ? { setup: true as const } : {}),
    ...(name === undefined ? {} : { name }), // 5.11: the window shows it
    // 5.17, P6: the card's setup mark says the first command waits on it.
    ...(setup && fromMain?.send === true ? { sendsAfterSetup: true as const } : {}),
  };
}

function isReopenRequest(value: unknown): value is ReopenSessionRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number' &&
    isSessionNumber(v['number']) // sprint 5.10
  );
}

/** Reopens a saved session with the agent's resume, in its saved folder (sprint 1.5, P4). */
async function reopenSession(request: ReopenSessionRequest): Promise<StartSessionResult> {
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  if (repos === undefined || saved === undefined) {
    return { kind: 'failed', reason: 'The saved sessions are not loaded.' };
  }
  const check = await checkReopen(
    {
      repos,
      saved,
      agent: adapter.id,
      running: (id) => running.has(id) || sessions.has(id),
      openElsewhere: (id) => adapter.openElsewhere(id),
    },
    request.sessionId,
  );
  if (check.kind === 'refused') return { kind: 'failed', reason: check.reason };
  // T5-19: its saved name, unless a running session in the repo is shown by it now.
  const savedName = check.session.name;
  const name =
    savedName === undefined
      ? undefined
      : freeName(savedName, takenNames(sessionApi.directory.list(), check.session.repoPath));
  const started = await sessions.start({
    cwd: check.folder,
    cols: request.cols,
    rows: request.rows,
    resumeId: check.session.id,
    workflow: repos.workflow(check.session.repoPath),
    ...permissionModeFor(check.session.repoPath), // 7.5, P2
    ...askWithOptionsFor(check.session.repoPath), // T5-116
    ...(name === undefined ? {} : { name }), // 5.4
    ...(check.session.conversationId === undefined
      ? {}
      : { conversationId: check.session.conversationId }),
  });
  if (started.kind !== 'started') return started;
  if (quitting) return endStartedLate(started.sessionId);
  usageStore?.ledger.started(started.sessionId, check.session.repoPath, Date.now());
  running.set(started.sessionId, {
    repoPath: check.session.repoPath,
    folder: check.folder,
    branch: check.branch,
  });
  // 5.4: a reopened session keeps its name and label.
  sessionApi.directory.started(started.sessionId, {
    repoPath: check.session.repoPath,
    folder: check.folder,
    branch: check.branch,
    label: check.session.label,
    ...(name === undefined ? {} : { name }),
    number: request.number, // 5.10
  });
  windowAction('started', 'Session reopened', started.sessionId); // 5.19
  folders.set(started.sessionId, check.folder);
  remember(
    saved.started({
      id: started.sessionId,
      agent: adapter.id,
      repoPath: check.session.repoPath,
      folder: check.folder,
      branch: check.branch,
      startedAt: Date.now(),
      number: request.number, // T5-23
    }),
  );
  if (name !== savedName && name !== undefined) remember(saved.renamed(started.sessionId, name)); // T5-19
  return {
    ...started,
    folder: check.folder,
    branch: check.branch,
    ...(name === undefined ? {} : { name }), // 5.11
  };
}

function isOpenShellRequest(value: unknown): value is OpenShellRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number' &&
    (v['setup'] === undefined || v['setup'] === true)
  );
}

/**
 * Checks a *Setup* tab's script and runs it (sprint 5.2, P9), or with its file not the version the user turned on, asks
 * them first, showing the change (T5-63). `shown` is the text an answer was given to: it runs only while the file
 * still holds it; `trust` keeps it as the trusted version first.
 */
async function checkAndRunSetup(
  request: { readonly sessionId: string; readonly cols: number; readonly rows: number },
  folder: string,
  setup: { readonly repoPath: string; readonly script: string },
  answer?: { readonly shown: string | undefined; readonly trust: boolean },
): Promise<OpenShellResult> {
  const stored = repos?.setupTrusted(setup.repoPath, setup.script);
  const check = await checkSetup(
    setup.repoPath,
    setup.script,
    answer === undefined ? stored : answer.shown,
  );
  // A file that can't be shown runs on *Run once* as it is: the ask said it couldn't be shown.
  const runs =
    check.kind === 'run' ||
    (check.kind === 'changed' &&
      answer !== undefined &&
      answer.shown === undefined &&
      check.change.current === undefined);
  if (check.kind === 'refused') {
    firstCommands.setupEnded(request.sessionId, undefined); // 5.17, P4: typed, not sent
    fly?.queue.setupFailed(request.sessionId); // 7.1, P4
    return { kind: 'failed', reason: `Setup script: ${check.reason}` };
  }
  if (!runs) {
    const { current } = check.change;
    setupAsks.set(request.sessionId, {
      ...setup,
      ...(current === undefined ? {} : { shown: current }),
    });
    // Asked again after an answer (the file changed while shown): the change is still from the trusted version.
    return {
      kind: 'asks',
      change: withOptional(check.change, 'trusted', stored),
    };
  }
  if (
    answer?.trust === true &&
    answer.shown !== undefined &&
    (await repos?.trustSetup(setup.repoPath, setup.script, answer.shown)) === true
  )
    answerTrusted(setup.repoPath, setup.script, answer.shown); // sprint 5.26, P1
  const opened = shells.open({
    sessionId: request.sessionId,
    cwd: folder,
    cols: request.cols,
    rows: request.rows,
    program: {
      file: check.file,
      name: basename(setup.script),
      env: { [REPO_PATH_VARIABLE]: setup.repoPath },
    },
  });
  // 5.17, P4: its end decides the first command; one that didn't start keeps it typed.
  if (opened.kind === 'opened') setupShells.set(opened.shellId, request.sessionId);
  else {
    firstCommands.setupEnded(request.sessionId, undefined);
    fly?.queue.setupFailed(request.sessionId); // 7.1, P4
  }
  return opened;
}

/**
 * Sprint 5.26, P1: a trust of `text`, in a *Setup* tab or the repo's settings, answers each other tab of that repo's
 * `script` waiting on the same text. Each runs as a check after the trust would: the same text runs, and a file that
 * changed again since it was shown asks again with the new change. Main sends each result as an answer's, and the tab
 * sizes the script's terminal once it opens. Gives how many it answered.
 */
function answerTrusted(repoPath: string, script: string, text: string): number {
  const answered = setupAsks.takeShown(repoPath, script, text);
  for (const sessionId of answered) {
    const folder = folders.get(sessionId);
    if (folder === undefined) continue;
    void checkAndRunSetup({ sessionId, cols: 80, rows: 24 }, folder, { repoPath, script }).then(
      (result) => {
        send(SETUP_TRUST_CHANNELS.answered, { sessionId, result } satisfies SetupAnswered);
      },
    );
  }
  return answered.length;
}

/** The user's answer to a *Setup* tab's ask (T5-63). */
async function answerSetup({
  sessionId,
  answer,
  ...size
}: SetupAnswerRequest): Promise<OpenShellResult> {
  const ask = setupAsks.get(sessionId);
  const folder = folders.get(sessionId);
  if (ask === undefined || folder === undefined)
    return { kind: 'failed', reason: 'There’s no setup to answer.' };
  setupAsks.delete(sessionId);
  if (answer === 'skip') {
    firstCommands.setupSkipped(sessionId);
    return { kind: 'skipped' };
  }
  return checkAndRunSetup({ sessionId, ...size }, folder, ask, {
    shown: ask.shown,
    trust: answer === 'trust',
  });
}

const SETUP_ANSWERS: readonly unknown[] = ['once', 'trust', 'skip'] satisfies SetupAnswer[];

function isSetupAnswerRequest(value: unknown): value is SetupAnswerRequest {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['sessionId'] === 'string' &&
    SETUP_ANSWERS.includes(v['answer']) &&
    typeof v['cols'] === 'number' &&
    typeof v['rows'] === 'number'
  );
}

async function openShell(request: OpenShellRequest): Promise<OpenShellResult> {
  const folder = folders.get(request.sessionId);
  if (folder === undefined) {
    return { kind: 'failed', reason: 'Reopen this session to open a shell in its folder.' };
  }
  if (request.setup === true) {
    // The *Setup* tab (sprint 5.2, P9): the repo's script, checked again now, run once and directly.
    const pending = pendingSetup.get(request.sessionId);
    if (pending === undefined) return { kind: 'failed', reason: 'There’s no setup to run.' };
    pendingSetup.delete(request.sessionId);
    return checkAndRunSetup(request, folder, pending);
  }
  return shells.open({
    sessionId: request.sessionId,
    cwd: folder,
    cols: request.cols,
    rows: request.rows,
  });
}

/** Ends a shell, asking first when a command is running in it (sprint 2.1, P4). */
async function closeShell(shellId: string, label: string): Promise<boolean> {
  if (!shells.has(shellId)) return false;
  const program = await shells.running(shellId);
  if (program !== undefined && window !== undefined) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      buttons: ['Close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: `${program} is running in ${label}. Close it?`,
      detail: 'Closing the shell ends it.',
    });
    if (response !== 0) return false;
  }
  await shells.close(shellId);
  return true;
}

/** Where VS Code is, looked up once (sprint 2.1, P6). */
const runFile = promisify(execFile);

/** Each editor, looked up once per run. */
const foundEditors = new Map<KnownEditor, Promise<FoundEditor>>();

function lookUpEditor(editor: KnownEditor): Promise<FoundEditor> {
  let found = foundEditors.get(editor);
  if (found === undefined) {
    found = findEditor(
      process.platform,
      editor,
      (url) =>
        app.getApplicationInfoForProtocol(url).then(
          (info) => info.path,
          () => undefined,
        ),
      findExecutable,
    );
    foundEditors.set(editor, found);
  }
  return found;
}

/** The chosen editor's name, and how to open `folder` in it; undefined when it can't be run. */
async function chosenEditor(
  folder: string,
): Promise<{ readonly name: string; readonly launch: Launch } | undefined> {
  const editor = settings?.settings.editor ?? { choice: 'vscode', command: '' };
  if (editor.choice === 'custom') {
    if (editor.command === '') return undefined;
    const custom = await customLaunch(editor.command, folder, findExecutable);
    return custom.kind === 'error'
      ? undefined
      : { name: basename(custom.launch.file), launch: custom.launch };
  }
  const command = editorLaunch(process.platform, await lookUpEditor(editor.choice), folder);
  return command === undefined ? undefined : { name: editorName(editor.choice), launch: command };
}

async function openInEditor(sessionId: string): Promise<boolean> {
  const folder = folders.get(sessionId);
  if (folder === undefined) return false;
  const editor = await chosenEditor(folder);
  return editor === undefined ? false : launch(editor.launch, shellEnv(process.env));
}

/** What Settings shows about this machine (sprint 2.4). */
async function settingsInfo(): Promise<SettingsInfo> {
  const editors = await Promise.all(
    EDITORS.map(async (e) => ({
      id: e.id,
      name: e.name,
      found: editorLaunch(process.platform, await lookUpEditor(e.id), '/') !== undefined,
    })),
  );
  const found = await findExecutable(adapter.command);
  let version: string | undefined;
  if (found !== undefined) {
    try {
      const { stdout } = await runFile(found, ['--version'], {
        timeout: 5000,
        env: shellEnv(process.env),
      });
      version = stdout.trim().split('\n')[0]?.slice(0, 80);
    } catch {
      version = undefined;
    }
  }
  const warning = settings?.warning;
  return {
    editors: [...editors, { id: 'custom', name: 'Custom command', found: true }],
    claude: {
      ...(found === undefined ? {} : { found }),
      ...(version === undefined ? {} : { version }),
    },
    ...(warning === undefined ? {} : { warning }),
  };
}

async function confirmStop(sessionId: string): Promise<boolean> {
  const shown = window;
  if (shown === undefined) return false;
  // T5-119: the reason is set on *End Session*, before the stop, and taken back when the stop fails.
  return stopAsked({
    running: () => sessions.has(sessionId),
    ask: async () => {
      // Its shells end with it (sprint 2.1, P5, maintainer 2026-12-05).
      const open = shells.ofSession(sessionId).length;
      const { response } = await dialog.showMessageBox(shown, {
        type: 'question',
        buttons: ['End Session', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        message:
          open === 0
            ? 'End this session?'
            : `End this session and its ${open === 1 ? 'shell' : `${String(open)} shells`}?`,
        detail: 'Its conversation can be resumed later.',
      });
      return response === 0;
    },
    mark: () => {
      endedBy.set(sessionId, "the user's Stop"); // 5.19
    },
    unmark: () => {
      endedBy.delete(sessionId);
    },
    stop: async () => {
      await Promise.all([sessions.stop(sessionId), shells.endSession(sessionId)]);
    },
  });
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.listRepos, async (event): Promise<RepoList> => {
    if (!fromOurWindow(event) || repos === undefined || loadedRepos === undefined) {
      return { repos: [] };
    }
    // Re-list so a reload of the window sees folders that went missing since.
    const loaded = await loadedRepos;
    return { ...loaded, repos: await repos.list() };
  });
  ipcMain.handle(CHANNELS.pickRepo, async (event): Promise<PickRepoResult> => {
    if (!fromOurWindow(event) || window === undefined) return { kind: 'cancelled' };
    const picked = await dialog.showOpenDialog(window, {
      title: 'Add a repository',
      properties: ['openDirectory'],
    });
    const folder = picked.filePaths[0];
    if (picked.canceled || folder === undefined) return { kind: 'cancelled' };
    if (repos === undefined) return { kind: 'refused', reason: 'The repo list is not loaded.' };
    const result = await addFromFolder(repos, folder, settings?.settings.worktrees.newRepoChoice);
    // Sprint 5.1, P4: a repo that keeps a plan in Canopy's format is offered its plan source.
    if (result.kind !== 'picked' || !(await suggestsPlan(repos, result.repo.path))) return result;
    const offer = `${result.repo.name} keeps a plan in Canopy's format: turn it on in Settings → ${result.repo.name}.`;
    return { ...result, note: result.note === undefined ? offer : `${result.note} ${offer}` };
  });
  ipcMain.handle(CHANNELS.removeRepo, async (event, path: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined) return false;
    // Not while a session runs in the repo's folder or one of its worktrees.
    if (sessions.runningIn(path) || [...running.values()].some((s) => s.repoPath === path)) {
      return false;
    }
    await repos.remove(path);
    remember(saved?.forgetRepo(path));
    return true;
  });
  ipcMain.handle(CHANNELS.setWorktrees, async (event, path: unknown, choice: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || !isWorktreeChoice(choice))
      return false;
    return repos?.setWorktrees(path, choice) ?? false;
  });
  ipcMain.handle(
    CHANNELS.worktreeOptions,
    async (event, path: unknown): Promise<WorktreeOptions | undefined> => {
      if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined)
        return undefined;
      return worktreeOptions(repos, path, settings?.settings.worktrees.base);
    },
  );
  ipcMain.handle(CHANNELS.checkWorktreeName, async (event, path: unknown, name: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || typeof name !== 'string') {
      return 'Bad request.';
    }
    if (repos === undefined) return 'The repo list is not loaded.';
    return checkWorktreeName(repos, path, name);
  });
  ipcMain.handle(
    CHANNELS.createWorktree,
    async (event, request: unknown): Promise<CreateWorktreeResult> => {
      if (!fromOurWindow(event) || !isCreateWorktreeRequest(request) || repos === undefined) {
        return { kind: 'refused', reason: 'Bad request.' };
      }
      const result = await createWorktreeFor(repos, request);
      // Its first session runs the repo's setup script (sprint 5.2, P9).
      if (result.kind === 'created') madeWorktrees.add(result.worktree.path);
      return result;
    },
  );
  ipcMain.handle(
    CHANNELS.repoWorktrees,
    async (event, path: unknown): Promise<readonly RepoWorktree[] | undefined> => {
      if (!fromOurWindow(event) || typeof path !== 'string' || repos === undefined)
        return undefined;
      return repoWorktrees(repos, path).catch(() => undefined);
    },
  );
  ipcMain.handle(
    CHANNELS.markWorktree,
    async (event, repoPath: unknown, path: unknown, mark: unknown) => {
      if (
        !fromOurWindow(event) ||
        typeof repoPath !== 'string' ||
        typeof path !== 'string' ||
        (mark !== 'added' && mark !== 'dismissed') ||
        repos === undefined
      ) {
        return false;
      }
      // Sprint 5.22 (P5): a found worktree gets a row and no session; the user starts one from it.
      return markWorktree(repos, repoPath, path, mark);
    },
  );
  ipcMain.handle(
    CHANNELS.setCollapsed,
    async (event, path: unknown, collapsed: unknown, group: unknown) => {
      if (
        !fromOurWindow(event) ||
        typeof path !== 'string' ||
        typeof collapsed !== 'boolean' ||
        (group !== undefined && typeof group !== 'string') ||
        repos === undefined
      ) {
        return false;
      }
      return setCollapsed(repos, path, collapsed, group);
    },
  );
  ipcMain.handle(CHANNELS.setFoundWorktrees, async (event, path: unknown, found: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || !isFoundWorktrees(found)) return false;
    return repos?.setFound(path, found) ?? false;
  });
  ipcMain.handle(CHANNELS.startSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isStartRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    const result = await startSession(request);
    if (startDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, startDelayMs));
    return result;
  });
  ipcMain.handle(CHANNELS.reopenSession, async (event, request: unknown) => {
    if (!fromOurWindow(event) || !isReopenRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return reopenSession(request);
  });
  ipcMain.handle(CHANNELS.stopSession, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return false;
    return confirmStop(sessionId); // T5-119: it sets the reason itself, before the stop
  });
  ipcMain.handle(CHANNELS.listSessions, async (event): Promise<SavedSessionList> => {
    if (!fromOurWindow(event) || saved === undefined) return { sessions: [] };
    return savedForWindow(saved, (id) => running.has(id));
  });
  ipcMain.handle(CHANNELS.forgetSession, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string' || running.has(sessionId)) {
      return false;
    }
    await forgetEnded(sessionId);
    return true;
  });
  ipcMain.handle(CHANNELS.dismissReopen, async (event) => {
    if (!fromOurWindow(event)) return;
    await saved?.dismiss(running.keys());
  });
  ipcMain.on(CHANNELS.write, (event, sessionId: unknown, data: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof data !== 'string') return;
    sessions.write(sessionId, data);
  });
  ipcMain.on(CHANNELS.resize, (event, sessionId: unknown, cols: unknown, rows: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return;
    if (typeof cols !== 'number' || typeof rows !== 'number') return;
    sessions.resize(sessionId, cols, rows);
  });
  ipcMain.handle(CHANNELS.openShell, async (event, request: unknown): Promise<OpenShellResult> => {
    if (!fromOurWindow(event) || !isOpenShellRequest(request)) {
      return { kind: 'failed', reason: 'Bad request.' };
    }
    return openShell(request);
  });
  // T5-63
  ipcMain.handle(
    CHANNELS.answerSetup,
    async (event, request: unknown): Promise<OpenShellResult> => {
      if (!fromOurWindow(event) || !isSetupAnswerRequest(request)) {
        return { kind: 'failed', reason: 'Bad request.' };
      }
      return answerSetup(request);
    },
  );
  ipcMain.on(CHANNELS.writeShell, (event, shellId: unknown, data: unknown) => {
    if (!fromOurWindow(event) || typeof shellId !== 'string' || typeof data !== 'string') return;
    shells.write(shellId, data);
  });
  ipcMain.on(CHANNELS.resizeShell, (event, shellId: unknown, cols: unknown, rows: unknown) => {
    if (!fromOurWindow(event) || typeof shellId !== 'string') return;
    if (typeof cols !== 'number' || typeof rows !== 'number') return;
    shells.resize(shellId, cols, rows);
  });
  ipcMain.handle(CHANNELS.closeShell, async (event, shellId: unknown, label: unknown) => {
    if (!fromOurWindow(event) || typeof shellId !== 'string' || typeof label !== 'string') {
      return false;
    }
    return closeShell(shellId, label.slice(0, 80));
  });
  ipcMain.handle(CHANNELS.editorName, async (event) => {
    if (!fromOurWindow(event)) return undefined;
    return (await chosenEditor('/'))?.name;
  });
  ipcMain.handle(CHANNELS.openInEditor, async (event, sessionId: unknown) => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') return false;
    return openInEditor(sessionId);
  });
  ipcMain.handle(
    CHANNELS.getSettings,
    (event): { readonly settings: Settings; readonly warning?: string } => {
      if (!fromOurWindow(event) || settings === undefined) return { settings: DEFAULT_SETTINGS };
      const warning = settings.warning;
      return { settings: settings.settings, ...(warning === undefined ? {} : { warning }) };
    },
  );
  ipcMain.handle(
    CHANNELS.setSetting,
    async (event, key: unknown, value: unknown): Promise<SetSettingResult> => {
      if (!fromOurWindow(event) || settings === undefined) {
        return { kind: 'refused', reason: 'Bad request.' };
      }
      const result = await settings.set(key, value);
      if (result.kind === 'saved') send(CHANNELS.settings, result.settings);
      return result;
    },
  );
  ipcMain.handle(CHANNELS.usageSummary, (event, range: unknown): UsageSummary => {
    if (!fromOurWindow(event) || !isUsageRange(range) || usageStore === undefined) {
      return { days: [], repos: [], sessions: [] };
    }
    return usageStore.summary(range);
  });
  ipcMain.handle(CHANNELS.settingsInfo, async (event): Promise<SettingsInfo> => {
    if (!fromOurWindow(event)) return { editors: [], claude: {} };
    return settingsInfo();
  });
  ipcMain.handle(CHANNELS.listChanges, async (event, sessionId: unknown): Promise<ChangeList> => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') {
      return { kind: 'none', reason: 'unknown' };
    }
    return changes.list(sessionId);
  });
  ipcMain.handle(CHANNELS.fileDiff, async (event, request: unknown): Promise<FileDiff> => {
    if (!fromOurWindow(event) || !isFileDiffRequest(request)) {
      return { kind: 'none', reason: 'stale' };
    }
    return changes.diff(request);
  });
  ipcMain.handle(CHANNELS.pushStatus, async (event, sessionId: unknown): Promise<PushStatus> => {
    if (!fromOurWindow(event) || typeof sessionId !== 'string') {
      return { kind: 'none', reason: 'unknown' };
    }
    return history.pushStatus(sessionId);
  });
  ipcMain.handle(
    CHANNELS.readHistory,
    async (event, sessionId: unknown, limit: unknown): Promise<History> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof limit !== 'number') {
        return { kind: 'none', reason: 'unknown' };
      }
      return history.read(sessionId, limit);
    },
  );
  ipcMain.handle(
    CHANNELS.commitFiles,
    async (event, sessionId: unknown, hash: unknown): Promise<CommitFiles> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof hash !== 'string') {
        return { kind: 'none', reason: 'stale' };
      }
      return history.files(sessionId, hash);
    },
  );
  ipcMain.handle(CHANNELS.commitDiff, async (event, request: unknown): Promise<FileDiff> => {
    if (!fromOurWindow(event) || !isCommitDiffRequest(request)) {
      return { kind: 'none', reason: 'stale' };
    }
    return history.diff(request);
  });
  ipcMain.handle(
    CHANNELS.listFolder,
    async (event, sessionId: unknown, path: unknown): Promise<FolderListing> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof path !== 'string') {
        return { kind: 'none', reason: 'refused' };
      }
      return files.list(sessionId, path);
    },
  );
  ipcMain.handle(
    CHANNELS.readFile,
    async (event, sessionId: unknown, path: unknown): Promise<FileText> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof path !== 'string') {
        return { kind: 'none', reason: 'refused' };
      }
      return files.read(sessionId, path);
    },
  );
  ipcMain.handle(CHANNELS.saveFile, async (event, request: unknown): Promise<SaveFileResult> => {
    if (!fromOurWindow(event) || !isSaveFileRequest(request)) {
      return { kind: 'refused', reason: 'Bad request.' };
    }
    return files.save(request);
  });
  ipcMain.handle(CHANNELS.changeFile, async (event, change: unknown): Promise<FileChangeResult> => {
    if (!fromOurWindow(event) || !isFileChange(change)) {
      return { kind: 'refused', reason: 'Bad request.' };
    }
    return files.change(change);
  });
  ipcMain.handle(CHANNELS.askUnsaved, async (event, name: unknown): Promise<UnsavedChoice> => {
    if (!fromOurWindow(event) || typeof name !== 'string') return 'cancel';
    return askUnsaved(name.slice(0, 200));
  });
  ipcMain.on(CHANNELS.setUnsaved, (event, names: unknown) => {
    if (!fromOurWindow(event) || !Array.isArray(names)) return;
    unsaved = names.filter((n): n is string => typeof n === 'string').slice(0, 100);
  });
  ipcMain.handle(CHANNELS.loadUntitled, (event) => {
    if (!fromOurWindow(event)) return [];
    return untitled?.list() ?? [];
  });
  ipcMain.handle(
    CHANNELS.keepUntitled,
    (event, sessionId: unknown, tabs: unknown): KeepUntitledResult => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || untitled === undefined) {
        return { kind: 'refused', reason: 'Untitled tabs aren’t kept.' };
      }
      return untitled.keep(sessionId, tabs, running.has(sessionId) || isSaved(sessionId));
    },
  );
  ipcMain.handle(CHANNELS.popupMenu, async (event, items: unknown) => {
    if (!fromOurWindow(event) || !isMenuItems(items)) return undefined;
    return popupMenu(items);
  });

  // Links and drops in the terminals (sprint 2.9, ADR 0019).
  ipcMain.handle(
    CHANNELS.resolveTerminalPath,
    async (event, sessionId: unknown, text: unknown): Promise<TerminalPath> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof text !== 'string') {
        return { kind: 'none' };
      }
      const resolved = await resolveTerminalPath(folders.get(sessionId), text, homedir());
      if (resolved.kind === 'inside') return { ...resolved, kind: 'files' };
      if (resolved.kind === 'none') return resolved;
      return { kind: 'editor', editor: (await chosenEditor(resolved.file))?.name };
    },
  );
  ipcMain.handle(
    CHANNELS.openPathInEditor,
    async (event, sessionId: unknown, text: unknown): Promise<OpenPathResult> => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string' || typeof text !== 'string') {
        return { kind: 'failed', reason: 'Bad request.' };
      }
      // Resolved again here: what the window found on hover may have changed since.
      const resolved = await resolveTerminalPath(folders.get(sessionId), text, homedir());
      if (resolved.kind !== 'outside') {
        return { kind: 'failed', reason: 'That file isn’t there any more.' };
      }
      const editor = await chosenEditor(resolved.file);
      if (editor === undefined) {
        return { kind: 'failed', reason: 'No editor was found. Choose one in Settings.' };
      }
      return (await launch(editor.launch, shellEnv(process.env)))
        ? { kind: 'opened' }
        : { kind: 'failed', reason: `${editor.name} didn’t open.` };
    },
  );
  ipcMain.handle(CHANNELS.openLink, async (event, url: unknown): Promise<boolean> => {
    if (!fromOurWindow(event)) return false;
    const allowed = browserUrl(url);
    if (allowed === undefined) return false;
    try {
      await shell.openExternal(allowed);
      return true;
    } catch {
      return false;
    }
  });

  // Sprint 5.26: the repo's settings read and trust its setup script (P2–P4); a trust answers waiting tabs (P1).
  registerSetupTrust({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    repos: () => repos,
    answerTrusted,
  });

  // First-run checks (sprint 4.3, P3): fixed commands, never through a shell, with Claude Code's variables removed.
  registerFirstRun({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    run: () =>
      firstRunChecks(adapter, {
        platform: process.platform,
        env: shellEnv(process.env),
        agentExecutable: async () =>
          agentLaunchSettings().executable ?? (await findExecutable(adapter.command)),
        find: findExecutable,
        run: runCli,
        isExecutableFile,
      }),
    writeClipboard: (text) => clipboard.writeText(text),
  });

  // Session cards (sprint 2.11, P7): the window names a session; main opens the address it holds for it.
  ipcMain.handle(CHANNELS.openPullRequest, (event, sessionId: unknown): Promise<boolean> => {
    if (!fromOurWindow(event)) return Promise.resolve(false);
    return pullRequests.open(sessionId, (url) => shell.openExternal(url));
  });

  // Session links (sprint 2.12, P3): the window names a session and a kind; main opens the address it holds.
  ipcMain.handle(
    CHANNELS.openSessionLink,
    (event, sessionId: unknown, kind: unknown): Promise<boolean> => {
      if (!fromOurWindow(event)) return Promise.resolve(false);
      return sessionLinks.open(sessionId, kind, (url) => shell.openExternal(url));
    },
  );
}

/** What `main()` is doing, for the error box if it fails (T1-13). */
let startupStep = 'starting Electron';

async function main(): Promise<void> {
  await app.whenReady();
  startupStep = "reading the login shell's PATH";
  const path = await loginPath;
  if (path !== undefined) process.env['PATH'] = path;
  // No web permissions (camera, notifications from the page, …): the window only shows Canopy's own UI.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  startupStep = 'opening the hook socket';
  const runDir = join(app.getPath('userData'), 'run');
  hooks = await listenForHooks(
    join(runDir, `hooks-${String(process.pid)}.sock`),
    (payload, connection) => {
      // 7.2 (P3): an answering hook's payload waits for Fly's answer; every other is a report.
      if (!sessions.answering(payload, connection)) sessions.hook(payload);
    },
  );
  // 5.4: the session API's socket, beside the hooks'.
  startupStep = 'opening the session API socket';
  await sessionApi.listen(join(runDir, `api-${String(process.pid)}.sock`), {
    repos: async () => (await repos?.list()) ?? [],
    plan: async (repoPath, key) => plans?.repoPlan(repoPath, key), // a key: sprint 5.13
    closed: closedSessions, // 5.6
    message: sendMessage, // 5.6
    batch: () => batch?.service, // 5.7
    // 7.4, P5: a full-auto lead's proposal, kept by Fly's shadow.
    propose: (caller, args) =>
      fly?.shadow?.propose(caller, args) ?? {
        kind: 'error',
        message: 'Canopy takes no proposals here.',
      },
    actions: () =>
      asks === undefined
        ? undefined
        : {
            asks,
            start: startWorld,
            remove: removeWorld,
            endSession,
            show: showWorld,
            offer: (sessionId, text, link) => messages?.center.show(sessionId, text, link) ?? false,
            rename: renameSession,
            // 5.24, P7: an end the repo's lead asked for tells the branches waiting on it nothing.
            leadEnds: (caller, sessionId) => batch?.service.leadEnds(caller, sessionId),
            leadEndFailed: (sessionId) => batch?.service.leadEndFailed(sessionId),
            runningLead, // 7.3, P4
            // 7.6, P3 and P4: the batch's mode.
            semiAuto: (caller, repoPath, scope) =>
              batch?.service.semiAutoCovers(caller, repoPath, scope), // T5-154: its mode
            startMode: (caller, repoPath) => startMode(caller, repoPath),
            setMode: async (repoPath, caller, mode) =>
              (await batch?.service.setMode(repoPath, caller, mode)) ?? false,
            // T5-133: a confirmed start's whole list and tick, for the reads while its sessions start.
            startConfirmed: (repoPath, caller, names, mode) =>
              batch?.service.startConfirmed(repoPath, caller, names, mode),
            startEnded: (repoPath, caller) => batch?.service.startEnded(repoPath, caller),
            // T5-102: a /canopy:batch start while the repo's lead is closed with branches to merge is refused too.
            closedLead,
          }, // 5.11
  });
  const api = sessionApi.agentContext();
  // Canopy's workflow plugin, for the sessions of repos that turn it on (sprint 5.3).
  const workflowPlugin = findWorkflowPlugin({
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    mainDir: fileURLToPath(new URL('.', import.meta.url)),
  });
  // T5-134: its skills, which the session API checks a `/canopy:` first command against and lists in its instructions.
  loadWorkflowSkills(workflowPlugin);
  startupStep = "preparing Claude Code's hooks";
  await adapter.prepare({
    runDir,
    socketPath: hooks.socketPath,
    ...(workflowPlugin === undefined ? {} : { workflowPlugin }),
    ...(api === undefined ? {} : { api }), // 5.4
  });
  startupStep = 'loading saved data';
  repos = new RepoStore(
    join(app.getPath('userData'), 'repos.json'),
    async (path) => {
      const resolved = await resolveRepo(path);
      return resolved?.worktree === undefined ? undefined : resolved.repo;
    },
    // T5-28: a repo with an `origin` offers a lead on every running card, batch or not.
    async (path) => (await gitMaybe(path, ['remote', 'get-url', 'origin'])) !== undefined,
  );
  loadedRepos = repos.load().catch((error: unknown) => ({
    repos: [],
    warning: `Couldn't load the saved repos: ${error instanceof Error ? error.message : String(error)}`,
  }));
  // Settings first: the window reads them as it opens (sprint 2.4). Saved paths and flags are checked again here.
  const store = new SettingsStore(join(app.getPath('userData'), 'settings.json'), machineCheck);
  await store.load().catch((error: unknown) => {
    console.error('Canopy: could not load settings.json:', error);
  });
  await store.recheck([
    'editor.choice',
    'editor.command',
    'agents.claude.path',
    'agents.claude.args',
  ]);
  settings = store;
  // Loaded before the window opens, so no session can start (and save) before what's on disk is read.
  const sessionStore = new SessionStore(join(app.getPath('userData'), 'sessions.json'));
  await sessionStore.load().then(
    () => {
      saved = sessionStore;
    },
    (error: unknown) => {
      // Without the file's contents, saving would write over them: run without remembering sessions.
      console.error('Canopy: could not load sessions.json:', error);
    },
  );

  // 7.3: Canopy's own session, its kept conversation read before the window can start it.
  await registerCanopySession();

  // T2-33: the untitled tabs' text, after the sessions, whose saved rows it is kept for.
  const untitledFile = new UntitledKeeper(join(app.getPath('userData'), 'untitled.json'));
  await untitledFile.load(isSaved).then(
    () => {
      untitled = untitledFile;
      if (untitledFile.warning !== undefined) console.error(`Canopy: ${untitledFile.warning}`);
    },
    (error: unknown) => {
      console.error('Canopy: could not load untitled.json:', error);
    },
  );

  // 5.6: the message log, loaded before any session starts, and the window's calls on it.
  messages = await registerMessages(messageDeps());

  // T2-30: the light the window shows for a session at rest, for the session API; the directory checks it fits.
  ipcMain.handle(
    LIGHT_CHANNELS.report,
    (event, sessionId: unknown, state: unknown, light: unknown): boolean => {
      if (!fromOurWindow(event) || typeof sessionId !== 'string') return false;
      if (typeof state !== 'string' || typeof light !== 'string') return false;
      const fits = sessionApi.directory.windowLight(sessionId, state, light);
      if (fits) fly?.queue.windowLight(sessionId, light as RestingLight); // 7.1, P4: *seen* answers the card
      return fits;
    },
  );

  // Loaded before any session starts, for the same reason (ADR 0017).
  const usageFile = new UsageStore(join(app.getPath('userData'), 'usage.json'));
  await usageFile.load().then(
    () => {
      usageStore = usageFile;
      usageFile.start();
    },
    (error: unknown) => {
      console.error('Canopy: could not load usage.json:', error);
    },
  );
  // sprint 7.1: Fly, before any session starts; Canopy's own items are checked against the asks and the log.
  fly = registerFly({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    send,
    // 7.2: a session's state for the race rule, and a card's prompt sent into it.
    state: (sessionId) => sessions.stateOf(sessionId),
    sendInput: (sessionId, text, submitted) => sessions.sendInput(sessionId, text, submitted),
    session: (sessionId) => {
      const entry = sessionApi.directory.list().find((s) => s.id === sessionId);
      return entry === undefined
        ? undefined
        : {
            name: shownName(entry),
            repoPath: entry.repoPath,
            // T7-7: a feed line names its worktree, as the sidebar titles it.
            folder: entry.folder,
            ...(entry.branch === undefined ? {} : { branch: entry.branch }),
            ...(entry.canopy === true ? { canopy: true } : {}),
          };
    },
    // T7-27: a turn's sender as the sidebar names it, from the message log.
    sender: (receiverId, handle) => messages?.center.senderOf(receiverId, handle),
    canopyItem: flyCanopyItem,
    // T7-20: a card action's row, in *Activity* only: the feed has its answers' own lines.
    logAction: (sessionId, text) => {
      activity?.log.window('fly', text, { sessionId });
    },
    // 7.4 (P5, P6): a full-auto worker's dialogs to its lead, as notices; the count in `shadow.json`.
    shadow: {
      worker: (sessionId) => batch?.service.fullAutoWorker(sessionId),
      fullAutoLead: (caller) => batch?.service.isFullAutoLead(caller) === true,
      notify: async (sessionId, text) => {
        await messages?.center.notify(sessionId, text);
      },
      log: (repoPath, text) => messages?.center.tellUser(repoPath, text),
      file: join(app.getPath('userData'), 'shadow.json'),
    },
  });
  await fly.shadow?.load().catch((error: unknown) => {
    console.error('Canopy: could not load shadow.json:', error);
  });
  // sprint 5.19: *Activity*, loaded before any session starts; the session API's calls logged into it.
  await registerActivity({
    dir: join(app.getPath('userData'), 'activity'),
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    send,
    session: (sessionId) => {
      const entry = sessionApi.directory.list().find((s) => s.id === sessionId);
      return entry === undefined
        ? undefined
        : {
            name: shownName(entry),
            repoPath: entry.repoPath,
            folder: entry.folder,
            ...(entry.canopy === true ? { canopy: true } : {}),
          };
    },
  }).then(
    (loaded) => {
      activity = loaded;
      sessionApi.onCall = (entry) => {
        loaded.log.call(entry);
      };
    },
    (error: unknown) => {
      console.error('Canopy: could not load Activity:', error);
    },
  );
  // Time asleep isn't session time.
  powerMonitor.on('suspend', () => {
    usageStore?.ledger.pause(Date.now());
  });
  powerMonitor.on('resume', () => {
    usageStore?.ledger.resume(Date.now());
    refreshSpendMarks(); // T7-4: a day may have turned while asleep
  });

  startupStep = 'opening the window';
  registerIpc();
  plans = registerPlans({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    repos: () => repos,
    send,
  });
  plans.start();
  // 5.7: each repo's batch, checked every 10 s.
  batch = await registerBatch({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    send,
    file: join(app.getPath('userData'), 'batch.json'),
    members: batchMembers,
    plan: (repoPath, key) => plans?.keptPlan(repoPath, key), // a key: sprint 5.13
    git: gitMaybe,
    // P4: a notice goes as a message from Canopy, through 5.6's log and delivery.
    notify: async (sessionId, text) => {
      await messages?.center.notify(sessionId, text);
    },
    note: (repoPath, text) => messages?.center.tellUser(repoPath, text), // 5.12, P3: the coordinator's mark
    leadChanged: (repoPath, sessionId, text) => {
      windowAction('lead', text, sessionId, repoPath); // 5.19, P4; its words by how (T5-103, T5-105)
    },
    run: gitExit, // 5.18, P2: the train is built from git objects
    // 7.4, P7: a full-auto lead's merge, only for a repo whose *Issues* is on (ADR 0020, amended), through the
    // user's own CLI.
    // T5-163: whether that merge may run, for the full-auto lead's *passed* notice.
    issuesOn: async (repoPath) => (await repos?.get(repoPath))?.issues === true,
    mergeCar: async (repoPath, car) => {
      if ((await repos?.get(repoPath))?.issues !== true) {
        return { ok: false, reason: MERGE_ISSUES_OFF }; // T5-165: named as Canopy's own setting
      }
      const remote = await originRemote(repoPath);
      if (remote === undefined) return { ok: false, reason: "`origin` isn't on GitHub or GitLab" };
      return mergeCar(remote, car, {
        find: findExecutable,
        run: runCli,
        env: process.env,
        platform: process.platform,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
    },
  });
  batch.service.start(e2eReadMs);
  // 5.11: the asks sessions make, each waiting for the user's *Confirm*; the outcome goes as a notice from Canopy.
  asks = registerAsks({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    // 7.1, P5: a new ask brings its caller's cards back from *Later*.
    send: (channel, ...args) => {
      send(channel, ...args);
      if (channel === ASK_CHANNELS.changed) flyAsks(args[0] as readonly Ask[]);
    },
    notify: async (sessionId, text) => {
      flyAnswerNotices.add(text); // 7.1
      await messages?.center.notify(sessionId, text);
    },
    log: (repoPath, text) => {
      flyAnswerNotices.add(text); // 7.1
      messages?.center.tellUser(repoPath, text); // 7.6, P4
    },
    answered: (answer) => {
      windowAction(answer.action, answer.text, answer.sessionId, answer.repoPath); // 5.19, P4
    },
  });
  registerModes(); // sprint 7.6
  registerProjects(); // sprint 7.5
  registerAskWithOptions(); // T5-116
  registerSpendMarks(); // T7-4
  registerFlyRunning(); // T7-21
  // The workflow plugin (sprint 5.3): a repo's choice, for its sessions started or reopened from then on.
  ipcMain.handle(CHANNELS.setWorkflowPlugin, async (event, path: unknown, on: unknown) => {
    if (!fromOurWindow(event) || typeof path !== 'string' || typeof on !== 'boolean') return false;
    return repos?.setWorkflow(path, on) ?? false;
  });
  // Issues (sprint 5.8): read through the user's own `gh` or `glab`, only for a repo with *Issues* on.
  issues = registerIssues({
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    on: (channel, listener) => {
      ipcMain.on(channel, listener);
    },
    fromOurWindow,
    repos: () => repos,
    send,
    // The issues the repo's plan names (P6), from the plan read again now.
    named: async (path) => [...namedIssues(await plans?.repoPlan(path)).keys()],
    openExternal: (url) => shell.openExternal(url),
    deps: { find: findExecutable, run: runCli, env: process.env, platform: process.platform },
  });
  planStart = {
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    repos: () => repos,
    settings: () => settings?.settings ?? DEFAULT_SETTINGS,
    plans,
    madeWorktree: (folder) => {
      madeWorktrees.add(folder);
    },
    // Sprint 5.3's plugin, when the repo has it on: the prefixed command is the one that always reaches its skill.
    promptOptions: (repoPath) =>
      repos?.workflow(repoPath) === true ? { commandPrefix: 'canopy:' } : {},
  };
  registerPlanStart(planStart);
  registerPlanInit(); // sprint 5.9
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menuTemplate(process.platform, (command) => {
        send(CHANNELS.menu, command);
      }),
    ),
  );
  window = createWindow();
  registerLeaveKey(window); // T7-28
  registerFlyKey(window); // T7-59
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    requestQuit();
  });
  window.on('closed', () => {
    window = undefined;
  });
  // Plans on branches no folder has checked out are read on focus and every 10 s while focused (sprint 5.1, P5).
  window.on('focus', () => plans?.focus(true, e2eReadMs));
  window.on('blur', () => plans?.focus(false));
  // Issues are read again on a regained focus while *Plans* shows (sprint 5.8, P4).
  window.on('focus', () => issues?.focus(true));
  window.on('blur', () => issues?.focus(false));
}

// Canopy owns its sessions' processes, and none may outlive it: with the window gone, quit.
app.on('window-all-closed', () => {
  app.quit();
});

/** Asks before quitting while a session is mid-turn or waiting on the user, or a shell runs a command. */
async function confirmQuit(): Promise<boolean> {
  const question = withUnsaved(
    quitQuestion(sessions.busyCount(), (await shells.busy()).length),
    [...unsaved, ...(untitled?.lostAtQuit(isSaved) ?? [])], // T2-33
  );
  if (question === undefined) return true;
  const options = {
    type: 'question' as const,
    buttons: ['Quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    ...question,
  };
  const { response } =
    window === undefined
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window, options);
  return response === 0;
}

let quitting = false;
let asking = false;

/** Quitting and closing the window are the same thing in Canopy: both ask first, then end every session. */
function requestQuit(): void {
  if (asking) return;
  asking = true;
  void confirmQuit()
    .then(async (quit) => {
      asking = false;
      if (!quit) return;
      quitting = true;
      // Sessions still running are remembered as open, to offer reopening next time (sprint 1.5).
      await saved?.closing(running.keys(), Date.now()).catch(() => undefined);
      canopySession?.store.closing(); // 7.3
      markQuit(endedBy, running.keys()); // T5-127: logged as Canopy's quit, not each process's own end
      await Promise.all([sessions.stopAll(), shells.endAll()]);
      await saved?.flush();
      await untitled?.flush().catch(() => undefined); // T2-33
      await usageStore?.close().catch(() => undefined);
      await activity?.store.close().catch(() => undefined); // 5.19
      await messages?.flush().catch(() => undefined); // 5.6
      batch?.service.stop(); // 5.7
      await batch?.flush().catch(() => undefined);
      plans?.stop();
      issues?.stop();
      await hooks?.close();
      await sessionApi.close(); // 5.4
      app.quit();
    })
    .catch(() => {
      asking = false;
    });
}

app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  requestQuit();
});

// A failed startup says why and quits, rather than running on with no window (T1-13). A hidden run has no one to
// answer a box, and a test's would open on the screen of whoever runs it: there stderr says it alone.
main().catch(async (error: unknown) => {
  const failure = startupFailure(startupStep, error);
  console.error(`${failure.title}. ${failure.detail}`);
  if (!hideWindow) dialog.showErrorBox(failure.title, failure.detail);
  await hooks?.close().catch(() => undefined);
  await sessionApi.close().catch(() => undefined); // 5.4
  app.exit(1);
});

// An uncaught error in a hidden run goes to stderr, as a failed startup's does (T1-16). Electron shows its own
// *JavaScript error in the main process* box only when nothing else listens for one, and that box opened on the
// screen of whoever ran a look script. A run with its window shown keeps Electron's box; both carry on running.
if (hideWindow) {
  process.on('uncaughtException', (error) => {
    console.error('Uncaught error in the main process:', error);
  });
}

// Sprint 5.9: start a plan for a repo with none.

/** Types `/canopy:plan-init` into the session *Start a plan* opened, once it's ready, never sent (P4). */
async function typePlanInit(sessionId: string, request: StartSessionRequest): Promise<void> {
  const folder = request.folder ?? request.repoPath;
  const prompt = await planInitPromptFor(repos, request.repoPath, folder).catch(() => undefined);
  if (prompt !== undefined) sessions.typeWhenReady(sessionId, prompt);
}

/**
 * What a repo with no plan has at its plan path (P4, P5): the window names a repo, never a path. A source that's on
 * and has its file now is read again, so a roadmap the skill wrote shows without waiting for the next focused read.
 */
function registerPlanInit(): void {
  ipcMain.handle(CHANNELS.noPlanState, async (event, repoPath: unknown) => {
    if (!fromOurWindow(event) || typeof repoPath !== 'string') return undefined;
    const state = await noPlanState(repos, repoPath);
    const repo = await repos?.get(repoPath);
    if (state !== undefined && state !== 'none' && repo?.plan.kind === 'canopy')
      void plans?.refresh(repo.path);
    return state;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.6: messages between sessions (ADR 0022). The session API's `message` tool hands each one to the rules in
// `messages/`, which deliver it to the receiver's inbox through the adapter, hold it for the user, or queue it.

/** The log and its rules; loaded with the saved data, before the window opens. */
let messages: Messages | undefined;

/** The sessions saved and not running, for the `sessions` tool and as receivers. */
function closedSessions(): ApiClosedSession[] {
  return (saved?.list() ?? [])
    .filter((s) => !running.has(s.id))
    .map((s) => ({
      id: s.id,
      label: s.label,
      repoPath: s.repoPath,
      folder: s.folder,
      ...(s.name === undefined ? {} : { name: s.name }),
      ...(s.number === undefined ? {} : { number: s.number }), // T5-23
      ...(s.branch === undefined ? {} : { branch: s.branch }),
    }));
}

async function sendMessage(caller: string, to: unknown, text: unknown): Promise<MessageAnswer> {
  if (messages === undefined) return { kind: 'error', message: "Canopy's messages aren't loaded." };
  return messages.center.send(caller, to, text);
}

/**
 * Sprint 7.1 (P5): the session a Canopy item waits on, by the key 5.25's list gives it, or undefined when it no longer
 * waits: an ask, a message held for the user's *Deliver*, a reopened session's queued messages.
 */
function flyCanopyItem(key: string): string | undefined {
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'ask') return asks?.list().find((a) => a.id === id)?.caller.sessionId;
  const log = messages?.center.log() ?? [];
  if (kind === 'held') return log.find((e) => e.id === id && e.status === 'held')?.to.sessionId;
  if (kind === 'queued')
    return log.some((e) => e.status === 'queued' && e.to.sessionId === id) ? id : undefined;
  return undefined;
}

/**
 * Sprint 7.1 (P6): the app's notices of an ask's answer, to its caller and in the repo's log. The feed has the answer
 * as its window line (*Activity*'s), so each notice is left out of it once.
 */
const flyAnswerNotices = new Set<string>();

/** Sprint 7.1 (P5, P6): a message added or changed, for Fly: its line once, and its receiver's cards back. */
const flyMessagesSeen = new Set<string>();
function flyMessage(entry: MessageEntry): void {
  if (flyMessagesSeen.has(entry.id)) return;
  flyMessagesSeen.add(entry.id);
  if (flyMessagesSeen.size > 10_000) flyMessagesSeen.clear();
  const answer = entry.from.sessionId === CANOPY_SENDER && flyAnswerNotices.delete(entry.text);
  if (!answer) fly?.feed.message(entry);
  fly?.queue.activity(entry.to.sessionId);
}

/** The asks Fly has heard of (sprint 7.1, P5), so only a new one brings its caller's cards back. */
let flyAsksSeen: ReadonlySet<string> = new Set();
function flyAsks(list: readonly Ask[]): void {
  for (const ask of list) if (!flyAsksSeen.has(ask.id)) fly?.queue.activity(ask.caller.sessionId);
  flyAsksSeen = new Set(list.map((a) => a.id));
}

function messageDeps(): MessageDeps {
  return {
    handle: (channel, listener) => {
      ipcMain.handle(channel, listener);
    },
    fromOurWindow,
    // 7.1: Fly hears each entry the window does.
    send: (channel, ...args) => {
      send(channel, ...args);
      if (channel === MESSAGE_CHANNELS.changed) flyMessage(args[0] as MessageEntry);
    },
    file: join(app.getPath('userData'), 'messages.json'),
    running: () => runningSessions(sessionApi.directory.list()), // T4-59: a card shown exited is not running
    saved: () =>
      (saved?.list() ?? []).map((s) => ({
        id: s.id,
        repoPath: s.repoPath,
        label: s.label,
        ...(s.name === undefined ? {} : { name: s.name }),
        ...(s.number === undefined ? {} : { number: s.number }), // T5-23
        ...(s.branch === undefined ? {} : { branch: s.branch }),
      })),
    repoName: async (repoPath) => (await repos?.get(repoPath))?.name ?? basename(repoPath),
    inboxOf: (sessionId) => sessionApi.directory.inboxOf(sessionId),
    deliver: (_sessionId, inbox, message) =>
      adapter.deliver === undefined
        ? Promise.reject(new Error(`${adapter.name} takes no messages`))
        : adapter.deliver(inbox, message),
    // T5-131: a lead and the sessions on its batch's branches, from the batch service's reads, for the loop guard.
    leadsBatch: (repoPath) => {
      const lead = batch?.service.coordinatorOf(repoPath);
      if (lead === undefined) return undefined;
      const workers = (batch?.service.batchOf(repoPath)?.branches ?? [])
        .filter((b) => b.batched === true)
        .flatMap((b) => b.sessionIds)
        .filter((id) => id !== lead);
      return { lead, workers };
    },
    // T5-131 ends.
    // T7-44: the user's *Deliver* or *Decline* on a held message, a Window row as an ask's answer is.
    answered: (answer) => {
      windowAction(answer.action, answer.text, answer.sessionId, answer.repoPath);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.7: a batch's merge order (ADR 0023). Each repo's open sprint and task branches with a running or saved
// session, checked every 10 s against `origin/<default>` as the last fetch left it.

/** The batch, loaded with the saved data. */
let batch: Batch | undefined;

/** Every session on a branch, running or saved: a branch whose session is closed stays in the batch. */
function batchMembers(): BatchMember[] {
  const members = new Map<string, BatchMember>();
  for (const s of saved?.list() ?? []) {
    members.set(s.id, {
      sessionId: s.id,
      repoPath: s.repoPath,
      ...(s.branch === undefined ? {} : { branch: s.branch }),
      folder: s.folder, // 5.12
      name: shownName(s), // 5.12
    });
  }
  for (const s of sessionApi.directory.list()) {
    members.set(s.id, {
      sessionId: s.id,
      repoPath: s.repoPath,
      ...(s.branch === undefined ? {} : { branch: s.branch }),
      running: true,
      folder: s.folder, // 5.12
      name: shownName(s), // 5.12
      ...(s.canopy === true ? { canopy: true as const } : {}), // 7.3, P4
    });
  }
  return [...members.values()];
}

// ---------------------------------------------------------------------------------------------------------------------
// sprint 5.11: what sessions ask Canopy to do, each confirmed in the window (P1; ADR 0021, amended).

/** The asks waiting for the user's *Confirm*. */
let asks: AskList | undefined;

/** The starts main asked the window for, each under its ticket (P2). */
const mainStarts = new MainStarts();

/**
 * Starts a session from main (P2): a confirmed `start_session`, and sprint 5.14's session in each added worktree. The
 * window starts it as any other, since the terminal's size is its own, and hands the ticket back; `startSession` then
 * checks the repo and folder against it, names the session and types the prompt, which an ask's sends (5.17, P4).
 * Answers how the start went, for an ask's notice (5.17, P3).
 */
function startFromMain(start: MainStart): Promise<MainStartOutcome> {
  const ticket = mainStarts.add(start);
  const outcome = mainStarts.outcome(ticket);
  const request: MainStartRequest = {
    repoPath: start.repoPath,
    folder: start.folder,
    ticket,
    ...(start.select === false ? { select: false as const } : {}),
  };
  send(MAIN_START_CHANNELS.requested, request);
  return outcome;
}

/** What `start_session` starts with (P2): git and the sidebar's worktrees, and the window's start. */
const startWorld: StartWorld = {
  defaultBase,
  checkName: (repoPath, name, folder) => checkName(repoPath, name, folder),
  worktreeFolder,
  listWorktrees,
  // T5-32: the sessions running in a worktree, named in the confirm.
  // By real path (T5-85): `folder` is git's spelling, a session's the one it started in.
  sessionsIn: async (folder) =>
    (await inFolder(sessionApi.directory.list(), folder)).map((s) => ({
      id: s.id,
      name: shownName(s),
    })),
  plan: async (repoPath, key) => plans?.repoPlan(repoPath, key), // T5-27
  localBranches, // T5-27
  createWorktree: (repoPath, name, baseCommit, folder) =>
    createWorktree(repoPath, name, baseCommit, folder),
  madeWorktree: (path) => {
    madeWorktrees.add(path);
  },
  // T5-92: added as *Start* adds it, in the spelling its row has.
  addWorktree: async (repoPath, folder) =>
    repos === undefined ? folder : addWorktreeRow(repos, repoPath, folder),
  startFromMain,
  checkPrompt: (prompt) => adapter.checkPrompt(prompt), // 5.21, P6a
  git: gitRun, // 5.24, P10: the new branch's name on origin, and the user's ticked delete
};

/**
 * Ends a session as the sidebar's *Stop* does, with no dialog: the user confirmed the ask, or a semi-auto lead's ran
 * with none (P4, P3; T5-104).
 */
async function endSession(sessionId: string, how?: AskHow): Promise<void> {
  endedBy.set(sessionId, endCause(how)); // 5.19; T5-104: a semi-auto lead's ask had no Confirm
  await Promise.all([sessions.stop(sessionId), shells.endSession(sessionId)]);
}

/** Forgets an ended session, as removing its row does: its saved entry, untitled tabs, shells and what's read for it. */
async function forgetEnded(sessionId: string): Promise<void> {
  await saved?.forget(sessionId);
  activity?.log.forget(sessionId); // 5.19: its whole last reply
  untitled?.forget(sessionId); // T2-33
  // Removing a row ends its shells (sprint 2.1, P5).
  await shells.endSession(sessionId);
  pendingSetup.delete(sessionId);
  folders.delete(sessionId);
  changes.forget(sessionId);
  history.forget(sessionId);
}

/**
 * T5-89 (maintainer, 2026-12-13): a worktree an ask removed takes its ended sessions' cards with it, as each card's
 * *Remove* would, since none can be reopened there: those of this run and those saved, matched by real path (T5-85).
 * The window drops the cards and reads the repo's worktrees again, so the group goes. A running one can't be there:
 * the removal ended each first.
 */
async function forgetRemovedWorktree(repoPath: string, folder: string): Promise<void> {
  const known = [
    ...[...folders].map(([id, place]) => ({ id, folder: place })),
    ...(saved?.list() ?? []).map((s) => ({ id: s.id, folder: s.folder })),
  ].filter((s) => !running.has(s.id));
  const ids = [...new Set((await inFolder(known, folder)).map((s) => s.id))];
  for (const id of ids) await forgetEnded(id);
  send(WORKTREE_REMOVED_CHANNEL, { repoPath, sessionIds: ids } satisfies WorktreeRemoved);
}

/** What `remove_worktree` checks and removes with (P3). */
const removeWorld: RemoveWorld = {
  listWorktrees,
  git: gitRun,
  linksInto,
  // Only for a repo whose *Issues* is on (ADR 0020, amended), through the user's own CLI.
  prMerged: async (repoPath, branch, head, base) => {
    if ((await repos?.get(repoPath))?.issues !== true) return 'off';
    const remote = await originRemote(repoPath);
    if (remote === undefined) return 'unknown';
    return readPrMerged(remote, branch, head, base, {
      find: findExecutable,
      run: runCli,
      env: process.env,
      platform: process.platform,
    });
  },
  // By real path (T5-85), as `startWorld`'s `sessionsIn`: so are the marks it forgets.
  running: async (folder) =>
    (await inFolder(sessionApi.directory.list(), folder)).map((s) => ({
      id: s.id,
      name: shownName(s),
    })),
  endSession,
  forget: async (repoPath, folder) => {
    if (repos !== undefined) await forgetWorktree(repos, repoPath, folder);
    await forgetRemovedWorktree(repoPath, folder); // T5-89
    // T5-106: the removed worktree's branch leaves its batch now, and a batch whose last worktree it was ends now,
    // not at the next 10 s check. Not awaited: the removal's outcome doesn't wait on the batch's git reads. A failed
    // check is logged by the service.
    batch?.service.check(repoPath).catch(() => undefined);
  },
};

/** What `show` checks its links with (P5): git in the caller's folder, and its repo's plan. */
const showWorld: ShowWorld = {
  git: gitRun,
  // Every plan's items (sprint 5.13), a keyed plan's by their keyed ids.
  planItems: async (repoPath) => {
    const read = ((await plans?.repoPlans(repoPath)) ?? []).filter((p) => p.kind === 'plan');
    if (read.length === 0) return undefined;
    return read.flatMap((p) =>
      [...p.sprints, ...p.tasks].map((item) => keyedId(item.row.id, p.key)),
    );
  },
};

/** `rename_session` (P5): the session's name everywhere at once, and with `-n` on its next reopen. */
async function renameSession(sessionId: string, name: string): Promise<void> {
  sessionApi.directory.renamed(sessionId, name);
  send(MAIN_START_CHANNELS.renamed, { sessionId, name } satisfies SessionRenamed);
  await saved?.renamed(sessionId, name);
}

// ---------------------------------------------------------------------------------------------------------------------
// sprint 7.3: Canopy's own session (P2), started by the window at launch in its own folder, resumed after a restart.
// It belongs to no repo: its `repoPath` is its own folder, which no repo has, so no repo's group, log or batch lists
// it.

/** Canopy's session in this launch: undefined when it's off (`CANOPY_NO_SESSION=1`) or its store didn't load. */
let canopySession: { readonly folder: string; readonly store: CanopySessionStore } | undefined;

function keptFailed(error: unknown): void {
  console.error('Canopy: could not save canopy-session.json:', error);
}

async function registerCanopySession(): Promise<void> {
  if (canopySessionOn(process.env)) {
    const userData = app.getPath('userData');
    const store = new CanopySessionStore(join(userData, 'canopy-session.json'));
    await store.load().then(
      () => {
        canopySession = { folder: canopySessionFolder(userData), store };
      },
      (error: unknown) => {
        console.error('Canopy: could not load canopy-session.json:', error);
      },
    );
  }
  ipcMain.handle(CANOPY_SESSION_CHANNELS.info, (event): CanopySessionInfo => {
    if (!fromOurWindow(event) || canopySession === undefined) return { on: false };
    return { on: true, folder: canopySession.folder, name: CANOPY_SESSION_NAME };
  });
  ipcMain.handle(
    CANOPY_SESSION_CHANNELS.start,
    async (event, cols: unknown, rows: unknown): Promise<StartSessionResult> => {
      if (!fromOurWindow(event) || !isSize(cols) || !isSize(rows))
        return { kind: 'failed', reason: 'Bad request.' };
      return startCanopySession(cols, rows);
    },
  );
  // T5-120: *New conversation* on its card.
  ipcMain.handle(CANOPY_NEW_CONVERSATION_CHANNELS.start, async (event): Promise<boolean> => {
    if (!fromOurWindow(event)) return false;
    return newCanopyConversation();
  });
}

/**
 * T5-120: Canopy's session starts a new conversation next. A running one ends first, once the user said yes: its
 * conversation stays with Claude Code, and `/resume` in the new one finds it. Resolves once it has ended, so the
 * window's start that follows starts the new one rather than finding it running.
 */
async function newCanopyConversation(): Promise<boolean> {
  if (canopySession === undefined) return false;
  const { store } = canopySession;
  const runningId = store.runningId;
  if (runningId === undefined || !sessions.has(runningId)) {
    await store.fresh().catch(keptFailed);
    return true;
  }
  const shown = window;
  if (shown === undefined) return false;
  const { response } = await dialog.showMessageBox(shown, {
    type: 'question',
    buttons: ['New Conversation', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    message: 'Start a new conversation with Canopy?',
    detail: 'This one ends, and stays with Claude Code: /resume in the new one finds it.',
  });
  if (response !== 0 || !sessions.has(runningId)) return response === 0;
  endedBy.set(runningId, "the user's New conversation"); // 5.19: its *Activity* line
  await store.fresh().catch(keptFailed);
  await Promise.all([sessions.stop(runningId), shells.endSession(runningId)]);
  return true;
}

function isSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 10_000;
}

/** The name of `repoPath`'s lead while it runs (P4): a start of `/canopy:batch` there says so on its row. */
function runningLead(repoPath: string): string | undefined {
  const lead = batch?.service.leadOf(repoPath);
  if (lead === undefined || !sessionApi.directory.has(lead.id)) return undefined;
  return lead.name ?? 'Another session';
}

// T5-102: a closed lead with branches of its batch to merge.
/** The name of `repoPath`'s lead while it's closed with branches of its batch to merge, and how many. */
function closedLead(repoPath: string): { name: string; left: number } | undefined {
  const lead = batch?.service.closedLead(repoPath);
  if (lead === undefined || sessionApi.directory.has(lead.id)) return undefined;
  return { name: lead.name ?? 'Another session', left: lead.left };
}

/**
 * Starts Canopy's session (P2): its kept conversation resumed with `--resume`, or a new one; when it runs already (a
 * reloaded window), its id. In its own folder, made if missing, with the session API and no workflow plugin.
 */
async function startCanopySession(cols: number, rows: number): Promise<StartSessionResult> {
  if (canopySession === undefined)
    return { kind: 'failed', reason: "Canopy's session is off in this run." };
  if (hooks === undefined) return { kind: 'failed', reason: 'The hook listener is not running.' };
  const { folder, store } = canopySession;
  const runningId = store.runningId;
  if (runningId !== undefined && sessions.has(runningId))
    return {
      kind: 'started',
      sessionId: runningId,
      folder,
      branch: undefined,
      name: CANOPY_SESSION_NAME,
    };
  try {
    await makeCanopySessionFolder(folder);
  } catch (error) {
    return {
      kind: 'failed',
      reason: `Couldn't make its folder: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const next = store.next();
  const started = await sessions.start({
    cwd: folder,
    cols,
    rows,
    name: CANOPY_SESSION_NAME,
    // T5-120: the ask line, as a repo's sessions get it, unless the user turned it off for Canopy's session.
    ...(settings?.settings.canopySession.askWithOptions === true ? { askWithOptions: true } : {}),
    ...(next.kind === 'resume'
      ? {
          resumeId: next.id,
          ...(next.conversationId === undefined ? {} : { conversationId: next.conversationId }),
        }
      : {}),
  });
  if (started.kind !== 'started') return started;
  if (quitting) return endStartedLate(started.sessionId);
  await store.started(started.sessionId, next.kind === 'resume').catch(keptFailed);
  usageStore?.ledger.started(started.sessionId, folder, Date.now(), true); // 7.5, P7: a line of its own
  running.set(started.sessionId, { repoPath: folder, folder, branch: undefined });
  sessionApi.directory.started(started.sessionId, {
    repoPath: folder,
    folder,
    branch: undefined,
    name: CANOPY_SESSION_NAME,
    canopy: true,
  });
  windowAction(
    'started',
    next.kind === 'resume' ? 'Session reopened' : 'Session started',
    started.sessionId,
  ); // 5.19
  folders.set(started.sessionId, folder);
  return {
    kind: 'started',
    sessionId: started.sessionId,
    folder,
    branch: undefined,
    name: CANOPY_SESSION_NAME,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.6: the modes. A batch's start tick is pre-set from the repo's mode, else the global default (P3); the window
// sets a repo's own mode (P2) and drops a batch, or everything, to manual (P5).

/** A start's mode (P3; 7.4: a menu of three): its pre-set when `caller`'s start in `repoPath` starts a batch. */
function startMode(caller: string, repoPath: string): { readonly preset: Mode } | undefined {
  const service = batch?.service;
  if (service === undefined || !service.startsBatch(repoPath, caller)) return undefined;
  const mode = presetMode(
    settings?.repoMode(repoPath),
    settings?.settings.modes.default ?? 'manual',
  );
  return { preset: mode };
}

function registerModes(): void {
  ipcMain.handle(MODE_CHANNELS.setRepoMode, async (event, repoPath: unknown, mode: unknown) => {
    if (!fromOurWindow(event) || typeof repoPath !== 'string' || settings === undefined)
      return false;
    // A listed repo's folder only, never one the window made up.
    const listed = (await repos?.list())?.some((r) => r.path === repoPath) ?? false;
    if (!listed || !(await settings.setRepoMode(repoPath, mode))) return false;
    send(CHANNELS.settings, settings.settings);
    return true;
  });
  ipcMain.handle(MODE_CHANNELS.setBatchManual, async (event, repoPath: unknown) => {
    if (!fromOurWindow(event) || typeof repoPath !== 'string') return false;
    return (await batch?.service.setManual(repoPath)) ?? false;
  });
  ipcMain.handle(MODE_CHANNELS.allToManual, async (event) => {
    if (!fromOurWindow(event)) return;
    // The batches first: an ask arriving from here on waits for *Confirm* (P5's 2 s).
    await batch?.service.allToManual();
    if (settings === undefined) return;
    await settings.allToManual();
    send(CHANNELS.settings, settings.settings);
  });
}

/** Sprint 5.19 (P4): one of the window's own actions, a line in *Activity*. */
/** Sprint 7.1 (P6): who gave an answer the feed shows: the user's *Confirm* or *Decline*, a semi-auto lead's run. */
function flyBy(action: WindowAction): FlyBy | undefined {
  if (action === 'confirm' || action === 'decline') return 'you';
  return action === 'ran' ? 'lead' : undefined;
}

function windowAction(
  action: WindowAction,
  text: string,
  sessionId?: string,
  repoPath?: string,
): void {
  activity?.log.window(action, text, {
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(repoPath === undefined ? {} : { repoPath }),
  });
  // 7.1, P6: the feed shows it as *Activity* words it; a confirm or decline marked with who gave it.
  fly?.feed.window(
    text,
    {
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(repoPath === undefined ? {} : { repoPath }),
    },
    flyBy(action),
    action, // 7.7, P6: the ticker reads it
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Sprint 7.5: project settings. The permission mode a repo's sessions start in (P1, P2), and its spend figure (P5); the
// window sets each by a listed repo's folder, never one it made up.

/** The permission mode a session started or reopened in `repoPath` gets (P2): none for the user's own default. */
function permissionModeFor(repoPath: string): { permissionMode?: string } {
  const mode = settings?.permissionMode(repoPath);
  return mode === undefined || mode === 'default' ? {} : { permissionMode: mode };
}

/**
 * P6: after a cost report, whether the session's repo just passed its spend figure today; if so, one row in
 * *Activity*. Nothing else changes: no mode, no session, no setting.
 */
function watchSpend(sessionId: string): void {
  const repoPath = running.get(sessionId)?.repoPath;
  if (repoPath === undefined || canopySession?.store.is(sessionId) === true) return;
  const figure = settings?.spendFigure(repoPath);
  if (figure === undefined) return;
  refreshSpendMarks(); // T7-4
  const spent = usageStore?.ledger.passedFigure(repoPath, figure, Date.now());
  if (spent === undefined) return;
  void (async () => {
    const name =
      (await repos?.list())?.find((r) => r.path === repoPath)?.name ?? basename(repoPath);
    windowAction('spend', spendPastText(name, spent, figure), undefined, repoPath);
  })();
}

function registerProjects(): void {
  const listed = async (repoPath: string) =>
    (await repos?.list())?.some((r) => r.path === repoPath) ?? false;
  ipcMain.handle(
    PROJECT_CHANNELS.setPermissionMode,
    async (event, repoPath: unknown, mode: unknown) => {
      if (!fromOurWindow(event) || typeof repoPath !== 'string' || settings === undefined)
        return false;
      if (!(await listed(repoPath)) || !(await settings.setPermissionMode(repoPath, mode)))
        return false;
      send(CHANNELS.settings, settings.settings);
      return true;
    },
  );
  ipcMain.handle(
    PROJECT_CHANNELS.setSpendFigure,
    async (event, repoPath: unknown, figure: unknown): Promise<SetSpendFigureResult> => {
      if (!fromOurWindow(event) || typeof repoPath !== 'string' || settings === undefined)
        return { kind: 'refused', reason: 'Settings are unavailable.' };
      if (!(await listed(repoPath))) return { kind: 'refused', reason: 'Unknown repo.' };
      const reason = await settings.setSpendFigure(repoPath, figure);
      if (reason !== undefined) return { kind: 'refused', reason };
      send(CHANNELS.settings, settings.settings);
      refreshSpendMarks(); // T7-4
      return { kind: 'saved' };
    },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-4: a repo past its spend figure today is marked where the user looks, the sidebar and *Fly*, from the check
// *Activity*'s row comes from (`UsageLedger.overFigure`). The list is worked out again after a cost report, a figure
// saved, a wake from sleep and at local midnight, and sent only when it changed.

let spendMarks: readonly SpendMark[] = [];

/** The repos past their figure now: each repo with a figure whose spend today is more than it. */
function spendMarksNow(): readonly SpendMark[] {
  const ledger = usageStore?.ledger;
  const figures = settings?.settings.projects.spendFigures;
  if (ledger === undefined || figures === undefined) return [];
  const now = Date.now();
  const marks: SpendMark[] = [];
  for (const [repoPath, figureUsd] of Object.entries(figures)) {
    const spentUsd = ledger.overFigure(repoPath, figureUsd, now);
    if (spentUsd !== undefined) marks.push({ repoPath, spentUsd, figureUsd });
  }
  return marks;
}

function refreshSpendMarks(): void {
  const next = spendMarksNow();
  if (JSON.stringify(next) === JSON.stringify(spendMarks)) return;
  spendMarks = next;
  send(SPEND_CHANNELS.changed, next);
}

/** At the next local midnight (and a second after, past the turn), the marks again: a new day has no spend. */
function scheduleSpendDay(): void {
  const next = new Date();
  next.setHours(24, 0, 1, 0);
  setTimeout(() => {
    refreshSpendMarks();
    scheduleSpendDay();
  }, next.getTime() - Date.now()).unref();
}

function registerSpendMarks(): void {
  spendMarks = spendMarksNow();
  ipcMain.handle(SPEND_CHANNELS.read, (event) => (fromOurWindow(event) ? spendMarks : []));
  scheduleSpendDay();
}

// ---------------------------------------------------------------------------------------------------------------------
// T5-116: a repo's *Ask with options*, on unless the user turned it off. The window sets it by a listed repo's folder;
// the line itself is the adapter's own text.

/** Whether a session started or reopened in `repoPath` gets the adapter's ask line. */
function askWithOptionsFor(repoPath: string): { askWithOptions?: true } {
  return settings?.askWithOptions(repoPath) === true ? { askWithOptions: true } : {};
}

function registerAskWithOptions(): void {
  ipcMain.handle(ASK_WITH_OPTIONS_CHANNELS.set, async (event, repoPath: unknown, on: unknown) => {
    if (!fromOurWindow(event) || typeof repoPath !== 'string' || settings === undefined)
      return false;
    const listed = (await repos?.list())?.some((r) => r.path === repoPath) ?? false;
    if (!listed || !(await settings.setAskWithOptions(repoPath, on))) return false;
    send(CHANNELS.settings, settings.settings);
    return true;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-28: ⌘. (or ⌘Esc, where it arrives), *Fly*'s key to leave its lent terminal, caught here before the page, xterm or
// the menu sees it, and sent to the window, which leaves the terminal if one is lent and otherwise does nothing.

function registerLeaveKey(win: BrowserWindow): void {
  win.webContents.on('before-input-event', (event, input) => {
    if (!isLeaveKey(input)) return;
    event.preventDefault();
    send(LEAVE_KEY_CHANNELS.pressed);
  });
}

// T7-59: ⌘⇧F (Ctrl+Shift+F on Linux), *Window* → *Fly*'s key, caught here as ⌘. is, before the page, xterm or the menu
// sees it, so a focused terminal never takes it and the menu's own accelerator never fires it twice. The window opens
// Fly, or goes back from it to the session, as the item's click does.

function registerFlyKey(win: BrowserWindow): void {
  const mac = process.platform === 'darwin';
  win.webContents.on('before-input-event', (event, input) => {
    if (!isFlyKey(input, mac)) return;
    event.preventDefault();
    send(CHANNELS.menu, { kind: 'fly' } satisfies MenuCommand);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// T7-21 (#226): the tools each session runs now, from its adapter, kept in memory for its open turn only and sent to
// the window as each changes. A path is shown relative to the session's folder, and one outside it not at all.

const runningTools = new RunningTools(
  (sessionId) => folders.get(sessionId) ?? saved?.get(sessionId)?.folder,
  (running) => {
    send(FLY_RUNNING_CHANNELS.changed, running);
  },
);

function registerFlyRunning(): void {
  ipcMain.handle(FLY_RUNNING_CHANNELS.read, (event) =>
    fromOurWindow(event) ? runningTools.all() : [],
  );
}

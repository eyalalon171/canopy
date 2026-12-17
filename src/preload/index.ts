/** Exposes `window.canopy` (shared/api.ts) and nothing else. Runs sandboxed (ADR 0007). */
import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';

import {
  ASK_CHANNELS,
  BATCH_CHANNELS,
  MAIN_START_CHANNELS,
  CHANNELS,
  CONVERSATION_CHANNELS,
  FIRST_RUN_CHANNELS, // sprint 4.3
  CANOPY_SESSION_CHANNELS, // sprint 7.3
  LIGHT_CHANNELS,
  MESSAGE_CHANNELS,
  SETUP_TRUST_CHANNELS, // sprint 5.26
  MODE_CHANNELS, // sprint 7.6
  ACTIVITY_CHANNELS, // sprint 5.19
  PROJECT_CHANNELS, // sprint 7.5
  FLY_CHANNELS, // sprint 7.1
  WORKTREE_REMOVED_CHANNEL, // T5-89
  SPEND_CHANNELS, // T7-4
  FLY_SEEN_CHANNELS, // T7-13
  FLY_ANSWER_CHANNELS, // sprint 7.2
  ASK_WITH_OPTIONS_CHANNELS, // T5-116
  LEAVE_KEY_CHANNELS, // T7-28
  FLY_RUNNING_CHANNELS, // T7-21
  CANOPY_NEW_CONVERSATION_CHANNELS, // T5-120
  type CanopyApi,
} from '../shared/api';
import { changesPollFromArgv } from '../shared/changes-poll'; // T4-31

/** T4-31: read once; `process.argv` is one of the few `process` fields a sandboxed preload has. */
const changesPollMs = changesPollFromArgv(process.argv);

/** Main sends exactly the arguments each listener type declares (main/index.ts). */
function subscribe(channel: string, listener: (...args: never[]) => void) {
  const wrapped = (_event: IpcRendererEvent, ...args: unknown[]): void => {
    (listener as (...a: unknown[]) => void)(...args);
  };
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.off(channel, wrapped);
  };
}

const api: CanopyApi = {
  listRepos: () => ipcRenderer.invoke(CHANNELS.listRepos) as ReturnType<CanopyApi['listRepos']>,
  pickRepo: () => ipcRenderer.invoke(CHANNELS.pickRepo) as ReturnType<CanopyApi['pickRepo']>,
  removeRepo: (path) =>
    ipcRenderer.invoke(CHANNELS.removeRepo, path) as ReturnType<CanopyApi['removeRepo']>,
  setWorktrees: (repoPath, choice) =>
    ipcRenderer.invoke(CHANNELS.setWorktrees, repoPath, choice) as ReturnType<
      CanopyApi['setWorktrees']
    >,
  worktreeOptions: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.worktreeOptions, repoPath) as ReturnType<
      CanopyApi['worktreeOptions']
    >,
  checkWorktreeName: (repoPath, name) =>
    ipcRenderer.invoke(CHANNELS.checkWorktreeName, repoPath, name) as ReturnType<
      CanopyApi['checkWorktreeName']
    >,
  createWorktree: (request) =>
    ipcRenderer.invoke(CHANNELS.createWorktree, request) as ReturnType<CanopyApi['createWorktree']>,
  repoWorktrees: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.repoWorktrees, repoPath) as ReturnType<CanopyApi['repoWorktrees']>,
  markWorktree: (repoPath, path, mark) =>
    ipcRenderer.invoke(CHANNELS.markWorktree, repoPath, path, mark) as ReturnType<
      CanopyApi['markWorktree']
    >,
  setCollapsed: (repoPath, collapsed, group) =>
    ipcRenderer.invoke(CHANNELS.setCollapsed, repoPath, collapsed, group) as ReturnType<
      CanopyApi['setCollapsed']
    >,
  setFoundWorktrees: (repoPath, found) =>
    ipcRenderer.invoke(CHANNELS.setFoundWorktrees, repoPath, found) as ReturnType<
      CanopyApi['setFoundWorktrees']
    >,
  startSession: (request) =>
    ipcRenderer.invoke(CHANNELS.startSession, request) as ReturnType<CanopyApi['startSession']>,
  reopenSession: (request) =>
    ipcRenderer.invoke(CHANNELS.reopenSession, request) as ReturnType<CanopyApi['reopenSession']>,
  write: (sessionId, data) => {
    ipcRenderer.send(CHANNELS.write, sessionId, data);
  },
  resize: (sessionId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resize, sessionId, cols, rows);
  },
  stopSession: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.stopSession, sessionId) as ReturnType<CanopyApi['stopSession']>,
  listSessions: () =>
    ipcRenderer.invoke(CHANNELS.listSessions) as ReturnType<CanopyApi['listSessions']>,
  forgetSession: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.forgetSession, sessionId) as ReturnType<CanopyApi['forgetSession']>,
  dismissReopen: () =>
    ipcRenderer.invoke(CHANNELS.dismissReopen) as ReturnType<CanopyApi['dismissReopen']>,
  onData: (listener) => subscribe(CHANNELS.data, listener),
  onState: (listener) => subscribe(CHANNELS.state, listener),
  onPrompt: (listener) => subscribe(CHANNELS.prompt, listener),
  onBranch: (listener) => subscribe(CHANNELS.branch, listener),
  onExit: (listener) => subscribe(CHANNELS.exit, listener),
  openShell: (request) =>
    ipcRenderer.invoke(CHANNELS.openShell, request) as ReturnType<CanopyApi['openShell']>,
  answerSetup: (request) =>
    ipcRenderer.invoke(CHANNELS.answerSetup, request) as ReturnType<CanopyApi['answerSetup']>,
  writeShell: (shellId, data) => {
    ipcRenderer.send(CHANNELS.writeShell, shellId, data);
  },
  resizeShell: (shellId, cols, rows) => {
    ipcRenderer.send(CHANNELS.resizeShell, shellId, cols, rows);
  },
  closeShell: (shellId, label) =>
    ipcRenderer.invoke(CHANNELS.closeShell, shellId, label) as ReturnType<CanopyApi['closeShell']>,
  onShellData: (listener) => subscribe(CHANNELS.shellData, listener),
  onShellExit: (listener) => subscribe(CHANNELS.shellExit, listener),
  onShellProgram: (listener) => subscribe(CHANNELS.shellProgram, listener),
  onMenu: (listener) => subscribe(CHANNELS.menu, listener),
  onUsage: (listener) => subscribe(CHANNELS.usage, listener),
  onLimits: (listener) => subscribe(CHANNELS.limits, listener),
  editorName: () => ipcRenderer.invoke(CHANNELS.editorName) as ReturnType<CanopyApi['editorName']>,
  openInEditor: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.openInEditor, sessionId) as ReturnType<CanopyApi['openInEditor']>,
  getSettings: () =>
    ipcRenderer.invoke(CHANNELS.getSettings) as ReturnType<CanopyApi['getSettings']>,
  setSetting: (key, value) =>
    ipcRenderer.invoke(CHANNELS.setSetting, key, value) as ReturnType<CanopyApi['setSetting']>,
  settingsInfo: () =>
    ipcRenderer.invoke(CHANNELS.settingsInfo) as ReturnType<CanopyApi['settingsInfo']>,
  usageSummary: (range) =>
    ipcRenderer.invoke(CHANNELS.usageSummary, range) as ReturnType<CanopyApi['usageSummary']>,
  onSettings: (listener) => subscribe(CHANNELS.settings, listener),
  listChanges: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.listChanges, sessionId) as ReturnType<CanopyApi['listChanges']>,
  fileDiff: (request) =>
    ipcRenderer.invoke(CHANNELS.fileDiff, request) as ReturnType<CanopyApi['fileDiff']>,
  pushStatus: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.pushStatus, sessionId) as ReturnType<CanopyApi['pushStatus']>,
  readHistory: (sessionId, limit) =>
    ipcRenderer.invoke(CHANNELS.readHistory, sessionId, limit) as ReturnType<
      CanopyApi['readHistory']
    >,
  commitFiles: (sessionId, hash) =>
    ipcRenderer.invoke(CHANNELS.commitFiles, sessionId, hash) as ReturnType<
      CanopyApi['commitFiles']
    >,
  commitDiff: (request) =>
    ipcRenderer.invoke(CHANNELS.commitDiff, request) as ReturnType<CanopyApi['commitDiff']>,
  listFolder: (sessionId, path) =>
    ipcRenderer.invoke(CHANNELS.listFolder, sessionId, path) as ReturnType<CanopyApi['listFolder']>,
  readFile: (sessionId, path) =>
    ipcRenderer.invoke(CHANNELS.readFile, sessionId, path) as ReturnType<CanopyApi['readFile']>,
  saveFile: (request) =>
    ipcRenderer.invoke(CHANNELS.saveFile, request) as ReturnType<CanopyApi['saveFile']>,
  changeFile: (change) =>
    ipcRenderer.invoke(CHANNELS.changeFile, change) as ReturnType<CanopyApi['changeFile']>,
  askUnsaved: (name) =>
    ipcRenderer.invoke(CHANNELS.askUnsaved, name) as ReturnType<CanopyApi['askUnsaved']>,
  setUnsaved: (names) => {
    ipcRenderer.send(CHANNELS.setUnsaved, names);
  },
  loadUntitled: () =>
    ipcRenderer.invoke(CHANNELS.loadUntitled) as ReturnType<CanopyApi['loadUntitled']>,
  keepUntitled: (sessionId, tabs) =>
    ipcRenderer.invoke(CHANNELS.keepUntitled, sessionId, tabs) as ReturnType<
      CanopyApi['keepUntitled']
    >,
  popupMenu: (items) =>
    ipcRenderer.invoke(CHANNELS.popupMenu, items) as ReturnType<CanopyApi['popupMenu']>,

  // Links and drops in the terminals (sprint 2.9).
  resolveTerminalPath: (sessionId, text) =>
    ipcRenderer.invoke(CHANNELS.resolveTerminalPath, sessionId, text) as ReturnType<
      CanopyApi['resolveTerminalPath']
    >,
  openPathInEditor: (sessionId, text) =>
    ipcRenderer.invoke(CHANNELS.openPathInEditor, sessionId, text) as ReturnType<
      CanopyApi['openPathInEditor']
    >,
  openLink: (url) =>
    ipcRenderer.invoke(CHANNELS.openLink, url) as ReturnType<CanopyApi['openLink']>,
  // Only a File the page holds from a drop has a path; anything else gives ''.
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  // Plans (sprint 5.1)
  plans: () => ipcRenderer.invoke(CHANNELS.plans) as ReturnType<CanopyApi['plans']>,
  onPlans: (listener) => subscribe(CHANNELS.plansChanged, listener),
  setPlanSource: (repoPath, source) =>
    ipcRenderer.invoke(CHANNELS.setPlanSource, repoPath, source) as ReturnType<
      CanopyApi['setPlanSource']
    >,
  suggestPlan: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.suggestPlan, repoPath) as ReturnType<CanopyApi['suggestPlan']>,
  // Several plans (sprint 5.13)
  setMorePlans: (repoPath, plans) =>
    ipcRenderer.invoke(CHANNELS.setMorePlans, repoPath, plans) as ReturnType<
      CanopyApi['setMorePlans']
    >,
  setPlanSearch: (repoPath, folder) =>
    ipcRenderer.invoke(CHANNELS.setPlanSearch, repoPath, folder) as ReturnType<
      CanopyApi['setPlanSearch']
    >,
  planFiles: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.planFiles, repoPath) as ReturnType<CanopyApi['planFiles']>,

  // Session cards (sprint 2.11)
  openPullRequest: (sessionId) =>
    ipcRenderer.invoke(CHANNELS.openPullRequest, sessionId) as ReturnType<
      CanopyApi['openPullRequest']
    >,

  // Session links (sprint 2.12).
  onSessionLink: (listener) => subscribe(CHANNELS.sessionLink, listener),
  openSessionLink: (sessionId, kind) =>
    ipcRenderer.invoke(CHANNELS.openSessionLink, sessionId, kind) as ReturnType<
      CanopyApi['openSessionLink']
    >,

  // The workflow plugin (sprint 5.3).
  setWorkflowPlugin: (repoPath, on) =>
    ipcRenderer.invoke(CHANNELS.setWorkflowPlugin, repoPath, on) as ReturnType<
      CanopyApi['setWorkflowPlugin']
    >,
  // Issues (sprint 5.8)
  issues: () => ipcRenderer.invoke(CHANNELS.issues) as ReturnType<CanopyApi['issues']>,
  onIssues: (listener) => subscribe(CHANNELS.issuesChanged, listener),
  refreshIssues: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.refreshIssues, repoPath) as ReturnType<CanopyApi['refreshIssues']>,
  setIssuesShown: (shown) => {
    ipcRenderer.send(CHANNELS.setIssuesShown, shown);
  },
  setIssues: (repoPath, on) =>
    ipcRenderer.invoke(CHANNELS.setIssues, repoPath, on) as ReturnType<CanopyApi['setIssues']>,
  suggestIssues: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.suggestIssues, repoPath) as ReturnType<CanopyApi['suggestIssues']>,
  openIssue: (repoPath, number) =>
    ipcRenderer.invoke(CHANNELS.openIssue, repoPath, number) as ReturnType<CanopyApi['openIssue']>,
  // Start from the plan (sprint 5.2)
  planPlaces: (repoPath, item) =>
    ipcRenderer.invoke(CHANNELS.planPlaces, repoPath, item) as ReturnType<CanopyApi['planPlaces']>,
  preparePlanStart: (request) =>
    ipcRenderer.invoke(CHANNELS.preparePlanStart, request) as ReturnType<
      CanopyApi['preparePlanStart']
    >,
  setRepoStartIn: (repoPath, kind, value) =>
    ipcRenderer.invoke(CHANNELS.setRepoStartIn, repoPath, kind, value) as ReturnType<
      CanopyApi['setRepoStartIn']
    >,
  setSetupScript: (repoPath, path) =>
    ipcRenderer.invoke(CHANNELS.setSetupScript, repoPath, path) as ReturnType<
      CanopyApi['setSetupScript']
    >,
  // Start a plan (sprint 5.9)
  noPlanState: (repoPath) =>
    ipcRenderer.invoke(CHANNELS.noPlanState, repoPath) as ReturnType<CanopyApi['noPlanState']>,

  // sprint 5.6: messages between sessions.
  messageLog: () => ipcRenderer.invoke(MESSAGE_CHANNELS.log) as ReturnType<CanopyApi['messageLog']>,
  onMessage: (listener) => subscribe(MESSAGE_CHANNELS.changed, listener),
  deliverMessage: (id) =>
    ipcRenderer.invoke(MESSAGE_CHANNELS.deliver, id) as ReturnType<CanopyApi['deliverMessage']>,
  declineMessage: (id) =>
    ipcRenderer.invoke(MESSAGE_CHANNELS.decline, id) as ReturnType<CanopyApi['declineMessage']>,
  answerQueued: (sessionId, deliver) =>
    ipcRenderer.invoke(MESSAGE_CHANNELS.answerQueued, sessionId, deliver) as ReturnType<
      CanopyApi['answerQueued']
    >,

  // T2-29: the conversation a session holds from its start, for the light.
  onConversationStart: (listener) => subscribe(CONVERSATION_CHANNELS.started, listener),

  // T2-30: the session API's light in the window's words.
  reportLight: (sessionId, state, light) =>
    ipcRenderer.invoke(LIGHT_CHANNELS.report, sessionId, state, light) as ReturnType<
      CanopyApi['reportLight']
    >,

  // sprint 5.7: a batch's merge order.
  batches: () => ipcRenderer.invoke(BATCH_CHANNELS.list) as ReturnType<CanopyApi['batches']>,
  onBatch: (listener) => subscribe(BATCH_CHANNELS.changed, listener),
  markBatch: (repoPath, branch, what, on) =>
    ipcRenderer.invoke(BATCH_CHANNELS.mark, repoPath, branch, what, on) as ReturnType<
      CanopyApi['markBatch']
    >,
  setCoordinator: (repoPath, sessionId) =>
    ipcRenderer.invoke(BATCH_CHANNELS.coordinator, repoPath, sessionId) as ReturnType<
      CanopyApi['setCoordinator']
    >,

  // sprint 5.11: a session's asks, confirmed in the window.
  asks: () => ipcRenderer.invoke(ASK_CHANNELS.list) as ReturnType<CanopyApi['asks']>,
  onAsks: (listener) => subscribe(ASK_CHANNELS.changed, listener),
  confirmAsk: (id, on) =>
    ipcRenderer.invoke(ASK_CHANNELS.confirm, id, on) as ReturnType<CanopyApi['confirmAsk']>,
  declineAsk: (id) =>
    ipcRenderer.invoke(ASK_CHANNELS.decline, id) as ReturnType<CanopyApi['declineAsk']>,
  onStartRequested: (listener) => subscribe(MAIN_START_CHANNELS.requested, listener),
  onSessionRenamed: (listener) => subscribe(MAIN_START_CHANNELS.renamed, listener),
  onWorktreeRemoved: (listener) => subscribe(WORKTREE_REMOVED_CHANNEL, listener), // T5-89

  // sprint 4.3: first-run checks.
  firstRunChecks: () =>
    ipcRenderer.invoke(FIRST_RUN_CHANNELS.checks) as ReturnType<CanopyApi['firstRunChecks']>,
  copyFirstRunFix: (id) =>
    ipcRenderer.invoke(FIRST_RUN_CHANNELS.copyFix, id) as ReturnType<CanopyApi['copyFirstRunFix']>,

  // T4-31: the window's changes read, from the one argument main added (checked again here).
  changesPollMs: () => changesPollMs,

  // sprint 5.26: the setup script's trust from the repo's settings, and a trust answering other *Setup* tabs.
  setupState: (repoPath) =>
    ipcRenderer.invoke(SETUP_TRUST_CHANNELS.state, repoPath) as ReturnType<CanopyApi['setupState']>,
  trustSetupScript: (repoPath, script, text) =>
    ipcRenderer.invoke(SETUP_TRUST_CHANNELS.trust, repoPath, script, text) as ReturnType<
      CanopyApi['trustSetupScript']
    >,
  onSetupAnswered: (listener) => subscribe(SETUP_TRUST_CHANNELS.answered, listener),

  // sprint 7.3: Canopy's own session.
  canopySession: () =>
    ipcRenderer.invoke(CANOPY_SESSION_CHANNELS.info) as ReturnType<CanopyApi['canopySession']>,
  startCanopySession: (cols, rows) =>
    ipcRenderer.invoke(CANOPY_SESSION_CHANNELS.start, cols, rows) as ReturnType<
      CanopyApi['startCanopySession']
    >,

  // sprint 7.6: the modes.
  setRepoMode: (repoPath, mode) =>
    ipcRenderer.invoke(MODE_CHANNELS.setRepoMode, repoPath, mode) as ReturnType<
      CanopyApi['setRepoMode']
    >,
  setBatchManual: (repoPath) =>
    ipcRenderer.invoke(MODE_CHANNELS.setBatchManual, repoPath) as ReturnType<
      CanopyApi['setBatchManual']
    >,
  allToManual: () =>
    ipcRenderer.invoke(MODE_CHANNELS.allToManual) as ReturnType<CanopyApi['allToManual']>,
  doneAsks: () => ipcRenderer.invoke(MODE_CHANNELS.done) as ReturnType<CanopyApi['doneAsks']>,
  onDoneAsks: (listener) => subscribe(MODE_CHANNELS.doneChanged, listener),

  // sprint 5.19: *Activity*.
  activityDays: () =>
    ipcRenderer.invoke(ACTIVITY_CHANNELS.days) as ReturnType<CanopyApi['activityDays']>,
  activityRows: (day) =>
    ipcRenderer.invoke(ACTIVITY_CHANNELS.rows, day) as ReturnType<CanopyApi['activityRows']>,
  onActivity: (listener) => subscribe(ACTIVITY_CHANNELS.row, listener),
  turnReply: (sessionId, turnId) =>
    ipcRenderer.invoke(ACTIVITY_CHANNELS.reply, sessionId, turnId) as ReturnType<
      CanopyApi['turnReply']
    >,

  // sprint 7.5: project settings.
  setRepoPermissionMode: (repoPath, mode) =>
    ipcRenderer.invoke(PROJECT_CHANNELS.setPermissionMode, repoPath, mode) as ReturnType<
      CanopyApi['setRepoPermissionMode']
    >,
  setRepoSpendFigure: (repoPath, figure) =>
    ipcRenderer.invoke(PROJECT_CHANNELS.setSpendFigure, repoPath, figure) as ReturnType<
      CanopyApi['setRepoSpendFigure']
    >,
  // sprint 7.1: Fly.
  fly: () => ipcRenderer.invoke(FLY_CHANNELS.read) as ReturnType<CanopyApi['fly']>,
  onFlyQueue: (listener) => subscribe(FLY_CHANNELS.queue, listener),
  onFlyLine: (listener) => subscribe(FLY_CHANNELS.line, listener),
  flyNotYet: (id) =>
    ipcRenderer.invoke(FLY_CHANNELS.notYet, id) as ReturnType<CanopyApi['flyNotYet']>,
  flyPick: (id) => ipcRenderer.invoke(FLY_CHANNELS.pick, id) as ReturnType<CanopyApi['flyPick']>,

  // T7-4: the spend marks.
  spendMarks: () => ipcRenderer.invoke(SPEND_CHANNELS.read) as ReturnType<CanopyApi['spendMarks']>,
  onSpendMarks: (listener) => subscribe(SPEND_CHANNELS.changed, listener),

  // T7-13: a turn-ended card's Open and Mark seen.
  flySeen: (id) =>
    ipcRenderer.invoke(FLY_SEEN_CHANNELS.seen, id) as ReturnType<CanopyApi['flySeen']>,

  // Sprint 7.2: Fly's answers and a card's prompt, each checked in main.
  flyAnswer: (cardId, request, choice) =>
    ipcRenderer.invoke(FLY_ANSWER_CHANNELS.answer, cardId, request, choice) as ReturnType<
      CanopyApi['flyAnswer']
    >,
  flySendPrompt: (cardId, text) =>
    ipcRenderer.invoke(FLY_ANSWER_CHANNELS.send, cardId, text) as ReturnType<
      CanopyApi['flySendPrompt']
    >,

  // T7-20: a Fly card action, a row in Activity.
  flyLogAction: (cardId, action, via) =>
    ipcRenderer.invoke(CHANNELS.flyLogAction, cardId, action, via) as ReturnType<
      CanopyApi['flyLogAction']
    >,

  // T5-116: a repo's Ask with options, checked in main.
  setRepoAskWithOptions: (repoPath, on) =>
    ipcRenderer.invoke(ASK_WITH_OPTIONS_CHANNELS.set, repoPath, on) as ReturnType<
      CanopyApi['setRepoAskWithOptions']
    >,

  // T7-28: ⌘. or ⌘Esc, caught in main before the page sees it.
  onLeaveKey: (listener) => subscribe(LEAVE_KEY_CHANNELS.pressed, listener),

  // T7-21: the tools each session runs now, kept in main for the open turn only.
  flyRunning: () =>
    ipcRenderer.invoke(FLY_RUNNING_CHANNELS.read) as ReturnType<CanopyApi['flyRunning']>,
  onFlyRunning: (listener) => subscribe(FLY_RUNNING_CHANNELS.changed, listener),

  // T5-120: Canopy's session's New conversation; main asks the user and keeps which conversation is resumed.
  newCanopyConversation: () =>
    ipcRenderer.invoke(CANOPY_NEW_CONVERSATION_CHANNELS.start) as ReturnType<
      CanopyApi['newCanopyConversation']
    >,
};

contextBridge.exposeInMainWorld('canopy', api);

/**
 * T7-51: the guard for the class `activity-rows`. Every channel the window sends main is listed here, once: the user's
 * acts that *Activity* keeps a Window row for (P4 of sprint 5.19), with the action each row carries and the test that
 * drives the act to it, and every other channel with why it keeps none. `window-actions.test.ts` reads the preload's
 * calls and fails on a channel missing here, so a new act can't ship without a choice about its row, and drives each
 * act to its row.
 */
import {
  ACTIVITY_CHANNELS,
  ASK_CHANNELS,
  ASK_WITH_OPTIONS_CHANNELS,
  BATCH_CHANNELS,
  CANOPY_NEW_CONVERSATION_CHANNELS,
  CANOPY_SESSION_CHANNELS,
  CHANNELS,
  FIRST_RUN_CHANNELS,
  FLY_ANSWER_CHANNELS,
  FLY_CHANNELS,
  FLY_RUNNING_CHANNELS,
  FLY_SEEN_CHANNELS,
  LIGHT_CHANNELS,
  MESSAGE_CHANNELS,
  MODE_CHANNELS,
  PROJECT_CHANNELS,
  SETUP_TRUST_CHANNELS,
  SPEND_CHANNELS,
} from '../../shared/api';
import type { WindowAction } from '../../shared/activity';

/**
 * An act with its Window row: the actions its rows carry, and where a test drives it there. `unit` is
 * `window-actions.test.ts`, through the handler's own module; an act handled in `main/index.ts` is driven by an e2e
 * spec, which the unit test checks still asserts `text`.
 */
export interface RowAct {
  readonly rows: readonly WindowAction[];
  readonly test: 'unit' | { readonly e2e: string; readonly text: string };
}

/** Why a channel keeps no Window row. */
export type NoRow =
  /** It reads, and changes nothing. */
  | 'read'
  /** The window's own view: a menu, a light, a card picked, a pane shown or folded. */
  | 'view'
  /** Keys and sizes for a terminal: a turn they start is its own row. */
  | 'keys'
  /** A setting of Canopy's or of a repo's, which Settings shows. */
  | 'setting'
  /** The user's files, links and editor, as ADRs 0013, 0014 and 0019 allow. */
  | 'files'
  /** The repo list and its worktrees, which the sidebar shows. */
  | 'repos'
  /** A user's act on a session, a batch or a setup script with no row yet: T7-51's follow-up decides each. */
  | 'no row yet';

export type WindowChannel = RowAct | { readonly none: NoRow };

/** Every channel the window sends main, by its value. */
export const WINDOW_CHANNELS: Readonly<Record<string, WindowChannel>> = {
  // The acts with a row. Asks (5.19, P4).
  [ASK_CHANNELS.confirm]: { rows: ['confirm'], test: 'unit' },
  [ASK_CHANNELS.decline]: { rows: ['decline'], test: 'unit' },
  // A lead marked or cleared (5.19, P4; T5-103).
  [BATCH_CHANNELS.coordinator]: { rows: ['lead'], test: 'unit' },
  // Held messages (T7-44), and those queued for a reopened session (T7-46).
  [MESSAGE_CHANNELS.deliver]: { rows: ['confirm'], test: 'unit' },
  [MESSAGE_CHANNELS.decline]: { rows: ['decline'], test: 'unit' },
  [MESSAGE_CHANNELS.answerQueued]: { rows: ['confirm', 'decline'], test: 'unit' },
  // *Fly*'s card actions (T7-20): each call records what main did; the window's word on it writes the row.
  [FLY_CHANNELS.notYet]: { rows: ['fly'], test: 'unit' },
  [FLY_SEEN_CHANNELS.seen]: { rows: ['fly'], test: 'unit' },
  [FLY_ANSWER_CHANNELS.answer]: { rows: ['fly'], test: 'unit' },
  [FLY_ANSWER_CHANNELS.send]: { rows: ['fly'], test: 'unit' },
  [CHANNELS.flyLogAction]: { rows: ['fly'], test: 'unit' },
  // Starts and ends, handled in `main/index.ts` (5.19, P4; T5-119, T5-120, T5-127).
  [CHANNELS.startSession]: {
    rows: ['started'],
    test: { e2e: 'e2e/activity.spec.ts', text: 'Session started' },
  },
  [CHANNELS.reopenSession]: {
    rows: ['started'],
    test: { e2e: 'e2e/messages.spec.ts', text: 'Session reopened' },
  },
  [CHANNELS.stopSession]: {
    rows: ['ended'],
    test: { e2e: 'e2e/messages.spec.ts', text: "Session ended: the user's Stop" },
  },
  [CANOPY_SESSION_CHANNELS.start]: {
    rows: ['started'],
    test: { e2e: 'e2e/canopy-session.spec.ts', text: 'Session started' },
  },
  [CANOPY_NEW_CONVERSATION_CHANNELS.start]: {
    rows: ['ended'],
    test: { e2e: 'e2e/canopy-session.spec.ts', text: "Session ended: the user's New conversation" },
  },

  // Acts with no row yet.
  [CHANNELS.forgetSession]: { none: 'no row yet' },
  [CHANNELS.dismissReopen]: { none: 'no row yet' },
  [CHANNELS.answerSetup]: { none: 'no row yet' },
  [SETUP_TRUST_CHANNELS.trust]: { none: 'no row yet' },
  [BATCH_CHANNELS.mark]: { none: 'no row yet' },
  [MODE_CHANNELS.setBatchManual]: { none: 'no row yet' },
  [MODE_CHANNELS.allToManual]: { none: 'no row yet' },

  // Reads.
  [ACTIVITY_CHANNELS.days]: { none: 'read' },
  [ACTIVITY_CHANNELS.rows]: { none: 'read' },
  [ACTIVITY_CHANNELS.reply]: { none: 'read' },
  [ASK_CHANNELS.list]: { none: 'read' },
  [BATCH_CHANNELS.list]: { none: 'read' },
  [CANOPY_SESSION_CHANNELS.info]: { none: 'read' },
  [CHANNELS.listRepos]: { none: 'read' },
  [CHANNELS.listSessions]: { none: 'read' },
  [CHANNELS.worktreeOptions]: { none: 'read' },
  [CHANNELS.checkWorktreeName]: { none: 'read' },
  [CHANNELS.repoWorktrees]: { none: 'read' },
  [CHANNELS.getSettings]: { none: 'read' },
  [CHANNELS.settingsInfo]: { none: 'read' },
  [CHANNELS.usageSummary]: { none: 'read' },
  [CHANNELS.editorName]: { none: 'read' },
  [CHANNELS.listChanges]: { none: 'read' },
  [CHANNELS.fileDiff]: { none: 'read' },
  [CHANNELS.pushStatus]: { none: 'read' },
  [CHANNELS.readHistory]: { none: 'read' },
  [CHANNELS.commitFiles]: { none: 'read' },
  [CHANNELS.commitDiff]: { none: 'read' },
  [CHANNELS.listFolder]: { none: 'read' },
  [CHANNELS.readFile]: { none: 'read' },
  [CHANNELS.resolveTerminalPath]: { none: 'read' },
  [CHANNELS.plans]: { none: 'read' },
  [CHANNELS.planFiles]: { none: 'read' },
  [CHANNELS.planPlaces]: { none: 'read' },
  [CHANNELS.preparePlanStart]: { none: 'read' },
  [CHANNELS.suggestPlan]: { none: 'read' },
  [CHANNELS.noPlanState]: { none: 'read' },
  [CHANNELS.issues]: { none: 'read' },
  [CHANNELS.refreshIssues]: { none: 'read' },
  [CHANNELS.suggestIssues]: { none: 'read' },
  [FIRST_RUN_CHANNELS.checks]: { none: 'read' },
  [FLY_CHANNELS.read]: { none: 'read' },
  [FLY_RUNNING_CHANNELS.read]: { none: 'read' },
  [MESSAGE_CHANNELS.log]: { none: 'read' },
  [MODE_CHANNELS.done]: { none: 'read' },
  [SETUP_TRUST_CHANNELS.state]: { none: 'read' },
  [SPEND_CHANNELS.read]: { none: 'read' },

  // The window's own view.
  [CHANNELS.popupMenu]: { none: 'view' },
  [CHANNELS.setCollapsed]: { none: 'view' },
  [CHANNELS.setIssuesShown]: { none: 'view' },
  [CHANNELS.setUnsaved]: { none: 'view' },
  [CHANNELS.askUnsaved]: { none: 'view' },
  [FLY_CHANNELS.pick]: { none: 'view' },
  [LIGHT_CHANNELS.report]: { none: 'view' },
  [FIRST_RUN_CHANNELS.copyFix]: { none: 'view' },

  // Keys and sizes for a terminal, and its shells.
  [CHANNELS.write]: { none: 'keys' },
  [CHANNELS.resize]: { none: 'keys' },
  [CHANNELS.openShell]: { none: 'keys' },
  [CHANNELS.writeShell]: { none: 'keys' },
  [CHANNELS.resizeShell]: { none: 'keys' },
  [CHANNELS.closeShell]: { none: 'keys' },

  // Settings.
  [CHANNELS.setSetting]: { none: 'setting' },
  [CHANNELS.setWorktrees]: { none: 'setting' },
  [CHANNELS.setFoundWorktrees]: { none: 'setting' },
  [CHANNELS.setPlanSource]: { none: 'setting' },
  [CHANNELS.setMorePlans]: { none: 'setting' },
  [CHANNELS.setPlanSearch]: { none: 'setting' },
  [CHANNELS.setWorkflowPlugin]: { none: 'setting' },
  [CHANNELS.setIssues]: { none: 'setting' },
  [CHANNELS.setRepoStartIn]: { none: 'setting' },
  [CHANNELS.setSetupScript]: { none: 'setting' },
  [MODE_CHANNELS.setRepoMode]: { none: 'setting' },
  [PROJECT_CHANNELS.setPermissionMode]: { none: 'setting' },
  [PROJECT_CHANNELS.setSpendFigure]: { none: 'setting' },
  [ASK_WITH_OPTIONS_CHANNELS.set]: { none: 'setting' },

  // The user's files, links and editor.
  [CHANNELS.saveFile]: { none: 'files' },
  [CHANNELS.changeFile]: { none: 'files' },
  [CHANNELS.loadUntitled]: { none: 'files' },
  [CHANNELS.keepUntitled]: { none: 'files' },
  [CHANNELS.openInEditor]: { none: 'files' },
  [CHANNELS.openPathInEditor]: { none: 'files' },
  [CHANNELS.openLink]: { none: 'files' },
  [CHANNELS.openIssue]: { none: 'files' },
  [CHANNELS.openPullRequest]: { none: 'files' },
  [CHANNELS.openSessionLink]: { none: 'files' },

  // The repo list and its worktrees.
  [CHANNELS.pickRepo]: { none: 'repos' },
  [CHANNELS.removeRepo]: { none: 'repos' },
  [CHANNELS.createWorktree]: { none: 'repos' },
  [CHANNELS.markWorktree]: { none: 'repos' },
};

/** Whether the channel is an act with a row. */
export function isRowAct(entry: WindowChannel): entry is RowAct {
  return 'rows' in entry;
}

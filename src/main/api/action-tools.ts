/**
 * The session API's tools that act (sprint 5.11; ADR 0021, amended). Each one checks what it can, then makes an ask
 * that waits in Canopy's window, and answers at once: nothing acts before the user's *Confirm*, whatever Claude's
 * permission mode said (plans brief, decision 12). None is in the session's allow list (`CONFIRMED_TOOLS`), and the
 * outcome reaches the caller as a notice from Canopy.
 */
import { shownName } from '../../shared/label';
import {
  actOnRows,
  ranBy, // sprint 7.6
  type AskHow,
  type AskList,
  type AskSpec,
  type RowAction,
} from '../asks/list';
import type { SemiAutoScope } from '../batch/service'; // sprint 7.6
import { runSemiAuto } from './semi-auto'; // sprint 7.6
import { ISSUES_SETTING_SHOWN, mergeIssuesLine } from '../issues/setting'; // T5-155; T5-165
import {
  FULL_AUTO_CHOICE,
  MODE_LABELS,
  MODE_TABLE,
  MODES_STILL,
  modeOfChoices,
  SEMI_AUTO_CHOICE,
  type BatchMode,
  type Mode,
} from '../../shared/modes'; // sprint 7.6
import type { MessageLink } from '../../shared/api';
import {
  checkRemove,
  REMOVE_NOTES,
  removeAsk,
  type RemoveEntry,
  type RemoveWorld,
} from '../asks/remove-worktree';
import { nameProblem, showLink, type ShowWorld } from '../asks/show';
import { shownFolder } from '../asks/shown-path';
import {
  checkStart,
  DELETE_ORIGIN, // sprint 5.24, P10
  startAsk,
  type StartEntry,
  type StartWorld,
} from '../asks/start-session';
import { takenNames, type DirectoryEntry } from './directory';
import { unknownSkill, workflowSkills, type PluginSkill } from '../workflow-plugin'; // T5-134
import { findRepo, type ApiRepo, type ToolAnswer, type ToolDefinition } from './tools';

/** What the action tools need from main. */
export interface ActionModel {
  readonly asks: AskList;
  readonly start: StartWorld;
  readonly remove: RemoveWorld;
  /** Ends a running session as the sidebar's *Stop* does, its shells with it (P4); `how` its ask ran (T5-104). */
  endSession(sessionId: string, how?: AskHow): Promise<void>;
  /** What `show` checks its link with (P5). */
  readonly show: ShowWorld;
  /** Adds the link to the caller's *Messages* tab; false when it isn't running. */
  offer(sessionId: string, text: string, link: MessageLink): boolean;
  /** Names a running session: the sidebar, the `sessions` tool, messages and `sessions.json`. */
  rename(sessionId: string, name: string): Promise<void>;
  // Sprint 5.24 (P7): an end the repo's lead asked for.
  /**
   * `caller` is about to end `sessionId`: when it's the repo's lead, the branches waiting on that session's branch get
   * no *ended* notice, and this answers them (by item or branch) for the outcome; undefined otherwise.
   */
  leadEnds?(caller: string, sessionId: string): readonly string[] | undefined;
  /** That end failed: the notices go as before. */
  leadEndFailed?(sessionId: string): void;
  // Sprint 7.3 (P4): a start of `/canopy:batch` in a repo whose lead runs said so on its row; refused since T5-100.
  /** The name of the repo's lead when it runs now; undefined when it has none or it's closed. */
  runningLead?(repoPath: string): string | undefined;
  // Sprint 7.6 (P3, P4): the batch's mode.
  /**
   * Whether `caller`'s semi-auto batch covers an ask about `scope`: it then runs with no *Confirm*. T5-154: answers the
   * batch's mode when it does, for the texts that name it, and undefined when it doesn't.
   */
  semiAuto?(caller: string, repoPath: string, scope: SemiAutoScope): BatchMode | undefined;
  /**
   * When `caller`'s start in its repo starts a batch, its mode menu's pre-set (the repo's mode, else the global
   * default); undefined when the start widens a running batch, or starts none. Sprint 7.4: three modes.
   */
  startMode?(caller: string, repoPath: string): { readonly preset: Mode } | undefined;
  /** The user confirmed the start in `mode`: the batch `caller` now leads keeps it, if one started (7.4: either). */
  setMode?(repoPath: string, caller: string, mode: BatchMode): Promise<boolean>;
  // T5-133: a confirmed start's whole list and mode, for the `batch` and `train` reads while its sessions start.
  /** The user confirmed `caller`'s start: `names` its rows' branches (or items), `mode` its menu's when it had one. */
  startConfirmed?(
    repoPath: string,
    caller: string,
    names: readonly string[],
    mode: Mode | undefined,
  ): void;
  /** That start's sessions all started, or failed. */
  startEnded?(repoPath: string, caller: string): void;
  // T5-102: a start of `/canopy:batch` while the repo's lead is closed with branches of its batch to merge is refused too.
  /** The repo's lead's name while it's closed with `left` branches of its batch to merge; undefined otherwise. */
  closedLead?(repoPath: string): { readonly name: string; readonly left: number } | undefined;
}

/** Sprint 5.24 (P7): ends a session for `caller`, and the line naming who waited on it when the lead asked. */
async function endFor(
  actions: ActionModel,
  caller: string,
  sessionId: string,
  how?: AskHow, // T5-104: for its *Activity* line
): Promise<string> {
  const waiters = actions.leadEnds?.(caller, sessionId);
  try {
    await actions.endSession(sessionId, how);
  } catch (error: unknown) {
    if (waiters !== undefined) actions.leadEndFailed?.(sessionId);
    throw error;
  }
  return waiters === undefined || waiters.length === 0
    ? ''
    : ` ${waiters.join(', ')} ${waiters.length === 1 ? 'waits' : 'wait'} on its branch, told nothing.`;
}

export interface ActionToolsWorld {
  /** Undefined until the asks are loaded. */
  readonly actions: ActionModel | undefined;
  sessions(): readonly DirectoryEntry[];
  repos(): Promise<readonly ApiRepo[]>;
  /** T5-134: the workflow plugin's skills a `/canopy:` first command is checked against; those Canopy read by default. */
  readonly skills?: readonly PluginSkill[];
}

const ACTS = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

/** The most entries one batch ask holds (sprint 5.17, P2; maintainer, at the opening). */
export const MAX_BATCH = 12;

const START_PROMPT = {
  type: 'string',
  description:
    "The new session's first command: Claude starts with it as its own prompt once the worktree's setup script, if " +
    'any, has passed; typed and not sent if setup fails. The user sees it in full before confirming. One line, at ' +
    'most 8 KiB, and more than one word.',
} as const;

/** A plan item to start a new worktree for (T5-27): Canopy names its branch and folder as *Start* does. */
const START_ITEM = {
  type: 'string',
  description:
    'A plan item to start in a new worktree: its id as the `plan` tool gives it (`5.2`, `T1-3`, keyed `ops-T1-3`). ' +
    'Canopy names the branch and folder as its *Start* does (`task-t1-3-<slug>` in `<repo>-t1-3`), so the branch ' +
    "joins the repo's merge order. Give it in place of `branch`; `where` is then `new_worktree` by default.",
} as const;

export const ACTION_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'start_session',
    description:
      "Asks the user to start a Claude Code session in Canopy: in a known repo's own folder, in a new worktree on a " +
      'new branch from the default branch, or in an existing worktree by its branch, with an optional first command. ' +
      "For an item of a repo's plan, give `item`, not a branch name of your own. " +
      "It waits for the user's Confirm in Canopy's window; this answers at once, and the outcome comes later as a " +
      'notice from Canopy. Nothing is made unless the user confirms. For several at once, use start_sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: {
          type: 'string',
          description:
            "The repo's name or folder, as the `repos` tool gives it. Your own repo when left out.",
        },
        where: {
          type: 'string',
          enum: ['folder', 'new_worktree', 'worktree'],
          description:
            "`folder`: the repo's own folder (the default, or `new_worktree` with an `item`). `new_worktree`: a new " +
            'worktree on a new branch, named by `item` or `branch`, from the default branch. `worktree`: the existing ' +
            'worktree with `branch` checked out. A worktree made while Canopy runs usually has a session already, which ' +
            'Canopy started there: read `sessions` first, and `message` that session rather than start another. The ' +
            'confirm names any session running there.',
        },
        branch: {
          type: 'string',
          description:
            'For `new_worktree`, the new branch, when it is for no plan item; for `worktree`, the branch the ' +
            'worktree has checked out.',
        },
        item: START_ITEM,
        prompt: START_PROMPT,
      },
      additionalProperties: false,
    },
    annotations: ACTS,
  },
  {
    name: 'start_sessions',
    description:
      'Asks the user to start several Claude Code sessions in Canopy at once, each as start_session takes one: a ' +
      "plan item's by its `item`. Every " +
      'entry is checked now, and a batch with any entry that fails is refused whole, naming each problem. Then it ' +
      "waits as one ask for the user's Confirm in Canopy's window, where the user may untick any entry first. This " +
      'answers at once; the outcome comes later as one notice from Canopy, entry by entry: started (with its id and ' +
      'name), unticked by the user, or failed, with why.',
    inputSchema: {
      type: 'object',
      properties: {
        sessions: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          description: `The sessions, 1 to ${String(MAX_BATCH)}.`,
          items: {
            type: 'object',
            properties: {
              repo: { type: 'string', description: "The repo's name or folder; yours by default." },
              where: { type: 'string', enum: ['folder', 'new_worktree', 'worktree'] },
              branch: { type: 'string' },
              item: START_ITEM,
              prompt: START_PROMPT,
            },
            additionalProperties: false,
          },
        },
      },
      required: ['sessions'],
      additionalProperties: false,
    },
    annotations: ACTS,
  },
  {
    name: 'remove_worktree',
    description:
      "Asks the user to remove one of your repo's linked worktrees, by its branch, once its work is merged. Canopy " +
      'checks first and refuses, with the reason, a worktree with anything uncommitted or untracked (a tracked file ' +
      'marked skip-worktree or assume-unchanged included), a branch not ' +
      'merged into the default branch (its head in origin/<default>, or a merged pull request in a repo with Issues ' +
      'on), or ignored files beyond rebuildable ones and those the main folder holds with the same content. A copy ' +
      "of the main folder's .claude/settings.local.json or a top-level .env* that changed there is named in the ask " +
      "instead, by path, for the user to decide, and that ask waits for the user's Confirm even in a semi-auto or " +
      "full-auto batch, and its answer says so; a copy of the local settings the main folder's file only gained lines since goes with the worktree. " +
      "Then it waits for the user's Confirm in Canopy's window: " +
      'sessions running there end, the checks run again (refused, the sessions stay ended), the worktree is ' +
      'removed without force, and the branch is kept unless the user ' +
      "ticks its deletion; so is its copy on origin, which has a tick of its own when it's merged. This answers " +
      'at once; the outcome comes later as a notice from Canopy. For several at ' +
      'once, use remove_worktrees.',
    inputSchema: {
      type: 'object',
      properties: {
        branch: { type: 'string', description: 'The branch the worktree has checked out.' },
      },
      required: ['branch'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: 'remove_worktrees',
    description:
      "Asks the user to remove several of your repo's linked worktrees at once, by their branches, each checked as " +
      'remove_worktree checks one. A batch with any worktree that fails is refused whole, naming each problem, and ' +
      "nothing is removed. Then it waits as one ask for the user's Confirm in Canopy's window, where the user may " +
      'untick any, and tick the deletion of each branch. This answers at once; the outcome comes later as one ' +
      'notice from Canopy, worktree by worktree.',
    inputSchema: {
      type: 'object',
      properties: {
        branches: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          items: { type: 'string' },
          description: `The branches the worktrees have checked out, 1 to ${String(MAX_BATCH)}.`,
        },
      },
      required: ['branches'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: 'end_session',
    description:
      "Asks the user to end a Claude Code session running in your repo, or your own, as the sidebar's Stop ends " +
      "it (its conversation can be resumed later). It waits for the user's Confirm in Canopy's window; this answers " +
      'at once, and the outcome comes later as a notice from Canopy (none when it ends you). For several at once, ' +
      'use end_sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        session: {
          type: 'string',
          description:
            "The session's id, its name or its label, as the `sessions` tool gives them; `you` for your own.",
        },
      },
      required: ['session'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: 'end_sessions',
    description:
      'Asks the user to end several Claude Code sessions running in your repo at once, each as end_session names ' +
      "one. A batch naming any session that isn't found is refused whole. Then it waits as one ask for the user's " +
      "Confirm in Canopy's window, where the user may untick any. You, if named, end last. This answers at once; the " +
      'outcome comes later as one notice from Canopy.',
    inputSchema: {
      type: 'object',
      properties: {
        sessions: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          items: { type: 'string' },
          description: `Each session's id or name, or \`you\`, 1 to ${String(MAX_BATCH)}.`,
        },
      },
      required: ['sessions'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: 'show',
    description:
      "Offers the user a link to something you want them to look at: a file in your folder, at a line, in Canopy's " +
      "Files; a changed file's diff in Changes; or a sprint or task of your repo's plan in Plans. It appears in your " +
      'Messages tab in Canopy with your note, and opens only when the user clicks it. Give one of `file`, `diff` and ' +
      '`plan`.',
    inputSchema: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'One line for the user: what it is and why to look.' },
        file: { type: 'string', description: 'A file, relative to your folder.' },
        line: { type: 'integer', minimum: 1, description: 'With `file`: the line to open it at.' },
        diff: {
          type: 'string',
          description: 'A file with uncommitted changes, relative to your folder: its diff opens.',
        },
        plan: {
          type: 'string',
          description:
            "A sprint's or task's id in your repo's plan, e.g. 5.11 or T5-3; in a plan other than its first, keyed " +
            'with that plan’s key, e.g. ops-1.2.',
        },
      },
      required: ['note'],
      additionalProperties: false,
    },
    annotations: ACTS,
  },
  {
    name: 'rename_session',
    description:
      "Sets your own name, as Canopy's sidebar, the sessions tool and messages show it: at most 40 letters, digits, " +
      "spaces and . _ - # ( ) + : /, and not another running session's name in your repo. Claude Code's own name for " +
      'the session changes when it is next reopened.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The new name.' } },
      required: ['name'],
      additionalProperties: false,
    },
    annotations: ACTS,
  },
];

const NO_ASKS = "Canopy's asks aren't loaded.";

/**
 * The answer a tool gives once its ask waits: nothing has happened yet. T5-159: `held`, when the caller's batch would
 * have run it with no *Confirm* but a worktree's local copy differs (T5-54), says why it waits after all: the batch's
 * mode and each copy, as `<branch>: <path>`.
 */
function asked(
  spec: AskSpec,
  held?: { readonly mode: BatchMode; readonly copies: readonly string[] },
): { readonly waiting: string; readonly next: string; readonly why?: string } {
  return {
    waiting: `the user's OK in Canopy: ${spec.title}`,
    next: 'Nothing happens unless the user confirms. The outcome comes later as a notice from Canopy.',
    ...(held === undefined ? {} : { why: heldWhy(held.mode, held.copies) }),
  };
}

/** T5-159: why a lead's removal waits for the user in its semi-auto or full-auto batch: a local copy differs. */
export function heldWhy(mode: BatchMode, copies: readonly string[]): string {
  const one = copies.length === 1;
  return `Your batch is ${mode}, but this ask waits for the user's Confirm: ${copies.join('; ')} ${one ? 'differs' : 'differ'} from the repo folder's, and a changed local copy is the user's to decide. Nothing ended your batch's mode.`;
}

async function startSession(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const actions = world.actions;
  if (actions === undefined) return { kind: 'error', message: NO_ASKS };
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return { kind: 'error', message: "Canopy doesn't know this session." };
  const all = await world.repos();
  const wanted = args['repo'];
  if (wanted !== undefined && typeof wanted !== 'string')
    return { kind: 'error', message: '`repo` is a name or folder.' };
  if (me.canopy === true && wanted === undefined) return { kind: 'error', message: NAME_A_REPO }; // 7.3
  const repo = findRepo(all, wanted ?? me.repoPath);
  if (typeof repo === 'string') return { kind: 'error', message: repo };
  if (repo.missing === true) return { kind: 'error', message: `${repo.name}'s folder is gone.` };
  const plugin =
    pluginProblem(me, repo, args['prompt']) ?? // 7.3, P4
    skillProblem(world, repo, args['prompt']); // T5-134
  if (plugin !== undefined) return { kind: 'error', message: plugin };
  const second = secondLead(actions, repo, args['prompt']); // T5-100
  if (second !== undefined) return { kind: 'error', message: `Nothing was asked: ${second}` };
  const spec = await startAsk(
    actions.start,
    repo,
    { where: args['where'], branch: args['branch'], item: args['item'], prompt: args['prompt'] },
    caller,
  );
  if (typeof spec === 'string') return { kind: 'error', message: spec };
  // Sprint 7.6: a plan item's start in the caller's repo may start its batch (P3); a worker started again in its
  // worktree may be the caller's semi-auto batch's own (P4).
  const where = args['where'] ?? (args['item'] === undefined ? 'folder' : 'new_worktree');
  const joins = args['item'] !== undefined && where === 'new_worktree' && repo.path === me.repoPath;
  const restart =
    where === 'worktree' && typeof args['branch'] === 'string' && repo.path === me.repoPath
      ? ({ kind: 'restart', branches: [args['branch'].trim()] } as const)
      : undefined;
  const item = typeof args['item'] === 'string' ? args['item'].trim() : '';
  return ask(
    actions,
    me,
    joins
      ? whileStarting(
          actions,
          me,
          () => [item],
          withModeTick(actions, me, spec, repo.issues === true),
        )
      : spec,
    restart,
  );
}

/**
 * Sprint 7.6 (P3): a start that starts the caller's batch carries its mode, pre-set from the repo's mode, else the
 * global default, in a band with what it lets the lead do. Confirmed in semi-auto or full-auto, the batch the caller
 * now leads keeps that mode, and the outcome says so. A start that widens a running batch carries none. Sprint 7.4
 * (P3; P2's look D): a menu of the three modes, sent as two choices (`modeOfChoices`), and a table.
 */
function withModeTick(
  actions: ActionModel,
  me: DirectoryEntry,
  spec: AskSpec,
  issues: boolean, // T5-155: the repo's *Issues*, which a full-auto merge needs
): AskSpec {
  const mode = actions.startMode?.(me.id, me.repoPath);
  if (mode === undefined) return spec;
  return {
    ...spec,
    choices: [
      ...(spec.choices ?? []),
      {
        id: SEMI_AUTO_CHOICE,
        label: MODE_LABELS['semi-auto'],
        on: mode.preset !== 'manual',
      },
      { id: FULL_AUTO_CHOICE, label: MODE_LABELS['full-auto'], on: mode.preset === 'full-auto' },
    ],
    band: {
      semi: SEMI_AUTO_CHOICE,
      full: FULL_AUTO_CHOICE,
      rows: MODE_TABLE,
      still: MODES_STILL,
      ...(issues ? {} : { issuesOff: ISSUES_OFF_BAND }), // T5-155
    },
    act: async (choices, how) => {
      const outcome = await spec.act(choices, how);
      const chosen = modeOfChoices(choices);
      if (chosen === 'manual') return outcome;
      const kept = (await actions.setMode?.(me.repoPath, me.id, chosen)) === true;
      const line = keptLine(chosen, kept, issues);
      return outcome === undefined ? line : `${outcome}\n${line}`;
    },
  };
}

/**
 * T5-155: the mode menu's plain line when the repo's *Issues* is off, shown under it in full-auto; T5-165: naming it as
 * Canopy's own.
 */
export const ISSUES_OFF_BAND = `${ISSUES_SETTING_SHOWN} is off, so a full-auto merge would stop at its first pull request: turn it on there before the merge, or choose semi-auto.`;

/**
 * What the lead is told of its batch's mode once the user confirmed its start (sprint 7.6, P3; 7.4: full-auto): the
 * mode the batch kept, which is the one chosen, or that it stays manual when no branch joined (`kept` false). T5-155:
 * a full-auto batch's line says what its merge needs.
 */
export function keptLine(chosen: BatchMode, kept: boolean, issues: boolean): string {
  if (!kept)
    return `The user chose ${chosen}, but no branch joined a batch you lead: it stays manual.`;
  const asks = `Your batch is ${chosen}, by the user's choice: your asks about it (removing its merged worktrees with their branches, ending its sessions, starting a worker again, adopt) run with no Confirm, and each outcome comes as a notice.`;
  if (chosen === 'semi-auto') return `${asks} A new item's start and the merge still ask.`;
  return `${asks} Once its train passed, call \`merge\` with no question: Canopy merges each car in order. ${mergeIssuesLine(issues)} A worker's dialog within the limit reaches you as a notice: \`propose\` an answer or pass; the user still answers. A new item's start still asks.`;
}

// T5-133: a `batch` or `train` read just after a start's *Confirm* listed only the sessions started so far, and the
// mode before the tick applied (both batches of 2026-12-16): the batch hears the confirmed list and tick first.

/**
 * A start that joins `me`'s batch, told to the batch as it's confirmed: the ticked rows' branches (or items), from
 * `names`, and its mode when it carries one (sprint 7.4: three); and told again once its sessions started or failed.
 */
function whileStarting(
  actions: ActionModel,
  me: DirectoryEntry,
  names: (choices: ReadonlySet<string>) => readonly string[],
  spec: AskSpec,
): AskSpec {
  const ticked = spec.choices?.some((c) => c.id === SEMI_AUTO_CHOICE) === true;
  return {
    ...spec,
    act: async (choices, how) => {
      const mode = ticked ? modeOfChoices(choices) : undefined;
      actions.startConfirmed?.(me.repoPath, me.id, names(choices), mode);
      try {
        return await spec.act(choices, how);
      } finally {
        actions.startEnded?.(me.repoPath, me.id);
      }
    },
  };
}

// Sprint 7.3 (P3, P4): Canopy's own session belongs to no repo, starts a repo's lead and never is one.

/** What Canopy's own session is told when its start names no repo. */
const NAME_A_REPO =
  "Canopy's own session belongs to no repo: name the repo to start in with `repo`, its name or folder.";

/**
 * Why Canopy's own session may not start `prompt` in `repo`, or undefined: a workflow command (`/canopy:…`) in a repo
 * whose *Workflow plugin* is off wouldn't run there.
 */
function pluginProblem(me: DirectoryEntry, repo: ApiRepo, prompt: unknown): string | undefined {
  if (me.canopy !== true || typeof prompt !== 'string') return undefined;
  if (!prompt.trim().startsWith('/canopy:') || repo.workflow === true) return undefined;
  return `${repo.name}'s Workflow plugin is off, so ${prompt.trim().split(/\s/)[0] ?? ''} wouldn't run there: nothing was asked. The user turns it on in Canopy's Settings.`;
}

/**
 * T5-134 (#222): why `prompt` wouldn't run in `repo`, whose sessions get Canopy's workflow plugin: a `/canopy:` name
 * none of its skills has, refused for every caller with the nearest skill. Its session would start, then stop on
 * Claude Code's `Unknown command` with nothing telling the asker. A repo with the plugin off isn't checked: its sessions
 * get no plugin of Canopy's, and Canopy's own session is refused there already (`pluginProblem`).
 */
function skillProblem(world: ActionToolsWorld, repo: ApiRepo, prompt: unknown): string | undefined {
  if (repo.workflow !== true) return undefined;
  return unknownSkill(prompt, world.skills ?? workflowSkills());
}

/**
 * Why a start of `/canopy:batch` in `repo` is refused while the repo's lead runs (T5-100), or is closed with branches
 * of its batch still to merge (T5-102), naming it; undefined otherwise. A second session for a batch leads nothing
 * then (`join`), so the start is never asked: 7.3 put a line on its row, which a `start_sessions` row folds away, and
 * the maintainer chose a refusal (2026-12-14). A closed lead with nothing left to merge refuses nothing: the start's
 * ask takes over from it (T5-59).
 */
function secondLead(actions: ActionModel, repo: ApiRepo, prompt: unknown): string | undefined {
  if (typeof prompt !== 'string' || !/^\/canopy:batch(\s|$)/.test(prompt.trim())) return undefined;
  const lead = actions.runningLead?.(repo.path);
  if (lead !== undefined)
    return `${lead} leads ${repo.name}'s batch and runs now, and a second session for a batch would lead nothing while it runs. Message ${lead} instead, or ask the user, who can end it or pick *No lead* on its card first.`;
  const closed = actions.closedLead?.(repo.path);
  if (closed === undefined) return undefined;
  const branches = `${String(closed.left)} branch${closed.left === 1 ? '' : 'es'}`;
  return `${closed.name} leads ${repo.name}'s batch and is closed with ${branches} of it still to merge, and a second session for a batch would lead nothing until they merge. Ask the user, who can reopen ${closed.name}, or pick *No lead* on its card first.`;
}

/** The caller's entry and repo, or why there's none. */
async function callerAndRepo(
  world: ActionToolsWorld,
  caller: string,
): Promise<{ me: DirectoryEntry; repo: ApiRepo; actions: ActionModel } | string> {
  const actions = world.actions;
  if (actions === undefined) return NO_ASKS;
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return "Canopy doesn't know this session.";
  const repo = (await world.repos()).find((r) => r.path === me.repoPath);
  if (repo === undefined) return "Canopy doesn't know your repo.";
  return { me, repo, actions };
}

/**
 * Makes the ask, or runs it now when the caller's semi-auto (or full-auto) batch covers `scope` (sprint 7.6, P4), in
 * that batch's own mode (T5-154). `copies`, a removal's changed local copies (T5-54, as `<branch>: <path>`), keep it
 * waiting for the user's *Confirm* all the same, and its answer says so (T5-159).
 */
function ask(
  actions: ActionModel,
  me: DirectoryEntry,
  spec: AskSpec,
  scope?: SemiAutoScope, // sprint 7.6, P4
  copies: readonly string[] = [],
): ToolAnswer {
  const caller = { sessionId: me.id, name: shownName(me), repoPath: me.repoPath };
  const mode = scope === undefined ? undefined : actions.semiAuto?.(me.id, me.repoPath, scope);
  if (mode !== undefined && copies.length === 0)
    return runSemiAuto(actions.asks, caller, spec, mode);
  const added = actions.asks.add(caller, spec);
  if (added.kind === 'refused') return { kind: 'error', message: added.reason };
  return { kind: 'ok', value: asked(spec, mode === undefined ? undefined : { mode, copies }) };
}

async function removeWorktree(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const spec = await removeAsk(found.actions.remove, found.repo, args['branch']);
  if (typeof spec === 'string') return { kind: 'error', message: spec };
  const branch = typeof args['branch'] === 'string' ? args['branch'].trim() : '';
  // T5-54: a changed local copy is the user's to decide, so no semi-auto batch runs it with no Confirm; T5-159: and
  // its answer names the copy.
  return ask(
    found.actions,
    found.me,
    spec,
    { kind: 'remove', branches: [branch] },
    spec.differing.map((p) => `${branch}: ${p}`),
  ); // 7.6, P4
}

async function endSession(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const { me, actions } = found;
  const target = endTarget(world, me, args['session']);
  if (typeof target === 'string') return { kind: 'error', message: target };
  const name = shownName(target);
  const self = target.id === me.id;
  return ask(
    actions,
    me,
    {
      kind: 'end_session',
      title: self ? `End ${name}, the session asking` : `End ${name}`,
      details: [`On ${target.branch ?? 'no branch'}, in ${shownFolder(target.folder)}`],
      notes: ['Its shells end with it. Its conversation can be resumed later.'],
      act: async (_on, how?: AskHow) => {
        if (!world.sessions().some((s) => s.id === target.id))
          throw new Error(`${name} isn't running any more`);
        const waiting = await endFor(actions, me.id, target.id, how); // sprint 5.24, P7; T5-104
        // A session that ended itself gets no notice: it would wait for its reopening.
        return self ? undefined : `${ranBy(how)}: ${name} is ended.${waiting}`;
      },
    },
    { kind: 'end', sessionIds: [target.id] }, // sprint 7.6, P4
  );
}

/**
 * The running session of the caller's repo that `wanted` names, or why there's none: by id, by the name it's shown by
 * (its name, else *Session N*), or by its label, as `message`'s `to` takes it (T5-23).
 */
function endTarget(
  world: ActionToolsWorld,
  me: DirectoryEntry,
  wantedArg: unknown,
): DirectoryEntry | string {
  const wanted = typeof wantedArg === 'string' ? wantedArg.trim() : '';
  if (wanted === '') return 'Name the session: `session`, its id, name or label, or `you`.';
  if (wanted === 'you') return me;
  const mine = world.sessions().filter((s) => s.repoPath === me.repoPath);
  const byId = mine.find((s) => s.id === wanted);
  const byName = mine.filter((s) => shownName(s) === wanted || s.label === wanted);
  const target = byId ?? (byName.length === 1 ? byName[0] : undefined);
  if (target !== undefined) return target;
  return byName.length > 1
    ? `More than one session in your repo is named ${wanted}: give its id.`
    : `No session running in your repo is ${wanted}. The sessions tool lists them.`;
}

/** A batch's list argument, 1 to `MAX_BATCH` long, or why it isn't one (sprint 5.17, P2, P7a). */
function batchList(value: unknown, name: string): readonly unknown[] | string {
  if (!Array.isArray(value) || value.length === 0)
    return `\`${name}\` is a list of 1 to ${String(MAX_BATCH)}.`;
  if (value.length > MAX_BATCH)
    return `\`${name}\` holds at most ${String(MAX_BATCH)}; ask for the rest once these are answered.`;
  return value as readonly unknown[];
}

/** A batch refused whole: every entry's problem, named by its place. */
function refused(problems: readonly string[]): ToolAnswer {
  return {
    kind: 'error',
    message: `Nothing was asked; fix these and ask again:\n${problems.join('\n')}`,
  };
}

const rowId = (n: number) => `row-${String(n + 1)}`;

/** `start_sessions` (sprint 5.17, P2): every entry checked as `start_session` checks one, or the batch is refused. */
async function startSessions(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const actions = world.actions;
  if (actions === undefined) return { kind: 'error', message: NO_ASKS };
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return { kind: 'error', message: "Canopy doesn't know this session." };
  const list = batchList(args['sessions'], 'sessions');
  if (typeof list === 'string') return { kind: 'error', message: list };
  const all = await world.repos();
  const problems: string[] = [];
  /** Each checked entry with its place in the batch, as the user and the caller number them. */
  const entries: {
    readonly n: number;
    readonly entry: StartEntry;
    readonly repoPath: string; // sprint 7.6
  }[] = [];
  for (const [n, raw] of list.entries()) {
    const at = `Entry ${String(n + 1)}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      problems.push(`${at}: not an object with \`where\`, \`branch\` or \`item\`, and \`prompt\`.`);
      continue;
    }
    const e = raw as Record<string, unknown>;
    const wanted = e['repo'];
    if (wanted !== undefined && typeof wanted !== 'string') {
      problems.push(`${at}: \`repo\` is a name or folder.`);
      continue;
    }
    if (me.canopy === true && wanted === undefined) {
      problems.push(`${at}: ${NAME_A_REPO}`); // 7.3
      continue;
    }
    const repo = findRepo(all, wanted ?? me.repoPath);
    if (typeof repo === 'string' || repo.missing === true) {
      problems.push(`${at}: ${typeof repo === 'string' ? repo : `${repo.name}'s folder is gone.`}`);
      continue;
    }
    const plugin =
      pluginProblem(me, repo, e['prompt']) ?? // 7.3, P4
      skillProblem(world, repo, e['prompt']); // T5-134
    if (plugin !== undefined) {
      problems.push(`${at}: ${plugin}`);
      continue;
    }
    const second = secondLead(actions, repo, e['prompt']); // T5-100
    if (second !== undefined) {
      problems.push(`${at}: ${second}`);
      continue;
    }
    const entry = await checkStart(
      actions.start,
      repo,
      { where: e['where'], branch: e['branch'], item: e['item'], prompt: e['prompt'] },
      caller,
    );
    if (typeof entry === 'string') problems.push(`${at}: ${entry}`);
    else entries.push({ n, entry, repoPath: repo.path }); // 7.6: its repo
  }
  // Two new worktrees can't share a branch or a folder: the second would fail at Confirm.
  const seen = new Map<string, number>();
  // T5-32: nor can two entries start in one existing worktree, which would put two sessions there from one ask.
  const into = new Map<string, number>();
  for (const { n, entry } of entries) {
    if (entry.where === 'worktree') {
      const first = into.get(entry.folder);
      if (first !== undefined)
        problems.push(
          `Entries ${String(first + 1)} and ${String(n + 1)} both start a session in the worktree ${entry.folder}.`,
        );
      else into.set(entry.folder, n);
      continue;
    }
    if (entry.where !== 'new_worktree') continue;
    for (const key of [`branch ${entry.branch ?? ''}`, `folder ${entry.folder}`]) {
      const first = seen.get(key);
      if (first !== undefined)
        problems.push(`Entries ${String(first + 1)} and ${String(n + 1)} both make the ${key}.`);
      else seen.set(key, n);
    }
  }
  if (problems.length > 0) return refused(problems);
  // Sprint 7.6: a plan item in the caller's repo may start its batch (P3); workers started again in their worktrees
  // may be its semi-auto batch's own (P4).
  const joins = entries.some((e) => e.entry.joinsBatch === true && e.repoPath === me.repoPath);
  const restarts = entries.every((e) => e.entry.where === 'worktree' && e.repoPath === me.repoPath)
    ? ({ kind: 'restart', branches: entries.map((e) => e.entry.branch ?? '') } as const)
    : undefined;
  const title = `Start ${String(entries.length)} session${entries.length === 1 ? '' : 's'}`;
  const rows: RowAction[] = entries.map(({ entry }, n) => ({
    row: {
      id: rowId(n),
      title: entry.title,
      details: entry.details,
      ...(entry.prompt === undefined ? {} : { prompt: entry.prompt }),
      // Sprint 5.24 (P10): a merged copy on `origin` gets the row's own tick, off.
      choices:
        entry.originTick === undefined
          ? []
          : [{ id: `${rowId(n)}-${DELETE_ORIGIN}`, label: entry.originTick, on: false }],
    },
    act: async (choices) => `${await entry.start(choices.has(`${rowId(n)}-${DELETE_ORIGIN}`))}.`,
  }));
  const spec: AskSpec = {
    kind: 'start_sessions',
    title,
    details: ['Untick any you don’t want: nothing is made for it.'],
    notes: [
      'Each first command is its Claude’s own prompt at start, once its worktree’s setup script, if any, has passed.',
    ],
    rows: rows.map((r) => r.row),
    act: (choices, how) => actOnRows(title, rows, choices, how),
  };
  // T5-133: the ticked rows whose branches join the caller's batch.
  const joining = (choices: ReadonlySet<string>): string[] =>
    entries.flatMap(({ entry, repoPath }, n) =>
      choices.has(rowId(n)) && entry.joinsBatch === true && repoPath === me.repoPath
        ? [entry.branch ?? '']
        : [],
    );
  return ask(
    actions,
    me,
    joins
      ? whileStarting(
          actions,
          me,
          joining,
          withModeTick(actions, me, spec, all.find((r) => r.path === me.repoPath)?.issues === true),
        )
      : spec,
    restarts,
  );
}

/** `remove_worktrees` (sprint 5.17, P7a): each checked as `remove_worktree` checks one, or the batch is refused. */
async function removeWorktrees(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const list = batchList(args['branches'], 'branches');
  if (typeof list === 'string') return { kind: 'error', message: list };
  const problems: string[] = [];
  const entries: RemoveEntry[] = [];
  for (const [n, branch] of list.entries()) {
    const at = `${String(n + 1)} (${String(branch)})`;
    if (list.indexOf(branch) !== n) {
      problems.push(`${at}: named twice.`);
      continue;
    }
    const entry = await checkRemove(found.actions.remove, found.repo, branch);
    if (typeof entry === 'string') problems.push(`${at}: ${entry}`);
    else entries.push(entry);
  }
  if (problems.length > 0) return refused(problems);
  const title = `Remove ${String(entries.length)} worktree${entries.length === 1 ? '' : 's'} of ${found.repo.name}`;
  const rows: RowAction[] = entries.map((entry, n) => {
    // A row's choices carry its id: `row-1:delete-branch`, `row-1:delete-remote` (T5-56).
    const own = (id: string) => `${rowId(n)}:${id}`;
    return {
      row: {
        id: rowId(n),
        title: entry.title,
        details: [...entry.details, ...entry.notes],
        choices: entry.choices.map((c) => ({ ...c, id: own(c.id) })),
      },
      act: (choices, how) =>
        entry.remove(
          new Set(entry.choices.filter((c) => choices.has(own(c.id))).map((c) => c.id)),
          how, // T5-104
        ),
    };
  });
  return ask(
    found.actions,
    found.me,
    {
      kind: 'remove_worktrees',
      title,
      details: ['Untick any to keep it.'],
      notes: REMOVE_NOTES,
      rows: rows.map((r) => r.row),
      act: (choices, how) => actOnRows(title, rows, choices, how),
    },
    { kind: 'remove', branches: entries.map((e) => e.branch) },
    // T5-54: a changed local copy in any row keeps the whole ask waiting for the user's Confirm; T5-159: named.
    entries.flatMap((e) => e.differing.map((p) => `${e.branch}: ${p}`)),
  ); // sprint 7.6, P4
}

/** `end_sessions` (sprint 5.17, P7a): each found as `end_session` finds one, or the batch is refused; you end last. */
async function endSessions(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const { me, actions } = found;
  const list = batchList(args['sessions'], 'sessions');
  if (typeof list === 'string') return { kind: 'error', message: list };
  const problems: string[] = [];
  const targets: DirectoryEntry[] = [];
  for (const [n, wanted] of list.entries()) {
    const target = endTarget(world, me, wanted);
    if (typeof target === 'string') problems.push(`${String(n + 1)}: ${target}`);
    else if (targets.some((t) => t.id === target.id))
      problems.push(`${String(n + 1)}: ${shownName(target)} is named twice.`);
    else targets.push(target);
  }
  if (problems.length > 0) return refused(problems);
  // The asker ends last, so the others are done before it goes.
  targets.sort((a, b) => Number(a.id === me.id) - Number(b.id === me.id));
  const title = `End ${String(targets.length)} session${targets.length === 1 ? '' : 's'}`;
  const rows: RowAction[] = targets.map((target, n) => {
    const name = shownName(target);
    return {
      row: {
        id: rowId(n),
        title: target.id === me.id ? `${name}, the session asking` : name,
        details: [`On ${target.branch ?? 'no branch'}, in ${shownFolder(target.folder)}`],
        choices: [],
      },
      act: async (_on, how) => {
        if (!world.sessions().some((s) => s.id === target.id))
          throw new Error(`${name} isn't running any more`);
        return `${name} is ended.${await endFor(actions, me.id, target.id, how)}`; // sprint 5.24, P7; T5-104
      },
    };
  });
  return ask(
    actions,
    me,
    {
      kind: 'end_sessions',
      title,
      details: ['Untick any to keep it running.'],
      notes: ['Their shells end with them. Their conversations can be resumed later.'],
      rows: rows.map((r) => r.row),
      act: (choices, how) => actOnRows(title, rows, choices, how),
    },
    { kind: 'end', sessionIds: targets.map((t) => t.id) },
  ); // sprint 7.6, P4
}

async function show(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const checked = await showLink(found.actions.show, found.me, args);
  if (typeof checked === 'string') return { kind: 'error', message: checked };
  if (!found.actions.offer(caller, checked.text, checked.target))
    return { kind: 'error', message: "Canopy doesn't know this session." };
  return {
    kind: 'ok',
    value: { shown: 'in your Messages tab in Canopy: it opens when the user clicks it' },
  };
}

async function rename(
  world: ActionToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const found = await callerAndRepo(world, caller);
  if (typeof found === 'string') return { kind: 'error', message: found };
  const problem = nameProblem(
    args['name'],
    takenNames(world.sessions(), found.me.repoPath, caller),
  );
  if (problem !== undefined) return { kind: 'error', message: problem };
  const name = (args['name'] as string).trim();
  await found.actions.rename(caller, name);
  return { kind: 'ok', value: { name } };
}

/** Runs an action tool; undefined when `name` isn't one. */
export function callActionTool(
  world: ActionToolsWorld,
  caller: string,
  name: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> | undefined {
  switch (name) {
    case 'start_session':
      return startSession(world, caller, args);
    case 'start_sessions':
      return startSessions(world, caller, args); // 5.17
    case 'remove_worktree':
      return removeWorktree(world, caller, args);
    case 'remove_worktrees':
      return removeWorktrees(world, caller, args); // 5.17
    case 'end_sessions':
      return endSessions(world, caller, args); // 5.17
    case 'end_session':
      return endSession(world, caller, args);
    case 'show':
      return show(world, caller, args);
    case 'rename_session':
      return rename(world, caller, args);
    default:
      return undefined;
  }
}

/**
 * The session API's tools. The read tools (sprint 5.4, P3) are each answered by main from what it already holds: the
 * sessions, the repos Canopy knows, and any known repo's plan as *Plans* shows it. No tool takes a path to read, and
 * none returns more than the sidebar and *Plans* show (ADR 0013).
 *
 * `message` (sprint 5.6, ADR 0022) sends: main applies the trust rule (one repo goes, another repo waits for the user,
 * a closed session's waits for its reopening) and keeps the log. Nothing here writes a file or starts a session.
 */
import type { SessionState } from '../../shared/api';
import { type SessionNaming, shownName } from '../../shared/label';
import type { KeyedPlanPath, PlanSource, PlanSprint, RepoPlan } from '../../shared/plan';
import type { DirectoryEntry } from './directory';
import { BATCH_TOOLS, callBatchTool, type BatchModel } from './batch-tools'; // sprint 5.7
import { ACTION_TOOLS, callActionTool, type ActionModel } from './action-tools'; // sprint 5.11
import { PROPOSE_TOOL } from './propose-tool'; // sprint 7.4

/** A repo Canopy knows, as the API needs it. */
export interface ApiRepo {
  readonly name: string;
  readonly path: string;
  readonly plan: PlanSource;
  /** Its plans beyond the first, each with its key (sprint 5.13). */
  readonly morePlans?: readonly KeyedPlanPath[];
  /** Its folder is gone. */
  readonly missing?: true;
  /** Its sessions load Canopy's workflow plugin (sprint 5.3); read by Canopy's own session's starts (sprint 7.3). */
  readonly workflow?: boolean;
  /** Its *Issues* setting (ADR 0020), which a full-auto merge needs: said at a batch's start and in `batch` (T5-155). */
  readonly issues?: boolean;
}

/** A session saved but not running (sprint 5.6): a message to it is queued. */
export interface ApiClosedSession {
  readonly id: string;
  readonly name?: string;
  readonly label: string;
  /** Its *Session N* (T5-23). */
  readonly number?: number;
  readonly repoPath: string;
  readonly folder: string;
  readonly branch?: string;
}

/** What `message` answers (sprint 5.6), from main's message rules. */
export type MessageAnswer = ToolAnswer;

/** Where the tools read from: main's own state. */
export interface ApiModel {
  sessions(): readonly DirectoryEntry[];
  /** The sessions saved and not running, as the sidebar lists them (sprint 5.6). */
  closed(): readonly ApiClosedSession[];
  /** Sends a message from `caller` (sprint 5.6, ADR 0022). */
  message(caller: string, to: unknown, text: unknown): Promise<MessageAnswer>;
  repos(): Promise<readonly ApiRepo[]>;
  /**
   * A repo's plan across its open branches, read now: its first, or the one `key` names (sprint 5.13); undefined
   * when its source is off or no plan has that key.
   */
  plan(repoPath: string, key?: string): Promise<RepoPlan | undefined>;
  /** Each repo's merge order (sprint 5.7); undefined until it's loaded. */
  batch?(): BatchModel | undefined;
  /** The asks and what the action tools act with (sprint 5.11); undefined until they're loaded. */
  actions?(): ActionModel | undefined;
  /** Sprint 7.4 (P5): a full-auto lead's proposal on a worker's dialog (`FlyShadow.propose`). */
  propose?(
    caller: string,
    args: Readonly<Record<string, unknown>>,
  ): { kind: 'ok'; value: unknown } | { kind: 'error'; message: string };
}

/** An MCP tool, as `tools/list` describes it. */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly annotations: {
    readonly readOnlyHint: boolean;
    readonly destructiveHint?: boolean;
    readonly openWorldHint: false;
  };
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

export const TOOLS: readonly ToolDefinition[] = [
  {
    name: 'sessions',
    description:
      'Lists every Claude Code session Canopy runs now, in any repo: its name and label, repo, folder, branch, the ' +
      "plan item it was started from (with its plan's key, for a plan other than its repo's first), its light as Canopy's window shows it (idle: no turn yet; working; " +
      "background; needs you; finished: a turn ended the user hasn't looked at; seen: one they have) and its pull " +
      "request. The calling session is marked `you`, and each repo's lead `lead`, whether or not its batch has a " +
      'branch yet. Then the sessions saved but not running, marked `closed`: a message to one waits until the user ' +
      'reopens it.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
  {
    name: 'repos',
    description:
      'Lists the repos Canopy knows: name, folder, and whether each has a plan Canopy reads (its plan source). A ' +
      "repo may keep more than one plan: `morePlans` lists the others, each with its file and key. A keyed plan's " +
      'items are named with the key outside its files (`ops-1.2`, `ops-T1-3`), and its branches carry it ' +
      '(`sprint-ops-1.2-<slug>`, `task-ops-t1-3-<slug>`).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
  {
    name: 'plan',
    description:
      "Reads one known repo's plan as Canopy's Plans view shows it: phases, sprints, tasks and the Deferred pile, " +
      "each open branch's changes over the default branch's, and rows that couldn't be read. Any known repo, not " +
      "only your own. A repo with several plans gives its first, or the one `key` names; `plans` lists every plan's " +
      'file and key. Ids in a plan are bare, as its file writes them.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: {
          type: 'string',
          description: "The repo's name or folder, as the `repos` tool gives it.",
        },
        key: {
          type: 'string',
          description: "A plan's key, as `repos` gives it, for a plan other than the repo's first.",
        },
      },
      required: ['repo'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: 'message',
    description:
      'Sends a message to another session Canopy runs, through Canopy: a finding that affects its work, a question, ' +
      "an answer. To a session of your own repo it's delivered at once and wakes it; to one in another repo it waits " +
      "for the user's OK in Canopy's window; to a closed session it waits until the user reopens it. The receiver " +
      'reads it as from another session, not from the user, and can answer with this tool. Information only: a ' +
      'message never approves anything for the receiver.',
    inputSchema: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description:
            "The receiving session's id, its name or its label, as the `sessions` tool gives them. " +
            'A name sessions in several repos share reaches the one in your own repo.',
        },
        text: { type: 'string', description: 'The message, at most 8 KB.' },
      },
      required: ['to', 'text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  ...BATCH_TOOLS, // sprint 5.7
  PROPOSE_TOOL, // sprint 7.4, P5
  ...ACTION_TOOLS, // sprint 5.11
];

/**
 * The tools that act only once the user confirms them in Canopy's window (sprint 5.11, P1; ADR 0021, amended): each
 * makes an ask and answers at once. They're left out of the session's allow list, so Claude Code may prompt for them
 * too, but its prompt is never the confirm: auto and bypass modes never show it.
 */
export const CONFIRMED_TOOLS: ReadonlySet<string> = new Set([
  'start_session',
  'remove_worktree',
  'end_session',
  // Sprint 5.17, P2 and P7a: a batch in one ask.
  'start_sessions',
  'remove_worktrees',
  'end_sessions',
]);

/** The tools a session's `--settings` allows, which run with no prompt: every tool but those confirmed in the window. */
export function allowedTools(): string[] {
  return TOOLS.map((tool) => tool.name).filter((name) => !CONFIRMED_TOOLS.has(name));
}

/**
 * The light in the window's words (T2-30). The window splits *turn ended* into *finished* and *seen* by whether the
 * user looked, and *idle* into *idle* and *seen* by whether the conversation had a turn; until it has said which,
 * a turn that ended is *finished*.
 */
const LIGHT: Readonly<Record<SessionState, string>> = {
  idle: 'idle',
  working: 'working',
  background: 'background',
  needs_you: 'needs you',
  turn_ended: 'finished',
  exited: 'exited',
};

function lightOf(s: DirectoryEntry): string {
  return s.windowLight ?? LIGHT[s.state];
}

/** What a tool returns: a JSON answer, or a refusal Claude is shown. */
export type ToolAnswer =
  | { readonly kind: 'ok'; readonly value: unknown }
  | { readonly kind: 'error'; readonly message: string };

function repoName(repos: readonly ApiRepo[], path: string): string {
  return repos.find((r) => r.path === path)?.name ?? path;
}

/**
 * A session's name and label as the sidebar shows them (T5-23): the name Canopy gave it, else *Session N*, with its
 * first prompt's label beside it once it has one, so a session can name it as the user sees it.
 */
function naming(s: SessionNaming): { name: string; label?: string } {
  return { name: shownName(s), ...(s.label === undefined ? {} : { label: s.label }) };
}

async function sessions(model: ApiModel, caller: string): Promise<ToolAnswer> {
  const repos = await model.repos();
  const running = model.sessions();
  // T5-100: the repo's lead is marked, running or closed, so no session takes an empty batch for a repo with none.
  const batch = model.batch?.();
  const leads = (repoPath: string, id: string) =>
    batch?.leadOf(repoPath)?.id === id ? { lead: true } : {};
  const runningIds = new Set(running.map((s) => s.id));
  // Sprint 5.6: the saved sessions not running, as the sidebar lists them, so a message can name one.
  const closed = model
    .closed()
    .filter((s) => !runningIds.has(s.id))
    .map((s) => ({
      id: s.id,
      closed: true,
      ...naming(s),
      repo: repoName(repos, s.repoPath),
      repoFolder: s.repoPath,
      folder: s.folder,
      ...(s.branch === undefined ? {} : { branch: s.branch }),
      ...leads(s.repoPath, s.id),
    }));
  return {
    kind: 'ok',
    value: {
      sessions: running.map((s) => ({
        id: s.id,
        ...(s.id === caller ? { you: true } : {}),
        ...naming(s),
        // Sprint 7.3 (P3): Canopy's own session belongs to no repo.
        ...(s.canopy === true
          ? { canopy: true }
          : { repo: repoName(repos, s.repoPath), repoFolder: s.repoPath }),
        folder: s.folder,
        ...(s.branch === undefined ? {} : { branch: s.branch }),
        ...(s.item === undefined ? {} : { item: s.item }),
        ...(s.canopy === true ? {} : leads(s.repoPath, s.id)),
        light: lightOf(s),
        ...(s.pullRequest === undefined
          ? {}
          : {
              pullRequest: {
                number: s.pullRequest.number,
                kind: s.pullRequest.kind,
                ...(s.pullRequest.reviewState === undefined
                  ? {}
                  : { reviewState: s.pullRequest.reviewState }),
                ...(s.pullRequest.url === undefined ? {} : { url: s.pullRequest.url }),
              },
            }),
      })),
      ...(closed.length === 0 ? {} : { closed }),
    },
  };
}

async function repos(model: ApiModel): Promise<ToolAnswer> {
  return {
    kind: 'ok',
    value: {
      repos: (await model.repos()).map((r) => ({
        name: r.name,
        folder: r.path,
        plan:
          r.plan.kind === 'canopy' ? { source: 'canopy', path: r.plan.path } : { source: 'none' },
        // Sprint 5.13: listed only while the source is on, as Canopy reads them only then.
        ...(r.plan.kind === 'canopy' && (r.morePlans?.length ?? 0) > 0
          ? { morePlans: r.morePlans?.map((p) => ({ path: p.path, key: p.key })) }
          : {}),
        ...(r.missing === true ? { missing: true } : {}),
      })),
    },
  };
}

/** The repo `wanted` names: its folder, else its name when only one repo has it. */
export function findRepo(all: readonly ApiRepo[], wanted: string): ApiRepo | string {
  const byPath = all.find((r) => r.path === wanted);
  if (byPath !== undefined) return byPath;
  const byName = all.filter((r) => r.name === wanted);
  if (byName.length === 1 && byName[0] !== undefined) return byName[0];
  if (byName.length > 1) {
    return `More than one repo is named ${wanted}: give its folder (${byName.map((r) => r.path).join(', ')}).`;
  }
  return `Canopy doesn't know a repo named ${wanted}. The repos tool lists the ones it knows.`;
}

async function plan(model: ApiModel, args: Readonly<Record<string, unknown>>): Promise<ToolAnswer> {
  const wanted = args['repo'];
  if (typeof wanted !== 'string' || wanted === '') {
    return { kind: 'error', message: 'Name a repo: `repo`, its name or folder.' };
  }
  const repo = findRepo(await model.repos(), wanted);
  if (typeof repo === 'string') return { kind: 'error', message: repo };
  // T7-60: a repo with no plan source is an answer, not a failed call, as a plan that's missing is: in the shape
  // `repos` gives it, so *Activity* draws it `ok`, not a red `error`. A bad argument above stays an error.
  if (repo.plan.kind === 'none') {
    return {
      kind: 'ok',
      value: {
        repo: repo.name,
        plan: { source: 'none' },
        reason: `${repo.name} has no plan source on: the user turns it on in Canopy's Settings.`,
      },
    };
  }
  // Sprint 5.13: a plan other than the first, by its key.
  const key = args['key'];
  if (key !== undefined && typeof key !== 'string')
    return { kind: 'error', message: '`key` is a plan’s key, as the repos tool gives it.' };
  const more = repo.morePlans ?? [];
  if (key !== undefined && !more.some((p) => p.key === key)) {
    return {
      kind: 'error',
      message:
        more.length === 0
          ? `${repo.name} has one plan, with no key: leave \`key\` out.`
          : `${repo.name} has no plan with key ${key}: its keys are ${more.map((p) => p.key).join(', ')}.`,
    };
  }
  const plans =
    more.length === 0
      ? {}
      : {
          plans: [{ path: repo.plan.path }, ...more.map((p) => ({ path: p.path, key: p.key }))],
        };
  const read = await model.plan(repo.path, key);
  if (read === undefined)
    return { kind: 'error', message: `${repo.name}'s plan couldn't be read.` };
  const keyed = key === undefined ? {} : { key };
  if (read.kind === 'missing') {
    return {
      kind: 'ok',
      value: { repo: repo.name, ...keyed, missing: read.path, reason: read.reason, ...plans },
    };
  }
  // The Changelog is history, not state: left out, as *Plans* folds it away.
  const { path, base, branches, phases, sprints, tasks, deferred, problems } = read;
  return {
    kind: 'ok',
    value: {
      kind: 'plan',
      repo: repo.name,
      path,
      ...keyed,
      ...plans,
      base,
      branches,
      phases,
      sprints: sprints.map(withoutSteps), // 7.7, P4
      tasks,
      deferred,
      problems,
    },
  };
}

/**
 * Sprint 7.7 (P4): a sprint row without its *Plan* steps, which *Fly*'s rail reads: the `plan` tool's answer stays the
 * size it was, where every step of every sprint file would add up.
 */
function withoutSteps<S extends { readonly row: PlanSprint }>(sprint: S): S {
  const progress = sprint.row.progress;
  if (progress?.steps === undefined) return sprint;
  const rest: { -readonly [K in keyof typeof progress]: (typeof progress)[K] } = { ...progress };
  delete rest.steps;
  return { ...sprint, row: { ...sprint.row, progress: rest } };
}

// Sprint 7.3 (P3): what Canopy's own session may not do. It belongs to no repo: these act on, or report for, a repo's own
// sessions and branches, which are its sessions' and its lead's.

/** The tools Canopy's own session is refused, whatever their arguments. */
const NOT_FOR_CANOPY: ReadonlySet<string> = new Set([
  'remove_worktree',
  'remove_worktrees',
  'end_session',
  'end_sessions',
  'gate',
  'merge_after',
  'show',
  'rename_session',
  'merge', // sprint 7.4: a full-auto lead's
  'propose',
]);

/** Why Canopy's own session may not call `name` so, or undefined when it may. `train` only reads for it. */
export function canopyRefusal(
  name: string,
  args: Readonly<Record<string, unknown>>,
): string | undefined {
  const action = args['action'];
  const call = NOT_FOR_CANOPY.has(name)
    ? `\`${name}\``
    : name === 'train' && action !== undefined && action !== 'read'
      ? `\`train\` \`${typeof action === 'string' ? action : 'that action'}\``
      : undefined;
  if (call === undefined) return undefined;
  return `Canopy's own session belongs to no repo: ${call} belongs to a repo's own sessions and its lead. Message the repo's lead, or ask the user.`;
}

/** Runs tool `name` for `caller`, Canopy's id for the calling session. */
export async function callTool(
  model: ApiModel,
  caller: string,
  name: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  if (model.sessions().find((s) => s.id === caller)?.canopy === true) {
    const refusal = canopyRefusal(name, args); // sprint 7.3, P3
    if (refusal !== undefined) return { kind: 'error', message: refusal };
  }
  switch (name) {
    case 'sessions':
      return sessions(model, caller);
    case 'repos':
      return repos(model);
    case 'plan':
      return plan(model, args);
    case 'message':
      return model.message(caller, args['to'], args['text']);
    case 'propose': // sprint 7.4, P5
      return (
        model.propose?.(caller, args) ?? {
          kind: 'error',
          message: 'Canopy takes no proposals here.',
        }
      );
    default:
      return (
        callBatchTool(
          {
            batch: model.batch?.(),
            asks: model.actions?.()?.asks, // sprint 5.24, P1: `train` `adopt`'s ask
            sessions: () => model.sessions(),
            repos: () => model.repos(),
          },
          caller,
          name,
          args,
        ) ?? // sprint 5.7
        callActionTool(
          {
            actions: model.actions?.(),
            sessions: () => model.sessions(),
            repos: () => model.repos(),
          },
          caller,
          name,
          args,
        ) ?? // sprint 5.11
        Promise.resolve({ kind: 'error', message: `Canopy has no tool named ${name}.` } as const)
      );
  }
}

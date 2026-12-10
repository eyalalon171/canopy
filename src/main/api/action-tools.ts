/**
 * The session API's tools that act (sprint 5.11; ADR 0021, amended). Each one checks what it can, then makes an ask
 * that waits in Canopy's window, and answers at once: nothing acts before the user's *Confirm*, whatever Claude's
 * permission mode said (plans brief, decision 12). None is in the session's allow list (`CONFIRMED_TOOLS`), and the
 * outcome reaches the caller as a notice from Canopy.
 */
import { shownName } from '../../shared/label';
import type { AskList, AskSpec } from '../asks/list';
import { startAsk, type StartWorld } from '../asks/start-session';
import type { DirectoryEntry } from './directory';
import { findRepo, type ApiRepo, type ToolAnswer, type ToolDefinition } from './tools';

/** What the action tools need from main. */
export interface ActionModel {
  readonly asks: AskList;
  readonly start: StartWorld;
}

export interface ActionToolsWorld {
  /** Undefined until the asks are loaded. */
  readonly actions: ActionModel | undefined;
  sessions(): readonly DirectoryEntry[];
  repos(): Promise<readonly ApiRepo[]>;
}

const ACTS = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

export const ACTION_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'start_session',
    description:
      "Asks the user to start a Claude Code session in Canopy: in a known repo's own folder, in a new worktree on a " +
      'new branch from the default branch, or in an existing worktree by its branch, with an optional prompt typed ' +
      "and not sent. It waits for the user's Confirm in Canopy's window; this answers at once, and the outcome comes " +
      'later as a notice from Canopy. Nothing is made unless the user confirms.',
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
            "`folder`: the repo's own folder (the default). `new_worktree`: a new worktree on a new branch, `branch`, " +
            'from the default branch. `worktree`: the existing worktree with `branch` checked out.',
        },
        branch: {
          type: 'string',
          description:
            'For `new_worktree`, the new branch; for `worktree`, the branch the worktree has checked out.',
        },
        prompt: {
          type: 'string',
          description:
            "Typed into the new session once it's ready, and not sent: the user reads it and sends it. One line, at " +
            'most 8 KiB.',
        },
      },
      additionalProperties: false,
    },
    annotations: ACTS,
  },
];

const NO_ASKS = "Canopy's asks aren't loaded.";

/** The answer a tool gives once its ask waits: nothing has happened yet. */
function asked(spec: AskSpec): { readonly waiting: string; readonly next: string } {
  return {
    waiting: `the user's OK in Canopy: ${spec.title}`,
    next: 'Nothing happens unless the user confirms. The outcome comes later as a notice from Canopy.',
  };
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
  const repo = findRepo(all, wanted ?? me.repoPath);
  if (typeof repo === 'string') return { kind: 'error', message: repo };
  if (repo.missing === true) return { kind: 'error', message: `${repo.name}'s folder is gone.` };
  const spec = await startAsk(actions.start, repo, {
    where: args['where'],
    branch: args['branch'],
    prompt: args['prompt'],
  });
  if (typeof spec === 'string') return { kind: 'error', message: spec };
  const added = actions.asks.add(
    { sessionId: caller, name: shownName(me), repoPath: me.repoPath },
    spec,
  );
  if (added.kind === 'refused') return { kind: 'error', message: added.reason };
  return { kind: 'ok', value: asked(spec) };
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
    default:
      return undefined;
  }
}

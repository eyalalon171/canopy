/**
 * The session API's batch tools (sprint 5.7, P3; ADR 0023). `batch` reads a repo's merge order as the window shows it.
 * `gate` and `merge_after` report facts about the caller's own branch, which its secret names: a gate on a commit, and
 * "my branch merges after X". Another branch is refused. Neither acts on anything: Canopy keeps them and works the
 * order out, and the merge itself still waits for the user in the session (sessions brief, decision 4).
 */
import type { RepoBatch } from '../../shared/batch';
import { shownName } from '../../shared/label';
import { itemOf } from '../batch/rule';
import type { DirectoryEntry } from './directory';
import type { ApiRepo, ToolAnswer, ToolDefinition } from './tools';

/** What the tools need of the batch (`BatchService`). */
export interface BatchModel {
  batchOf(repoPath: string): RepoBatch | undefined;
  check(repoPath: string): Promise<void>;
  report(
    repoPath: string,
    branch: string,
    kind: 'gate' | 'check',
    result: 'running' | 'passed' | 'failed',
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }>;
  mergeAfter(repoPath: string, branch: string, on: string, why: string | undefined): Promise<void>;
}

/** What the tools read beside the batch. */
export interface BatchToolsWorld {
  readonly batch: BatchModel | undefined;
  sessions(): readonly DirectoryEntry[];
  repos(): Promise<readonly ApiRepo[]>;
}

export const BATCH_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'batch',
    description:
      "Reads a repo's merge order as Canopy keeps it: each open sprint and task branch with a session, its state " +
      '(working, gating, waiting, needs-main, clear, held, merged), its place, what it waits on and why, its last gate ' +
      'and what it declared it merges after. Your own repo unless you name another. A branch is clear when its gate ' +
      'passed on its head, nothing it waits on is unmerged, and main hasn\'t moved since; "clear" is information: ' +
      'the merge still waits for the user.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: {
          type: 'string',
          description:
            "A repo's name or folder, as the `repos` tool gives it; your own when left out.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'gate',
    description:
      "Reports your branch's gate to Canopy (`pnpm ci:report` in a repo that has it): `running` when it starts, then " +
      '`passed` or `failed`, on the commit it ran on, which must be your branch\'s head. `kind: "check"` reports a ' +
      'passed `pnpm check` on the head instead, which keeps an earlier gate when only Markdown came after it. Your ' +
      'own branch only.',
    inputSchema: {
      type: 'object',
      properties: {
        result: { type: 'string', enum: ['running', 'passed', 'failed'] },
        commit: { type: 'string', description: "The commit it ran on: your branch's head." },
        kind: {
          type: 'string',
          enum: ['gate', 'check'],
          description: '`gate` (the default) or `check`.',
        },
        branch: { type: 'string', description: 'Your own branch; any other is refused.' },
      },
      required: ['result', 'commit'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'merge_after',
    description:
      'Declares that your branch merges after another, with the reason (a shared file, an overlap, a finding), or ' +
      'drops that. Canopy keeps your branch from clear until the other merges, and says so in the window. Name the ' +
      'other by its plan item (`2.14`, `T5-5`) or its branch. Your own branch only.',
    inputSchema: {
      type: 'object',
      properties: {
        after: { type: 'string', description: 'The plan item or branch yours merges after.' },
        reason: { type: 'string', description: 'Why; needed unless `drop` is true.' },
        drop: { type: 'boolean', description: 'True to drop the declaration.' },
        branch: { type: 'string', description: 'Your own branch; any other is refused.' },
      },
      required: ['after'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
];

const NO_BATCH = "Canopy's batch isn't running.";

/** The calling session's repo and branch, when its branch is a sprint or task branch; else why not. */
function own(
  world: BatchToolsWorld,
  caller: string,
  named: unknown,
): { repoPath: string; branch: string } | string {
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return "Canopy doesn't know this session.";
  const branch = me.branch;
  if (branch === undefined || !/^(sprint|task)-/.test(branch)) {
    return `Your session is on ${branch ?? 'no branch'}: only a sprint or task branch (sprint-…, task-…) is in a batch.`;
  }
  if (named !== undefined && named !== branch) {
    return `You can only report for your own branch, ${branch}, not ${typeof named === 'string' ? named : 'that'}.`;
  }
  return { repoPath: me.repoPath, branch };
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

async function readBatch(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  if (world.batch === undefined) return { kind: 'error', message: NO_BATCH };
  const repos = await world.repos();
  const wanted = text(args['repo']);
  let repo: ApiRepo | undefined;
  if (wanted === undefined) {
    const me = world.sessions().find((s) => s.id === caller);
    repo = repos.find((r) => r.path === me?.repoPath);
    if (repo === undefined) return { kind: 'error', message: "Canopy doesn't know your repo." };
  } else {
    const byName = repos.filter((r) => r.path === wanted || r.name === wanted);
    if (byName.length > 1) {
      return { kind: 'error', message: `More than one repo is named ${wanted}: give its folder.` };
    }
    repo = byName[0];
    if (repo === undefined) {
      return { kind: 'error', message: `Canopy doesn't know a repo named ${wanted}.` };
    }
  }
  await world.batch.check(repo.path);
  const batch = world.batch.batchOf(repo.path);
  if (batch === undefined || batch.branches.length === 0) {
    return {
      kind: 'ok',
      value: {
        repo: repo.name,
        branches: [],
        note: 'No batch: no open sprint or task branch with a session, or no origin to merge into.',
      },
    };
  }
  const names = new Map(world.sessions().map((s) => [s.id, shownName(s)]));
  return {
    kind: 'ok',
    value: {
      repo: repo.name,
      base: batch.base,
      baseCommit: batch.baseSha,
      branches: batch.branches.map((b) => ({
        ...b,
        sessions: b.sessionIds.map((id) => ({
          id,
          ...(names.has(id) ? { name: names.get(id) } : {}),
          ...(id === caller ? { you: true } : {}),
        })),
        sessionIds: undefined,
      })),
    },
  };
}

async function gate(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  if (world.batch === undefined) return { kind: 'error', message: NO_BATCH };
  const mine = own(world, caller, args['branch']);
  if (typeof mine === 'string') return { kind: 'error', message: mine };
  const result = args['result'];
  if (result !== 'running' && result !== 'passed' && result !== 'failed') {
    return { kind: 'error', message: '`result` is running, passed or failed.' };
  }
  const kind = args['kind'] ?? 'gate';
  if (kind !== 'gate' && kind !== 'check')
    return { kind: 'error', message: '`kind` is gate or check.' };
  const commit = text(args['commit']);
  if (commit === undefined)
    return { kind: 'error', message: "Name the commit: `commit`, your branch's head." };
  const answer = await world.batch.report(mine.repoPath, mine.branch, kind, result, commit);
  if (answer.kind === 'error') return answer;
  const now = world.batch.batchOf(mine.repoPath)?.branches.find((b) => b.branch === mine.branch);
  return {
    kind: 'ok',
    value: {
      branch: mine.branch,
      kept: { kind, result, commit: answer.sha },
      ...(now === undefined ? {} : { state: now.state, reason: now.reason }),
    },
  };
}

async function mergeAfter(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  if (world.batch === undefined) return { kind: 'error', message: NO_BATCH };
  const mine = own(world, caller, args['branch']);
  if (typeof mine === 'string') return { kind: 'error', message: mine };
  const after = text(args['after']);
  if (after === undefined)
    return { kind: 'error', message: 'Name what yours merges after: `after`.' };
  const drop = args['drop'] === true;
  const reason = text(args['reason']);
  if (!drop && reason === undefined) {
    return { kind: 'error', message: 'Say why: `reason` (a shared file, an overlap, a finding).' };
  }
  if (!drop && (after === mine.branch || after === itemOf(mine.branch))) {
    return { kind: 'error', message: "That's your own branch." };
  }
  await world.batch.mergeAfter(mine.repoPath, mine.branch, after, drop ? undefined : reason);
  const now = world.batch.batchOf(mine.repoPath)?.branches.find((b) => b.branch === mine.branch);
  return {
    kind: 'ok',
    value: {
      branch: mine.branch,
      ...(drop ? { dropped: after } : { mergesAfter: after, reason }),
      ...(now === undefined ? {} : { state: now.state, reason: now.reason, after: now.after }),
    },
  };
}

/** Runs a batch tool; undefined when `name` isn't one. */
export function callBatchTool(
  world: BatchToolsWorld,
  caller: string,
  name: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> | undefined {
  switch (name) {
    case 'batch':
      return readBatch(world, caller, args);
    case 'gate':
      return gate(world, caller, args);
    case 'merge_after':
      return mergeAfter(world, caller, args);
    default:
      return undefined;
  }
}

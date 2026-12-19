/**
 * The session API's batch tools (sprint 5.7, P3; ADR 0023). `batch` reads a repo's merge order as the window shows it.
 * `gate` and `merge_after` report facts about the caller's own branch, which its secret names: a gate on a commit, and
 * "my branch merges after X". Another branch is refused. Neither acts on anything: Canopy keeps them and works the
 * order out, and the merge itself still waits for the user in the session (sessions brief, decision 4).
 *
 * Sprint 5.18 (ADR 0024): `train`, the lead's: `read` gives its repo's train, `build` builds it again (from the branches
 * it names, for a bisect), and `drop` takes a branch out of it. It refuses a session that isn't the repo's lead, a
 * branch that isn't ready, or another repo's. The lead reports the train's gate with `gate` on the train's commit, and
 * its own `plan-*` branch's check like any branch's. None merges anything; `build` writes git objects and one ref.
 *
 * Sprint 5.22: `train` `own`, the lead's too, names its `plan-*` branch, which then rides last from whichever worktree
 * it's in, and `gate` takes that branch's check from the lead with `branch`, wherever the lead's session sits (P1, P2).
 * `gate`'s `withdrawn` takes back a *running* report on its commit (P7).
 *
 * T5-59: `train` `adopt`, the lead's too, adds an open sprint or task branch of its repo to its batch: one its ask
 * didn't start, or one that joined nothing. Since sprint 5.24 (P1) it makes an ask the user confirms, with the lead's
 * boundary and the branch's place in the train (`asks/adopt.ts`): only the confirmed ask writes Canopy's data, and
 * sends the branch's session the boundary and Canopy's rules. `batch` names the repo's lead (P5).
 */
import type { RepoBatch, TrainView } from '../../shared/batch';
import { shownName } from '../../shared/label';
import { branchItem } from '../../shared/plan';
import { adoptAsk, type AdoptModel } from '../asks/adopt';
import type { AskList } from '../asks/list';
import { itemOf } from '../batch/rule';
import type { ReportResult, SemiAutoScope } from '../batch/service';
import { runSemiAuto } from './semi-auto'; // sprint 7.6
import { mergeIssuesLine } from '../issues/setting'; // T5-155; T5-165
import type { DirectoryEntry } from './directory';
import type { BatchMode, Mode } from '../../shared/modes'; // sprint 7.4
import type { ApiRepo, ToolAnswer, ToolDefinition } from './tools';

/** What the tools need of the batch (`BatchService`); sprint 5.24 (P1): the adopt ask's check and act. */
export interface BatchModel extends AdoptModel {
  batchOf(repoPath: string): RepoBatch | undefined;
  check(repoPath: string): Promise<void>;
  report(
    repoPath: string,
    branch: string,
    kind: 'gate' | 'check',
    result: ReportResult,
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }>;
  /** T5-118 (T5-117): answers the name kept, resolved as declared, or why a name that matches none is refused. */
  mergeAfter(
    repoPath: string,
    branch: string,
    on: string,
    why: string | undefined,
  ): Promise<{ kind: 'ok'; on: string } | { kind: 'error'; message: string }>;
  /** Sprint 5.18: the repo's lead, its train, and the lead's calls on it. */
  coordinatorOf(repoPath: string): string | undefined;
  trainOf(repoPath: string): TrainView | undefined;
  trainBuild(
    repoPath: string,
    caller: string,
    names: readonly string[] | undefined,
  ): Promise<{ kind: 'ok'; train: TrainView | undefined } | { kind: 'error'; message: string }>;
  trainDrop(
    repoPath: string,
    caller: string,
    name: string,
    why: string,
  ): Promise<{ kind: 'ok'; dropped: string[] } | { kind: 'error'; message: string }>;
  /** Sprint 5.22 (P1): the lead names its `plan-*` branch. */
  trainOwn(
    repoPath: string,
    caller: string,
    branch: string,
  ): Promise<
    { kind: 'ok'; branch: string; replaced?: string } | { kind: 'error'; message: string }
  >;
  /** Sprint 5.24 (P5): the repo's lead and the name it's shown by. */
  leadOf(repoPath: string): { id: string; name?: string } | undefined;
  /** Sprint 7.6 (P4, P6): the batch's mode, and whether its semi-auto covers a lead's ask. */
  modeOf?(repoPath: string): Mode; // sprint 7.4: or full-auto
  /** Sprint 7.4 (P7): a full-auto lead's merge of its passed train; absent where Canopy can't merge. */
  mergeTrain?(
    repoPath: string,
    caller: string,
  ): Promise<{ kind: 'ok'; cars: string[] } | { kind: 'error'; message: string }>;
  /** T5-133: a confirmed start's branches (or items) still starting, not in the batch yet, and its asker. */
  startingOf?(repoPath: string): { lead: string; names: readonly string[] } | undefined;
  /** The batch's mode when it covers the lead's ask, for the texts that name it (T5-154); undefined when not. */
  semiAutoCovers?(caller: string, repoPath: string, scope: SemiAutoScope): BatchMode | undefined;
  trainReport(
    repoPath: string,
    caller: string,
    kind: 'gate' | 'check',
    result: ReportResult,
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }>;
}

/** What the tools read beside the batch. */
export interface BatchToolsWorld {
  readonly batch: BatchModel | undefined;
  /** Sprint 5.24 (P1): where `train` `adopt` puts its ask; undefined until the asks are loaded. */
  readonly asks?: AskList | undefined;
  sessions(): readonly DirectoryEntry[];
  repos(): Promise<readonly ApiRepo[]>;
}

export const BATCH_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'batch',
    description:
      "Reads a repo's merge order as Canopy keeps it: each open sprint and task branch with a session, its state " +
      "(working, gating, waiting, needs-main, ready, clear, held, merged; starting for a confirmed start's branch whose session " +
      'is on its way), its place, what it waits on and why, its last gate ' +
      "and what it declared it merges after, and the repo's lead, if it has one, even with no branch yet. Your own " +
      'repo unless you name another. A branch is clear when its gate ' +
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
      'passed `pnpm check` on the head instead, which keeps an earlier gate when only Markdown came after it; in a ' +
      "lead's batch it makes your branch ready for the train. `withdrawn` takes back a `running` report, on its " +
      "commit, when the run won't finish. Your own branch only; the repo's lead also reports the train's gate here, " +
      "on the train's commit, and its plan branch's check with `branch`, the one it named with `train` `own`.",
    inputSchema: {
      type: 'object',
      properties: {
        result: { type: 'string', enum: ['running', 'passed', 'failed', 'withdrawn'] },
        commit: { type: 'string', description: "The commit it ran on: your branch's head." },
        kind: {
          type: 'string',
          enum: ['gate', 'check'],
          description: '`gate` (the default) or `check`.',
        },
        branch: {
          type: 'string',
          description: "Your own branch, or the lead's named plan branch; any other is refused.",
        },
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
  {
    name: 'train',
    description:
      "The repo's lead's train (sprint 5.18): its batch's branches merged into one local commit of the default " +
      'branch, in order, which the lead gates once before the branches merge in that order. `read` (the default) ' +
      'gives its state, commit, branches and why. Only the lead: `build` builds it again, from the `branches` it ' +
      'names (items or branches, each ready) for a bisect, or the whole batch; `drop` takes a `branch` out, with a ' +
      "`reason` its session is told, and the branches waiting on it with it; `own` names the lead's `plan-*` " +
      "`branch`, which then rides last from whichever worktree it's checked out in; `adopt` asks the user to add an " +
      'open sprint or task `branch` of the repo, with a session, to the batch: with the `boundary` you write for it ' +
      "and an optional `after`, it waits for the user's Confirm in Canopy's window, answers at once, and the outcome " +
      "comes later as a notice; on Confirm its session gets your boundary and Canopy's rules for a worker. None " +
      'merges anything.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['read', 'build', 'drop', 'own', 'adopt'] },
        branches: {
          type: 'array',
          items: { type: 'string' },
          description:
            'For `build`: the branches to build from, by item or branch; all ready ones when left out.',
        },
        branch: {
          type: 'string',
          description:
            'For `drop`: the branch to take out, by item or branch. For `own`: your `plan-*` branch. For `adopt`: ' +
            'the branch to add to the batch, by item or branch.',
        },
        boundary: {
          type: 'string',
          description:
            "For `adopt` (required): the branch's boundary, as a start prompt gives one: its scope, the files it owns " +
            "and shares, the merge order, its e2e specs and the repo's rules for heavy runs. Sent verbatim to its " +
            'session once the user confirms; at most 8 KiB.',
        },
        after: {
          type: 'string',
          description:
            'For `adopt`: an item or branch of the batch it merges right after; it rides last, before your plan ' +
            'branch, when left out.',
        },
        reason: { type: 'string', description: 'For `drop`: why, as its session is told.' },
        repo: {
          type: 'string',
          description:
            "For `read`: a repo's name or folder, as the `repos` tool gives it; your own when left out.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  // Sprint 7.4 (P7; ADR 0024, amended): a full-auto batch's lead merges its passed train itself.
  {
    name: 'merge',
    description:
      "A full-auto batch's lead merges its passed train (sprint 7.4): its branches with commits of their own, in the " +
      "train's order, each pull request marked ready if a draft and merged with a merge commit at the head the train " +
      "was built from, through the user's own `gh` or `glab`, with `git fetch origin` after each; Canopy then " +
      "compares `origin`'s tree with the train's. Refused unless you are the running lead of a full-auto batch whose " +
      'train passed and is unchanged on `origin`, and no merge of it runs; in a manual or semi-auto batch, ask the ' +
      'user once to merge instead. Answers at once with the branches it merges; the outcome, or the first branch ' +
      'that stopped it and why, comes as a notice.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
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
  // Sprint 5.22 (P2): the lead reports for the plan branch it named, wherever its own session sits.
  if (
    typeof named === 'string' &&
    world.batch?.coordinatorOf(me.repoPath) === caller &&
    world.batch.trainOf(me.repoPath)?.plan === named
  ) {
    return { repoPath: me.repoPath, branch: named };
  }
  const branch = me.branch;
  // Sprint 5.18: the lead's own `plan-*` branch rides last in its train, and reports its check like any branch.
  const leads =
    branch?.startsWith('plan-') === true && world.batch?.coordinatorOf(me.repoPath) === caller;
  if (branch === undefined || (!/^(sprint|task)-/.test(branch) && !leads)) {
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

/** T5-133: a confirmed start's rows still starting, as `batch` and `train` list them beside the batch's branches. */
function startingRows(
  starting: { readonly names: readonly string[] } | undefined,
): Record<string, unknown>[] {
  return (starting?.names ?? []).map((name) => ({
    ...(branchItem(name) === undefined ? { item: name } : { branch: name }),
    state: 'starting',
    reason:
      "its session is starting, from the user's confirmed start: it joins the batch once it runs",
  }));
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
  const names = new Map(world.sessions().map((s) => [s.id, shownName(s)]));
  // T5-133: a start the user confirmed, whose sessions are still starting: its rows, and its asker as the lead.
  const starting = world.batch.startingOf?.(repo.path);
  const stillStarting = startingRows(starting);
  // Sprint 5.24 (P5): who leads, so a session needn't call `train` to know. T5-100: named with no branches too, as a
  // lead picked in the window before its batch is (T5-28), so no session reads an empty batch as a repo with no lead.
  const lead =
    world.batch.leadOf(repo.path) ?? (starting === undefined ? undefined : { id: starting.lead });
  const mode = world.batch.modeOf?.(repo.path) ?? 'manual';
  const led =
    lead === undefined
      ? {}
      : {
          lead: {
            id: lead.id,
            ...((names.get(lead.id) ?? lead.name) === undefined
              ? {}
              : { name: names.get(lead.id) ?? lead.name }),
            ...(lead.id === caller ? { you: true } : {}),
          },
          // Sprint 7.6 (P6): the batch's mode, the user's tick on its start ask.
          mode,
          // T5-155: a full-auto merge needs the repo's Issues on, said plainly when it's off.
          ...(mode === 'full-auto' ? { merge: mergeIssuesLine(repo.issues === true) } : {}),
        };
  if (batch === undefined || batch.branches.length === 0) {
    return {
      kind: 'ok',
      value: {
        repo: repo.name,
        ...led,
        branches: stillStarting,
        note:
          stillStarting.length > 0
            ? "The user confirmed the batch's start: its branches join as their sessions start."
            : lead === undefined
              ? 'No batch: no open sprint or task branch with a session, or no origin to merge into.'
              : 'No branch in the batch yet: the repo has a lead, and its batch has no open sprint or task branch with a session.',
      },
    };
  }
  return {
    kind: 'ok',
    value: {
      repo: repo.name,
      ...led,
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
      ...(stillStarting.length > 0 ? { starting: stillStarting } : {}),
    },
  };
}

async function gate(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  if (world.batch === undefined) return { kind: 'error', message: NO_BATCH };
  const result = args['result'];
  if (
    result !== 'running' &&
    result !== 'passed' &&
    result !== 'failed' &&
    result !== 'withdrawn'
  ) {
    return { kind: 'error', message: '`result` is running, passed, failed or withdrawn.' };
  }
  const kind = args['kind'] ?? 'gate';
  if (kind !== 'gate' && kind !== 'check')
    return { kind: 'error', message: '`kind` is gate or check.' };
  const commit = text(args['commit']);
  if (commit === undefined)
    return { kind: 'error', message: "Name the commit: `commit`, your branch's head." };
  // Sprint 5.18: the lead's gate on its train's commit.
  const me = world.sessions().find((s) => s.id === caller);
  const train = me === undefined ? undefined : world.batch.trainOf(me.repoPath);
  if (
    me !== undefined &&
    train?.lead === caller &&
    train.commit !== undefined &&
    commit.length >= 7 &&
    train.commit.startsWith(commit.toLowerCase())
  ) {
    const kept = await world.batch.trainReport(me.repoPath, caller, kind, result, commit);
    if (kept.kind === 'error') return kept;
    const now = world.batch.trainOf(me.repoPath);
    return {
      kind: 'ok',
      value: {
        train: kept.sha,
        kept: { kind, result, commit: kept.sha },
        ...(now === undefined ? {} : { state: now.state, reason: now.reason }),
      },
    };
  }
  const mine = own(world, caller, args['branch']);
  if (typeof mine === 'string') return { kind: 'error', message: mine };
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
  // T5-118 (T5-117): the name as Canopy resolved it, or its refusal.
  const kept = await world.batch.mergeAfter(
    mine.repoPath,
    mine.branch,
    after,
    drop ? undefined : reason,
  );
  if (kept.kind === 'error') return kept;
  const now = world.batch.batchOf(mine.repoPath)?.branches.find((b) => b.branch === mine.branch);
  return {
    kind: 'ok',
    value: {
      branch: mine.branch,
      ...(drop ? { dropped: kept.on } : { mergesAfter: kept.on, reason }),
      ...(now === undefined ? {} : { state: now.state, reason: now.reason, after: now.after }),
    },
  };
}

/** The repo a `train` read names, or the caller's own; else why not. */
async function trainRepo(
  world: BatchToolsWorld,
  caller: string,
  wanted: string | undefined,
): Promise<ApiRepo | string> {
  const repos = await world.repos();
  if (wanted === undefined) {
    const me = world.sessions().find((s) => s.id === caller);
    return repos.find((r) => r.path === me?.repoPath) ?? "Canopy doesn't know your repo.";
  }
  const byName = repos.filter((r) => r.path === wanted || r.name === wanted);
  if (byName.length > 1) return `More than one repo is named ${wanted}: give its folder.`;
  return byName[0] ?? `Canopy doesn't know a repo named ${wanted}.`;
}

/** Sprint 5.18: the lead's `train`. */
async function train(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const batch = world.batch;
  if (batch === undefined) return { kind: 'error', message: NO_BATCH };
  const action = args['action'] ?? 'read';
  if (
    action !== 'read' &&
    action !== 'build' &&
    action !== 'drop' &&
    action !== 'own' &&
    action !== 'adopt'
  ) {
    return { kind: 'error', message: '`action` is read, build, drop, own or adopt.' };
  }
  if (action === 'read') {
    const repo = await trainRepo(world, caller, text(args['repo']));
    if (typeof repo === 'string') return { kind: 'error', message: repo };
    await batch.check(repo.path);
    const view = batch.trainOf(repo.path);
    // T5-133: a confirmed start's rows still starting, and its tick as the mode.
    const starting = batch.startingOf?.(repo.path);
    const stillStarting = startingRows(starting);
    const mode = batch.modeOf?.(repo.path) ?? view?.mode ?? 'manual';
    const lead = view?.lead ?? starting?.lead;
    return {
      kind: 'ok',
      value:
        view === undefined && starting === undefined
          ? {
              repo: repo.name,
              note: 'No train: the repo has no lead, or its lead started no batch.',
            }
          : {
              repo: repo.name,
              ...(view ?? {
                state: 'building',
                lead,
                cars: [],
                reason: `0 of ${String(stillStarting.length)} ready; ${String(stillStarting.length)} still starting`,
              }),
              mode, // sprint 7.6, P6
              ...(stillStarting.length > 0 ? { starting: stillStarting } : {}),
              ...(lead === caller ? { you: 'lead' } : {}),
            },
    };
  }
  if (args['repo'] !== undefined) {
    return {
      kind: 'error',
      message: 'The lead builds, drops, owns and adopts in its own repo only.',
    };
  }
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return { kind: 'error', message: "Canopy doesn't know this session." };
  if (batch.coordinatorOf(me.repoPath) !== caller) {
    return {
      kind: 'error',
      message: "Only this repo's lead builds, drops, owns or adopts in its train.",
    };
  }
  if (action === 'adopt') {
    // T5-59; an ask since sprint 5.24 (P1).
    const asks = world.asks;
    if (asks === undefined) return { kind: 'error', message: "Canopy's asks aren't loaded." };
    const name = shownName(me);
    const spec = await adoptAsk(
      batch,
      me.repoPath,
      { id: caller, name },
      { branch: args['branch'], boundary: args['boundary'], after: args['after'] },
      itemOf,
    );
    if (typeof spec === 'string') return { kind: 'error', message: spec };
    if ('already' in spec) {
      return {
        kind: 'ok',
        value: { branch: spec.already, note: 'In the batch already: nothing was asked.' },
      };
    }
    const who = { sessionId: caller, name, repoPath: me.repoPath };
    // Sprint 7.6 (P4): the lead's semi-auto batch covers its adoptions: it runs with no *Confirm*, in its mode (T5-154).
    const mode = batch.semiAutoCovers?.(caller, me.repoPath, { kind: 'adopt' });
    if (mode !== undefined) return runSemiAuto(asks, who, spec, mode);
    const added = asks.add(who, spec);
    if (added.kind === 'refused') return { kind: 'error', message: added.reason };
    return {
      kind: 'ok',
      value: {
        waiting: `the user's OK in Canopy: ${spec.title}`,
        next: 'Nothing happens unless the user confirms. The outcome comes later as a notice from Canopy.',
      },
    };
  }
  if (action === 'own') {
    // Sprint 5.22 (P1).
    const branch = text(args['branch']);
    if (branch === undefined)
      return { kind: 'error', message: 'Name your plan branch: `branch`, `plan-…`.' };
    const answer = await batch.trainOwn(me.repoPath, caller, branch);
    if (answer.kind === 'error') return answer;
    return {
      kind: 'ok',
      value: {
        plan: answer.branch,
        ...(answer.replaced === undefined ? {} : { replaced: answer.replaced }),
        train: batch.trainOf(me.repoPath),
      },
    };
  }
  if (action === 'build') {
    const named = args['branches'];
    if (
      named !== undefined &&
      (!Array.isArray(named) || !named.every((n) => typeof n === 'string'))
    ) {
      return { kind: 'error', message: '`branches` is a list of items or branches.' };
    }
    const answer = await batch.trainBuild(me.repoPath, caller, named);
    if (answer.kind === 'error') return answer;
    return { kind: 'ok', value: answer.train ?? { note: 'No train built.' } };
  }
  const branch = text(args['branch']);
  if (branch === undefined) return { kind: 'error', message: 'Name the branch to drop: `branch`.' };
  const reason = text(args['reason']);
  if (reason === undefined) {
    return { kind: 'error', message: 'Say why: `reason`, as its session is told.' };
  }
  const answer = await batch.trainDrop(me.repoPath, caller, branch, reason);
  if (answer.kind === 'error') return answer;
  return { kind: 'ok', value: { dropped: answer.dropped, train: batch.trainOf(me.repoPath) } };
}

/** Sprint 7.4 (P7): the full-auto lead's `merge`, in its own repo. */
async function merge(
  world: BatchToolsWorld,
  caller: string,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolAnswer> {
  const batch = world.batch;
  if (batch === undefined) return { kind: 'error', message: NO_BATCH };
  if (Object.keys(args).length > 0)
    return { kind: 'error', message: '`merge` takes no arguments.' };
  const me = world.sessions().find((s) => s.id === caller);
  if (me === undefined) return { kind: 'error', message: "Canopy doesn't know this session." };
  if (batch.mergeTrain === undefined) return { kind: 'error', message: "Canopy can't merge here." };
  const answer = await batch.mergeTrain(me.repoPath, caller);
  if (answer.kind === 'error') return answer;
  return {
    kind: 'ok',
    value: {
      merging: answer.cars,
      note:
        answer.cars.length === 0
          ? 'No branch has anything to merge.'
          : 'Merging in this order; the outcome comes as a notice from Canopy.',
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
    case 'train':
      return train(world, caller, args); // sprint 5.18
    case 'merge':
      return merge(world, caller, args); // sprint 7.4, P7
    default:
      return undefined;
  }
}

/**
 * The batch in main (sprint 5.7, P2; ADR 0023): for each repo, the open sprint and task branches with a running or
 * saved session, each with its state from `rule.ts`. It's checked at least every 10 s, focused or not, and on demand.
 *
 * - The default branch is `origin/HEAD`'s (else `origin/main`, `origin/master`), read with `git rev-parse` as the last
 *   fetch left it, never from ref files (P1: a fetch after `git pack-refs` writes a loose ref over the packed one, and
 *   a reftable repo has none). Canopy fetches nothing: the close steps fetch after their merge.
 * - A branch is merged when its head is in `origin/<default>`, once it was seen ahead of it: a branch with no commits
 *   of its own is already "in" it.
 * - What lasts (gates, *merges after*, holds, put-aheads, notices sent) is in `batch.json`, so a restart keeps it.
 * - Its notices (P4) go to the branch's sessions as messages from Canopy, each once per event: *clear* once per head
 *   (a hold, a release or another branch's turn sends none again; T5-18), *merged* once per merged branch, and *ended* when a session
 *   others wait on ends with its branch unmerged.
 * - Sprint 5.12: *`main` moved* when `origin/<default>` moves with no batch branch merged (P3a); a warning to a session
 *   that edits a file another open sprint branch's `touches` covers (P2, `ownership.ts`); and a coordinator per repo.
 * - Sprint 5.18 (ADR 0024): the coordinator is the repo's **lead**, kept in `batch.json`. The branches its
 *   `start_sessions` started, and its own `plan-*` branch, are its **batch**, which merges as a **train** (`train.ts`):
 *   once every branch of the batch is ready, Canopy builds the train, the lead gates its commit, the branches merge in
 *   its order, and Canopy compares the default branch's tree with the train's. Every other branch is a train of one,
 *   under 5.7's rule. **Notices go where they're acted on** (P7): a branch's own session gets its train conflict, its
 *   drop and *ended*; the lead gets the batch's own events; every notice is one line of at most 200 characters.
 */
import type { BatchBranch, BatchWait, RepoBatch, TrainState, TrainView } from '../../shared/batch';
import { branchItem, keyedId, splitKeyedId, type Plan, type RepoPlan } from '../../shared/plan';
import { pathInside } from '../linked-paths';
import { parseRoadmap } from '../plans/canopy-format';
import { covers, ownershipText, sprintRowOf, type FileOwner } from './ownership';
import {
  checkedHead,
  itemOf,
  short,
  shownBranch,
  trainOrder,
  workOut,
  type BranchFacts,
  type BranchVerdict,
} from './rule';
import type { KeptBranch, KeptTrain } from './store';
import { buildTrain, dropTrainRef, treeCheck, type GitRun, type TrainCar } from './train';
import type { BatchMode, Mode } from '../../shared/modes'; // sprint 7.4
import { ISSUES_OFF_NOTICE } from '../issues/setting'; // T5-163

/**
 * What a session reports with `gate`: a run starting, its outcome, or (sprint 5.22, P7) a *running* report withdrawn,
 * which clears it.
 */
export type ReportResult = 'running' | 'passed' | 'failed' | 'withdrawn';

/** How often every repo's batch is checked. */
export const CHECK_MS = 10_000;

/** A session on a branch, running or saved. */
export interface BatchMember {
  readonly sessionId: string;
  readonly repoPath: string;
  readonly branch?: string;
  /** Whether it's running now; a saved session that isn't is closed. */
  readonly running?: boolean;
  /** The folder it runs in (sprint 5.12): an edit's path is read relative to it. */
  readonly folder?: string;
  /** Its name as Canopy shows it (`shownName()`; sprint 5.12), for the notices that name it. */
  readonly name?: string;
  /** Canopy's own session (sprint 7.3): it belongs to no repo, and starts a lead but never is one. */
  readonly canopy?: true;
}

export interface BatchWorld {
  /** Every session Canopy runs or keeps saved. */
  members(): readonly BatchMember[];
  /**
   * A repo's plan as *Plans* last read it, for `depends_on`; undefined when its source is off. Its first plan, or with
   * `key` the plan with that key (sprint 5.13).
   */
  plan(repoPath: string, key?: string): RepoPlan | undefined;
  /** `git -C <folder> <args>`'s output, undefined when it fails. */
  git(folder: string, args: readonly string[]): Promise<string | undefined>;
  now(): number;
  /** Saves what's kept: the branches and, since sprint 5.18, each repo's lead and train. */
  save(kept: readonly KeptBranch[], trains?: readonly KeptTrain[]): Promise<void>;
  /** A repo's batch changed (or emptied): the window follows it. */
  changed(batch: RepoBatch): void;
  /** Sends a notice from Canopy to a session (P4): through the message log, queued for a closed one. */
  notify(sessionId: string, text: string): Promise<void>;
  /** A line from Canopy to the user on the repo's log, posted to no session (sprint 5.12, P3). */
  note?(repoPath: string, text: string): void;
  /** Git with its exit code and extra variables (`gitExit`), which building a train needs (sprint 5.18, P2). */
  run?: GitRun;
  /**
   * Sprint 5.19 (P4): a session became a repo's lead, or stopped being it by the window's *No lead* (T5-103), for
   * *Activity*: `text` its line, as `leadLine` words it.
   */
  leadChanged?(repoPath: string, sessionId: string, text: string): void;
  /**
   * Sprint 7.4 (P7): merges one car of a full-auto train through the user's own CLI (`issues/merge.ts`), for the
   * lead's `merge`; undefined where Canopy can't merge.
   */
  mergeCar?(repoPath: string, car: TrainCar): Promise<{ ok: true } | { ok: false; reason: string }>;
  /**
   * T5-163: whether the repo's *Issues* is on, which `mergeCar` needs, for a full-auto lead's *passed* notice;
   * undefined where Canopy can't tell, and the notice says nothing of it.
   */
  issuesOn?(repoPath: string): Promise<boolean>;
}

/** How a repo's lead changed, for its *Activity* line: the card's menu, the session's own start ask, or *No lead*. */
export type LeadChange = 'marked' | 'start' | 'cleared';

/** T5-142: each way a repo's lead changes, as `#changeLead` takes it. */
type LeadMove =
  | { readonly how: 'marked' | 'start'; readonly to: string; readonly name: string | undefined }
  | { readonly how: 'cleared' | 'done' }
  | { readonly how: 'gone'; readonly recheck?: boolean; readonly note?: boolean };

/**
 * A lead's change as *Activity* says it: "marked" only for the card's menu, the user's click (T5-105); a session that
 * led by its own start ask says so; *No lead* names the button, as a *Confirm* line does (T5-103).
 */
export function leadLine(how: LeadChange, name: string | undefined): string {
  const who = name ?? 'A session';
  if (how === 'marked') return `${who} marked this repo's lead`;
  if (how === 'start') return `${who} became this repo's lead by its own start ask`;
  return `No lead: ${who} is no longer this repo's lead`;
}

/**
 * What a session is told when its lead changes (sprint 5.24, P6; T5-108): the card's menu says the user made it the lead,
 * as a session that marks itself would otherwise take the mark for a fault of Canopy's (T4-34); its own start ask keeps
 * the plain line; *No lead* tells the old lead it leads nothing now.
 */
export function leadNotice(how: LeadChange): string {
  if (how === 'marked')
    return "You are now this repo's lead, as the user picked in Canopy's window: its batch's events come to you, and `train` reads its train.";
  if (how === 'start')
    return "You are now this repo's lead: its batch's events come to you, and `train` reads its train.";
  return "The user picked No lead in Canopy's window: you are no longer this repo's lead, and lead nothing now.";
}

/**
 * What the old lead is told when the user moves the mark to another session with the card's menu (T5-109): as *No
 * lead* tells it (T5-108), so it doesn't go on leading. `name` the new lead's, as the sidebar shows it. T5-114: with
 * `start`, a session's own start ask took over from it, closed with nothing of its batch left to merge (`join`).
 */
export function leadMovedNotice(
  name: string | undefined,
  how: 'marked' | 'start' = 'marked',
): string {
  const who = name ?? 'another session';
  if (how === 'start')
    return `${who} became this repo's lead by its own start ask, as you were closed with nothing left to merge: you lead nothing now.`;
  return `The user made ${who} this repo's lead: you lead nothing now.`;
}

/**
 * What a lead is told when its batch is done (T5-93), naming the batch's own mode (T7-49: a full-auto batch's said
 * semi-auto); a manual batch's names none.
 */
export function doneNotice(mode: BatchMode | undefined): string {
  return `Your batch is done${mode === undefined ? '' : `, and its ${mode} with it`}: you are no longer this repo's lead. The next session to start plan items leads the next batch.`;
}

/** The log's line for a batch that's done (T5-93), its mode named as `doneNotice` names it (T7-49). */
export function doneLine(name: string | undefined, mode: BatchMode | undefined): string {
  return `This batch is done: ${name ?? 'its lead'} is no longer this repo's lead${mode === undefined ? '' : `, and its ${mode} ended with it`}.`;
}

/** The longest a notice may be (sprint 5.18, P7). */
export const NOTICE_MAX = 200;

/** A notice as sent: one line, at most `NOTICE_MAX` characters (P7). */
export function oneLine(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= NOTICE_MAX ? line : `${line.slice(0, NOTICE_MAX - 1)}…`;
}

/** Files as a notice names them: the first two, and how many more. */
function fileList(files: readonly string[]): string {
  const shown = files.slice(0, 2).map((f) => `\`${f}\``);
  return files.length > 2
    ? `${shown.join(', ')} and ${String(files.length - 2)} more`
    : shown.join(' and ');
}

/** A lead's own batch branch (sprint 5.18): `plan-<date>`, which rides last in its train. */
export function isLeadBranch(branch: string | undefined): branch is string {
  return branch !== undefined && /^plan-/.test(branch);
}

/** A branch name as the batch takes it: the format's sprint and task branches. */
export function inBatch(branch: string | undefined): branch is string {
  return branch !== undefined && /^(sprint|task)-/.test(branch);
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Sprint 7.6 (P4): what a lead's ask is about, for whether its batch's semi-auto covers it: worktrees to remove and
 * sessions to end by their branches' batch, workers started again in their worktrees, or a branch to adopt.
 */
export type SemiAutoScope =
  | { readonly kind: 'remove'; readonly branches: readonly string[] }
  | { readonly kind: 'end'; readonly sessionIds: readonly string[] }
  | { readonly kind: 'restart'; readonly branches: readonly string[] }
  | { readonly kind: 'adopt' };

/** A branch as a notice names it (sprint 5.18, P7): its item, else its name; never a session's id. */
function named(branch: string): string {
  return itemOf(branch) ?? `\`${branch}\``;
}

/**
 * An item id as its plan writes it, whatever its case (T5-117): `t5-117` is `T5-117`, `OPS-t1-3` is `ops-T1-3`;
 * undefined when `text` isn't one.
 */
function canonicalId(text: string): string | undefined {
  const m = /^(?:([a-z][a-z0-9]{0,9})-)?(t\d+-\d+|\d+(?:\.\d+)+)$/i.exec(text);
  if (m === null) return undefined;
  const id = (m[2] ?? '').toUpperCase();
  return keyedId(id, m[1]?.toLowerCase());
}

/** The *clear* notice of a train of one: why it's this branch's turn. */
function clearText(fact: BranchFacts, base: string): string {
  const gate = fact.gate;
  const head = fact.head ?? '';
  const gated =
    gate === undefined || gate.sha === head
      ? `gate passed on \`${short(head)}\``
      : `gate passed on \`${short(gate.sha)}\`, a check on \`${short(head)}\``;
  return `Clear to merge: ${gated}, \`origin/${base}\` in, nothing to wait for. Ask the maintainer to merge, then run \`git fetch origin\`.`;
}

/**
 * The branches `git worktree list --porcelain` names as checked out (T5-95), leaving out a worktree git would prune:
 * its folder is gone.
 */
function worktreeBranches(porcelain: string): Set<string> {
  const branches = new Set<string>();
  for (const block of porcelain.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim());
    if (lines.some((l) => l.startsWith('prunable'))) continue;
    for (const l of lines)
      if (l.startsWith('branch refs/heads/')) branches.add(l.slice('branch refs/heads/'.length));
  }
  return branches;
}

/** T5-133: a branch by its plan item, else its name; an item as itself: how a start's row is matched to its branch. */
function nameOf(branchOrItem: string): string {
  return itemOf(branchOrItem) ?? branchOrItem;
}

function key(repoPath: string, branch: string): string {
  return `${repoPath}\u0000${branch}`;
}

export class BatchService {
  readonly #kept = new Map<string, Mutable<KeptBranch>>();
  /** Each repo's lead and its batch's train (sprint 5.18), kept in `batch.json`. */
  readonly #trains = new Map<string, Mutable<KeptTrain>>();
  /** Each repo's train as the window and the `train` tool show it, as of its last check. */
  readonly #trainViews = new Map<string, TrainView>();
  /** When the last branch joined a batch: joins in one millisecond keep the ask's order. */
  #lastJoin = 0;
  /** Each repo's facts at its last check, for the lead's `train` calls (sprint 5.18). */
  readonly #lastFacts = new Map<string, readonly BranchFacts[]>();
  /** How many of each repo's train's branches have merged, as of its last check (P5). */
  readonly #mergedCars = new Map<string, number>();
  /** Sprint 7.4 (P7): the repos whose train a full-auto lead's `merge` merges now. */
  readonly #mergeRuns = new Set<string>();
  /**
   * T5-124: each repo's train's cars with commits of their own over the base it was built on, by the train's commit. A
   * car at the base's commit brings nothing, and has nothing to merge: it never counts as merged.
   */
  readonly #ownCars = new Map<string, { commit: string; cars: readonly TrainCar[] }>();
  /**
   * Sessions an end ask of the repo's lead is ending (sprint 5.24, P7): their *ended* notices aren't sent, as the lead's
   * outcome names the branches waiting on them. In memory only.
   */
  readonly #quietEnds = new Set<string>();
  /** Repos whose lead's train finished merging in this check (sprint 5.24, P8): the train's one *bring main in*. */
  readonly #trainLanded = new Map<string, number>();
  /**
   * T5-133: each repo's start the user confirmed, while its sessions start: the asker, the confirmed rows' branches
   * (or items) not joined yet, and the *Semi-auto* tick when the ask carried one. In memory only: a read in that time
   * answers from the whole list and the tick, not only the branches that joined so far.
   */
  readonly #starting = new Map<
    string,
    { readonly lead: string; names: string[]; readonly mode?: Mode }
  >();
  /** The ownership warnings sent (P2), once per session, file and other branch: kept in memory only. */
  readonly #warned = new Set<string>();
  /** `origin/<default>` at each repo's last check (P3a), in memory: a move between two checks is the event. */
  readonly #lastBase = new Map<string, string>();
  readonly #batches = new Map<string, RepoBatch>();
  /** Each plan's roadmap as `origin/<default>` has it, by repo and key, with the commit it was read at (T5-20). */
  readonly #basePlans = new Map<string, { sha: string; plan: Plan | undefined }>();
  /** Each repo's branches' unmet constraints at its last check, whatever their state (P4's *ended*). */
  readonly #unmet = new Map<string, ReadonlyMap<string, readonly BatchWait[]>>();
  /** What was last sent for each repo, to send only changes. */
  readonly #sent = new Map<string, string>();
  #checking: Promise<void> = Promise.resolve();
  #timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly world: BatchWorld,
    kept: readonly KeptBranch[] = [],
    trains: readonly KeptTrain[] = [],
  ) {
    for (const k of kept) this.#kept.set(key(k.repoPath, k.branch), { ...k });
    for (const t of trains) this.#trains.set(t.repoPath, { ...t });
  }

  /** A repo's batch as of its last check; undefined when it has none. */
  batchOf(repoPath: string): RepoBatch | undefined {
    return this.#batches.get(repoPath);
  }

  /**
   * Every repo's batch, as of the last check, and each repo with a lead but no batch as one with no branches (T5-93):
   * the window marks the lead's card and offers *No lead* by it.
   */
  all(): RepoBatch[] {
    const leadOnly = [...this.#trains.keys()]
      .filter((repoPath) => !this.#batches.has(repoPath))
      .map((repoPath) => this.#noBatch(repoPath));
    return [...this.#batches.values(), ...leadOnly];
  }

  /** A repo with no batch, as the window gets it: no branches, and its lead when it has one (T5-93). */
  #noBatch(repoPath: string): RepoBatch {
    const lead = this.#trains.get(repoPath)?.lead;
    return {
      repoPath,
      base: '',
      baseSha: '',
      branches: [],
      ...(lead === undefined ? {} : { coordinator: lead }),
    };
  }

  /** What's kept for a branch, made when it's first needed. */
  protected keptFor(repoPath: string, branch: string): Mutable<KeptBranch> {
    const k = key(repoPath, branch);
    let kept = this.#kept.get(k);
    if (kept === undefined) {
      kept = { repoPath, branch, after: [], seenAhead: false, told: [] };
      this.#kept.set(k, kept);
    }
    return kept;
  }

  /**
   * A gate, or a check, its session reported for a branch (P3): kept only when `sha` is the branch's head, so a report
   * on an older commit can't clear a newer one. Answers the commit kept, or why it wasn't.
   */
  async report(
    repoPath: string,
    branch: string,
    kind: 'gate' | 'check',
    result: ReportResult,
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }> {
    const head = await this.#commit(repoPath, `refs/heads/${branch}`);
    if (head === undefined) return { kind: 'error', message: `${branch} isn't a branch here.` };
    const named = /^[0-9a-f]{4,64}$/i.test(sha)
      ? await this.#commit(repoPath, sha.toLowerCase())
      : undefined;
    if (result === 'withdrawn') {
      // Sprint 5.22 (P7): on the commit of the *running* report kept, which may be behind the head by now.
      const kept = this.keptFor(repoPath, branch);
      const running = kept.gate?.result === 'running' ? kept.gate.sha : undefined;
      if (kind !== 'gate' || running === undefined || named !== running) {
        return {
          kind: 'error',
          message: `No running gate is kept for ${branch}${named === undefined ? '' : ` on ${short(named)}`}: \`withdrawn\` takes back a running gate, on its commit.`,
        };
      }
      delete kept.gate;
      this.#save();
      await this.check(repoPath);
      return { kind: 'ok', sha: running };
    }
    if (named !== head) {
      return {
        kind: 'error',
        message: `${sha} isn't ${branch}'s head (${head.slice(0, 7)}): report the gate on the commit it ran on, once it's the head.`,
      };
    }
    const kept = this.keptFor(repoPath, branch);
    const at = this.world.now();
    if (kind === 'gate') kept.gate = { sha: head, result, at };
    else if (result === 'passed') kept.check = { sha: head, at };
    else delete kept.check;
    // T5-118: ready on a new head brings a dropped branch back (and the ones it took with it); a commit alone doesn't.
    if (result === 'passed' && kept.dropped?.on === undefined && kept.dropped?.head !== head)
      delete kept.dropped;
    this.#save();
    await this.check(repoPath);
    return { kind: 'ok', sha: head };
  }

  /**
   * Declares (or, with `why` undefined, drops) that a branch merges after `on`, an item or branch (P3). T5-117: `on` is
   * resolved as it's declared, to a branch or item spelled as Canopy names it (another case, a keyed plan's id without
   * its key), and a name that matches none is refused: the train counts a wait as met only on an exact match. Answers
   * the name kept.
   */
  async mergeAfter(
    repoPath: string,
    branch: string,
    on: string,
    why: string | undefined,
  ): Promise<{ kind: 'ok'; on: string } | { kind: 'error'; message: string }> {
    const target = await this.#afterTarget(repoPath, on);
    if (target === undefined && why !== undefined)
      return {
        kind: 'error',
        message: `${on} names no plan item or sprint or task branch of this repo: name it by its plan item (\`T5-5\`, \`ops-T1-3\`) or its branch.`,
      };
    const kept = this.keptFor(repoPath, branch);
    const others = kept.after.filter((a) => a.on !== on && a.on !== target);
    kept.after =
      why === undefined ? others : [...others, { on: target ?? on, why, at: this.world.now() }];
    this.#save();
    await this.check(repoPath);
    return { kind: 'ok', on: target ?? on };
  }

  /**
   * What a *merges after* names (T5-117): `on` itself when a branch or item matches it exactly, else the one branch
   * (as its item) or plan item it names in another case, or, for a bare id, a keyed plan's item that is the only one
   * with that id. An id with no branch is taken as its plan's item when that plan has its row, or when the plan isn't
   * read. Undefined when it names none of those.
   */
  async #afterTarget(repoPath: string, on: string): Promise<string | undefined> {
    const names = new Set(this.#batches.get(repoPath)?.branches.map((b) => b.branch) ?? []);
    for (const ref of await this.#branchRefs(repoPath)) names.add(ref);
    const items = new Set<string>();
    for (const b of names) {
      const item = itemOf(b);
      if (item !== undefined) items.add(item);
    }
    if (names.has(on) || items.has(on)) return on;
    const lower = on.toLowerCase();
    const branch = [...names].find((b) => b.toLowerCase() === lower);
    if (branch !== undefined) return shownBranch(branch);
    const item = [...items].find((i) => i.toLowerCase() === lower);
    if (item !== undefined) return item;
    const id = canonicalId(on);
    if (id === undefined) return undefined;
    const split = splitKeyedId(id);
    if (split === undefined) return undefined;
    const plan = this.world.plan(repoPath, split.key);
    const hasRow =
      plan?.kind === 'plan' &&
      (plan.sprints.some((r) => r.row.id === split.id) ||
        plan.tasks.some((r) => r.row.id === split.id));
    if (hasRow) return id;
    if (split.key === undefined) {
      // A keyed plan's item named without its key: the only branch whose item has that bare id.
      const keyed = [...items].filter((i) => {
        const s = splitKeyedId(i);
        return s?.key !== undefined && s.id === split.id;
      });
      if (keyed.length === 1) return keyed[0];
    }
    return plan?.kind === 'plan' ? undefined : id;
  }

  /** The repo's sprint and task branches, local and `origin`'s, by name. */
  async #branchRefs(repoPath: string): Promise<string[]> {
    const refs = await this.world.git(repoPath, [
      'for-each-ref',
      '--format=%(refname)',
      'refs/heads/sprint-*',
      'refs/heads/task-*',
      'refs/remotes/origin/sprint-*',
      'refs/remotes/origin/task-*',
    ]);
    const found = new Set<string>();
    for (const ref of (refs ?? '').split('\n')) {
      const name = ref.startsWith('refs/heads/')
        ? ref.slice('refs/heads/'.length)
        : ref.startsWith('refs/remotes/origin/')
          ? ref.slice('refs/remotes/origin/'.length)
          : undefined;
      if (name !== undefined && name !== '') found.add(name);
    }
    return [...found];
  }

  /** The user's hold (no *clear* until released) or put-ahead on a branch (P5). */
  async mark(repoPath: string, branch: string, what: 'hold' | 'ahead', on: boolean): Promise<void> {
    const kept = this.keptFor(repoPath, branch);
    const at = on ? this.world.now() : undefined;
    if (what === 'hold') {
      if (at === undefined) delete kept.heldAt;
      else kept.heldAt = at;
    } else if (at === undefined) delete kept.aheadAt;
    else kept.aheadAt = at;
    this.#save();
    await this.check(repoPath);
  }

  /**
   * A session ended (P4): when its branch is in a batch, unmerged, and no other running session is on it, the sessions
   * whose branches wait on it are told.
   */
  async ended(sessionId: string): Promise<void> {
    // Sprint 5.24 (P7): ended by the lead's own ask, whose outcome named the branches waiting on it.
    if (this.#quietEnds.delete(sessionId)) return;
    // Sprint 5.18: a lead that ends stays the lead while its session is saved; its batch's events wait for it.
    const members = this.world.members();
    const member = members.find((m) => m.sessionId === sessionId);
    const branch = member?.branch;
    if (member === undefined || !inBatch(branch)) return;
    const { repoPath } = member;
    const stillOn = members.some(
      (m) =>
        m.sessionId !== sessionId &&
        m.running === true &&
        m.repoPath === repoPath &&
        m.branch === branch,
    );
    if (stillOn) return;
    await this.check(repoPath);
    const batch = this.#batches.get(repoPath);
    const own = batch?.branches.find((b) => b.branch === branch);
    if (batch === undefined || own === undefined || own.state === 'merged') return;
    const names = new Set([branch, shownBranch(branch)]);
    const unmet = this.#unmet.get(repoPath);
    for (const b of batch.branches) {
      if (b.branch === branch || b.state === 'merged') continue;
      const waits = (unmet?.get(b.branch) ?? []).filter((w) => names.has(w.on));
      if (waits.length === 0) continue;
      const why = waits.map((w) => w.why).join('; ');
      await this.#tell(
        b.branch,
        members,
        b.sessionIds,
        `${named(branch)}'s session ended with its branch unmerged; yours waits on it (${why}). Tell the maintainer, who may reopen it or change the order.`,
      );
    }
  }

  /** A repo's lead (sprint 5.18; 5.12's coordinator): the session its batch's events go to; undefined when none. */
  coordinatorOf(repoPath: string): string | undefined {
    return this.#trains.get(repoPath)?.lead;
  }

  /** A repo's lead with the name it's shown by (sprint 5.24, P5), running or saved; undefined when it has none. */
  leadOf(repoPath: string): { id: string; name?: string } | undefined {
    const id = this.#trains.get(repoPath)?.lead;
    if (id === undefined) return undefined;
    const name = this.world.members().find((m) => m.sessionId === id)?.name;
    return { id, ...(name === undefined ? {} : { name }) };
  }

  /**
   * T5-102: the repo's lead while it's closed with `left` branches of its batch still to merge, as of the last check, for
   * a `/canopy:batch` start's refusal: such a start would lead nothing, as `join` turns its asks away. Undefined when the
   * repo has no lead, its lead runs, or nothing of its batch is left, when a start's ask takes over (T5-59).
   */
  closedLead(repoPath: string): { id: string; name?: string; left: number } | undefined {
    const lead = this.leadOf(repoPath);
    if (lead === undefined || this.#runs(lead.id)) return undefined;
    const left = this.#toMerge(repoPath);
    return left === 0 ? undefined : { ...lead, left };
  }

  /**
   * An end ask of the repo's lead is about to end `sessionId` (sprint 5.24, P7): no *ended* notice goes to the branches
   * waiting on its branch, and this answers them, by item or branch, for the lead's outcome. Undefined when `caller`
   * isn't the lead of the session's repo: the notices go as before.
   */
  leadEnds(caller: string, sessionId: string): string[] | undefined {
    const member = this.world.members().find((m) => m.sessionId === sessionId);
    if (member === undefined || this.#trains.get(member.repoPath)?.lead !== caller)
      return undefined;
    this.#quietEnds.add(sessionId);
    const branch = member.branch;
    const batch = this.#batches.get(member.repoPath);
    if (!inBatch(branch) || batch === undefined) return [];
    const own = batch.branches.find((b) => b.branch === branch);
    if (own === undefined || own.state === 'merged') return [];
    const names = new Set([branch, shownBranch(branch)]);
    const unmet = this.#unmet.get(member.repoPath);
    return batch.branches
      .filter(
        (b) =>
          b.branch !== branch &&
          b.state !== 'merged' &&
          (unmet?.get(b.branch) ?? []).some((w) => names.has(w.on)),
      )
      .map((b) => b.item ?? b.branch);
  }

  /** An end the lead asked for didn't happen (sprint 5.24, P7): the session's *ended* notices go as before. */
  leadEndFailed(sessionId: string): void {
    this.#quietEnds.delete(sessionId);
  }

  /** A repo's train as of its last check (sprint 5.18); undefined when the repo has no lead's batch. */
  trainOf(repoPath: string): TrainView | undefined {
    return this.#trainViews.get(repoPath);
  }

  // Sprint 7.6: the batch's mode (P3, P4, P5). Set by the user's tick on its start ask, kept on its train, and gone
  // with the batch: once none of its branches is left, its lead goes, or the user sets it to manual.

  /**
   * A repo's batch's mode (P3, P6): semi-auto (7.4: or full-auto) only from the user's choice at its start. T5-133:
   * while a confirmed start that carried the choice starts its sessions, that choice: the mode it sets once they started.
   */
  modeOf(repoPath: string): Mode {
    const chosen = this.#starting.get(repoPath)?.mode;
    if (chosen !== undefined) return chosen;
    return this.#trains.get(repoPath)?.mode ?? 'manual';
  }

  /**
   * T5-133: the user confirmed `caller`'s start of plan items in its repo, which join its batch as their sessions
   * start: `names` are the confirmed rows' branches (or items, when a branch isn't named yet), and `mode` the
   * ask's tick, when it carried one. Kept until `startEnded`; each name goes as its branch joins.
   */
  startConfirmed(
    repoPath: string,
    caller: string,
    names: readonly string[],
    mode: Mode | undefined,
  ): void {
    this.#starting.set(repoPath, {
      lead: caller,
      names: [...new Set(names)],
      ...(mode === undefined ? {} : { mode }),
    });
    const view = this.#trainViews.get(repoPath);
    if (view?.state === 'building')
      this.#trainViews.set(repoPath, { ...view, reason: this.#buildingReason(repoPath, view) });
  }

  /** T5-133: the confirmed start's sessions all started, or failed: reads answer from the batch alone again. */
  startEnded(repoPath: string, caller: string): void {
    if (this.#starting.get(repoPath)?.lead !== caller) return;
    this.#starting.delete(repoPath);
    const view = this.#trainViews.get(repoPath);
    if (view?.state === 'building')
      this.#trainViews.set(repoPath, { ...view, reason: this.#buildingReason(repoPath, view) });
  }

  /**
   * T5-133: a confirmed start's branches still starting in the repo, not yet in its batch, with its asker; undefined
   * when none is starting.
   */
  startingOf(repoPath: string): { lead: string; names: readonly string[] } | undefined {
    const starting = this.#starting.get(repoPath);
    if (starting === undefined) return undefined;
    const known = new Set(
      (this.#batches.get(repoPath)?.branches ?? [])
        .filter((b) => b.batched === true)
        .map((b) => nameOf(b.branch)),
    );
    const names = starting.names.filter((n) => !known.has(nameOf(n)));
    return names.length === 0 ? undefined : { lead: starting.lead, names };
  }

  /** T5-133: a branch of a confirmed start joined, or was turned away: it is no longer starting. */
  #startedOne(repoPath: string, branch: string): void {
    const starting = this.#starting.get(repoPath);
    if (starting === undefined) return;
    starting.names = starting.names.filter((n) => nameOf(n) !== nameOf(branch));
  }

  /**
   * The train's *building* line: how many of its branches are ready, and (T5-133) how many of a confirmed start's
   * still start. `facts` are the repo's at its last check.
   */
  #buildingReason(
    repoPath: string,
    view: Pick<TrainView, 'cars'>,
    facts: readonly BranchFacts[] = this.#lastFacts.get(repoPath) ?? [],
  ): string {
    const live = this.#live(facts);
    const count = live.filter((f) => this.#ready(f, facts)).length;
    const known = new Set([...view.cars, ...live.map((f) => f.branch)].map(nameOf));
    const starting = (this.#starting.get(repoPath)?.names ?? []).filter(
      (n) => !known.has(nameOf(n)),
    );
    const total = live.length + starting.length;
    const line = `${String(count)} of ${String(total)} ready`;
    return starting.length === 0 ? line : `${line}; ${String(starting.length)} still starting`;
  }

  /**
   * Whether `caller`'s start in the repo starts a batch (P3), and so carries the *Semi-auto* tick: the start would make
   * it the lead (no lead, or a closed one with nothing left to merge, as `join` takes over; T5-59), or it leads a batch
   * with no branch left. A start that widens a running batch carries none: the batch keeps its mode.
   */
  startsBatch(repoPath: string, caller: string): boolean {
    const lead = this.#trains.get(repoPath)?.lead;
    if (lead === undefined) return true;
    if (lead === caller) return !this.#hasBatch(repoPath);
    return !this.#runs(lead) && this.#toMerge(repoPath) === 0;
  }

  /**
   * The user chose semi-auto (7.4: or full-auto) on `caller`'s confirmed start (P3): its batch keeps that mode, in
   * `batch.json`, once the start made `caller` the lead and a branch joined. False otherwise, and nothing changes.
   */
  async setMode(repoPath: string, caller: string, mode: BatchMode): Promise<boolean> {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller || !this.#hasBatch(repoPath)) return false;
    if (train.mode !== mode) {
      train.mode = mode;
      this.#save();
      const name = this.world.members().find((m) => m.sessionId === caller)?.name;
      this.world.note?.(
        repoPath,
        mode === 'semi-auto'
          ? `This batch is semi-auto, as the user chose at its start: ${name ?? 'its lead'}'s asks about it run with no Confirm.`
          : `This batch is full-auto, as the user chose at its start: ${name ?? 'its lead'}'s asks about it run with no Confirm, it merges the passed train, and it proposes answers on its workers' dialogs, which the user still answers.`,
      );
    }
    await this.check(repoPath);
    return true;
  }

  /**
   * The user set a repo's batch to manual (P5): its lead's next asks wait for *Confirm*, and the lead hears it (P6).
   * An ask already running finishes. False when the batch wasn't semi-auto.
   */
  async setManual(repoPath: string): Promise<boolean> {
    const train = this.#trains.get(repoPath);
    if (train?.mode === undefined) return false;
    await this.#manual(
      train,
      'The user set your batch to manual: your asks wait for their Confirm again.',
    );
    this.world.note?.(
      repoPath,
      'The user set this batch to manual: its lead’s asks wait for Confirm.',
    );
    await this.check(repoPath);
    return true;
  }

  /** *All to manual* (P5): every semi-auto (7.4: and full-auto) batch. */
  async allToManual(): Promise<void> {
    for (const repoPath of [...this.#trains.keys()]) await this.setManual(repoPath);
  }

  /**
   * Whether a semi-auto batch's lead's ask runs with no *Confirm* (P4): `caller` leads the repo's batch, runs, and the
   * batch is semi-auto, and the ask is about the batch alone: its own branches' worktrees, its workers' sessions (never
   * the lead's own), its workers started again in their worktrees, or `adopt`. Anything else waits for *Confirm*.
   * T5-154: answers the batch's mode when it covers the ask, for the texts that name it, and undefined when it doesn't.
   */
  semiAutoCovers(caller: string, repoPath: string, scope: SemiAutoScope): BatchMode | undefined {
    const train = this.#trains.get(repoPath);
    const mode = train?.mode;
    // Sprint 7.4 (P3): full-auto covers all that semi-auto does.
    if (mode === undefined || train?.lead !== caller || !this.#runs(caller)) return undefined;
    return this.#covers(repoPath, train, scope) ? mode : undefined;
  }

  #covers(repoPath: string, train: KeptTrain, scope: SemiAutoScope): boolean {
    const own = (branch: string | undefined): boolean =>
      branch !== undefined &&
      (branch === train.planBranch ||
        this.#kept.get(key(repoPath, branch))?.batchedAt !== undefined);
    switch (scope.kind) {
      case 'adopt':
        return true;
      case 'remove':
      case 'restart':
        return scope.branches.length > 0 && scope.branches.every(own);
      case 'end': {
        const members = this.world.members();
        return (
          scope.sessionIds.length > 0 &&
          scope.sessionIds.every((id) => {
            const m = members.find((x) => x.sessionId === id);
            return id !== train.lead && m?.repoPath === repoPath && own(m.branch);
          })
        );
      }
    }
  }

  /** Whether any branch is in the repo's lead's batch (P3). */
  #hasBatch(repoPath: string): boolean {
    for (const k of this.#kept.values())
      if (k.repoPath === repoPath && k.batchedAt !== undefined) return true;
    return false;
  }

  /** Drops a batch's semi-auto, and tells its lead `why` (P6). */
  // Sprint 7.4 (P7; ADR 0024, amended): a full-auto batch's lead merges its passed train with `merge`.

  /**
   * The lead's `merge` (P7): checked at the call, then run with no further yes, as the user's full-auto choice at the
   * batch's start allows. Refused unless `caller` is the running lead of a full-auto batch whose train passed and is
   * unchanged (each car's head on `origin` the one it was built from, and `origin/<default>` its base), and no merge of
   * it runs already. Then, in the train's order, each car with commits of its own (T5-124) is merged by `mergeCar`,
   * through the user's own CLI, with `git fetch origin` after each and a check, so the merge watch sees it, tells the
   * other branches and, after the last, compares the trees (ADR 0024). The call answers at once; the first car that
   * fails stops it, and the lead and the repo's log are told which and why.
   */
  async mergeTrain(
    repoPath: string,
    caller: string,
  ): Promise<{ kind: 'ok'; cars: string[] } | { kind: 'error'; message: string }> {
    const refuse = (message: string) => ({ kind: 'error', message }) as const;
    const world = this.world;
    if (world.mergeCar === undefined) return refuse("Canopy can't merge here.");
    const mergeOne = (car: TrainCar) =>
      world.mergeCar?.(repoPath, car) ??
      Promise.resolve({ ok: false, reason: 'no merge' } as const);
    const train = this.#trains.get(repoPath);
    if (train === undefined || train.lead !== caller || !this.#runs(caller)) {
      return refuse("Only the running lead of this repo's batch merges its train.");
    }
    if (train.mode !== 'full-auto') {
      return refuse(
        "This batch isn't full-auto: ask the user once to merge, in the train's order, as its passed notice says.",
      );
    }
    if (this.#mergeRuns.has(repoPath)) {
      return refuse('A merge of this train runs already: its outcome comes as a notice.');
    }
    const view = this.#trainViews.get(repoPath);
    const { commit, cars, baseSha } = train;
    if (this.#trainState(train) !== 'passed' || commit === undefined || cars === undefined) {
      return refuse(`The train hasn't passed: ${view?.reason ?? 'no train built'}.`);
    }
    this.#mergeRuns.add(repoPath);
    try {
      await this.world.git(repoPath, ['fetch', 'origin', '--quiet']);
      const base = this.#batches.get(repoPath)?.base ?? 'main';
      const at = async (ref: string) =>
        (await this.world.git(repoPath, ['rev-parse', '--verify', '--quiet', ref]))?.trim();
      if (baseSha !== undefined && (await at(`refs/remotes/origin/${base}`)) !== baseSha) {
        this.#mergeRuns.delete(repoPath);
        return refuse(
          `\`origin/${base}\` moved since the train was built on \`${short(baseSha)}\`: build it again (\`train\` build), gate it, then merge.`,
        );
      }
      for (const car of cars) {
        const now = await at(`refs/remotes/origin/${car.branch}`);
        if (now !== car.head) {
          this.#mergeRuns.delete(repoPath);
          return refuse(
            `${named(car.branch)}'s head on origin is ${now === undefined ? 'gone' : `\`${short(now)}\``}, not \`${short(car.head)}\` as the train was built: build it again, gate it, then merge.`,
          );
        }
      }
      const own = await this.#ownCarsOf(repoPath, train, commit, cars);
      void this.#mergeCars(repoPath, train, own, mergeOne).finally(() => {
        this.#mergeRuns.delete(repoPath);
      });
      return { kind: 'ok', cars: own.map((c) => c.branch) };
    } catch (error) {
      this.#mergeRuns.delete(repoPath);
      throw error;
    }
  }

  /**
   * Sprint 7.4 (P5): the session as a worker of a full-auto batch, whose dialogs its lead is sent: running, not
   * Canopy's own, on one of the batch's branches, and not the lead, which runs. Undefined otherwise: its dialogs stay
   * the user's alone.
   */
  fullAutoWorker(sessionId: string):
    | {
        repoPath: string;
        name: string;
        branch: string;
        folder: string;
        lead: { id: string; name: string };
      }
    | undefined {
    const member = this.world
      .members()
      .find((m) => m.sessionId === sessionId && m.running === true);
    if (member === undefined || member.canopy === true) return undefined;
    const { branch, folder } = member;
    if (branch === undefined || folder === undefined) return undefined;
    const train = this.#trains.get(member.repoPath);
    if (train?.mode !== 'full-auto' || train.lead === sessionId || !this.#runs(train.lead))
      return undefined;
    if (!this.#isBatched(member.repoPath, branch)) return undefined;
    const leadName =
      this.world.members().find((m) => m.sessionId === train.lead)?.name ?? 'the lead';
    return {
      repoPath: member.repoPath,
      name: member.name ?? 'A worker',
      branch,
      folder,
      lead: { id: train.lead, name: leadName },
    };
  }

  /** Sprint 7.4 (P5): whether `caller` is the running lead of a full-auto batch. */
  isFullAutoLead(caller: string): boolean {
    return (
      this.#runs(caller) &&
      [...this.#trains.values()].some((t) => t.lead === caller && t.mode === 'full-auto')
    );
  }

  /** Whether a `merge` of the repo's train runs now (P7). */
  merging(repoPath: string): boolean {
    return this.#mergeRuns.has(repoPath);
  }

  async #mergeCars(
    repoPath: string,
    train: KeptTrain,
    cars: readonly TrainCar[],
    mergeOne: (car: TrainCar) => Promise<{ ok: true } | { ok: false; reason: string }>,
  ): Promise<void> {
    const done: string[] = [];
    for (const car of cars) {
      // Stopped between cars when the user set the batch to manual (P3's criterion: within 2 s, nothing more merges).
      if (this.#trains.get(repoPath)?.mode !== 'full-auto') {
        await this.#mergeStopped(repoPath, train, car, done, 'the user set the batch to manual');
        return;
      }
      let result: { ok: true } | { ok: false; reason: string };
      try {
        result = await mergeOne(car);
      } catch (error) {
        result = { ok: false, reason: error instanceof Error ? error.message : String(error) };
      }
      if (!result.ok) {
        await this.#mergeStopped(repoPath, train, car, done, result.reason);
        return;
      }
      done.push(named(car.branch));
      await this.world.git(repoPath, ['fetch', 'origin', '--quiet']);
      if (done.length < cars.length) await this.check(repoPath);
    }
    const text =
      done.length === 0
        ? 'Merge done: no car had anything to merge.'
        : `Merged ${done.join(', ')} in that order, each with a merge commit and \`git fetch origin\` after it. Canopy compares the trees next.`;
    this.world.note?.(repoPath, `The lead's merge (full-auto): ${text}`);
    await this.world.notify(train.lead, text).catch((error: unknown) => {
      console.error('Canopy: a notice to the lead failed:', error);
    });
    await this.check(repoPath); // the merge watch: the trees after the last (ADR 0024)
  }

  async #mergeStopped(
    repoPath: string,
    train: KeptTrain,
    car: TrainCar,
    done: readonly string[],
    reason: string,
  ): Promise<void> {
    const before = done.length === 0 ? '' : ` after ${done.join(', ')} merged`;
    const text = `Merge stopped at ${named(car.branch)}${before}: ${reason}. Nothing after it was merged; tell the user.`;
    this.world.note?.(repoPath, `The lead's merge (full-auto): ${text}`);
    await this.world.notify(train.lead, text).catch((error: unknown) => {
      console.error('Canopy: a notice to the lead failed:', error);
    });
  }

  async #manual(train: Mutable<KeptTrain>, why: string): Promise<void> {
    delete train.mode;
    this.#save();
    await this.world.notify(train.lead, why).catch((error: unknown) => {
      console.error('Canopy: a notice to the lead failed:', error);
    });
  }

  /**
   * Makes a running session of the repo its lead (5.12's coordinator, picked in the window), in place of any other; or,
   * with undefined, clears it, and its batch's branches go back to trains of one. False when the session isn't running
   * in that repo, or the repo has neither a batch nor an `origin` to merge into (T5-28: a lead may be picked before
   * its batch).
   */
  async setCoordinator(repoPath: string, sessionId: string | undefined): Promise<boolean> {
    if (sessionId === undefined) {
      await this.#changeLead(repoPath, { how: 'cleared' });
      return true;
    }
    const member = this.world
      .members()
      .find((m) => m.sessionId === sessionId && m.running === true && m.repoPath === repoPath);
    if (member === undefined) return false;
    if (!this.#batches.has(repoPath) && (await this.#base(repoPath)) === undefined) return false;
    if (this.#trains.get(repoPath)?.lead === sessionId) return true;
    await this.#changeLead(repoPath, { how: 'marked', to: sessionId, name: member.name });
    await this.check(repoPath);
    return true;
  }

  /**
   * T5-142, the guard for the class `lead-change`: every change of a repo's lead goes through here, and here alone,
   * which writes it and tells the old lead and the new one. The ways in: the card's mark (`marked`), *No lead*
   * (`cleared`), a session's own start ask that `join` makes the lead (`start`, over a closed lead with nothing left to
   * merge too, T5-59), the batch's end (`done`) and a lead whose session is gone (`gone`). `service.test.ts` checks that
   * nothing else writes a lead, and what each way tells whom.
   *
   * - `marked`: the new lead is told the user picked it (T5-108), and the old one, running or closed (queued for it),
   *   that it leads nothing now (T5-109). The train stays, its lead replaced.
   * - `start`: the new lead is told it leads by its own start ask; a closed lead it takes over from is dropped with its
   *   train first, and told who took over (T5-114).
   * - `cleared`: the old lead is told, running or closed (queued for it), so it doesn't go on leading (T5-108).
   * - `done`: the old lead is told while it runs, naming its batch's mode (T7-49), and the log says so.
   * - `gone`: no one is told: the session is neither running nor saved. `note` false leaves the log's line to the
   *   caller (T5-91), and `recheck` false runs no check from inside one.
   */
  async #changeLead(repoPath: string, move: LeadMove): Promise<void> {
    const train = this.#trains.get(repoPath);
    const old = train?.lead;
    const nameOf = (id: string): string | undefined =>
      this.world.members().find((m) => m.sessionId === id)?.name;
    switch (move.how) {
      case 'marked':
      case 'start': {
        if (old === move.to) return;
        if (old !== undefined && move.how === 'start')
          await this.#dropLead(repoPath, 'closed', false); // T5-59
        const kept = this.#trains.get(repoPath);
        if (kept === undefined) this.#trains.set(repoPath, { repoPath, lead: move.to, told: [] });
        else kept.lead = move.to;
        this.#save();
        this.world.leadChanged?.(repoPath, move.to, leadLine(move.how, move.name)); // 5.19, P4; T5-105
        if (!this.#batches.has(repoPath)) this.#send(this.#noBatch(repoPath)); // T5-93: the window marks it
        this.world.note?.(
          repoPath,
          `${move.name ?? move.to} is now this repo's lead: its batch's events go to it.`,
        );
        // Sprint 5.24 (P6): the session is told too, whichever way it became the lead; T5-108: and how.
        await this.#noticeLead(move.to, leadNotice(move.how), 'new lead');
        // T5-109, T5-114: the lead it took over from is told too, running or closed (queued for it).
        if (old !== undefined)
          await this.#noticeLead(old, leadMovedNotice(move.name, move.how), 'old lead');
        return;
      }
      case 'cleared': {
        if (old === undefined) return;
        // T5-103: *No lead* is a window action too, beside the mark.
        this.world.leadChanged?.(repoPath, old, leadLine('cleared', nameOf(old)));
        await this.#dropLead(repoPath, 'cleared');
        await this.#noticeLead(old, leadNotice('cleared'), 'old lead');
        return;
      }
      case 'done': {
        if (old === undefined) return;
        const mode = train?.mode;
        const name = nameOf(old);
        await this.#dropLead(repoPath, 'done', false, false);
        if (this.#runs(old)) await this.#noticeLead(old, doneNotice(mode), 'lead');
        this.world.note?.(repoPath, doneLine(name, mode));
        return;
      }
      case 'gone':
        await this.#dropLead(repoPath, 'gone', move.recheck ?? true, move.note ?? true);
        return;
    }
  }

  /** A notice to a lead, old or new (T5-142): a failure is logged, never thrown, so the change stands. */
  async #noticeLead(sessionId: string, text: string, who: string): Promise<void> {
    await this.world.notify(sessionId, text).catch((error: unknown) => {
      console.error(`Canopy: a notice to the ${who} failed:`, error);
    });
  }

  /**
   * A session a lead's `start_sessions` started for a plan item (sprint 5.18): its branch joins the lead's batch. The
   * asker becomes the repo's lead when the repo has none, or since T5-59 when its lead is closed with nothing of its
   * batch left to merge; a start asked by a session that isn't the lead joins nothing, and its branch is a train of
   * one. Only a session of the repo joins a branch or becomes its lead (sprint 7.3, P4): never Canopy's own session,
   * which starts a repo's lead but leads nothing, nor another repo's session. Answers why it joined no batch, for the
   * start's outcome (T5-59), or undefined once it joined.
   */
  async join(repoPath: string, branch: string, askedBy: string): Promise<string | undefined> {
    try {
      return await this.#join(repoPath, branch, askedBy);
    } finally {
      this.#startedOne(repoPath, branch); // T5-133
    }
  }

  async #join(repoPath: string, branch: string, askedBy: string): Promise<string | undefined> {
    if (!inBatch(branch)) return "it isn't a sprint or task branch";
    // Sprint 7.3 (P4): only a session of the repo joins its batch or becomes its lead; Canopy's own never does.
    const asker = this.world.members().find((m) => m.sessionId === askedBy);
    if (asker?.canopy === true)
      return "Canopy's own session asked for it, and it starts a repo's lead but never is one";
    if (asker?.repoPath !== repoPath)
      return 'a session of another repo asked for it, and only a session of this repo leads its batch';
    let lead = this.#trains.get(repoPath)?.lead;
    let stale: string | undefined; // T5-59: a closed lead with nothing left to merge, the asker takes over from
    if (lead !== undefined && lead !== askedBy) {
      const was = lead;
      // T5-91: a lead that's gone altogether gives way with no line of its own: the asker's *now this repo's lead*
      // says who leads, and a *lead is gone* in the same second read as news of a session that had left long before.
      if (!this.world.members().some((m) => m.sessionId === was))
        await this.#changeLead(repoPath, { how: 'gone', recheck: false, note: false });
      // T5-93: a check ends a lead whose batch is done, running or closed, before the asker is turned away.
      await this.check(repoPath);
      lead = this.#trains.get(repoPath)?.lead;
      if (
        lead !== undefined &&
        lead !== askedBy &&
        !this.#runs(lead) &&
        this.#toMerge(repoPath) === 0
      ) {
        stale = lead; // T5-59: a stale lead, which `#changeLead` drops and tells (T5-114)
      }
    }
    if (lead === undefined || lead === stale) {
      await this.#changeLead(repoPath, { how: 'start', to: askedBy, name: asker.name }); // T5-105
    } else if (lead !== askedBy) {
      const name =
        this.world.members().find((m) => m.sessionId === lead)?.name ?? 'another session';
      if (this.#runs(lead)) return `${name} leads this repo's batch, and only its asks join it`;
      const left = this.#toMerge(repoPath);
      return `${name}, this repo's lead, is closed with ${String(left)} branch${left === 1 ? '' : 'es'} of its batch to merge, and only its asks join it`;
    }
    const kept = this.keptFor(repoPath, branch);
    const at = Math.max(this.world.now(), this.#lastJoin + 1);
    this.#lastJoin = at;
    kept.batchedAt = at;
    this.#save();
    await this.check(repoPath);
    return undefined;
  }

  /** Whether a session runs now (T5-59): a saved one that doesn't is closed. */
  #runs(sessionId: string): boolean {
    return this.world.members().some((m) => m.sessionId === sessionId && m.running === true);
  }

  /** How many branches of a repo's lead's batch are still to merge, as of its last check (T5-59). */
  #toMerge(repoPath: string): number {
    const branches = this.#batches.get(repoPath)?.branches ?? [];
    return branches.filter((b) => b.state !== 'merged' && this.#isBatched(repoPath, b.branch))
      .length;
  }

  /**
   * The lead ended for good, was cleared, or its batch is done (T5-93): its batch's branches are trains of one again,
   * and the log says so unless `note` is false (the caller says it). From inside a check, `recheck` is false: that
   * check goes on, and waiting for another would wait on itself.
   */
  async #dropLead(
    repoPath: string,
    why: 'gone' | 'cleared' | 'closed' | 'done',
    recheck = true,
    note = true,
  ): Promise<void> {
    const train = this.#trains.get(repoPath);
    if (train === undefined) return;
    this.#trains.delete(repoPath);
    this.#trainViews.delete(repoPath);
    for (const kept of this.#kept.values()) {
      if (kept.repoPath === repoPath) {
        delete kept.batchedAt;
        delete kept.dropped;
      }
    }
    const run = this.world.run;
    const base = this.#batches.get(repoPath)?.base;
    if (run !== undefined && base !== undefined && base !== '')
      await dropTrainRef(run, repoPath, base);
    this.#save();
    if (!this.#batches.has(repoPath)) this.#send(this.#noBatch(repoPath)); // T5-93: the window unmarks it
    if (note) this.#noteDrop(repoPath, train.lead, why);
    if (recheck) await this.check(repoPath);
  }

  /** The log's line for a lead that's dropped (`#dropLead`); a batch that's done is said by its caller (T5-93). */
  #noteDrop(repoPath: string, lead: string, why: 'gone' | 'cleared' | 'closed' | 'done'): void {
    if (why === 'done') return;
    const name = this.world.members().find((m) => m.sessionId === lead)?.name;
    if (why === 'closed') {
      // T5-59: the next asker takes over at once, and says so.
      this.world.note?.(
        repoPath,
        `${name ?? 'The lead'} is closed with nothing of its batch left to merge: it is no longer the lead.`,
      );
      return;
    }
    const who =
      why === 'gone'
        ? `${name ?? 'The lead'} is gone`
        : name === undefined
          ? "The repo's lead was cleared"
          : `${name} is no longer the lead`;
    this.world.note?.(repoPath, `${who}: this repo's branches merge one at a time again.`);
  }

  /**
   * A running session is about to edit a file (sprint 5.12, P2): `path` as its agent gave it, absolute. When the file
   * is inside another open sprint branch's `touches`, and the session's own sprint doesn't list it too, the session is
   * told which branch has it, once per session, file and branch; the coordinator gets a copy. Never blocks the edit.
   */
  async edited(sessionId: string, path: string): Promise<void> {
    const members = this.world.members();
    const me = members.find((m) => m.sessionId === sessionId && m.running === true);
    const batch = me === undefined ? undefined : this.#batches.get(me.repoPath);
    if (me?.folder === undefined || batch === undefined) return;
    const { repoPath } = me;
    const file = pathInside(path, me.folder); // T7-52: both sides resolved
    if (file === undefined) return;
    const planOf = (branch: string) => this.world.plan(repoPath, branchItem(branch)?.key);
    if (me.branch !== undefined && covers(sprintRowOf(planOf(me.branch), me.branch)?.touches, file))
      return; // a planned overlap (maintainer, 2026-12-11)
    const owners: FileOwner[] = [];
    for (const b of batch.branches) {
      if (b.branch === me.branch || b.state === 'merged') continue;
      if (!covers(sprintRowOf(planOf(b.branch), b.branch)?.touches, file)) continue;
      const warned = `${sessionId}\u0000${file}\u0000${b.branch}`;
      if (this.#warned.has(warned)) continue;
      this.#warned.add(warned);
      const sessions = b.sessionIds
        .map((id) => members.find((m) => m.sessionId === id))
        .filter((m): m is BatchMember => m !== undefined)
        .sort((x, y) => Number(y.running === true) - Number(x.running === true));
      const item = itemOf(b.branch);
      owners.push({
        branch: b.branch,
        ...(item === undefined ? {} : { item }),
        sessions: sessions.map((m) => m.name ?? m.sessionId),
        running: sessions.some((m) => m.running === true),
      });
    }
    if (owners.length === 0) return;
    // Sprint 5.18 (P7): to the editing session alone, in one line; the lead gets only its batch's events.
    const text = oneLine(ownershipText(file, owners));
    await this.world.notify(sessionId, text).catch((error: unknown) => {
      console.error('Canopy: an ownership warning failed:', error);
    });
  }

  /** Checks now and every `everyMs`: `CHECK_MS`, or the end-to-end test's shorter read (sprint 4.4, P8). */
  start(everyMs = CHECK_MS): void {
    if (this.#timer !== undefined) return;
    void this.check();
    this.#timer = setInterval(() => void this.check(), everyMs);
    this.#timer.unref();
  }

  stop(): void {
    if (this.#timer !== undefined) clearInterval(this.#timer);
    this.#timer = undefined;
  }

  /** Checks every repo's batch (or only `only`'s), one check at a time. */
  check(only?: string): Promise<void> {
    const next = this.#checking.then(() => this.#checkAll(only));
    this.#checking = next.catch((error: unknown) => {
      console.error('Canopy: the batch check failed:', error);
    });
    return next;
  }

  async #checkAll(only: string | undefined): Promise<void> {
    // T5-125: a lead whose session is neither running nor saved any more is dropped first, in a repo with no batch
    // branch too, which `#checkRepo` never sees: the `batch` read named a lead left over from the last batch, that
    // `sessions` listed nowhere (2026-12-16).
    const everyone = this.world.members();
    for (const t of [...this.#trains.values()]) {
      if (only !== undefined && only !== t.repoPath) continue;
      if (!everyone.some((m) => m.sessionId === t.lead))
        await this.#changeLead(t.repoPath, { how: 'gone', recheck: false });
    }
    // Sprint 5.18: a lead's own `plan-*` branch is in the batch too, and rides last in its train.
    const members = this.world
      .members()
      .filter(
        (m) =>
          inBatch(m.branch) ||
          (isLeadBranch(m.branch) && this.#trains.get(m.repoPath)?.lead === m.sessionId),
      );
    const repos = new Set(members.map((m) => m.repoPath));
    // Sprint 5.22 (P2): a lead's named plan branch is in its batch with no session on it, the lead's folder anywhere.
    for (const t of this.#trains.values()) if (t.planBranch !== undefined) repos.add(t.repoPath);
    // T5-95: so is a branch of the batch with no session on it, while its worktree is there, merged or not (T5-99).
    const live = new Set(members.map((m) => key(m.repoPath, m.branch ?? '')));
    const idle = await this.#idleBatched(live);
    for (const [repoPath, branches] of idle) {
      repos.add(repoPath);
      for (const b of branches) live.add(key(repoPath, b));
    }
    // Branches no session is on any more, nor a worktree (T5-95), leave the batch, with what was kept for them. T5-106:
    // a check of one repo drops its own too, as the `batch` and `train` reads and the end of a worktree's removal run
    // one: a lead's read right after its last worktree went listed that branch, with no lead, until the next check.
    for (const t of this.#trains.values())
      if (t.planBranch !== undefined) live.add(key(t.repoPath, t.planBranch));
    let dropped = false;
    for (const [k, kept] of [...this.#kept]) {
      if (live.has(k) || (only !== undefined && kept.repoPath !== only)) continue;
      this.#kept.delete(k);
      dropped = true;
    }
    if (dropped) this.#save();
    for (const repoPath of [...this.#batches.keys()]) {
      if (repos.has(repoPath) || (only !== undefined && repoPath !== only)) continue;
      this.#batches.delete(repoPath);
      this.#send(this.#noBatch(repoPath));
    }
    // T5-93: a repo with a lead but no session on any of its batch's branches, nor a plan branch, has nothing of its
    // batch left: the check of its branches never runs, so its lead would stay with *No batch* (T4-27).
    // A lead with no batch, picked before it or with its batch's branches gone, is sent to the window all the same.
    for (const t of [...this.#trains.values()]) {
      if (repos.has(t.repoPath) || (only !== undefined && only !== t.repoPath)) continue;
      await this.#batchDone(t.repoPath, false);
      if (!this.#batches.has(t.repoPath)) this.#send(this.#noBatch(t.repoPath));
    }
    for (const repoPath of repos) {
      if (only !== undefined && only !== repoPath) continue;
      await this.#checkRepo(
        repoPath,
        members.filter((m) => m.repoPath === repoPath),
        idle.get(repoPath),
      );
    }
  }

  /**
   * T5-95: the branches of each repo's lead's batch that no session is on any more, still checked out in one of its
   * worktrees. They stay in the batch until their worktree is removed, as they did while a session was saved there: a
   * semi-auto lead that ended a worker's session removes its worktree with no *Confirm*, whether or not a check ran in
   * between, and a batch isn't done while one of its worktrees is still to remove. T5-99: a merged branch too, the
   * usual case, since a lead ends its workers once their train merged.
   */
  async #idleBatched(live: ReadonlySet<string>): Promise<Map<string, string[]>> {
    const candidates = new Map<string, string[]>();
    for (const [k, kept] of this.#kept) {
      if (live.has(k) || kept.batchedAt === undefined || !inBatch(kept.branch)) continue;
      if (!this.#trains.has(kept.repoPath)) continue;
      candidates.set(kept.repoPath, [...(candidates.get(kept.repoPath) ?? []), kept.branch]);
    }
    const idle = new Map<string, string[]>();
    for (const [repoPath, branches] of candidates) {
      const out = await this.world.git(repoPath, ['worktree', 'list', '--porcelain']);
      const there = worktreeBranches(out ?? '');
      const kept = branches.filter((b) => there.has(b));
      if (kept.length > 0) idle.set(repoPath, kept);
    }
    return idle;
  }

  /** Whether a branch merged, as its notices and the repo's last check say. */
  #wasMerged(repoPath: string, branch: string): boolean {
    return (
      this.#kept.get(key(repoPath, branch))?.told.includes('merged') === true ||
      this.#batches.get(repoPath)?.branches.find((b) => b.branch === branch)?.state === 'merged'
    );
  }

  async #checkRepo(
    repoPath: string,
    members: readonly BatchMember[],
    idle: readonly string[] = [],
  ): Promise<void> {
    const lead = this.#trains.get(repoPath)?.lead;
    if (lead !== undefined && !this.world.members().some((m) => m.sessionId === lead)) {
      // Sprint 5.18: the lead's session is neither running nor saved any more.
      await this.#changeLead(repoPath, { how: 'gone', recheck: false });
    }
    const base = await this.#base(repoPath);
    if (base === undefined) {
      // No `origin` to merge into: no batch.
      if (this.#batches.delete(repoPath)) this.#send(this.#noBatch(repoPath));
      return;
    }
    const sessions = new Map<string, string[]>();
    for (const m of members) {
      const branch = m.branch ?? '';
      sessions.set(branch, [...(sessions.get(branch) ?? []), m.sessionId]);
    }
    if (await this.#keepPlanBranch(repoPath, sessions)) this.#save();
    for (const b of idle) if (!sessions.has(b)) sessions.set(b, []); // T5-95
    const branches = [...sessions.keys()].sort();
    const heads = new Map<string, string | undefined>();
    for (const branch of branches)
      heads.set(branch, await this.#commit(repoPath, `refs/heads/${branch}`));

    // First what git says of each branch, so a constraint can read another's merge.
    const merged = new Map<string, boolean>();
    const hasMain = new Map<string, boolean>();
    let changedKept = false;
    // Sprint 5.24 (P9): a sprint or task branch whose ref is gone, with no running session on it, leaves the batch.
    const runningOn = new Set(members.filter((m) => m.running === true).map((m) => m.branch));
    for (const branch of [...branches]) {
      if (!inBatch(branch) || heads.get(branch) !== undefined || runningOn.has(branch)) continue;
      branches.splice(branches.indexOf(branch), 1);
      sessions.delete(branch);
      if (await this.#gone(repoPath, branch)) changedKept = true;
    }
    for (const branch of branches) {
      const head = heads.get(branch);
      const kept = this.keptFor(repoPath, branch);
      if (kept.gate?.result === 'running' && head !== undefined && kept.gate.sha !== head) {
        // Sprint 5.22 (P7): a *running* report on a commit the branch moved past is stale: no gate runs on the head.
        delete kept.gate;
        changedKept = true;
      }
      if (head === undefined) {
        merged.set(branch, false);
        hasMain.set(branch, false);
        continue;
      }
      const inBase = await this.#isAncestor(repoPath, head, base.sha);
      // T5-33 (sprint 5.18, P10): ahead only by a commit of its own, one neither `origin/<default>` nor the local
      // default branch has. A branch cut from an unpushed default branch isn't ahead, so a PR that carries those
      // commits in doesn't make it merged.
      if (!inBase && !kept.seenAhead && (await this.#ownCommits(repoPath, head, base))) {
        kept.seenAhead = true;
        changedKept = true;
      }
      if (!inBase && kept.told.includes('merged')) {
        // A merged branch that moves ahead again is told again when it merges again.
        kept.told = kept.told.filter((t) => t !== 'merged');
        changedKept = true;
      }
      // T5-129: a car its train merged with nothing of its own to merge reads merged too, not *working*.
      merged.set(branch, inBase && (kept.seenAhead || kept.nothingToMerge !== undefined));
      hasMain.set(branch, await this.#isAncestor(repoPath, base.sha, head));
    }

    const facts: BranchFacts[] = [];
    for (const branch of branches) {
      const kept = this.keptFor(repoPath, branch);
      const head = heads.get(branch);
      // Sprint 5.13: a keyed sprint's `depends_on` names sprints of its own plan.
      const own = this.world.plan(repoPath, branchItem(branch)?.key);
      const unmet = [
        ...(await this.#unmetDependencies(repoPath, branch, own, merged, base.sha)),
        ...(await this.#unmetAfters(repoPath, kept, branches, merged, base.sha)),
      ];
      const markdownSinceGate =
        head !== undefined &&
        kept.gate?.result === 'passed' &&
        kept.gate.sha !== head &&
        kept.check?.sha === head
          ? await this.#markdownOnly(repoPath, kept.gate.sha, head)
          : false;
      // Sprint 5.18: a branch of the lead's batch, whether its head is pushed, and the lead's drop.
      const train = this.#trains.get(repoPath);
      const leadsOwn = isLeadBranch(branch) && train !== undefined;
      const batched = train !== undefined && (kept.batchedAt !== undefined || leadsOwn);
      const pushed =
        batched && head !== undefined
          ? (await this.#commit(repoPath, `refs/remotes/origin/${branch}`)) === head
          : false;
      const dropped = batched ? this.#droppedWhy(repoPath, kept, head) : undefined;
      if (kept.dropped !== undefined && dropped === undefined) {
        delete kept.dropped;
        changedKept = true;
      }
      facts.push({
        branch,
        ...(head === undefined ? {} : { head }),
        ...(batched ? { batched: true, pushed } : {}),
        ...(dropped === undefined ? {} : { dropped }),
        hasMain: hasMain.get(branch) ?? false,
        merged: merged.get(branch) ?? false,
        ...(merged.get(branch) === true && !kept.seenAhead ? { nothingToMerge: true } : {}),
        ...(kept.gate === undefined ? {} : { gate: kept.gate }),
        ...(kept.check === undefined ? {} : { check: kept.check }),
        markdownSinceGate,
        unmet,
        held: kept.heldAt !== undefined,
        ...(kept.aheadAt === undefined ? {} : { aheadAt: kept.aheadAt }),
        ...(kept.readySince === undefined ? {} : { readySince: kept.readySince }),
      });
    }

    this.#unmet.set(repoPath, new Map(facts.map((f) => [f.branch, f.unmet])));
    // Sprint 5.18: the lead's batch's train moves on (P2, P4, P5) before the states are worked out.
    if (await this.#stepTrain(repoPath, base, facts, sessions)) changedKept = true;
    // T5-129: a car the train merged with nothing to merge reads merged from the check that saw the train merge.
    for (const [i, f] of facts.entries()) {
      const kept = this.keptFor(repoPath, f.branch);
      if (f.merged || kept.nothingToMerge === undefined || kept.seenAhead || f.head === undefined)
        continue;
      if (!(await this.#isAncestor(repoPath, f.head, base.sha))) continue;
      facts[i] = { ...f, merged: true, nothingToMerge: true };
      merged.set(f.branch, true);
    }
    const kt = this.#trains.get(repoPath);
    const verdicts = workOut({
      base: base.name,
      branches: facts,
      now: this.world.now(),
      ...(kt === undefined
        ? {}
        : {
            train: {
              state: this.#trainState(kt),
              ...(kt.commit === undefined ? {} : { commit: kt.commit }),
              cars: this.#plannedCars(kt, facts),
            },
          }),
    });
    for (const v of verdicts) {
      const kept = this.keptFor(repoPath, v.branch);
      if (kept.readySince !== v.readySince) {
        if (v.readySince === undefined) delete kept.readySince;
        else kept.readySince = v.readySince;
        changedKept = true;
      }
    }
    if (await this.#notices(repoPath, base, verdicts, facts, sessions)) changedKept = true;
    if (changedKept) this.#save();
    // T5-93: a batched branch this check sees, with a session on it; a check of one repo forgets no kept branch.
    const left = branches.some((b) => this.#kept.get(key(repoPath, b))?.batchedAt !== undefined);
    await this.#batchDone(repoPath, left, branches, merged);

    const current = this.#trains.get(repoPath);
    const trainView = current === undefined ? undefined : this.#trainView(current, facts);
    if (trainView === undefined) this.#trainViews.delete(repoPath);
    else this.#trainViews.set(repoPath, trainView);
    const batch: RepoBatch = {
      repoPath,
      base: base.name,
      baseSha: base.sha,
      ...(current === undefined ? {} : { coordinator: current.lead }),
      branches: verdicts.map((v) => this.#view(repoPath, v, sessions.get(v.branch) ?? [])),
      ...(trainView === undefined ? {} : { train: trainView }),
    };
    this.#batches.set(repoPath, batch);
    this.#send(batch);
  }

  /**
   * A lead's batch is done once none of its branches is left and its own `plan-*` branch, if open, merged (T5-93; sprint
   * 7.6, P3 for its mode): the lead stops being the repo's lead, and its semi-auto ends with it. The lead hears it while
   * it runs, and the log says so; the next session to start plan items leads the next batch, and its start asks for the
   * batch's mode again. Answers whether the lead went. A lead no branch ever joined (one picked in the window) stays.
   */
  async #batchDone(
    repoPath: string,
    left: boolean,
    branches: readonly string[] = [],
    merged: ReadonlyMap<string, boolean> = new Map(),
  ): Promise<boolean> {
    const train = this.#trains.get(repoPath);
    if (train === undefined) return false;
    if (left) {
      if (train.joined !== true) {
        train.joined = true;
        this.#save();
      }
      return false;
    }
    // A store from before T5-93 has no `joined`: a train that merged, or a mode, says a batch was there.
    if (train.joined !== true && train.merged !== true && train.mode === undefined) return false;
    const members = this.world.members();
    const ownOpen = branches.some(
      (b) =>
        isLeadBranch(b) &&
        merged.get(b) !== true &&
        (b === train.planBranch ||
          members.some((m) => m.sessionId === train.lead && m.branch === b)),
    );
    if (ownOpen) return false;
    await this.#changeLead(repoPath, { how: 'done' });
    return true;
  }

  /**
   * The *clear* and *merged* notices this check calls for (P4), each once: kept in `told`, so a restart sends none
   * again. Answers whether `told` changed.
   */
  async #notices(
    repoPath: string,
    base: { name: string; sha: string },
    verdicts: readonly BranchVerdict[],
    facts: readonly BranchFacts[],
    sessions: ReadonlyMap<string, readonly string[]>,
  ): Promise<boolean> {
    const members = this.world.members();
    const factOf = new Map(facts.map((f) => [f.branch, f]));
    let changed = false;
    let mergedNow = false;
    for (const v of verdicts) {
      const kept = this.keptFor(repoPath, v.branch);
      const fact = factOf.get(v.branch);
      // Sprint 5.18 (P7): a branch of the lead's batch gets no *clear*, *merged* or *moved*: its train is the lead's.
      if (fact?.batched === true) {
        if (v.state === 'merged' && !kept.told.includes('merged')) {
          kept.told = [...kept.told, 'merged'];
          changed = true;
        }
        continue;
      }
      // *Clear* is told once per head (T5-18): a hold and its release, or another branch's turn, take it away and give
      // it back with nothing new about the branch; only a new head is a new event. The kept one goes with its head.
      const told = fact?.head === undefined ? undefined : `clear:${fact.head}`;
      if (kept.told.some((t) => t.startsWith('clear:') && t !== told)) {
        kept.told = kept.told.filter((t) => !t.startsWith('clear:') || t === told);
        changed = true;
      }
      if (
        v.state === 'clear' &&
        told !== undefined &&
        fact !== undefined &&
        !kept.told.includes(told)
      ) {
        kept.told = [...kept.told, told];
        changed = true;
        await this.#tell(
          v.branch,
          members,
          sessions.get(v.branch) ?? [],
          clearText(fact, base.name),
        );
      }
      if (v.state === 'merged' && !kept.told.includes('merged')) {
        kept.told = [...kept.told, 'merged'];
        changed = true;
        for (const other of verdicts) {
          const fact = factOf.get(other.branch);
          if (other.branch === v.branch || other.state === 'merged' || fact?.batched === true)
            continue;
          // Sprint 5.24 (P8): a branch with no commits of its own has nothing to bring `main` into.
          if (!this.keptFor(repoPath, other.branch).seenAhead) continue;
          const text = await this.#mergedText(repoPath, v.branch, base, fact);
          await this.#tell(other.branch, members, sessions.get(other.branch) ?? [], text);
        }
        mergedNow = true;
      }
    }
    // P3a: `origin/<default>` moved with no batch branch merged (a direct commit, such as a roadmap edit), once per
    // new commit, to each branch it moved under. Not at a repo's first check in this run: nothing moved yet.
    const last = this.#lastBase.get(repoPath);
    this.#lastBase.set(repoPath, base.sha);
    // Sprint 5.24 (P8): while the lead's train merges, the branches outside it hear nothing per merge; once its last
    // branch merged, they hear the train once.
    const train = this.#trains.get(repoPath);
    const merging =
      train?.commit !== undefined &&
      train.merged !== true &&
      (this.#mergedCars.get(repoPath) ?? 0) > 0;
    const landed = this.#trainLanded.get(repoPath);
    this.#trainLanded.delete(repoPath);
    if (landed !== undefined) {
      for (const v of verdicts) {
        const fact = factOf.get(v.branch);
        if (v.state === 'merged' || fact?.head === undefined || fact.hasMain) continue;
        if (fact.batched === true || !this.keptFor(repoPath, v.branch).seenAhead) continue;
        const text = await this.#movedText(
          repoPath,
          `The train of ${String(landed)} merged into \`${base.name}\``,
          base,
          fact,
        );
        await this.#tell(v.branch, members, sessions.get(v.branch) ?? [], text);
      }
    } else if (last !== undefined && last !== base.sha && !mergedNow && !merging) {
      for (const v of verdicts) {
        const fact = factOf.get(v.branch);
        if (v.state === 'merged' || fact?.head === undefined || fact.hasMain) continue;
        if (fact.batched === true) continue; // P7: the lead is told of a move under its train
        if (!this.keptFor(repoPath, v.branch).seenAhead) continue; // sprint 5.24, P8
        const text = await this.#movedText(
          repoPath,
          `\`${base.name}\` moved to \`${short(base.sha)}\` with no branch merged`,
          base,
          fact,
        );
        await this.#tell(v.branch, members, sessions.get(v.branch) ?? [], text);
      }
    }
    return changed;
  }

  /** What a branch's sessions are told when another merged: bring the default branch in, and what it does to a gate. */
  async #mergedText(
    repoPath: string,
    merged: string,
    base: { name: string; sha: string },
    fact: BranchFacts | undefined,
  ): Promise<string> {
    return this.#movedText(repoPath, `${named(merged)} merged into \`${base.name}\``, base, fact);
  }

  /** What a branch is told when the default branch moved (a merge, or P3a's direct commit): bring it in, and its gate. */
  async #movedText(
    repoPath: string,
    first: string,
    base: { name: string; sha: string },
    fact: BranchFacts | undefined,
  ): Promise<string> {
    const head = fact?.head;
    if (head === undefined) return `${first}.`;
    if (fact?.hasMain === true) return `${first}; it's already in your branch.`;
    const gate = fact?.gate;
    const gated =
      gate?.result === 'passed' &&
      (gate.sha === head || (fact?.markdownSinceGate === true && fact.check?.sha === head));
    if (!gated) return `${first}: bring \`${base.name}\` in before your gate.`;
    const from = (await this.world.git(repoPath, ['merge-base', head, base.sha]))?.trim();
    const markdown =
      from !== undefined && from !== '' && (await this.#markdownOnly(repoPath, from, base.sha));
    return markdown
      ? `${first}: bring \`${base.name}\` in. Only Markdown came in: your gate on \`${short(gate.sha)}\` counts once a check passes on the new head.`
      : `${first}: bring \`${base.name}\` in; your gate on \`${short(gate.sha)}\` no longer counts.`;
  }

  /**
   * Sends a notice about a branch to its running sessions, else to its saved ones (queued), in one line (sprint 5.18,
   * P7: no longer to 5.12's coordinator in their place).
   */
  async #tell(
    branch: string,
    members: readonly BatchMember[],
    sessionIds: readonly string[],
    text: string,
  ): Promise<void> {
    const running = sessionIds.filter((id) =>
      members.some((m) => m.sessionId === id && m.running === true),
    );
    for (const id of running.length > 0 ? running : sessionIds) {
      await this.world.notify(id, oneLine(text)).catch((error: unknown) => {
        console.error(`Canopy: a batch notice about ${branch} failed:`, error);
      });
    }
  }

  /** Sends one of its batch's events to a repo's lead (sprint 5.18, P7), once per `told` key. Answers whether it sent. */
  async #tellLead(train: Mutable<KeptTrain>, told: string, text: string): Promise<boolean> {
    if (train.told.includes(told)) return false;
    train.told = [...train.told, told];
    await this.world.notify(train.lead, oneLine(text)).catch((error: unknown) => {
      console.error('Canopy: a notice to the lead failed:', error);
    });
    return true;
  }

  #view(repoPath: string, v: BranchVerdict, sessionIds: readonly string[]): BatchBranch {
    const kept = this.keptFor(repoPath, v.branch);
    const item = itemOf(v.branch);
    return {
      branch: v.branch,
      ...(item === undefined ? {} : { item }),
      state: v.state,
      ...(v.place === undefined ? {} : { place: v.place }),
      waitsOn: v.waitsOn,
      reason: v.reason,
      sessionIds,
      ...(kept.gate === undefined ? {} : { gate: kept.gate }),
      after: kept.after.map((a) => ({ on: a.on, why: a.why })),
      held: kept.heldAt !== undefined,
      ahead: kept.aheadAt !== undefined,
      ...(this.#isBatched(repoPath, v.branch) ? { batched: true as const } : {}),
    };
  }

  /**
   * Whether a branch is in its repo's lead's batch (sprint 5.18): it joined it, or it's the lead's own `plan-*`: the
   * one its session is on, or since sprint 5.22 the one it named.
   */
  #isBatched(repoPath: string, branch: string): boolean {
    const train = this.#trains.get(repoPath);
    if (train === undefined) return false;
    if (this.keptFor(repoPath, branch).batchedAt !== undefined) return true;
    if (train.planBranch === branch) return true; // sprint 5.22 (P2)
    return (
      isLeadBranch(branch) &&
      this.world.members().some((m) => m.sessionId === train.lead && m.branch === branch)
    );
  }

  // Sprint 5.18 (ADR 0024): the lead's batch's train.

  /**
   * Why a branch of a batch is out of the train now: dropped, or waiting on a branch that's dropped. T5-118: a drop
   * holds whatever the branch's head does, until its session reports ready on a new head (`report`) or the lead builds
   * it in by name (`trainBuild`): in the batch of 2026-12-15 a commit of 7.2's, with no report, brought it back a
   * minute after the next train's gate passed, and voided that train.
   */
  #droppedWhy(repoPath: string, kept: KeptBranch, head: string | undefined): string | undefined {
    const d = kept.dropped;
    if (d === undefined || head === undefined) return undefined;
    if (d.on !== undefined) {
      return this.#kept.get(key(repoPath, d.on))?.dropped === undefined ? undefined : d.why;
    }
    return d.why;
  }

  /** Whether a branch has a commit of its own: one neither `origin/<default>` nor the local default branch has (T5-33). */
  async #ownCommits(
    repoPath: string,
    head: string,
    base: { name: string; sha: string },
  ): Promise<boolean> {
    const local = await this.#commit(repoPath, `refs/heads/${base.name}`);
    const out = await this.world.git(repoPath, [
      'rev-list',
      '--count',
      head,
      `^${base.sha}`,
      ...(local === undefined ? [] : [`^${local}`]),
      '--',
    ]);
    return Number(out?.trim() ?? '0') > 0;
  }

  /** The branches of the batch still to merge: not merged, held or (unless `dropped`, T5-118) dropped. */
  #live(facts: readonly BranchFacts[], dropped = false): BranchFacts[] {
    return facts.filter(
      (f) => f.batched === true && !f.merged && !f.held && (dropped || f.dropped === undefined),
    );
  }

  /** Whether a branch of the batch is ready (P4): a check on its pushed head, and nothing outside the batch to wait on. */
  #ready(f: BranchFacts, facts: readonly BranchFacts[]): boolean {
    return this.#notReady(f, facts) === undefined;
  }

  /** Why a branch of the batch isn't ready, in words for the lead; undefined when it is (T5-117: each wait named). */
  #notReady(f: BranchFacts, facts: readonly BranchFacts[]): string | undefined {
    const batched = new Set<string>();
    for (const b of facts) {
      if (b.batched !== true) continue;
      batched.add(b.branch);
      const item = itemOf(b.branch);
      if (item !== undefined) batched.add(item);
    }
    if (f.head === undefined) return 'it has no head';
    if (!checkedHead(f)) return 'no check passed on its head';
    if (f.pushed !== true) return "its head isn't pushed";
    const outside = f.unmet.filter((w) => !batched.has(w.on));
    if (outside.length === 0) return undefined;
    return `it waits on ${outside.map((w) => `${w.on} (${w.why})`).join(', ')}, outside the batch`;
  }

  /** The train's order for these branches of the batch (P2). */
  #order(repoPath: string, branches: readonly BranchFacts[]): string[] {
    return trainOrder(
      branches.map((f) => ({
        branch: f.branch,
        joinedAt: this.keptFor(repoPath, f.branch).batchedAt ?? Number.MAX_SAFE_INTEGER,
        waits: f.unmet,
        ...(isLeadBranch(f.branch) ? { lead: true } : {}),
      })),
    );
  }

  /** The train's branches: as built, or as it would be built now. */
  #plannedCars(train: KeptTrain, facts: readonly BranchFacts[]): string[] {
    if (train.cars !== undefined && train.commit !== undefined)
      return train.cars.map((c) => c.branch);
    return this.#order(train.repoPath, this.#live(facts));
  }

  #trainState(train: KeptTrain): TrainState {
    if (train.merged === true) return 'merged';
    if (train.conflict !== undefined) return 'conflict';
    const { commit } = train;
    if (commit === undefined || train.cars === undefined) return 'building';
    if ((this.#mergedCars.get(train.repoPath) ?? 0) > 0) return 'merging';
    if (train.gate?.sha === commit) {
      if (train.gate.result === 'running') return 'gating';
      if (train.gate.result === 'passed') return 'passed';
      return 'failed';
    }
    if (train.carried?.result === 'passed' && train.check?.sha === commit) return 'passed';
    return 'built';
  }

  /**
   * *1 of 3 merged*, counting only the cars with commits of their own (T5-124), and naming the rest, which have nothing
   * to merge.
   */
  #mergingReason(train: KeptTrain, carCount: number): string {
    const merged = this.#mergedCars.get(train.repoPath) ?? 0;
    const own = this.#ownCars.get(train.repoPath);
    const ownCount = own !== undefined && own.commit === train.commit ? own.cars.length : carCount;
    const empty = carCount - ownCount;
    return `${String(merged)} of ${String(ownCount)} merged${empty > 0 ? `; ${String(empty)} with nothing to merge` : ''}`;
  }

  #trainView(train: KeptTrain, facts: readonly BranchFacts[]): TrainView {
    const state = this.#trainState(train);
    const cars = this.#plannedCars(train, facts);
    const at = train.commit === undefined ? '' : short(train.commit);
    const base = this.#batches.get(train.repoPath)?.base ?? 'main';
    const conflict = train.conflict;
    const reason = {
      building: this.#buildingReason(train.repoPath, { cars }, facts),
      conflict:
        conflict === undefined
          ? 'conflict'
          : `${named(conflict.branch)} conflicts with ${conflict.with === undefined ? `\`${base}\`` : named(conflict.with)} in ${fileList(conflict.files)}`,
      built:
        train.carried?.result === 'passed'
          ? `built as ${at}; its earlier gate counts once a check passes on it`
          : `built as ${at}; waits for the lead's gate`,
      gating: `gate running on ${at}`,
      passed: `gate passed on ${at}; merges in this order`,
      failed: `gate failed on ${at}`,
      merging: this.#mergingReason(train, cars.length),
      merged: `merged as ${at}`,
    }[state];
    return {
      state,
      lead: train.lead,
      ...(train.planBranch === undefined ? {} : { plan: train.planBranch }),
      ...(train.commit === undefined ? {} : { commit: train.commit }),
      cars,
      ...(train.subset === true ? { subset: true } : {}),
      ...(conflict === undefined
        ? {}
        : {
            conflict: {
              branch: conflict.branch,
              ...(conflict.with === undefined ? {} : { with: conflict.with }),
              files: conflict.files,
            },
          }),
      ...(train.gate === undefined ? {} : { gate: train.gate }),
      reason,
      ...(train.mode === undefined ? {} : { mode: train.mode }), // sprint 7.6
    };
  }

  /**
   * T5-124: the cars of a built train with a commit of their own over the base it was built on (`baseSha`), kept per
   * train commit. A train kept from before `baseSha` was kept counts every car as its own, as before.
   */
  async #ownCarsOf(
    repoPath: string,
    train: KeptTrain,
    commit: string,
    cars: readonly TrainCar[],
  ): Promise<readonly TrainCar[]> {
    const known = this.#ownCars.get(repoPath);
    if (known?.commit === commit) return known.cars;
    const { baseSha } = train;
    const own: TrainCar[] = [];
    for (const car of cars) {
      if (baseSha === undefined || !(await this.#isAncestor(repoPath, car.head, baseSha)))
        own.push(car);
    }
    this.#ownCars.set(repoPath, { commit, cars: own });
    return own;
  }

  /** Forgets the train out, keeping the lead and what it was told. */
  #resetTrain(train: Mutable<KeptTrain>): void {
    delete train.commit;
    delete train.cars;
    delete train.baseSha;
    delete train.subset;
    delete train.conflict;
    delete train.gate;
    delete train.check;
    delete train.carried;
    delete train.merged;
    train.told = train.told.slice(-64);
    this.#mergedCars.delete(train.repoPath);
    this.#ownCars.delete(train.repoPath);
  }

  /**
   * The commits that came into the default branch between two of its commits other than the train's own merges, in
   * order; undefined when `from` isn't in `to` any more (history rewritten). A merge of the train's next branch, by its
   * second parent, is the train's.
   */
  async #foreign(
    repoPath: string,
    from: string,
    to: string,
    cars: readonly TrainCar[],
    trainCommit: string,
  ): Promise<string[] | undefined> {
    if (!(await this.#isAncestor(repoPath, from, to))) return undefined;
    const out = await this.world.git(repoPath, [
      'rev-list',
      '--first-parent',
      '--reverse',
      '--parents',
      `${from}..${to}`,
      '--',
    ]);
    if (out === undefined) return undefined;
    const foreign: string[] = [];
    let next = 0;
    let trees: readonly string[] | undefined;
    for (const line of out.split('\n')) {
      const [commit, , second] = line.trim().split(' ');
      if (commit === undefined || commit === '') continue;
      const car = cars[next];
      if (second !== undefined && car !== undefined) {
        if (car.head === second) {
          next += 1;
          continue;
        }
        // Sprint 5.24 (P13, T5-80): the car moved past its build with what was tested, as when its worker merged
        // `origin/<default>` in so the forge would merge it: a later head of the branch with the train's tree for it.
        trees ??= await this.#carTrees(repoPath, from, trainCommit);
        if (
          trees?.[next] !== undefined &&
          (await this.#isAncestor(repoPath, car.head, second)) &&
          (await this.world.git(repoPath, ['rev-parse', `${second}^{tree}`]))?.trim() ===
            trees[next]
        ) {
          next += 1;
          continue;
        }
      }
      foreign.push(commit);
    }
    return foreign;
  }

  /**
   * The train's tree after each of its cars, in order (sprint 5.24, P13): its first-parent commits from the base it was
   * built on. Undefined when git can't list them.
   */
  async #carTrees(
    repoPath: string,
    baseSha: string,
    trainCommit: string,
  ): Promise<string[] | undefined> {
    const out = await this.world.git(repoPath, [
      'log',
      '--first-parent',
      '--reverse',
      '--format=%T',
      `${baseSha}..${trainCommit}`,
      '--',
    ]);
    return out
      ?.split('\n')
      .filter((t) => t.trim() !== '')
      .map((t) => t.trim());
  }

  /** Builds the train from `cars` and tells whom it concerns: the lead, and on a conflict the later branch too (P2). */
  async #build(
    train: Mutable<KeptTrain>,
    base: { name: string; sha: string },
    cars: readonly TrainCar[],
    subset: boolean,
    sessions: ReadonlyMap<string, readonly string[]>,
  ): Promise<void> {
    const run = this.world.run;
    if (run === undefined) return;
    const { repoPath } = train;
    const built = await buildTrain(run, repoPath, base, cars);
    if (built.kind === 'error') {
      await this.#tellLead(
        train,
        `error:${base.sha}:${cars.map((c) => c.head).join(',')}`,
        `Train not built: ${built.message}`,
      );
      return;
    }
    const carried = train.carried;
    this.#resetTrain(train);
    if (built.kind === 'conflict') {
      train.conflict = {
        branch: built.branch,
        ...(built.with === undefined ? {} : { with: built.with }),
        files: built.files,
        cars,
        baseSha: base.sha,
      };
      const other = built.with === undefined ? `\`${base.name}\`` : named(built.with);
      const merge = `origin/${built.with ?? base.name}`;
      const head = cars.find((c) => c.branch === built.branch)?.head ?? '';
      const told = `conflict:${built.branch}:${head}:${base.sha}`;
      if (!train.told.includes(told)) {
        await this.#tell(
          built.branch,
          this.world.members(),
          sessions.get(built.branch) ?? [],
          `Train: you conflict with ${other} in ${fileList(built.files)}. Merge \`${merge}\` in, keep both sides, push, then report ready (\`gate\`, kind \`check\`).`,
        );
      }
      await this.#tellLead(
        train,
        told,
        `Train stopped: ${named(built.branch)} conflicts with ${other} in ${fileList(built.files)}; its session is told to merge it in.`,
      );
      return;
    }
    train.commit = built.commit;
    train.cars = cars;
    train.baseSha = base.sha;
    if (subset) train.subset = true;
    if (carried !== undefined) train.carried = carried;
    const names = cars.map((c) => named(c.branch)).join(', ');
    const then =
      carried?.result === 'passed'
        ? 'Its earlier gate counts once a check passes on it.'
        : 'Gate it, and report with `gate` on that commit.';
    await this.#tellLead(
      train,
      `built:${built.commit}`,
      subset
        ? `Train built from ${names}: \`${short(built.commit)}\`. ${then}`
        : `All ${String(cars.length)} ready; train built: \`${short(built.commit)}\` = \`${base.name}\` + ${names}. ${then}`,
    );
  }

  /**
   * Moves the repo's train on (P2, P4, P5): its merges and the tree check after the last; a train made void by a branch
   * that moved or joined, or by the default branch moving under it; and a build once every branch of the batch is
   * ready. Answers whether what's kept changed.
   */
  async #stepTrain(
    repoPath: string,
    base: { name: string; sha: string },
    facts: readonly BranchFacts[],
    sessions: ReadonlyMap<string, readonly string[]>,
  ): Promise<boolean> {
    const train = this.#trains.get(repoPath);
    if (train === undefined) return false;
    this.#lastFacts.set(repoPath, facts);
    const factOf = new Map(facts.map((f) => [f.branch, f]));
    const live = this.#live(facts);
    const run = this.world.run;
    const told = train.told.length;
    let changed = false;

    const { commit, cars } = train;
    if (commit !== undefined && cars !== undefined && train.merged !== true) {
      // T5-124: only a car with commits of its own merges. One at the base's commit is in the base from the start, and
      // counted merged it put a train no branch had merged into *merging* before its gate (the batch of 2026-12-16).
      const own = await this.#ownCarsOf(repoPath, train, commit, cars);
      const merged: string[] = [];
      for (const car of own) {
        if (await this.#isAncestor(repoPath, car.head, base.sha)) merged.push(car.branch);
      }
      this.#mergedCars.set(repoPath, merged.length);
      // T5-57: no notice per merge (the third batch of 2026-12-12 sent seven in 41 s); the lead hears the train once,
      // after its last branch merged, with the tree check's result.
      if (own.length > 0 && merged.length === own.length) {
        const check =
          run === undefined
            ? { kind: 'error' as const, message: "git isn't available" }
            : await treeCheck(run, repoPath, commit, base.sha);
        const text =
          check.kind === 'equal'
            ? `Train merged as tested: \`origin/${base.name}\`'s tree is the train's (\`${short(commit)}\`).`
            : check.kind === 'differs'
              ? `Train merged, but \`origin/${base.name}\`'s tree differs from the train's in ${fileList(check.paths)}.`
              : `Train merged; the tree check failed: ${check.message}.`;
        await this.#tellLead(train, `tree:${commit}`, text);
        train.merged = true;
        // T5-129: a car with nothing to merge, still at the head it rode in at, is done with the others.
        const ownBranches = new Set(own.map((c) => c.branch));
        for (const car of cars) {
          if (ownBranches.has(car.branch) || factOf.get(car.branch)?.head !== car.head) continue;
          this.keptFor(repoPath, car.branch).nothingToMerge = commit;
        }
        this.#trainLanded.set(repoPath, own.length); // sprint 5.24, P8; T5-124: the cars that merged
        if (run !== undefined) await dropTrainRef(run, repoPath, base.name);
        changed = true;
      } else if (merged.length > 0) {
        if (train.baseSha !== undefined && train.baseSha !== base.sha) {
          const foreign = await this.#foreign(repoPath, train.baseSha, base.sha, cars, commit);
          if (foreign === undefined || foreign.length > 0) {
            await this.#tellLead(
              train,
              `moved:${base.sha}`,
              `\`${base.name}\` moved to \`${short(base.sha)}\` mid-merge, not by the train: the tree check will name what it brought.`,
            );
          }
        }
      } else {
        const moved = cars.find((c) => {
          const f = factOf.get(c.branch);
          return f?.head !== c.head || f.held || f.dropped !== undefined;
        });
        const joined =
          train.subset === true
            ? undefined
            : live.find((f) => !cars.some((c) => c.branch === f.branch));
        if (moved !== undefined || joined !== undefined) {
          const f = moved === undefined ? undefined : factOf.get(moved.branch);
          const why =
            moved === undefined
              ? `${named(joined?.branch ?? '')} joined the batch`
              : f?.head !== undefined && f.head !== moved.head
                ? `${named(moved.branch)} moved to \`${short(f.head)}\``
                : `${named(moved.branch)} left it`;
          await this.#tellLead(
            train,
            `void:${commit}`,
            `Train \`${short(commit)}\` is void: ${why}. It's rebuilt once every branch is ready.`,
          );
          this.#resetTrain(train);
          changed = true;
        } else if (train.baseSha !== undefined && train.baseSha !== base.sha) {
          const foreign = await this.#foreign(repoPath, train.baseSha, base.sha, cars, commit);
          if (foreign === undefined || foreign.length > 0) {
            let markdown = foreign !== undefined;
            for (const c of foreign ?? []) {
              if (!(await this.#markdownOnly(repoPath, `${c}^1`, c))) markdown = false;
            }
            const gated =
              train.gate?.sha === commit && train.gate.result === 'passed'
                ? train.gate
                : train.carried?.result === 'passed' && train.check?.sha === commit
                  ? train.carried
                  : undefined;
            await this.#tellLead(
              train,
              `moved:${base.sha}`,
              markdown
                ? `\`${base.name}\` moved to \`${short(base.sha)}\`, Markdown only: the train is rebuilt${gated === undefined ? '' : ', and its gate counts once a check passes on the new commit'}.`
                : `\`${base.name}\` moved to \`${short(base.sha)}\` with code: the train is void; it's rebuilt and gated again.`,
            );
            this.#resetTrain(train);
            if (markdown && gated !== undefined) train.carried = gated;
            changed = true;
          }
        }
      }
    }

    if (
      train.merged === true &&
      live.some((f) => !(train.cars ?? []).some((c) => c.branch === f.branch))
    ) {
      // The next train, from the branches the last one didn't carry.
      this.#resetTrain(train);
      changed = true;
    }
    if (train.merged !== true && train.commit === undefined && live.length > 0) {
      if (live.every((f) => this.#ready(f, facts))) {
        const next = this.#order(repoPath, live).map((b) => ({
          branch: b,
          head: factOf.get(b)?.head ?? '',
        }));
        const c = train.conflict;
        const again =
          c !== undefined &&
          c.baseSha === base.sha &&
          c.cars.length === next.length &&
          c.cars.every((car, i) => {
            const now = next[i];
            return now !== undefined && car.branch === now.branch && car.head === now.head;
          });
        if (!again) {
          await this.#build(train, base, next, false, sessions);
          changed = true;
        }
      }
    }
    return changed || train.told.length !== told;
  }

  /** The lead builds its train (P2, P6): from the branches it names, or the whole batch; each must be ready. */
  async trainBuild(
    repoPath: string,
    caller: string,
    names: readonly string[] | undefined,
  ): Promise<{ kind: 'ok'; train: TrainView | undefined } | { kind: 'error'; message: string }> {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller)
      return { kind: 'error', message: "Only this repo's lead builds its train." };
    await this.check(repoPath);
    if ((this.#mergedCars.get(repoPath) ?? 0) > 0 && train.merged !== true) {
      return { kind: 'error', message: 'The train is merging: finish its merges first.' };
    }
    const base = await this.#base(repoPath);
    if (base === undefined)
      return { kind: 'error', message: 'The repo has no `origin` to merge into.' };
    const facts = this.#lastFacts.get(repoPath) ?? [];
    const live = this.#live(facts);
    // T5-118: a dropped branch the lead names is built in, and comes back with the ones it took with it.
    const open = names === undefined ? live : this.#live(facts, true);
    const picked: BranchFacts[] = [];
    for (const name of names ?? live.map((f) => f.branch)) {
      const f = open.find((b) => b.branch === name || itemOf(b.branch) === name);
      if (f === undefined)
        return { kind: 'error', message: `${name} isn't a branch of the batch still to merge.` };
      const why = this.#notReady(f, facts);
      if (why !== undefined)
        return { kind: 'error', message: `${named(f.branch)} isn't ready: ${why}.` };
      if (!picked.includes(f)) picked.push(f);
    }
    if (picked.length === 0)
      return { kind: 'error', message: 'The batch has no branch to build a train from.' };
    const back = new Set(picked.filter((f) => f.dropped !== undefined).map((f) => f.branch));
    for (const b of back) delete this.keptFor(repoPath, b).dropped;
    // What's still to merge once those are back, the ones waiting on them too: any the train leaves out makes a subset.
    const comesBack = (f: BranchFacts) => {
      const on = this.keptFor(repoPath, f.branch).dropped?.on;
      return f.dropped === undefined || back.has(f.branch) || (on !== undefined && back.has(on));
    };
    const subset = this.#live(facts, true).some((f) => comesBack(f) && !picked.includes(f));
    const factOf = new Map(facts.map((f) => [f.branch, f]));
    const cars = this.#order(repoPath, picked).map((b) => ({
      branch: b,
      head: factOf.get(b)?.head ?? '',
    }));
    const sessions = new Map(
      (this.#batches.get(repoPath)?.branches ?? []).map((b) => [b.branch, b.sessionIds]),
    );
    this.#resetTrain(train);
    await this.#build(train, base, cars, subset, sessions);
    this.#save();
    await this.check(repoPath);
    return { kind: 'ok', train: this.#trainViews.get(repoPath) };
  }

  /**
   * The lead drops a branch from the train (P6), and with it the branches of the batch that wait on it; each one's
   * session is told why, in one line. A dropped branch comes back once it reports ready on a new head, or the lead
   * builds it in by name (T5-118).
   */
  async trainDrop(
    repoPath: string,
    caller: string,
    name: string,
    why: string,
  ): Promise<{ kind: 'ok'; dropped: string[] } | { kind: 'error'; message: string }> {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller)
      return { kind: 'error', message: "Only this repo's lead drops a branch from its train." };
    await this.check(repoPath);
    const facts = this.#lastFacts.get(repoPath) ?? [];
    const live = this.#live(facts);
    const target = live.find((f) => f.branch === name || itemOf(f.branch) === name);
    if (target?.head === undefined)
      return { kind: 'error', message: `${name} isn't a branch of the batch still to merge.` };
    const names = new Set([target.branch, shownBranch(target.branch)]);
    const dependents = live.filter(
      (f) => f !== target && f.head !== undefined && f.unmet.some((w) => names.has(w.on)),
    );
    const members = this.world.members();
    const sessionsOf = (b: string) =>
      this.#batches.get(repoPath)?.branches.find((x) => x.branch === b)?.sessionIds ?? [];
    this.keptFor(repoPath, target.branch).dropped = { why, head: target.head };
    await this.#tell(
      target.branch,
      members,
      sessionsOf(target.branch),
      `Dropped from the train: ${why}. Fix it on your branch, push, then report ready (\`gate\`, kind \`check\`).`,
    );
    for (const d of dependents) {
      this.keptFor(repoPath, d.branch).dropped = {
        why: `it waits on ${named(target.branch)}, which was dropped`,
        head: d.head ?? '',
        on: target.branch,
      };
      await this.#tell(
        d.branch,
        members,
        sessionsOf(d.branch),
        `Dropped from the train: you wait on ${named(target.branch)}, which was dropped. You rejoin when it does.`,
      );
    }
    const dropped = [target.branch, ...dependents.map((d) => d.branch)];
    if (
      train.commit !== undefined &&
      (this.#mergedCars.get(repoPath) ?? 0) === 0 &&
      (train.cars ?? []).some((c) => dropped.includes(c.branch))
    ) {
      train.told = [...train.told, `void:${train.commit}`]; // the lead knows: it dropped them
      this.#resetTrain(train);
    }
    this.#save();
    await this.check(repoPath);
    return { kind: 'ok', dropped };
  }

  /**
   * The lead names its own `plan-*` branch (sprint 5.22, P1, `train` `own`): it rides last in the train from whichever
   * of the repo's worktrees it's checked out in, with no session on it. Only the lead, only a `plan-*` branch git lists
   * in one of the repo's worktrees, one at a time: a second replaces the first, and the log says so.
   */
  async trainOwn(
    repoPath: string,
    caller: string,
    branch: string,
  ): Promise<
    { kind: 'ok'; branch: string; replaced?: string } | { kind: 'error'; message: string }
  > {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller)
      return { kind: 'error', message: "Only this repo's lead names its plan branch." };
    if (!/^plan-/.test(branch))
      return { kind: 'error', message: `${branch} isn't a plan branch (plan-…).` };
    if (!(await this.#checkedOut(repoPath, branch)))
      return {
        kind: 'error',
        message: `${branch} isn't checked out in any of this repo's worktrees: cut it in one first.`,
      };
    const replaced = train.planBranch;
    if (replaced === branch) return { kind: 'ok', branch };
    train.planBranch = branch;
    this.#save();
    this.world.note?.(
      repoPath,
      replaced === undefined
        ? `\`${branch}\` is the lead's plan branch: it rides last in the train.`
        : `\`${branch}\` is the lead's plan branch now, in place of \`${replaced}\`.`,
    );
    await this.check(repoPath);
    return { kind: 'ok', branch, ...(replaced === undefined ? {} : { replaced }) };
  }

  /**
   * What an adopt ask checks at the call, before any ask (T5-59's `train` `adopt`, an ask since sprint 5.24, P1): only
   * the lead; an open sprint or task branch of the repo with a running or saved session, not merged and not the lead's
   * `plan-*` (that's `own`); and an `after`, when given, that names a branch of the batch still to merge. A branch
   * already batched answers `already`, with no ask. `place` says where it would ride.
   */
  async adoptCheck(
    repoPath: string,
    caller: string,
    name: string,
    after: string | undefined,
  ): Promise<
    | { kind: 'error'; message: string }
    | { kind: 'already'; branch: string }
    | {
        kind: 'ok';
        branch: string;
        sessions: readonly { id: string; name?: string }[];
        after?: string;
        place: string;
      }
  > {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller)
      return { kind: 'error', message: "Only this repo's lead adopts a branch into its batch." };
    await this.check(repoPath);
    const branches = this.#batches.get(repoPath)?.branches ?? [];
    const found = branches.find((b) => b.branch === name || itemOf(b.branch) === name);
    if (found === undefined || !inBatch(found.branch))
      return {
        kind: 'error',
        message: `${name} isn't an open sprint or task branch of this repo with a session.`,
      };
    if (found.state === 'merged') return { kind: 'error', message: `${name} has merged.` };
    if (this.#isBatched(repoPath, found.branch)) return { kind: 'already', branch: found.branch };
    let afterBranch: string | undefined;
    if (after !== undefined) {
      afterBranch = branches.find(
        (b) =>
          (b.branch === after || itemOf(b.branch) === after) &&
          b.state !== 'merged' &&
          this.#isBatched(repoPath, b.branch),
      )?.branch;
      if (afterBranch === undefined || afterBranch === found.branch)
        return {
          kind: 'error',
          message: `${after} isn't a branch of the batch still to merge: \`after\` names one, or leave it out to ride last.`,
        };
      if (isLeadBranch(afterBranch))
        return {
          kind: 'error',
          message: `${after} is the lead's plan branch, which rides last: leave \`after\` out instead.`,
        };
    }
    const members = this.world.members();
    return {
      kind: 'ok',
      branch: found.branch,
      sessions: found.sessionIds.map((id) => {
        const n = members.find((m) => m.sessionId === id)?.name;
        return { id, ...(n === undefined ? {} : { name: n }) };
      }),
      ...(afterBranch === undefined ? {} : { after: afterBranch }),
      place:
        afterBranch === undefined
          ? train.planBranch === undefined
            ? 'last'
            : "last before the lead's plan branch"
          : `after ${named(afterBranch)}`,
    };
  }

  /**
   * The user confirmed the lead's adopt ask (sprint 5.24, P3): checked again, the branch joins the batch, placed right
   * after `after` when given (kept as its *merges after*, *the lead's adopt*), else last. Its sessions get `handover`,
   * the lead's boundary and Canopy's rules, in full: the one notice longer than 200 characters, as it stands in for a
   * start prompt. Answers the branch's place in the train, for the lead's outcome.
   */
  async adopt(
    repoPath: string,
    caller: string,
    name: string,
    after: string | undefined,
    handover: string,
  ): Promise<{ kind: 'ok'; branch: string; place: string } | { kind: 'error'; message: string }> {
    const checked = await this.adoptCheck(repoPath, caller, name, after);
    if (checked.kind === 'error') return checked;
    if (checked.kind === 'already')
      return { kind: 'error', message: `${named(checked.branch)} is in the batch already.` };
    const { branch } = checked;
    const kept = this.keptFor(repoPath, branch);
    const now = Math.max(this.world.now(), this.#lastJoin + 1);
    if (checked.after === undefined) {
      this.#lastJoin = now;
      kept.batchedAt = now;
    } else {
      // Between the branch it follows and the next one to have joined after that.
      const from = this.keptFor(repoPath, checked.after).batchedAt ?? now;
      const later = [...this.#kept.values()]
        .filter((k) => k.repoPath === repoPath && k.batchedAt !== undefined && k.batchedAt > from)
        .map((k) => k.batchedAt ?? now);
      kept.batchedAt = later.length === 0 ? from + 0.5 : (from + Math.min(...later)) / 2;
      const on = shownBranch(checked.after);
      kept.after = [
        ...kept.after.filter((a) => a.on !== on),
        { on, why: "the lead's adopt", at: this.world.now() },
      ];
    }
    this.#save();
    const members = this.world.members();
    const ids = checked.sessions.map((s) => s.id);
    const running = ids.filter((id) =>
      members.some((m) => m.sessionId === id && m.running === true),
    );
    for (const id of running.length > 0 ? running : ids) {
      await this.world.notify(id, handover).catch((error: unknown) => {
        console.error(`Canopy: the handover to ${branch} failed:`, error);
      });
    }
    await this.check(repoPath);
    const cars = this.#trainViews.get(repoPath)?.cars ?? [];
    const at = cars.indexOf(branch);
    return {
      kind: 'ok',
      branch,
      place:
        at < 0
          ? checked.place
          : `${checked.place}: ${String(at + 1)} of ${String(cars.length)} in the train`,
    };
  }

  /**
   * A branch whose ref is gone with no running session left the batch (sprint 5.24, P9): what was kept for it is
   * forgotten, as `#keepPlanBranch` forgets the plan branch, and so are the *merges after* that named it. The lead is
   * told once when it was batched and hadn't merged. Answers whether what's kept changed.
   */
  async #gone(repoPath: string, branch: string): Promise<boolean> {
    const k = key(repoPath, branch);
    const kept = this.#kept.get(k);
    const train = this.#trains.get(repoPath);
    const merged = this.#wasMerged(repoPath, branch);
    const batched = train !== undefined && kept?.batchedAt !== undefined;
    let changed = this.#kept.delete(k);
    const names = new Set([branch, shownBranch(branch)]);
    for (const other of this.#kept.values()) {
      if (other.repoPath !== repoPath) continue;
      const after = other.after.filter((a) => !names.has(a.on));
      if (after.length === other.after.length) continue;
      other.after = after;
      changed = true;
    }
    if (batched && !merged) {
      await this.#tellLead(
        train,
        `gone:${branch}`,
        `${named(branch)}'s branch is gone with no session: it left the batch.`,
      );
    }
    return changed;
  }

  /** Whether git lists the branch as checked out in one of the repo's worktrees, the main folder included. */
  async #checkedOut(repoPath: string, branch: string): Promise<boolean> {
    const out = await this.world.git(repoPath, ['worktree', 'list', '--porcelain']);
    return (out ?? '').split('\n').some((line) => line.trim() === `branch refs/heads/${branch}`);
  }

  /**
   * Adds the lead's named plan branch to a check's branches when no session is on it (P2), and forgets the name once
   * the branch is gone (deleted at the cleanup). Answers whether what's kept changed.
   */
  async #keepPlanBranch(repoPath: string, sessions: Map<string, string[]>): Promise<boolean> {
    const train = this.#trains.get(repoPath);
    const plan = train?.planBranch;
    if (train === undefined || plan === undefined || sessions.has(plan)) return false;
    if ((await this.#commit(repoPath, `refs/heads/${plan}`)) === undefined) {
      delete train.planBranch;
      return true;
    }
    sessions.set(plan, []);
    return false;
  }

  /**
   * The lead's gate, or check, on the train's commit (P4), reported with the `gate` tool. Kept only when `sha` is the
   * train's commit and nothing of it merged yet. A passed or failed gate tells the lead what's next.
   */
  async trainReport(
    repoPath: string,
    caller: string,
    kind: 'gate' | 'check',
    result: ReportResult,
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }> {
    const train = this.#trains.get(repoPath);
    if (train?.lead !== caller)
      return { kind: 'error', message: "Only this repo's lead reports its train's gate." };
    const { commit } = train;
    if (commit === undefined) return { kind: 'error', message: 'The repo has no train built.' };
    const resolved = /^[0-9a-f]{4,64}$/i.test(sha)
      ? await this.#commit(repoPath, sha.toLowerCase())
      : undefined;
    if (resolved !== commit) {
      return { kind: 'error', message: `${sha} isn't the train's commit (${short(commit)}).` };
    }
    if ((this.#mergedCars.get(repoPath) ?? 0) > 0 || train.merged === true) {
      return { kind: 'error', message: 'The train is already merging.' };
    }
    if (result === 'withdrawn') {
      // Sprint 5.22 (P7).
      if (kind !== 'gate' || train.gate?.sha !== commit || train.gate.result !== 'running') {
        return {
          kind: 'error',
          message: `No running gate is kept on the train's commit (${short(commit)}): \`withdrawn\` takes back a running gate.`,
        };
      }
      delete train.gate;
      this.#save();
      await this.check(repoPath);
      return { kind: 'ok', sha: commit };
    }
    const at = this.world.now();
    if (kind === 'gate') train.gate = { sha: commit, result, at };
    else if (result === 'passed') train.check = { sha: commit, at };
    else delete train.check;
    this.#save();
    await this.check(repoPath);
    const state = this.#trainState(train);
    if (state === 'passed') {
      // T5-163: the `merge` a full-auto lead is told to call would stop at once with the repo's Issues off, which
      // the lead hears first, in a notice of its own: the passed one names the order, and both fit no single notice.
      if (train.mode === 'full-auto' && (await this.world.issuesOn?.(repoPath)) === false)
        await this.#tellLead(train, `issues-off:${commit}`, ISSUES_OFF_NOTICE);
      await this.#tellLead(
        train,
        `passed:${commit}`,
        await this.#passedText(repoPath, train, commit),
      );
    } else if (state === 'failed') {
      await this.#tellLead(
        train,
        `failed:${commit}`,
        `Train failed on \`${short(commit)}\`: find the branch by halves (\`train\` build with the first half), or drop the one at fault (\`train\` drop).`,
      );
    }
    this.#save();
    return { kind: 'ok', sha: commit };
  }

  /**
   * The lead's *passed* notice (P4): the cars to merge, in order. T5-129: only those with commits of their own over the
   * train's base (T5-124); the rest are named as having nothing to merge, as they have no pull request to merge.
   */
  async #passedText(repoPath: string, train: KeptTrain, commit: string): Promise<string> {
    const cars = train.cars ?? [];
    const own = new Set(
      (await this.#ownCarsOf(repoPath, train, commit, cars)).map((c) => c.branch),
    );
    const base = this.#batches.get(repoPath)?.base ?? 'main';
    const toMerge = cars.filter((c) => own.has(c.branch)).map((c) => named(c.branch));
    const empty = cars.filter((c) => !own.has(c.branch)).map((c) => named(c.branch));
    const head = `Train passed on \`${short(commit)}\``;
    if (toMerge.length === 0)
      return `${head}: none of its branches has anything to merge: each head is in \`${base}\` already.`;
    // Sprint 7.4 (P7): in full-auto the lead merges it itself, through `merge`, with no question.
    const ask =
      train.mode === 'full-auto'
        ? `${head}: call \`merge\` with no question: Canopy merges ${toMerge.join(', ')} in that order, with \`git fetch origin\` after each, and its outcome comes as a notice.`
        : `${head}: ask the user once to merge ${toMerge.join(', ')} in that order, with \`git fetch origin\` after each.`;
    if (empty.length === 0) return ask;
    const one = empty.length === 1;
    return `${ask} ${empty.join(', ')} ${one ? 'has' : 'have'} nothing to merge: ${one ? 'its head is' : 'their heads are'} in \`${base}\` already.`;
  }

  /** The sprints this branch's sprint file says it depends on, that haven't merged. */
  async #unmetDependencies(
    repoPath: string,
    branch: string,
    plan: RepoPlan | undefined,
    merged: ReadonlyMap<string, boolean>,
    baseSha: string,
  ): Promise<BatchWait[]> {
    const row = sprintRowOf(plan, branch);
    if (plan?.kind !== 'plan' || row === undefined) return [];
    const unmet: BatchWait[] = [];
    for (const id of row.dependsOn ?? []) {
      const dependency = plan.sprints.find((r) => r.branches.length === 0 && r.row.id === id)?.row;
      if (dependency?.status.mark === 'done' || dependency?.status.mark === 'dropped') continue;
      const depBranch = dependency?.branch;
      if (depBranch !== undefined) {
        const isMerged = merged.has(depBranch)
          ? merged.get(depBranch) === true
          : await this.#refMerged(repoPath, depBranch, baseSha);
        if (isMerged === true) continue;
      }
      unmet.push({ on: keyedId(id, plan.key), why: 'depends_on' }); // keyed: sprint 5.13
    }
    return unmet;
  }

  /**
   * The *merges after* its session declared, that haven't merged. One outside the batch is met when its branch, local
   * or `origin`'s, is in the default branch, or when the plan as `origin/<default>` has it marks its item done or
   * dropped (T5-20): its branch may be gone, and the main folder's plan may lag `origin`.
   */
  async #unmetAfters(
    repoPath: string,
    kept: KeptBranch,
    branches: readonly string[],
    merged: ReadonlyMap<string, boolean>,
    baseSha: string,
  ): Promise<BatchWait[]> {
    const unmet: BatchWait[] = [];
    for (const after of kept.after) {
      const targets = await this.#resolve(repoPath, after.on, branches);
      let met = false;
      for (const target of targets) {
        const isMerged = merged.has(target)
          ? merged.get(target) === true
          : await this.#refMerged(repoPath, target, baseSha);
        if (isMerged === true) met = true;
      }
      const inBatch = targets.some((t) => merged.has(t));
      if (!met && !inBatch)
        met = await this.#closedAtBase(repoPath, itemOf(after.on) ?? after.on, baseSha);
      if (met) continue;
      const target = targets[0];
      unmet.push({ on: target === undefined ? after.on : shownBranch(target), why: after.why });
    }
    return unmet;
  }

  /**
   * The branches an item or branch name names: one in the batch; else, for an item, its branches in this clone, local
   * or `origin`'s (T5-20), and a sprint's branch in the plan (sprint 5.13: a keyed id's in the plan with its key).
   */
  async #resolve(repoPath: string, on: string, branches: readonly string[]): Promise<string[]> {
    if (branches.includes(on)) return [on];
    const byItem = branches.find((b) => itemOf(b) === on);
    if (byItem !== undefined) return [byItem];
    if (/^(sprint|task)-/.test(on)) return [on];
    const item = splitKeyedId(on);
    if (item === undefined) return [];
    const found = new Set<string>();
    for (const name of await this.#branchRefs(repoPath)) if (itemOf(name) === on) found.add(name);
    const plan = this.world.plan(repoPath, item.key);
    if (plan?.kind === 'plan') {
      const sprint = plan.sprints.find((r) => r.branches.length === 0 && r.row.id === item.id)?.row;
      if (sprint !== undefined) found.add(sprint.branch);
    }
    return [...found];
  }

  /**
   * Whether the plan an item belongs to, as `origin/<default>` has it, marks the item done or dropped (T5-20): read
   * from git, not the main folder's files, which lag until its checkout pulls. Read once per commit.
   */
  async #closedAtBase(repoPath: string, on: string, baseSha: string): Promise<boolean> {
    const item = splitKeyedId(on);
    if (item === undefined) return false;
    const repoPlan = this.world.plan(repoPath, item.key);
    if (repoPlan === undefined || repoPlan.path === '') return false;
    const cacheKey = `${repoPath}\u0000${item.key ?? ''}`;
    let cached = this.#basePlans.get(cacheKey);
    if (cached?.sha !== baseSha) {
      const text = await this.world.git(repoPath, ['show', `${baseSha}:${repoPlan.path}`]);
      cached = {
        sha: baseSha,
        plan: text === undefined ? undefined : parseRoadmap(text, repoPlan.path),
      };
      this.#basePlans.set(cacheKey, cached);
    }
    const row =
      cached.plan?.sprints.find((r) => r.id === item.id) ??
      cached.plan?.tasks.find((r) => r.id === item.id);
    return row?.status.mark === 'done' || row?.status.mark === 'dropped';
  }

  /** Whether a branch outside the batch is in the default branch: its local ref, else `origin`'s; undefined if neither. */
  async #refMerged(
    repoPath: string,
    branch: string,
    baseSha: string,
  ): Promise<boolean | undefined> {
    const head =
      (await this.#commit(repoPath, `refs/heads/${branch}`)) ??
      (await this.#commit(repoPath, `refs/remotes/origin/${branch}`));
    if (head === undefined) return undefined;
    return this.#isAncestor(repoPath, head, baseSha);
  }

  /** `origin`'s default branch: its name and commit, as the last fetch left it. */
  async #base(repoPath: string): Promise<{ name: string; sha: string } | undefined> {
    const head = (
      await this.world.git(repoPath, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
    )?.trim();
    const names = head?.startsWith('refs/remotes/origin/')
      ? [head.slice('refs/remotes/origin/'.length)]
      : ['main', 'master'];
    for (const name of names) {
      const sha = await this.#commit(repoPath, `refs/remotes/origin/${name}`);
      if (sha !== undefined) return { name, sha };
    }
    return undefined;
  }

  async #commit(repoPath: string, ref: string): Promise<string | undefined> {
    const out = await this.world.git(repoPath, [
      'rev-parse',
      '--verify',
      '--quiet',
      '--end-of-options',
      `${ref}^{commit}`,
    ]);
    const sha = out?.trim();
    return sha === undefined || sha === '' ? undefined : sha;
  }

  async #isAncestor(repoPath: string, ancestor: string, of: string): Promise<boolean> {
    if (ancestor === of) return true;
    return (
      (await this.world.git(repoPath, ['merge-base', '--is-ancestor', ancestor, of])) !== undefined
    );
  }

  /** Whether every file changed between two commits is Markdown (`*.md`). */
  async #markdownOnly(repoPath: string, from: string, to: string): Promise<boolean> {
    const out = await this.world.git(repoPath, ['diff', '--name-only', '-z', from, to, '--']);
    if (out === undefined) return false;
    return out
      .split('\u0000')
      .filter((name) => name !== '')
      .every((name) => name.toLowerCase().endsWith('.md'));
  }

  #save(): void {
    void this.world
      .save(
        [...this.#kept.values()].map((k) => ({ ...k })),
        [...this.#trains.values()].map((t) => ({ ...t })),
      )
      .catch(() => undefined);
  }

  /** Sends a repo's batch to the window when it changed. */
  #send(batch: RepoBatch): void {
    const text = JSON.stringify(batch);
    if (this.#sent.get(batch.repoPath) === text) return;
    this.#sent.set(batch.repoPath, text);
    this.world.changed(batch);
  }
}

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
 *   that edits a file another open sprint branch's `touches` covers (P2, `ownership.ts`); and a coordinator per repo,
 *   kept in memory, that gets the repo's notices in place of each session concerned (P3).
 */
import type { BatchBranch, BatchWait, RepoBatch } from '../../shared/batch';
import { branchItem, keyedId, splitKeyedId, type Plan, type RepoPlan } from '../../shared/plan';
import { parseRoadmap } from '../plans/canopy-format';
import { covers, ownershipText, relativeIn, sprintRowOf, type FileOwner } from './ownership';
import { itemOf, short, shownBranch, workOut, type BranchFacts, type BranchVerdict } from './rule';
import type { KeptBranch } from './store';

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
  /** Saves what's kept. */
  save(kept: readonly KeptBranch[]): Promise<void>;
  /** A repo's batch changed (or emptied): the window follows it. */
  changed(batch: RepoBatch): void;
  /** Sends a notice from Canopy to a session (P4): through the message log, queued for a closed one. */
  notify(sessionId: string, text: string): Promise<void>;
  /** A folder as the disk resolves it (sprint 5.12); undefined when it can't be. */
  realpath?(path: string): Promise<string | undefined>;
  /** A line from Canopy to the user on the repo's log, posted to no session (sprint 5.12, P3). */
  note?(repoPath: string, text: string): void;
}

/** A branch name as the batch takes it: the format's sprint and task branches. */
export function inBatch(branch: string | undefined): branch is string {
  return branch !== undefined && /^(sprint|task)-/.test(branch);
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * A branch as a notice names it: its item and its name, or its name alone; `more` goes inside the item's parentheses,
 * so a notice never puts two in a row (T5-23).
 */
function named(branch: string, more = ''): string {
  const item = itemOf(branch);
  const tail = more === '' ? '' : `, ${more}`;
  return item === undefined
    ? `\`${branch}\`${more === '' ? '' : ` (${more})`}`
    : `${item} (\`${branch}\`${tail})`;
}

/** The *clear* notice: why it's this branch's turn. */
function clearText(fact: BranchFacts, base: string): string {
  const gate = fact.gate;
  const head = fact.head ?? '';
  const gated =
    gate === undefined
      ? 'your gate passed'
      : gate.sha === head
        ? `your gate passed on \`${short(head)}\``
        : `your gate passed on \`${short(gate.sha)}\`, with only Markdown since and a check on \`${short(head)}\``;
  return (
    `Clear to merge: ${gated}, \`origin/${base}\` is in your branch, and nothing is left to wait for. ` +
    `Ask the maintainer to confirm the merge, and run \`git fetch origin\` straight after it.`
  );
}

function key(repoPath: string, branch: string): string {
  return `${repoPath}\u0000${branch}`;
}

/** The coordinator's name and id, as a notice to it names a session. */
function sessionRef(members: readonly BatchMember[], id: string): string {
  const name = members.find((m) => m.sessionId === id)?.name;
  return name === undefined ? `id \`${id}\`` : `\`${name}\`, id \`${id}\``;
}

export class BatchService {
  readonly #kept = new Map<string, Mutable<KeptBranch>>();
  /** Each repo's coordinator (sprint 5.12, P3): a running session's id, kept in memory only. */
  readonly #coordinators = new Map<string, string>();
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
  ) {
    for (const k of kept) this.#kept.set(key(k.repoPath, k.branch), { ...k });
  }

  /** A repo's batch as of its last check; undefined when it has none. */
  batchOf(repoPath: string): RepoBatch | undefined {
    return this.#batches.get(repoPath);
  }

  /** Every repo's batch, as of the last check. */
  all(): RepoBatch[] {
    return [...this.#batches.values()];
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
    result: 'running' | 'passed' | 'failed',
    sha: string,
  ): Promise<{ kind: 'ok'; sha: string } | { kind: 'error'; message: string }> {
    const head = await this.#commit(repoPath, `refs/heads/${branch}`);
    if (head === undefined) return { kind: 'error', message: `${branch} isn't a branch here.` };
    const named = /^[0-9a-f]{4,64}$/i.test(sha)
      ? await this.#commit(repoPath, sha.toLowerCase())
      : undefined;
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
    this.#save();
    await this.check(repoPath);
    return { kind: 'ok', sha: head };
  }

  /** Declares (or, with `why` undefined, drops) that a branch merges after `on`, an item or branch (P3). */
  async mergeAfter(
    repoPath: string,
    branch: string,
    on: string,
    why: string | undefined,
  ): Promise<void> {
    const kept = this.keptFor(repoPath, branch);
    const others = kept.after.filter((a) => a.on !== on);
    kept.after = why === undefined ? others : [...others, { on, why, at: this.world.now() }];
    this.#save();
    await this.check(repoPath);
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
    for (const [repoPath, coordinator] of [...this.#coordinators]) {
      if (coordinator === sessionId) await this.#dropCoordinator(repoPath, 'ended');
    }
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
        repoPath,
        b.branch,
        members,
        b.sessionIds,
        `The session on ${named(branch)} ended with its branch unmerged, and your branch waits on it (${why}). ` +
          `Canopy keeps its place while its session is saved: tell the maintainer, who may reopen it or change the order.`,
      );
    }
  }

  /** A repo's coordinator (P3): the running session its notices go to; undefined when each session concerned gets them. */
  coordinatorOf(repoPath: string): string | undefined {
    return this.#coordinators.get(repoPath);
  }

  /**
   * Makes a running session of the repo its coordinator (P3), in place of any other; or, with undefined, clears it.
   * False when the session isn't running in that repo, or the repo has no batch.
   */
  async setCoordinator(repoPath: string, sessionId: string | undefined): Promise<boolean> {
    if (sessionId === undefined) {
      if (this.#coordinators.has(repoPath)) await this.#dropCoordinator(repoPath, 'cleared');
      return true;
    }
    const member = this.world
      .members()
      .find((m) => m.sessionId === sessionId && m.running === true && m.repoPath === repoPath);
    if (member === undefined || !this.#batches.has(repoPath)) return false;
    if (this.#coordinators.get(repoPath) === sessionId) return true;
    this.#coordinators.set(repoPath, sessionId);
    this.world.note?.(
      repoPath,
      `Canopy's notices for this repo now go to ${member.name ?? sessionId} alone.`,
    );
    await this.check(repoPath);
    return true;
  }

  /** The coordinator ended or was cleared: notices go to each session concerned again, and the repo's log says so. */
  async #dropCoordinator(repoPath: string, why: 'ended' | 'cleared'): Promise<void> {
    const id = this.#coordinators.get(repoPath);
    if (id === undefined) return;
    this.#coordinators.delete(repoPath);
    const name = this.world.members().find((m) => m.sessionId === id)?.name ?? id;
    this.world.note?.(
      repoPath,
      `${name} ${why === 'ended' ? 'ended' : 'is no longer the lead'}: Canopy's notices for this repo go to each session concerned again.`,
    );
    await this.check(repoPath);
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
    const real = await this.world.realpath?.(me.folder);
    const file = relativeIn(real === undefined ? [me.folder] : [me.folder, real], path);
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
    const text = ownershipText(file, owners);
    await this.world.notify(sessionId, text).catch((error: unknown) => {
      console.error('Canopy: an ownership warning failed:', error);
    });
    const coordinator = this.#coordinators.get(repoPath);
    if (coordinator !== undefined && coordinator !== sessionId) {
      const editor = `${sessionRef(members, sessionId)}${me.branch === undefined ? '' : ` on \`${me.branch}\``}`;
      await this.world
        .notify(coordinator, `A copy of what ${editor} was told: ${text}`)
        .catch((error: unknown) => {
          console.error('Canopy: an ownership warning failed:', error);
        });
    }
  }

  start(): void {
    if (this.#timer !== undefined) return;
    void this.check();
    this.#timer = setInterval(() => void this.check(), CHECK_MS);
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
    const members = this.world.members().filter((m) => inBatch(m.branch));
    const repos = new Set(members.map((m) => m.repoPath));
    if (only === undefined) {
      // Branches no session is on any more leave the batch, with what was kept for them.
      const live = new Set(members.map((m) => key(m.repoPath, m.branch ?? '')));
      let dropped = false;
      for (const k of [...this.#kept.keys()]) {
        if (!live.has(k)) {
          this.#kept.delete(k);
          dropped = true;
        }
      }
      if (dropped) this.#save();
      for (const repoPath of [...this.#batches.keys()]) {
        if (!repos.has(repoPath)) {
          this.#batches.delete(repoPath);
          this.#send({ repoPath, base: '', baseSha: '', branches: [] });
        }
      }
    }
    for (const repoPath of repos) {
      if (only !== undefined && only !== repoPath) continue;
      await this.#checkRepo(
        repoPath,
        members.filter((m) => m.repoPath === repoPath),
      );
    }
  }

  async #checkRepo(repoPath: string, members: readonly BatchMember[]): Promise<void> {
    const coordinator = this.#coordinators.get(repoPath);
    if (
      coordinator !== undefined &&
      !this.world
        .members()
        .some((m) => m.sessionId === coordinator && m.running === true && m.repoPath === repoPath)
    ) {
      // Its end was missed (P3): notices go to each session concerned again.
      this.#coordinators.delete(repoPath);
      this.world.note?.(
        repoPath,
        `The lead ended: Canopy's notices for this repo go to each session concerned again.`,
      );
    }
    const base = await this.#base(repoPath);
    if (base === undefined) {
      // No `origin` to merge into: no batch.
      if (this.#batches.delete(repoPath))
        this.#send({ repoPath, base: '', baseSha: '', branches: [] });
      return;
    }
    const sessions = new Map<string, string[]>();
    for (const m of members) {
      const branch = m.branch ?? '';
      sessions.set(branch, [...(sessions.get(branch) ?? []), m.sessionId]);
    }
    const branches = [...sessions.keys()].sort();
    const heads = new Map<string, string | undefined>();
    for (const branch of branches)
      heads.set(branch, await this.#commit(repoPath, `refs/heads/${branch}`));

    // First what git says of each branch, so a constraint can read another's merge.
    const merged = new Map<string, boolean>();
    const hasMain = new Map<string, boolean>();
    let changedKept = false;
    for (const branch of branches) {
      const head = heads.get(branch);
      const kept = this.keptFor(repoPath, branch);
      if (head === undefined) {
        merged.set(branch, false);
        hasMain.set(branch, false);
        continue;
      }
      const inBase = await this.#isAncestor(repoPath, head, base.sha);
      if (!inBase && !kept.seenAhead) {
        kept.seenAhead = true;
        changedKept = true;
      }
      merged.set(branch, kept.seenAhead && inBase);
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
      facts.push({
        branch,
        ...(head === undefined ? {} : { head }),
        hasMain: hasMain.get(branch) ?? false,
        merged: merged.get(branch) ?? false,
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
    const verdicts = workOut({ base: base.name, branches: facts, now: this.world.now() });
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

    const current = this.#coordinators.get(repoPath);
    const batch: RepoBatch = {
      repoPath,
      base: base.name,
      baseSha: base.sha,
      ...(current === undefined ? {} : { coordinator: current }),
      branches: verdicts.map((v) => this.#view(repoPath, v, sessions.get(v.branch) ?? [])),
    };
    this.#batches.set(repoPath, batch);
    this.#send(batch);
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
          repoPath,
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
          if (other.branch === v.branch || other.state === 'merged') continue;
          const text = await this.#mergedText(repoPath, v.branch, base, factOf.get(other.branch));
          await this.#tell(repoPath, other.branch, members, sessions.get(other.branch) ?? [], text);
        }
        mergedNow = true;
      }
    }
    // P3a: `origin/<default>` moved with no batch branch merged (a direct commit, such as a roadmap edit), once per
    // new commit, to each branch it moved under. Not at a repo's first check in this run: nothing moved yet.
    const last = this.#lastBase.get(repoPath);
    this.#lastBase.set(repoPath, base.sha);
    if (last !== undefined && last !== base.sha && !mergedNow) {
      for (const v of verdicts) {
        const fact = factOf.get(v.branch);
        if (v.state === 'merged' || fact?.head === undefined || fact.hasMain) continue;
        const text = await this.#movedText(
          repoPath,
          `\`${base.name}\` moved to \`${short(base.sha)}\` with no branch of the batch merged`,
          base,
          fact,
        );
        await this.#tell(repoPath, v.branch, members, sessions.get(v.branch) ?? [], text);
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
      ? `${first}: bring \`${base.name}\` in. Only Markdown came in, so your gate on \`${short(gate.sha)}\` still counts once a check passes on your new head (the \`gate\` tool, kind \`check\`).`
      : `${first}: bring \`${base.name}\` in; your gate on \`${short(gate.sha)}\` no longer counts.`;
  }

  /**
   * Sends a notice about a branch to its running sessions, else to its saved ones (queued); or, while the repo has a
   * coordinator (sprint 5.12, P3), to the coordinator alone, naming the sessions it concerns.
   */
  async #tell(
    repoPath: string,
    branch: string,
    members: readonly BatchMember[],
    sessionIds: readonly string[],
    text: string,
  ): Promise<void> {
    const coordinator = this.#coordinators.get(repoPath);
    if (coordinator !== undefined) {
      const mine = sessionIds.includes(coordinator);
      const who = sessionIds.map((id) => sessionRef(members, id)).join('; ');
      const about = mine
        ? text
        : `For ${named(branch, who === '' ? '' : `session ${who}`)}: ${text}`;
      await this.world.notify(coordinator, about).catch((error: unknown) => {
        console.error('Canopy: a batch notice failed:', error);
      });
      return;
    }
    const running = sessionIds.filter((id) =>
      members.some((m) => m.sessionId === id && m.running === true),
    );
    for (const id of running.length > 0 ? running : sessionIds) {
      await this.world.notify(id, text).catch((error: unknown) => {
        console.error('Canopy: a batch notice failed:', error);
      });
    }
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
    };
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
    const refs = await this.world.git(repoPath, [
      'for-each-ref',
      '--format=%(refname)',
      'refs/heads/sprint-*',
      'refs/heads/task-*',
      'refs/remotes/origin/sprint-*',
      'refs/remotes/origin/task-*',
    ]);
    for (const ref of (refs ?? '').split('\n')) {
      const name = ref.startsWith('refs/heads/')
        ? ref.slice('refs/heads/'.length)
        : ref.startsWith('refs/remotes/origin/')
          ? ref.slice('refs/remotes/origin/'.length)
          : undefined;
      if (name !== undefined && itemOf(name) === on) found.add(name);
    }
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
    void this.world.save([...this.#kept.values()].map((k) => ({ ...k }))).catch(() => undefined);
  }

  /** Sends a repo's batch to the window when it changed. */
  #send(batch: RepoBatch): void {
    const text = JSON.stringify(batch);
    if (this.#sent.get(batch.repoPath) === text) return;
    this.#sent.set(batch.repoPath, text);
    this.world.changed(batch);
  }
}

---
sprint: "5.7"
phase: 5
title: A batch's merge order, kept by Canopy
status: closed
planned: 2026-12-10
opened: 2026-12-10
closed: 2026-12-10
branch: sprint-5.7-merge-order
base: main
depends_on: []
touches:
  - src/main/batch/
  - src/main/api/tools.ts
  - src/main/api/batch-tools.ts
  - src/main/api/protocol.test.ts
  - src/main/api/session-api.ts
  - src/main/messages/
  - src/main/agents/claude/inbox.ts
  - src/main/plans/
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/batch.ts
  - src/shared/plan.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/batch.spec.ts
  - .claude/commands/worktree.md
  - .claude/commands/task.md
  - .claude/commands/sprint-start.md
  - .claude/commands/sprint-close.md
  - plugin/skills/worktree/
  - plugin/skills/task/
  - plugin/skills/sprint-start/
  - plugin/skills/sprint-close/
  - docs/adr/
  - docs/plan-format.md
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 5.7 — A batch's merge order, kept by Canopy

- **Phase:** 5 — Plans
- **Artifact:** Canopy keeps each repo's open sprint and task branches in a merge order it works out as they go: it
  hears each branch's constraints and gate from its session, sees a merge when `origin/<default>` moves, tells the
  next branch it's clear and the others to bring `main` in, and shows each branch's state in the window, where the
  maintainer can hold one or put one ahead.
- **Goal:** the maintainer runs a parallel batch with no coordinating session relaying merges, re-gates and "you're
  clear" between worktrees.
- **Seed:** the [sessions brief](../../research/briefs/sessions-design-brief.md), decisions 1, 2, 5, 9 and 12 and
  step 5.7, split by the maintainer on 2026-12-10; decision 9 amended the same day (below). The evidence: the batch
  of 2026-12-09 (5.6, 2.14, 5.9, T5-8, T2-22, T2-26, T1-14, T5-11, T4-8, T4-9, then T4-10 and 5.10), in which a
  coordinating session sent every start message, "cleared to merge" and "bring `main` in" by hand.

### Decisions at planning (maintainer, 2026-12-10)

- **Split:** the brief's step 5.7 becomes three sprints. This one: the merge order, Canopy's notices (merged, `main`
  moved, a session ended) and the waiting marks. Then, planned later:
  - **5.11 session-actions:** the window's confirm for a session's request (plans brief, decision 12), and the tools
    `start_session` (a repo's folder, a new worktree or an existing one, its prompt typed and not sent),
    `remove_worktree` (after its branch merged, by ADR 0005's rules, never forced; deleting the branch stays a
    separate yes) and `end_session` (its own or another in its repo), each confirmed in the window; and `show` (a
    file at a line in *Files*, a diff in *Changes* or a row in *Plans*, offered as a link the maintainer clicks) and
    `rename_session` (its own label), which need no confirm;
  - **5.12 batch-coordination:** ownership warnings from *Parallel work* (decision 10) and the per-repo *Canopy's
    notices go to* setting (decision 2).
- **The merge order is dynamic, not set** (amends decision 9, which had the user set it in the window): it is
  monitored and adjusted within each branch's constraints, as the work goes. A branch is **clear** when
  1. its gate (`pnpm ci:report`) passed on its head, as its session reports;
  2. its constraints are met: every sprint in its `depends_on` merged, and every "merges after X" a session declared
     (an overlap, a shared file, a finding) is merged or dropped;
  3. `main` hasn't moved since its gate ran, or everything since is Markdown (`*.md`) and its session says
     `pnpm check` passed (`CLAUDE.md` → *Toolchain*); otherwise it brings `main` in and re-gates.

  Among clear branches, the first one ready goes first; a second one waits until that merge lands, as it must bring
  `main` in. **The maintainer can hold a branch or put one ahead** in the window, and that wins. **The session still
  asks the maintainer to confirm its merge** in its own session (`CLAUDE.md`): "clear" is information, not a go.
- **Canopy sees a merge locally:** `/sprint-close` and `/task close` (and the plugin's copies) run `git fetch origin`
  right after their merge, and Canopy watches `refs/remotes/origin/<default>`, which all of a repo's worktrees share.
  A branch is merged when its head is in it. Canopy itself fetches nothing (`CLAUDE.md` → *Nothing leaves the user's
  machine*). That covers merge commits, which sprint and task PRs use; a squashed contributor PR is outside a batch.
- **The constraints come from what the workflow already records:** `/worktree` steps 3 and 7 ("recommend an order:
  one waits, or one merges first"), `/task start`'s place in the merge order, a sprint's `depends_on` and its
  *Parallel work*. Each of those places also tells Canopy, through a session API tool, so the order Canopy keeps and
  the plan say the same.

## Plan

- [x] **P1 Trial first** (`CLAUDE.md`, sprint 1.5 retro): in a throwaway repo with a bare `origin` on disk, merge a
  branch with a merge commit and `git fetch origin` from one worktree; `refs/remotes/origin/main` changes for every
  worktree of the repo (packed or loose ref), and a branch whose head is in it reads as merged with
  `git merge-base --is-ancestor`. Its result goes in the Log before P2 is built.
- [x] **P2 The batch, in main:** for each repo, the open sprint and task branches (`sprint-*`, `task-*`) that have a
  running or saved session, each with its state: *working*, *gating*, *waiting on* (named constraints), *needs `main`*,
  *clear*, *held*, *merged*. It's worked out from the sessions' reports, the sprint files' `depends_on` (read as
  *Plans* reads them) and `origin/<default>`, checked at least every 10 s whether the window has focus or not.
  Kept in Canopy's data (ADR 0008), so a restart keeps the constraints and the maintainer's holds.
  - `origin/<default>` is read with `git rev-parse` and a merge with `git merge-base --is-ancestor`, on that poll,
    never by reading ref files (P1: a fetch after `git pack-refs` writes a loose ref over the packed one, and a
    reftable repo has no ref files). The default branch is `origin/HEAD`'s, as a new worktree's start is
    (`src/main/worktrees.ts`).
  - A branch is *merged* only once Canopy saw it ahead of `origin/<default>`: a branch with no commits of its own
    yet is *working*, not *merged*.
  - **A branch whose session is closed stays in the batch** while its session is saved and its branch unmerged
    (maintainer, 2026-12-10): its gate, constraints and hold are kept, and a notice for it is queued as a message
    is (ADR 0022). It leaves when it merges or its saved session is removed.
- [x] **P3 Session API tools** (ADR 0021): `batch` (read: the repo's branches, their states, constraints and gates, as
  the window shows them); `gate` (the caller's branch passed or failed its gate on a commit; Canopy keeps it only if
  that commit is the branch's head, and records `origin/<default>` as it stood); `merge_after` (declare or drop "my branch merges after X", with a reason). Each
  acts on the caller's own branch only, which the caller's secret names; another branch is refused.
- [x] **P4 Notices** (decisions 2 and 5), sent through 5.6's delivery and log, from Canopy, waking the session:
  - **clear:** to the branch whose turn it is, once, naming why ("gate green on `<sha>`, `main` unchanged, nothing to
    wait for: ask the maintainer to confirm the merge");
  - **merged:** within 60 s of the fetch that shows it, to every other open branch in the repo ("`<branch>` merged
    into `main`: bring `main` in; your gate on `<sha>` no longer counts" unless what came in is Markdown only);
  - **ended:** a session whose branch another declared a constraint on, or that a constraint waits on, ended or
    exited with its branch unmerged: to those sessions, naming it.
  - Each notice is sent once per event, so no state loops; a notice is a message *from Canopy* in the log, and its
    last line says it came from Canopy, with no reply address (`src/main/agents/claude/inbox.ts`).
- [x] **P5 The window** (variant D of the opening's mockup, maintainer, 2026-12-10): each sprint or task worktree's
  title row in the sidebar carries a chip with its place and state (`1 · clear`, `2 · needs main`, `3 · waits`,
  `gating`, `held`), within 1 s of the state changing. Right-clicking the title row opens a menu that gives the reason
  ("needs `main`: 3.1 merged after its gate on `4e1a9c0`"), **Hold** / **Release** (no *clear* until released) and
  **Put ahead** (clear before the others once its own conditions are met). The chip and the session's card are on
  screen together, and so is the menu.
- [x] **P6 Waiting marks** (decision 12): a session whose branch is *waiting on* or *needs `main`* shows it on its
  card's second line ("waits on 2.14 to merge", "needs `main`"), its light unchanged, cleared when the state changes.
- [x] **P7 The workflow** (`.claude/commands/` and `plugin/skills/`, `CLAUDE.md` → *Where things go*):
  - `/worktree` steps 3 and 7 and `/task start` call `merge_after` where they recommend an order, and say the order
    is Canopy's when it's available (`batch` answers);
  - `/sprint-close` and `/task close` call `gate` after the gate passes (`pnpm ci:report` here; the plugin's copies
    after whatever the repo's gate is), and nothing else reports it (maintainer, 2026-12-10). They read `batch` before asking the maintainer to
    merge (clear, or say what it waits on), and run `git fetch origin` straight after the merge;
  - outside Canopy (no session API), every step works as today.
- [x] **P8 Docs:** **ADR 0023** (maintainer, 2026-12-10) for the batch: what Canopy keeps (`batch.json`), how a merge
  is seen (P1), the state rule, the three tools and Canopy's notices; ADRs 0021 and 0022 each get a dated line
  pointing to it; the sessions brief's dated note (decision 9 amended; 5.7 split); `docs/guide.md`; `CLAUDE.md`'s
  *Branches, worktrees and commits* and the coordinating-session wording that moves to Canopy.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [x] Unit: the state rule on fixtures: two branches with a `merges after`, `depends_on`, a gate on an old head, `main`
  moved by Markdown only and by code, a hold, a put-ahead, a branch merged, a branch with no commits of its own
  (not merged); each fix's test run once with the fix
  taken out (`CLAUDE.md`, sprint 2.12 retro)
- [x] Unit: `gate` and `merge_after` refuse another session's branch
- [x] e2e (`e2e/batch.spec.ts`, the fake `claude` with a bare `origin` on disk): two worktree sessions; one reports its
  gate and gets *clear*; it merges and fetches; the other gets *merged* within 60 s (the brief's criterion, timed) and
  its card shows *needs `main`*; both title rows show their chips; a hold from the title row's menu stops a *clear*,
  and *Release* lets it through

### Manual verification
- [x] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the
  steps are given at the close), on a throwaway repo with a bare `origin` on disk and two sessions in worktrees on
  `task-*` branches that carry this branch's workflow (`CLAUDE.md`, sprint 5.5 retro): each declares its place, gates,
  and is told *clear* in turn; after the first merges, the second is told to bring `main` in, re-gates and is cleared;
  the maintainer holds one and puts the other ahead, and the order follows. Nothing is relayed by hand.
  *Deferred to `main` after the merge (maintainer, 2026-12-10); the throwaway repo waits in `canopy-e1/batch-5.7`.*
  Passed on `main` (2026-12-10, maintainer): T1-2 declared *merges after T1-1*; T1-1 was told *clear* and T1-2 waited, through a
  hold, a release and a put-ahead on T1-2; after T1-1's merge and fetch, T1-2 was told to bring `main` in, re-gated and
  was told *clear*, with nothing relayed by hand. Found T5-17 (the waiting mark squeezes the card's context bar) and
  T5-18 (*clear* re-sent for an unchanged head)

## Parallel work

Started beside, each in its own worktree (the coordinating session's start message, 2026-12-10):

- **plan-2026-12-10** (docs only: a Control brief, plans for 5.11, 5.12 and #53). It adds its own roadmap rows. No
  code is shared.
- **T1-15** (`src/main/repos.ts`, a dismissed worktree). This sprint doesn't touch `repos.ts`. If T1-15 changes the
  worktree title row in `App.tsx`, the chip and menu of P5 go beside its change, and whichever merges second keeps
  both.
- **T2-32** (the usage bars and `statusline.ts`). `App.tsx` is shared: whichever merges second keeps both.
- **T2-29** (`/resume` vs `/clear` in the light). The light rule in `src/renderer/src/model.ts` is T2-29's; the
  waiting marks (P6) go in this sprint's own code and leave the light alone. If T2-29 adds `SessionStart` source lines
  to `e2e/fake-agent/claude`, they're its own, and this sprint brings them in.
- **T2-30** (the sessions tool reports the window's light). It adds to `src/main/api/tools.ts` before this sprint
  does: the three tools go in a 5.7 block, and this sprint brings `main` in after T2-30 merges.
- **T5-15** (`plugin/skills/plan-init` only). No overlap with this sprint's workflow edits
  (`worktree`, `task`, `sprint-start`, `sprint-close` and their plugin copies).

**Merge order:** T2-29, then T2-30, then 5.7.

**Owned here:** `e2e/fake-agent/claude`. New `CanopyApi` calls go in a 5.7 block at the end of `src/shared/api.ts`,
`CHANNELS`, the preload and `main/index.ts`' imports.

**Other sprints' tests that drive what this reshapes:** `e2e/canopy.spec.ts` hovers `.worktree-row` on *found*
worktrees, which get no chip. No test right-clicks a title row today. `e2e/messages.spec.ts` reads the repo's log,
which now also holds Canopy's notices once a repo has a batch. A full `pnpm e2e` run at the close checks all of them.

## Settled at the opening (maintainer, 2026-12-10)

- **Where the window shows the batch** (P5): variant D of a static mockup of four (A: a table in the repo's ✉ log;
  B: *Plans*' rows; C: a strip under the repo's row; D: a chip on each worktree's title row, with the menu).
- **One ADR:** a new ADR 0023, with dated pointers in 0021 and 0022 (P8).
- **The gate as reported:** the close steps call `gate`, and `pnpm ci:report` doesn't (P7). Canopy checks that the
  commit is the branch's head.
- **A branch with no session:** it stays in the batch while its session is saved (P2).

## Log

- 2026-12-10 — planned; seed: the sessions brief's step 5.7, split in three (5.7, 5.11 session-actions, 5.12
  batch-coordination), and its decision 9 amended by the maintainer (dynamic order, with a hold and a put-ahead);
  the workflow's existing order steps (`/worktree` 3 and 7, `/task start`, `/sprint-close` and `/task close` step 2)
- 2026-12-10 — opened (planned 2026-12-10), in its own worktree, beside plan-2026-12-10, T1-15, T2-32, T2-29, T2-30
  and T5-15. The open questions were settled (above); P5's mockup was a static page with four variants, rendered
  with Playwright's cached Chromium.
- 2026-12-10 — **P1 trial** (git 2.54.0, a bare `origin` on disk, a clone with two worktrees on `task-*` branches, a
  merge commit pushed from another clone as GitHub's button makes one):
  - a `git fetch origin` in one worktree moved `refs/remotes/origin/main` for the repo's folder and both
    worktrees: the ref lives in the shared git dir;
  - `git merge-base --is-ancestor <head> origin/main` read the merged branch as merged and the other as not, before
    and after the fetch, as expected;
  - after `git pack-refs --all`, the next fetch wrote a loose `refs/remotes/origin/main` over the stale packed line,
    so reading the files would need git's own precedence rules, and a `--ref-format=reftable` repo keeps no ref
    files at all. **So Canopy reads through `git rev-parse` on its poll, not by watching or reading ref files**
    (P2);
  - `git symbolic-ref refs/remotes/origin/HEAD` names the default branch;
  - a branch with no commits of its own is already "in" `origin/main`, so it counts as merged only once Canopy has
    seen it ahead (P2).
- 2026-12-10 — **P2 built** (`src/main/batch/`: `rule.ts`, `store.ts`, `service.ts`, `ipc.ts`; `src/shared/batch.ts`).
  Choices made while building, for the maintainer to check:
  - **A branch's own state comes first, in this order:** *merged*, *held*, *gating* (a gate reported running on its
    head), *working* (no gate that holds), *waiting* (a `depends_on` or *merges after* not merged), *needs `main`*,
    then ready. Waiting comes before *needs `main`* because bringing `main` in before the branch it waits on merges
    would have to be done again.
  - **Of the ready branches, one is *clear*:** the first in the order. The others are *waiting* on it ("clear to
    merge first"). The order puts branches put ahead first (the latest first), then those ready longest, then by when
    they gated, and never a branch before one it waits on. Only branches with a gate that holds get a place.
  - **A gate holds** on the commit it ran on; or on an older commit when only Markdown came after and a check
    passed on the head. So the report has two kinds, *gate* (running, passed or failed) and *check* (`pnpm check`).
    Bringing `main` in moves the head, so the branch is *working* until it gates again, or checks if only Markdown
    came in.
  - **`depends_on` is read from the sprint file** (the plan format gains it: `docs/plan-format.md`, the reader, the
    sprint's row). It's met when the sprint is 🟢 or ✖ on the default branch, or its branch is in
    `origin/<default>`. The 10 s check reads the plan *Plans* last read (`keptPlan`), so it adds no plan reads.
  - A branch named in a *merges after* that's outside the batch counts as merged when its local branch, else
    `origin`'s, is in `origin/<default>`.
  - The window's calls (`batches`, `onBatch`, `markBatch`) are in a 5.7 block of `src/shared/api.ts`, ready for P5.
  - Tests: 7 for the service, against real git with a bare `origin` and two worktrees; 13 for the rule; 4 for the
    store; 1 for `depends_on`. The "seen ahead" rule was taken out once and its test failed (a fresh branch read as
    merged). `pnpm check` passes (871 tests).
- 2026-12-10 — T2-32 merged into `main` (97cf83d, the coordinating session): `tools/e1-harness` only, no overlap.
  `main` comes in before the close and the gate.
- 2026-12-10 — **P3 built** (`src/main/api/batch-tools.ts`, hooked into `tools.ts` by three lines, apart from T2-30's
  edits there):
  - `batch` reads the caller's repo, or a named one, after a fresh check, with each branch's sessions (the caller marked
    `you`);
  - `gate` takes `result` (`running`, `passed`, `failed`), `commit` and `kind` (`gate`, or `check` for P2's Markdown
    rule);
  - `merge_after` takes `after` (an item or branch), `reason`, and `drop`.
  - Both take an optional `branch` that must be the caller's own, else they're refused, as is a caller whose branch
    isn't a sprint or task branch.
  - **All three are in the allow list, with no prompt,** as every tool in `TOOLS` is: `gate` and `merge_after` report
    facts about the caller's own branch into Canopy's data and act on nothing, as `message` is information (ADR
    0022). ADR 0023 says so.
  - Tests: 5, and the tool list's test updated; taking out the own-branch check failed two of them. `pnpm check`
    passes (876 tests).
- 2026-12-10 — T5-15 merged into `main` (28c897a, the coordinating session): Markdown only, in the plugin's
  `plan-init` and `interview` skills, `plugin/README.md`, `docs/guide.md` and the roadmap. This sprint's P8 edits
  `docs/guide.md` too, so bring `main` in before writing there.
- 2026-12-10 — T1-15 merged into `main` (f17ea13, the coordinating session): `src/main/repos.ts`, `repo-store.ts` and
  their test, and the roadmap. No overlap. T2-29 gates next, then T2-30.
- 2026-12-10 — T2-29 merged into `main` (499f108): the light rule in `src/renderer/src/model.ts`,
  `SessionEvents.conversationStart`, a T2-29 block in `src/shared/api.ts` and the preload, ADR 0003 amended, an e1
  check. A trial merge of this branch's work with `origin/main` (`git merge-tree`, nothing written) conflicts only where
  both add a block at the end: `src/shared/api.ts`, `src/preload/index.ts` and the roadmap. P6's waiting marks sit on
  the card's second line and don't read the light, but `main` comes in before P6 is built.
- 2026-12-10 — P2 and P3 committed, and `main` brought in (T2-29, T1-15, T5-15, T2-32): both blocks kept in
  `src/shared/api.ts` and the preload, T2-29's first; `pnpm check` passed (888 tests).
- 2026-12-10 — P4 built (maintainer's go, 2026-12-10). A notice is a message in 5.6's log from Canopy itself
  (`MessageCenter.notify`): its sender's id is `canopy`, which no session has, so `message` can't address it, and the
  inbox's last line says it's from Canopy with no one to answer. It goes as a message from the same repo does: at
  once to a running session, queued for a closed one. The batch sends each once, kept in `batch.json`'s `told`:
  - *clear* once per head, and again only after the branch stopped being clear (a hold and its release are two
    events, as the e2e test plans);
  - *merged* once per merged branch, to every other unmerged branch's sessions, saying whether their gate still
    counts (only Markdown came in: after a check on the new head);
  - *ended* when a session's branch is unmerged and no other running session is on it, to the branches with an unmet
    constraint on it (its unmet constraints at the last check, whatever its state: a branch still working waits too).
  - A notice goes to the branch's running sessions, else to its saved ones.
  - Tests: 4 in the batch service against real git, 3 in the message center, 1 for the inbox's last line. Taking out
    the *clear* once-check failed the restart test; taking out the *merged* one failed two. `pnpm check` passes (896).
- 2026-12-10 — T2-30 merged into `main` (bcb4e0c): the sessions tool reports the window's light, and a
  `LIGHT_CHANNELS` block after T2-29's in `src/shared/api.ts`. This sprint's tools go after the sessions tool, and its
  `CanopyApi` block after T2-30's. A trial merge with P4 in conflicts only in `src/shared/api.ts` and the preload.
- 2026-12-10 — P4 committed and `main` brought in again (T2-30): both blocks kept in `src/shared/api.ts` and the
  preload, T2-30's first; `pnpm check` passed (903 tests).
- 2026-12-10 — P5 and P6 built (variant D):
  - **Chip:** each sprint or task worktree's title row carries a chip with its place and state (`1 · clear`,
    `2 · needs main`, `3 · waits`, `gating`, `held`, `merged`), its reason in the tooltip. A branch still being worked
    on gets none.
  - **Menu:** right-clicking the title row opens a menu: the reason, greyed (`popupMenu`'s items take an optional
    `enabled`), then *Hold* or *Release*, and *Put ahead* or its undo.
  - **Mark:** a session's card shows *waits on X to merge* or *needs main* on its second line, its light unchanged.
  - **Look:** in the hidden built app, a long chip squeezed the branch's name to one letter: the invisible × kept its
    room. It's disabled on a row with sessions, so it's hidden on a row with a chip, and the chip keeps its full width.
  - **The order after a release:** a branch released after a hold comes back behind one that was told *clear*
    meanwhile, which keeps its turn; *Put ahead* puts it first again. The e2e test checks both.
  - **Tests:** `src/renderer/src/batch-view.test.ts` (4). `e2e/batch.spec.ts` passes (11 s), *merged* arriving well
    inside the brief's 60 s. The fake's MCP printer shows `gate` and `batch` answers. A full `pnpm e2e` run found one
    of its own: the printer took the plan's answer (which has `branches`) for a batch's; fixed, and the session API's
    spec passes. `pnpm check` passes (907 tests).
- 2026-12-10 — **The plan-format change, for 5.13** (it names `docs/plan-format.md`, `canopy-format.ts`, `source.ts`
  and `src/shared/plan.ts` as an overlap; the coordinating session): one optional frontmatter key in a sprint file,
  `depends_on:`, inline (`[5.4, 5.6]`) or as a list, keeping whole sprint ids (`^\d+\.\d+$`) only.
  `parseSprintFile` reads it into `SprintFileRead.dependsOn`, `source.ts` passes it to `PlanSprint.dependsOn?`, and
  `docs/plan-format.md` documents it. Nothing else in the format changed. PR #63 (the planning branch) adds 5.11 to
  5.13 and queue rows 35–41: in the next bring-in, keep this branch's move of the stray 5.7 row and its rows.
- 2026-12-10 — PR #63 merged into `main` (c839e8c, the coordinating session): sprints 5.11 to 5.13, queue rows 35–41
  and two briefs. Nothing else merges before this sprint.
- 2026-12-10 — P7 built, in `.claude/commands/` and the plugin's skills alike, each step only when Canopy's tool
  answers (outside Canopy, as before):
  - `/worktree` step 3 says the order is Canopy's, and an order it recommends is a constraint the later branch's own
    session declares (`merge_after` acts on the caller's branch only, and `/worktree` runs before those sessions), so
    step 8's boundary names it;
  - `/sprint-start` (its *Parallel work*) and `/task start` (its boundary) declare each branch they merge after with
    `merge_after`; a `depends_on` needs none;
  - `/sprint-close` and `/task close` report the gate with `gate` once it ran (this repo: `pnpm ci:report`; the
    plugin's: the repo's gate), a Markdown-only push after it with `kind: check`, read `batch` before asking for the
    merge, and `git fetch origin` straight after it. The plugin's copies name no ADR and no `pnpm` script.
- 2026-12-10 — P7 committed and `main` brought in (#63): the roadmap kept this branch's 🟡 rows and the move of the
  stray 5.7 row, with #63's queue rows 35–41 and 5.11 to 5.13 after 5.7 in Phase 5's table; `pnpm check` passed (907).
- 2026-12-10 — P8 written:
  - **ADR 0023**, the merge order: the batch, how a merge is seen, the state rule, `batch.json`, `depends_on:`, the
    three tools and the notices. It records that `gate` and `merge_after` are allowed with no confirm in the window,
    amending ADR 0021's rule for actions: they record facts about the caller's own branch and merge nothing. It also
    records that a squash or rebase merge isn't seen, to revisit when a repo using the batch squashes.
  - **Dated lines** in ADRs 0008 (`batch.json`), 0018 (`depends_on:`), 0021 (the tools) and 0022 (Canopy's notices),
    and the index row.
  - **The sessions brief:** a dated note on decision 9 (amended; built; the split into 5.7, 5.11 and 5.12).
  - **`docs/guide.md`:** *The merge order*, under *Sessions can ask Canopy*.
  - **`CLAUDE.md`:** the two tools in the session API's rule, and the merge order under *Branches, worktrees and
    commits*. It had no coordinating-session wording to move: that lived only in the coordinating session's own
    messages.
- 2026-12-10 — The manual check runs on `main` after the merge (maintainer): its throwaway repo, with a bare `origin`
  and two `task-*` worktrees carrying this branch's commands, waits in the e1 harness's `canopy-e1/batch-5.7`.
- 2026-12-10 — The first `pnpm ci:report` on `bdd2faa`: macOS passed; Linux failed one test, the batch service's
  "needs main", over Vitest's 5 s default in the x64-emulated container (each test runs real git dozens of times;
  about 1 s on macOS). Both of the service's `describe` blocks now allow 30 s (`9313a9c`). A timeout can't be shown
  failing here by taking the fix out: macOS runs it well inside 5 s.

## Close

- **Outcome:** Canopy keeps each repo's merge order for its open sprint and task branches
  ([ADR 0023](../../adr/0023-merge-order.md)). It reads `origin/<default>` and each head with `git rev-parse` every
  10 s (`src/main/batch/`), works out each branch's state and place (`rule.ts`), and keeps gates, constraints, holds,
  put-aheads and the notices sent in `batch.json`. The session API gains `batch`, `gate` and `merge_after`
  (`src/main/api/batch-tools.ts`). Canopy sends *clear*, *merged* and *ended* notices as messages from Canopy through
  5.6's log (`MessageCenter.notify`). The window shows a chip and a menu on each worktree's title row and a waiting
  mark on the cards. The workflow commands and the plugin's skills declare, report and fetch. A sprint file may name
  `depends_on:`. The guide, README, `CLAUDE.md`, the sessions brief and ADRs 0008, 0018, 0021 and 0022 say so.
- **Tests:** `pnpm ci:local` passes on the close's head: 907 unit tests in 81 files, and 35 e2e specs, the new
  `e2e/batch.spec.ts` among them (*merged* arrives within one 10 s check of the fetch, well inside the brief's 60 s).
  Each once-only check and the seen-ahead and own-branch rules were run with the fix taken out, and their tests
  failed. `pnpm ci:report` on [#64](https://github.com/eyalalon171/canopy/pull/64)'s head `821f988`: `ci:local
  (macOS)` passed (3m19s, macOS arm64) and `ci:local (Linux)` passed (1m28s, Linux amd64 in Docker), after the first
  run's Linux timeout (Log). The `gate` tool wasn't called: this session runs in a Canopy built from `main`, which
  doesn't have it until this merges.
- **Manual verification:** deferred to `main` after the merge (maintainer, 2026-12-10), in the throwaway repo
  `canopy-e1/batch-5.7`, with the steps given at the close. Passed there on 2026-12-10 (maintainer); found T5-17 and T5-18.
- **ADRs written:** [0023](../../adr/0023-merge-order.md); dated lines in 0008, 0018, 0021 and 0022.
- **Retro:**
  - **Surprises:**
    - *Release reorders:* a branch released after a hold comes back behind one told *clear* meanwhile, which keeps
      its turn. The e2e test first expected it first again; the rule was right, and *Put ahead* is the way back.
    - *The chip hid the name:* a long chip squeezed the branch's name to one letter, because the invisible × kept its
      room. The e2e test passed; only the screenshots caught it.
    - *The fake's printer:* `e2e/fake-agent/mcp-call.ts` took the plan's answer for a batch's (both carry
      `branches`). Only the full `pnpm e2e` run found it, in the session API's spec.
  - **Durable:** *trial-merge before asking to bring `main` in* (`git merge-tree`, nothing written), added to
    `CLAUDE.md` → *Branches, worktrees and commits*. Six merges moved `main` during the sprint; it came in three times,
    and each ask named its conflicts in advance.
- **Deferred:**
  - A *`main` moved* notice for a direct commit to `main` (no branch merged) → 5.12 batch-coordination, P3a
    (maintainer).
  - Squash and rebase merges aren't seen as merges → ADR 0023's *Revisit* only (maintainer): this repo merges sprint
    and task PRs with a merge commit.
  - The manual check → on `main` after the merge (above).
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.7 merge-order
    change: 🟢
    rationale: closed; every Plan item built, the manual check deferred to main after the merge
  - action: reshape
    target: 5.12 batch-coordination
    change: adds P3a, a `main` moved notice for a direct commit to main
    rationale: 5.7 tells only of merges; a branch otherwise learns main moved from its chip and card alone
  ```
- **Next hint:** 5.11 session-actions; 5.12 builds on `src/main/batch/` and the notices, and 5.13 on `depends_on:`'s
  reading in `canopy-format.ts`.

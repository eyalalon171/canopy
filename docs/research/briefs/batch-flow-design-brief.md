# A batch's flow, the activity log and Canopy's own issues — design brief

- **Produced by:** `/canopy:interview`, 2026-12-12, 4 rounds.
- **Subject:**
  - (A) why the batch of 2026-12-12 took about two hours for five small tasks, and how a batch runs from now on:
    gating, merging, notices, asks, roles, the unexpected;
  - (C) a table of every session-API call and every turn, per session and across Canopy;
  - (D) Canopy offering a GitHub issue when it, or a session, finds a bug in Canopy.

  (B), the *Usage* view's active time and hover breakdowns, is a plain task: T2-34 (*Roadmap implications*).
- **Seed:** the maintainer, at the batch's end (2026-12-12): "everything is taking such a long time … our tests and
  checks and disorganization in the workflow process: pushing, merging in from main, notifications to the lead and
  back are too much, too long and maybe not very helpful", with requests B, C and D.
- **Amends:**
  - [ADR 0023](../../adr/0023-merge-order.md): a batch merges as a train;
  - [ADR 0022](../../adr/0022-messages-between-sessions.md) (as amended by 5.12): where notices go;
  - [ADR 0020](../../adr/0020-reading-issues.md): one write, filing an issue;
  - the [leads brief](leads-design-brief.md): the lead's role, written out here, which 7.3 builds on.

  See *Touchpoints*.
- **Next step:** `/canopy:sprint-plan 5.18 batch-flow` with this brief as seed, on a `plan-<date>` branch. Then
  5.19 activity and 5.20 canopy-issues the same way (*Roadmap implications*).

## Terrain (what is physically here)

**The batch of 2026-12-12, from the sessions' transcripts, `messages.json` and `batch.json`.**

Five task branches (T1-17, T5-27, T5-29, T5-30, T5-32) and a plan branch. Their worktrees were cut at 04:47Z and
their sessions started at 04:48Z. Every task had working code with `pnpm check` passing by about 05:08Z:

| Task | Code done | Merged | Between |
|---|---|---|---|
| T1-17 | 05:08Z | 05:45Z | 37 min |
| T5-27 | 05:08Z | 05:56Z | 48 min |
| T5-30 | 05:07Z | 06:09Z | 62 min |
| T5-29 | 05:08Z | 06:26Z | 78 min |
| T5-32 | 05:02Z | 06:36Z | 94 min |

Where the time went, the costliest first:

1. **The gate rule, with merges one at a time.**
   - A gate counts only on a head with `origin/main` in it, so every code merge voided the other branches' gates.
   - `pnpm ci:report` runs one at a time behind a lock, about 7 min each (macOS `ci:local` 5 min, then Linux 2 min,
     one after the other on purpose: the e2e tests are timing-sensitive).
   - 12 full runs started (9 `ci:report`, 3 `ci:local`) and 6 counted. Two were stopped because `main` moved
     mid-run, two passed and were voided by a later merge, and `ci:local` ran twice per close until the maintainer
     changed the order mid-batch (T5-27).
   - Sessions waited on the lock in `while kill -0 <pid>` loops.
2. **Relays.**
   - 87 messages from 04:40Z: 35 from the lead, 25 from sessions to the lead, 27 from Canopy (24 of them to the
     lead).
   - The lead's 35 include about 10 restating a Canopy notice, 4 copies of the gate-order change, 4 handing out
     row ids, and 5 "proceed; my message isn't the maintainer's approval".
   - Canopy's include 4 false *merged* notices (T5-33), 10 *main moved* (several worded as "no branch of the batch
     merged" when one had), and a *merged* sent to T5-30 an hour after T5-30 itself merged.
   - At 05:52Z the maintainer asked the lead: "im super confused … what is happening now?"
3. **Asks per task, not per batch.** Each task asked the maintainer about three times (its scope, its close, its
   merge), and once more for its worktree; the lead had about 14 prompts on top.
4. **Self-inflicted, and process gaps.**
   - The lead had been running since 2026-12-08 and followed a remembered copy of the old `/worktree` command.
   - It cut the worktrees by hand from an unpushed `main`. Canopy then also started a session in each (5.14), and
     the `start_sessions` ask doubled them (T5-32); the branches read as merged once the plan PR carried that commit
     in (T5-33).
   - Each close added its own follow-up rows (a deferred manual check each), so the lead handed out ids by hand.
   - A rule changed mid-batch while each worktree held the old copy.

**Load-bearing, shipped:**

- **The batch and merge order** (ADR 0023, 5.7): the `batch`, `gate` and `merge_after` tools; *clear*, *merged*,
  *ended* and *main moved* notices. The coordinator (5.12) gets every notice of its repo.
- **One ask per batch** (5.17): `start_sessions`, `remove_worktrees` and `end_sessions`, each with one *Confirm*.
- **A worktree's own session** (5.14), and the confirm that names one already running there (T5-32).
- **`pnpm ci:report`** (T4-8): a throwaway clone, posting `ci:local (macOS)` and `ci:local (Linux)` statuses to the
  pushed head.
- **`usage.json`** (ADR 0017): each session's time per day in *working*, *background*, *needs you* and *idle*.
- **The hooks every session sends** (ADR 0003): `UserPromptSubmit` carries the prompt, `PreToolUse` and
  `PostToolUse` the tool and its input, and `Stop` carries `last_assistant_message`. The last was seen in the
  e1 run of 2026-12-10 on Claude Code 2.1.340, and is not yet read by Canopy.
- **The session API's own server** (ADR 0021) sees every call a session makes, and logs none of them today.
- **`gh` and `glab`** run with fixed arguments to read issues and check a merged PR (ADR 0020). Nothing writes
  through them.

**Planned:** 7.3 leads (next in the queue) gives Canopy a session of its own and makes the lead permanent. Its file
touches the batch service, the messages, the API and the hooks, as this work does.

**How others do it.** Merge queues (GitHub's merge queue, GitLab's merge trains, bors's "not rocket science rule")
test the default branch with every queued branch merged in, once, then merge them in that order with no retest, and
bisect on a failure. What they give up: the default branch's commits in between aren't each tested.

## Decisions

### (A) How a batch runs

1. **A batch merges as a train** (maintainer).
   - Once its branches are ready, Canopy builds one local commit: `origin/<default>` with each branch merged in, in
     order.
   - The gate runs once on it. The PRs then merge in that order with merge commits and no regate.
   - After the last merge, Canopy checks that `origin/<default>`'s tree is the tree that was tested.
   - A worker no longer brings `main` in again and again, and *main moved* stops voiding gates inside a train.
2. **Dependencies ride in order** (maintainer asked; the answer accepted with the roles):
   - **order only** (both touch a file): `merge_after` sets the order in the train. A conflict found while building
     it isn't guessed at: Canopy tells the later branch's session to merge the earlier *branch* in, keeping both,
     and rebuilds;
   - **code** (B needs A's code): B is cut from A's branch, and rides right after it;
   - **not ready**: a branch rides only with everything it waits on, ahead of it or already merged.

   On a failed gate the train is bisected. The branch at fault, and what depends on it, drop out; the rest merge.
3. **A train leaves when every branch of the batch is ready** (maintainer). When one lags well behind, the lead
   offers to send the ready ones and give the straggler a train of its own.
4. **The lead runs the train's gate** (maintainer): the repo's gate as its workflow names it (here `pnpm
   ci:report`), on the train commit, reported with `gate`. `ci:report` learns to test that commit and to post its
   result to each PR's head. Canopy runs no new kind of command.
5. **Who does what** (maintainer):

   | Who | Role | Talks to |
   |---|---|---|
   | **Canopy** (the app) | Keeps the truth: sessions, batch, gates, train. States facts in one line; never instructs | the session that must act, else the lead |
   | **Canopy's session** (7.3) | The user's view across projects: answers "what's happening?" from Canopy's state; no part in a batch's mechanics | the user, the leads |
   | **The lead** (one per project) | Owns the batch end to end: plan, one start ask, watching, the train and its gate, one merge ask, cleanup. The only writer of new rows on the default branch. Edits no code, relays nothing | the user; a worker that must act |
   | **A worker** (one per branch) | Its task within its boundary: `pnpm check`, its work pushed to a draft PR, then *ready* through a tool. Runs no gate of its own | the lead, only when blocked, or once at the end with its follow-ups |

   *Amended 2026-12-13, at 7.3's replanning (maintainer):* **Canopy's session starts a lead and never is one.** Asked to
   run a batch, it asks to start one session in the repo's main folder with the `batch` skill as its first command,
   and that session becomes the lead by its own start ask. A start asked by Canopy's session, or by a session of
   another repo, joins no batch and makes no lead. Canopy's session's part in a batch ends at that one ask, which the
   user confirms. See the [leads brief](leads-design-brief.md)'s *Amendment of 2026-12-13*.

6. **Notices go to the branch they're about** (maintainer).
   - Each is one line: what happened, and the one thing to do when there is one.
   - The lead gets only the batch's own events: all ready, the train built, its gate's result, merged, a branch
     that dropped out.
   - 5.12's coordinator keeps its name in the window and becomes this lead.
7. **Asks are per batch** (maintainer). The user is asked three times a batch:
   - the batch's plan, every task's scope and boundary in one view, after which each worker starts with no "go
     ahead?";
   - the train's merge;
   - the cleanup.

   A worker still asks when its task outgrows its row or needs a choice of the user's.

   *Amended 2026-12-13, at 7.3's replanning (maintainer):* the start ask carries a *Semi-auto for this batch* tick
   ([7.6](../../sprints/phase-7/sprint-7.6-modes.md)). With it ticked, the cleanup (decision 8) runs with no
   *Confirm*, and so do the lead's other asks about its own batch's branches and sessions: ending them, starting a
   worker again, and `adopt`. The start and the merge are asked in every mode, so a semi-auto batch asks twice.
8. **Cleanup is the lead's, in one ask** (maintainer). After the train merges, one `remove_worktrees` with each
   branch deleted (ADR 0005's safe case), ending each worker's session.
9. **The unexpected, mid-work** (maintainer). Whoever finds it diagnoses it once, in five lines at most: what was
   seen, the evidence, the effect on the batch, a proposal, who must decide.

   | What | Who decides | How it travels |
   |---|---|---|
   | A choice inside the task; the task bigger than its row | the user, asked by the worker | the worker tells the lead the outcome only if its boundary changes |
   | Across branches: a file another owns, a conflict, a dependency | the lead (order, boundaries, who rides the train); the user only if the batch's scope changes | one message, worker to lead |
   | Canopy or the tooling looks wrong | the lead, after checking git and `gh`, which win over a notice; filed once (decision 15) | workers told only if they must act differently |
   | A bug or idea unrelated to the task | the lead, after the train | in the worker's end message; never fixed on the branch |
   | A rule changed mid-batch | the user | the lead lands it on the default branch and sends each worker one line: re-read it from `origin/<default>`, from your next step |

10. **New rows are the lead's; one manual-check row per batch** (maintainer).
    - A worker edits only its own row, and sends its follow-ups in its end message.
    - The lead adds the follow-ups on the default branch once the train has merged.
    - The batch's manual checks are one row, written by the lead when the batch starts and listing each task's
      check. It replaces a deferred-check row per close.

    *Amended 2026-12-12, at 5.18's planning (maintainer):* in a batch a worker edits no roadmap row at all. Two
    branches changing neighbouring rows conflict, and keeping both sides duplicates the rows. The lead's batch branch
    carries the 🟡 and 🟢 rows, one Changelog entry, the follow-ups and the manual-check row, and rides last in the
    train.
11. **The lead's steps live in a new `batch` skill** (maintainer), invoked fresh for each batch, so a lead that has
    run for days loads the current text. It covers plan, start, watch, train, merge, cleanup and rows. `worktree`
    goes back to cutting worktrees outside Canopy.
12. **5.18 takes in T5-33 and T5-36, and the four deferred-check rows fold into one** (maintainer).
    - T5-33: a branch seen ahead only through the local default branch's unpushed commits.
    - T5-36: the `worktree` skill comparing with the local default branch.
    - T5-35, T5-37, T5-38 and T5-39 become one row for the batch of 2026-12-12.

### (C) The activity log

13. **A row per turn, built from hooks, with no model** (maintainer). Each row has:
    - the time and the session;
    - the prompt's first line, and the reply's first sentence (`Stop`'s `last_assistant_message`);
    - the tools used, with counts, each session-API call named;
    - the files edited, the duration, the spend, and how the turn ended.

    The session-API calls themselves are logged by Canopy's own server, with their arguments and results. No
    transcript is read, and no tokens are spent.
14. **An *Activity* view, kept 30 days** (maintainer).
    - It sits beside *Usage* and *Plans*: one table across Canopy, filtered by repo or session, and opened filtered
      from a session's menu.
    - It is kept on disk in Canopy's data, with prompt and reply clipped to about 200 characters.
    - A new ADR names the hook fields read and the file.

### (D) Canopy's own bugs

15. **A session that finds a bug in Canopy offers to file it** (maintainer).
    - The trigger: Canopy's state contradicts git, `gh` or the window.
    - The session diagnoses it in five lines and offers three choices: filed through the user's `gh` after a
      *Confirm* in the window showing the exact text (preferred), a prefilled new-issue link the user submits in the
      browser, or nothing.
    - The issue goes to Canopy's own repository, with Canopy's and Claude Code's versions, and no path, user name or
      email.
16. **Canopy checks itself too** (maintainer). It checks its own state for contradictions (decision 15's offer,
    raised by Canopy rather than a session), for example a branch marked merged with no commit of its own, a notice
    for a branch already merged, or two sessions in one folder.
17. **In this repo, a Canopy bug found while using it is an issue first** (maintainer). Its roadmap row links the
    issue once it's scheduled, through *Plans*' *Add to plan*.

## Accepted defaults (stated with veto; not vetoed)

- **A worker in a batch runs `pnpm check` and the e2e specs its boundary names,** never the full suite: the train's
  gate runs that.
- **A branch outside any batch** keeps today's close: its own gate on its head, as a train of one.
- **The lead merges the train after the user's one yes,** each PR with `gh pr merge --merge`, in the train's order,
  fetching after each. "Never merge on your own" holds: the yes is the user's.
- **Nothing lands on the default branch while a train is out** but the lead's own Markdown. A code merge from
  elsewhere voids the train, and Canopy says so.
- **A notice is one line;** a message between sessions is five at most, with no boilerplate.
- **Faster `ci:report`** (Linux's check run alongside macOS's install and check, about 2 min a run) is deferred: a
  train makes it about one run a batch.

**Added at writing, not yet seen by the maintainer** (veto at 5.18's and 5.20's planning):

- **Canopy's self-checks use only local facts:** git, and Canopy's own state. Canopy makes no network call of its
  own, and a check that would need `gh` is left to a session.
- **Issues are filed only to Canopy's own repository,** never to the repo a session works in.
- **The worker's *ready* reuses `gate` with `kind: check`** on its pushed head, unless 5.18's planning finds it
  needs a tool of its own.

## Open questions (for 5.18's planning)

- **Where the train commit lives,** and how `ci:report` reaches it and posts results: a ref under `refs/canopy/`, a
  temporary worktree, or a pushed `train-*` branch. Decided by 5.18's opening trial.
- **How a bisect runs** on a failed train: halves one after the other, or the lead's call per failure.
- **What the train's chip and card show,** in the window's batch view.

*Settled 2026-12-12, sprint [5.18](../../sprints/phase-5/sprint-5.18-batch-flow.md) ([ADR
0024](../../adr/0024-merge-trains.md)):* the train commit lives in `refs/canopy/train/<default>`, built from git
objects, and both of `ci:report`'s clones reach it (the opening trial); a failed train drops the branch plainly at
fault, else bisects by halves (maintainer); a branch's chip shows its place and the train's state in one word
(`2 · gating`), its title row's menu the train's commit and order. A batch is the branches the lead's ask started,
plus its own `plan-*` branch last (maintainer, at the opening).

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 5.18 opening trial | A train of three branches in a throwaway repo under `canopy-e1/`, two touching one file | The conflict is named before any gate runs; after the three merges, `origin/<default>`'s tree equals the tested tree, in 3 of 3 runs |
| 5.18 opening trial | `ci:report` on a train commit | Each PR's head gets both statuses, naming the train |
| 5.18 e2e | A notice is sent | It reaches the branch's own session, in one line; the lead gets only the batch's own events |
| 5.18 e2e | A merged branch | It gets no notice about later merges |
| 5.18 (T5-33) | A branch cut from an unpushed default branch, with no commit of its own, once a PR carries that commit in | Not marked merged; no *merged* notice |
| 5.19 e2e | A turn ends | Its row is in *Activity* within 2 s of `Stop`; its session-API count equals what the server logged |
| 5.19 | The file after a launch | No row older than 30 days; no prompt or reply over its clip length |
| 5.20 | An issue's body, from fixtures | No absolute path, user name or email |
| 5.20 | `gh issue create` | Runs only after a *Confirm* that showed the exact text, with fixed arguments, and only to Canopy's repository |
| 5.20, two weeks of use | Canopy's self-checks | No check offers, more than once, an issue the maintainer judges not a bug |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| Faster `ci:report`: Linux overlapping macOS (about 2 min) | A train's gate takes more than 10 min, or two trains a batch become usual |
| Canopy runs the gate itself, from a per-repo setting | The lead's gate runs are forgotten or misreported more than once, or 7.4's full-auto needs it |
| Trains leaving whenever two or more are ready | A straggler holds ready branches more than 30 min, in two batches |
| A model-written summary per turn | The hook-built rows are unreadable to the maintainer more than weekly |
| Searching and exporting *Activity* | The maintainer asks for it |
| Squash or rebase merges in a train | A repo using the batch squashes (ADR 0023's own revisit) |
| A self-check that needs `gh` | A bug that only `gh` could show reaches the maintainer unreported, twice |

## Touchpoints (what the build must change on purpose, not drift from)

- **ADR 0023:** amended, or a new ADR 0024 for the train that amends it:
  - the train's states;
  - a gate on a train commit counting for its branches;
  - the branch-merged rule (T5-33);
  - where notices go (decision 6);
  - no *main moved* inside a passed train.
- **ADR 0022:** notices to the branch's session; the coordinator, now the lead, gets the batch's own events only.
- **ADR 0021:**
  - any new tool (the train's, `report_issue`, and *ready* if it isn't `gate`), named in the server's `initialize`
    instructions (`src/main/api/protocol.ts`) and in `CLAUDE.md`'s session-API rule by the sprint that adds it;
  - the issue ask's *Confirm*.
- **ADR 0020:** amended for its first write: `gh issue create`, fixed arguments, Canopy's repository, after the
  user's *Confirm* (5.20).
- **ADR 0003 and ADR 0008:** the new ADR for *Activity* names the hook fields read (`prompt`,
  `last_assistant_message`, tool names and file paths) and its file in Canopy's data (5.19).
- **`CLAUDE.md`:**
  - *Where things go*: a Canopy bug found while using it is an issue first;
  - *Branches, worktrees and commits*: "a batch's merge order is Canopy's" becomes the train; the trial merge and
    the fetch before a merge apply to the train as a whole;
  - *Toolchain*: the gate of a batch's PR is the train's, run by the lead; a branch outside a batch keeps its own;
  - *Working together*: "Propose, then act" is met for a worker by the batch's approved plan; "In a batch, the
    manual checks wait …": one row per batch, written at its start;
  - *Product rules*: the session API's tools, and issues filed only after a *Confirm*.
- **`docs/workflow.md`:** *sprint-close* and *task*: in a batch, a worker's close is `pnpm check`, its push and
  *ready*, and the train's gate is the lead's; a new `## batch` section for this repo's rules.
- **`plugin/skills/`:**
  - a new `batch`;
  - `task` and `sprint-close`: a worker's close in a batch, its one end message, only its own row;
  - `task start` and `sprint-start`: no scope ask when the start prompt carries the batch's approval;
  - `worktree`: outside Canopy only, comparing with `origin/<default>` (T5-36).
- **The leads brief and sprint 7.3:**
  - the lead's role is decision 5 here: it relays nothing, and is the only writer of new rows;
  - 7.3's file gets a dated note: it builds on 5.18, its coordinator-to-lead work starts from 5.18's routing, and
    its `touches` overlap (`src/main/batch/`, `src/main/messages/`, `src/main/api/`, `hooks.ts`).
- **The *Usage* view (T2-34):** renderer only; `usage.json` already holds the lights.

## Roadmap implications

| Item | What |
|---|---|
| **5.18 batch-flow** (before 7.3) | The train (build, gate on it, merge in order, tree check, bisect); notices to branches and the lead's batch-level events; per-batch asks; the `batch` skill; worker closes in a batch; T5-33 and T5-36; ADR 0023 amended or 0024; `CLAUDE.md` and `docs/workflow.md` |
| **5.19 activity** (after 5.18, beside 7.3 with a declared `merge_after`) | The session-API call log; a row per turn from hooks; the *Activity* view; the new ADR |
| **5.20 canopy-issues** (after 5.18, beside 7.3 likewise) | `report_issue` with its three choices; the *Confirm*; Canopy's local self-checks; ADR 0020 amended; `CLAUDE.md`'s *Where things go* |
| **T2-34** (a task, any time) | *Usage*: per session, active time (not *idle*) and time neither *idle* nor *needs you*; hovering a bar shows its breakdown |
| **T5-33, T5-36** | → sprint 5.18 |
| **T5-35, T5-37, T5-38, T5-39** | ✖ folded into **T5-40**: the batch of 2026-12-12's manual checks, prepared, walked and verified in one build of `main` |
| **Deferred** | The pile above, as rows with their triggers |

Queue: 5.18, then 7.3, with 5.19 and 5.20 beside 7.3. Then 7.1, 7.2 and 7.4 as the leads brief set them.

**Done when:** a batch of five small tasks asks the maintainer three times and gates once, the lead relays nothing,
and every turn and call of every session can be read in one table.

## Success measures (the first two batches after 5.18, pre-registered; 2026-12-12's figures in brackets)

- **From the last worker's *ready* to the last merge:** at most 15 min (88 min).
- **Full gate runs per batch:** at most 2 with no failure (12 started, 6 counted).
- **Messages per task, all senders:** at most 3 (about 17).
- **Lead messages restating a notice:** 0 (about 10).
- **The maintainer's asks per batch:** 3, plus those a worker raises with a real choice (about 20, plus about 14
  to the lead).
- **False notices:** 0 (5).
- **Rows whose ids clashed or were handed out by hand:** 0 (5).

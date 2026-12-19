# Changelog archive

The roadmap's Changelog entries past its newest 25, newest first (the follow-ups brief, decision 9). A lead's
close moves each entry here as the roadmap's Changelog passes 25. Nothing reads this file but people and sessions
looking something up.

### 2026-12-15 — the batch of 2026-12-15 closed, without 7.2
- reshape: 7.2 fly-answer stays 🟡 (#189), dropped from the train: its answering hook's tests time out on Linux, where the hook gets no reply through OpenBSD's `nc`; it merges on its own once fixed, with its rows and follow-ups (maintainer)
- reshape: T7-16 🟢 with T7-15 and T7-17 folded in (#196): *N later* opens the inbox with *Later* open while nothing else waits; *Fly* reopens on the row it closed on; the rail's foot shows the plan's 5-hour and week bars
- fix: T4-39 🟢 with T5-111 folded in (#195): *Activity* lost a turn's calls when a read met the store mid-flush; a turn the user didn't start names who did
- fix: T5-94 🟢 (#192): in a repo listed through a link, *Start* on an existing worktree and *New session*'s existing-worktree choice join its row
- reshape: T5-109 🟢 (#191), the old lead told when *Make this the repo's lead* moves the lead; T5-112 🟢 (#193), *No lead* on a stopped lead's card
- reshape: T4-37 🟢 (#194), `vitest related` finds the tests that read a changed fixture; `docs/workflow.md`'s stop-gap for `tools/` dropped
- meta: T5-113 🟢 (#190), `/canopy:plan-batch`, a read-only skill that proposes the next batch on one page and ends with the `/canopy:batch` line to type
- reshape: T4-42's final text, each item's manual check; 7.2's part waits for its merge
- add: T4-43 ⚪ (`tools/transcript`'s fixtures and `related`), T4-44 ⚪ (a flaky *Restart* step in `canopy-session.spec.ts`), T5-114 ⚪ (`join` tells the old lead nothing), T5-115 ⚪ (a stopped card's name squeezed by its chip)

### 2026-12-15 — the batch of 2026-12-15
- reshape: the batch of 2026-12-15, sprint 7.2 fly-answer 🟡 and six tasks 🟡 (T4-37, T5-113, T4-39, T5-94, T5-109, T5-112, T7-16), a train of eight with the lead's plan branch last; T7-15 folded into T7-16, T5-111 into T4-39, T4-41's walk into T4-42 (maintainer)
- add: T4-42 ⚪, the batch's manual checks
- add: T7-17 🟡, the 5-hour and week bars at the foot of *Fly*'s rail, folded into T7-16 mid-batch (maintainer)

### 2026-12-15 — T5-113 planned
- add: T5-113 ⚪, a `plan-batch` skill that proposes the next batch on one page and waits for the go-ahead (maintainer), in the next batch

### 2026-12-15 — the fourth batch of 2026-12-14's retro, and the walk of T4-36 and T4-40
- add: `docs/batches/2026-12-14-4.md`, the fourth batch's retro: 6m56s from the last *ready* to the last merge, one gate
- decided: every start of a plan item from a session is a batch's start, and every boundary the lead sends names the lock (`plugin/skills/batch/SKILL.md`; the worktree skill's hand-off); a walk names sessions as Canopy numbers them, per repo (`CLAUDE.md`)
- reshape: T4-36 🟢 and T4-40 🟢, walked together: 23 of 27 steps passed
- add: T4-41 ⚪ (T7-13 rewalked), T5-112 ⚪ (*No lead* on a stopped lead's card), T7-16 ⚪ (*N later* with nothing else waiting)

### 2026-12-14 — sprint 7.7 close
- done: 7.7 fly-inbox 🟢. *Fly* is an inbox: rows grouped by repo with what blocks first; the selected item large, with *What started it* (the prompt, the sender, the user's answers) and Markdown as elements; a context rail (the plan item with a sprint's steps, the batch, the session); the overview when nothing waits or on `v`; Canopy's session as a drawer on `c`; a ticker by sender and kind; keys for every action; the sidebar a rail of lights while *Fly* shows. T7-11 done in it (🟢)
- add (new fields): `PlanProgress.steps` (`PlanStep {text, done}`), which the session API's `plan` tool leaves out; `FlyLine.from`, `to` and `action`; the Fly events `turn-start` and `answers`; `FlySnapshot.starts` (a session's last 3 turn starts, in memory)
- reshape: ADR 0003 amended (the adapter reads `AskUserQuestion`'s `tool_response.answers` only, and keeps the whole prompt in memory up to 64 KiB); `pnpm e1 checks` gets `fly-answers`; the fake `claude`'s `flyanswer`; the Fly brief's notes on its decision 3 and P1; `docs/guide.md`'s *Fly* section and the README's screenshots
- add: T7-14 ⚪ (the rail's *Session* part), T7-15 ⚪ (the selection across a reopen)

### 2026-12-14 — sprint 7.7 open
- reshape: 7.7 fly-inbox 🟡, in the lead's batch (semi-auto, one branch), with T7-11 🟡 → sprint 7.7; at its opening the rail lists a sprint's Plan steps (an optional field on the plan reader's progress) and the ticker picks its lines by sender and kind (maintainer)
- add: T4-40 ⚪, the batch's manual checks

### 2026-12-14 — 7.7 fly-inbox planned
- add: the [Fly inbox brief](research/briefs/fly-inbox-design-brief.md), from `/canopy:interview` and three spikes (the maintainer's): *Fly* becomes an inbox, a detail and a context rail, with the overview, a drawer for Canopy's session, a ticker for the feed and the sidebar folded to a rail of lights
- add: 7.7 fly-inbox ⚪, after 7.1 and before 7.2, with T7-11 folded in (⚪ → sprint 7.7)
- reshape: 7.2 fly-answer builds its answers into 7.7's detail pane

### 2026-12-14 — T7-13
- reshape: T7-13 🟢, a *Fly* *turn ended* card's *Open* and *Mark seen* drop it in main whatever the session does, and a message's, task's or subagent's turn that ends while the card waits puts its reply on it; T5-110 🟢, *Activity*'s turn rows carry `from` and `sender` (#182)
- add: T5-111 ⚪ (*Activity*'s view names who started a turn), T4-39 ⚪ (a likely flake in `activity.spec.ts`)

### 2026-12-14 — the third batch of 2026-12-14's retro
- add: `docs/batches/2026-12-14-3.md`, the third batch's retro: 11m11s from the last *ready* to the last merge, one gate, 2.6 messages an item
- decided: a worker's close on `tools/` names its test files (`docs/workflow.md` → *batch*, until T4-37); a mid-batch scope's code is read before it's sent (`plugin/skills/batch/SKILL.md`, step 3)
- reshape: T4-38, two more tests at the budget's edge in the train's gate

### 2026-12-14 — T7-13 planned
- add: T7-13 🟡, *Fly*'s *turn ended* card kept after *Open* on a working session and with a stale reply after a message's or task's turn (maintainer), with T5-110 🟡 (*Activity*'s rows lose `from`) folded in; their check in T4-36

### 2026-12-14 — the third batch of 2026-12-14
- reshape: the third batch of 2026-12-14, five tasks from the second batch's walk and retro (a train of five and the lead's plan branch), semi-auto; T7-8 and T7-10 (*Mark seen*, the maintainer's, added mid-batch) folded into T7-7, T7-4 into T7-9
- reshape: T5-108 🟢, a lead the user marks from its card's menu is told the user picked it, and *No lead* tells the old lead it leads nothing now, queued when it's closed (#175)
- reshape: T7-7 🟢, T7-8 🟢, T7-10 🟢, *Fly* names each card's and feed line's repo and worktree; a turn's sender as Canopy names it; the *Sessions* column's last reply as plain text in three whole lines; *Mark seen* on a *turn ended* card (#178)
- fix: T7-9 🟢, a spend figure edit typed during its save stays a draft, so Esc undoes it (#177)
- reshape: T7-4 🟢, a repo past its spend figure today shows an amber $ after its name in the sidebar and *Fly* (#177)
- reshape: T4-35 🟢, `soon` in `e2e/app.ts` sees a short wait within 100 ms; 10 e2e tests over budget down to 3, each named with why (#179)
- reshape: T7-6 🟢, `pnpm e1 checks` drives a plan approval (`fly-plan`), its plan file in the session's folder by `plansDirectory` in its `--settings` (#176)
- change: `docs/workflow.md`, the e1 harness's check lists get one owner or an order in a batch (the second batch's retro, decided)
- add: T4-36 ⚪, the batch's manual checks; T4-37 ⚪ (`vitest related` misses `tools/`), T4-38 ⚪ (short waits to `soon`), T5-109 ⚪ (a moved lead's old lead told nothing), T7-11 ⚪ (Markdown raw on *Fly*'s card and drawer), T7-12 ⚪ (a sender never logged); T5-107 a drafted report for the maintainer to file

### 2026-12-14 — the second batch of 2026-12-14's manual checks
- reshape: T4-34 🟢, the second batch of 2026-12-14's manual checks: all 22 steps passed on a walk page, step 3 once its Esc was retested
- add: T5-108 ⚪ (a lead mark's notices don't name the user), T7-7 ⚪ (*Fly* doesn't tell sessions apart), T7-8 ⚪ (*Fly*'s sender name and raw Markdown), T7-9 ⚪ (the spend figure drops an edit typed during a save), from T4-34's notes, transcripts and retest
- reshape: a walk page shared to another account gives it *Editor*, and a walk's steps name the full sidebar's buttons and select another session before a *turn ended* card (`CLAUDE.md`, maintainer)

### 2026-12-14 — the second batch of 2026-12-14
- reshape: the second batch of 2026-12-14, sprints 7.1 and 7.5 beside T5-104, T5-106, T4-33 and T5-96 (a train of six and the lead's plan branch), semi-auto; T5-103 and T5-105 folded into T5-104; T7-1 and [#153](https://github.com/eyalalon171/canopy/issues/153) (Canopy's own session's context %) folded into 7.5, Canopy's session's spend a line of its own in *Usage* (maintainer)
- done: sprint 7.1 fly-watch 🟢, *Fly*: one page for what waits on you across sessions, with every session's progress and a feed; it replaces the sidebar's waiting and done pointers; Claude's task tools on for Canopy's sessions, their tasks in the feed; four new `pnpm e1 checks` (#166)
- done: sprint 7.5 project-settings 🟢, each repo's permission mode (`--permission-mode`, ADR 0015 amended) and daily spend figure with its *Activity* row; Canopy's own line in *Usage* (T7-1, ADR 0017 amended); #153 found already fixed, kept by a test; `pnpm e1 checks` gains `permission-mode` (#171)
- reshape: T5-103 🟢, T5-104 🟢, T5-105 🟢, *Activity*'s window lines name *No lead*, a semi-auto lead's end and a lead made by its own start ask (#169)
- reshape: T5-106 🟢, a batch's last removed worktree leaves the batch at once, and the lead's `batch` read right after shows no stale branch (#168)
- reshape: T4-33 🟢, *Files*' open-file reread at the test-shortened interval, and the files e2e test waits for it within 2 s (#167)
- reshape: T5-96 🟢, a refusal names a tool's parameters now, for a session's old copy of its schema, and a call with an argument its tool doesn't take is refused; e1 `tools-changed` (#170)
- add: T4-34 ⚪, the batch's manual checks, its final text from each worker's
- add: T4-35 ⚪ (e2e tests over budget), T5-107 ⚪ (Claude Code keeps a tool's first schema), T7-4 ⚪ (the spend warning elsewhere), T7-5 ⚪ (typing to Canopy's session in *Fly*), T7-6 ⚪ (a plan approval in e1), and a Deferred item for the `plan` and `dontAsk` modes, the batch's follow-ups

### 2026-12-14 — the batch of 2026-12-14's manual checks
- reshape: T4-32 🟢, the batch of 2026-12-14's manual checks: all 21 steps passed on a walk page
- add: T5-103 ⚪ (*No lead* not in *Activity*), T5-104 ⚪ (a semi-auto ending logged as a confirmed ask), T5-105 ⚪ ("marked" for a lead made by its start ask), T5-106 ⚪ (a stale `batch` read after the batch ended), from T4-32's `activity/` and transcripts

### 2026-12-14 — the batch of 2026-12-14's retro
- add: the batch's [retro](batches/2026-12-14.md), with each session's time and heavy runs from its transcript: 8m17s from the last *ready* to the last merge, one gate; about 50 min waiting on two answers, about 46 min of heavy runs, 14 of them queued for the lock
- reshape: a worker's close in a batch runs the typecheck, lint, a format check and `vitest related` on its changed files, not the whole `pnpm check`, which the train's gate runs; a Markdown-only commit after its check runs only a format check; boundaries name an owner for the e2e fake `claude` (`docs/workflow.md`, `CLAUDE.md`, maintainer)

### 2026-12-14 — the batch of 2026-12-14
- reshape: the batch of 2026-12-14, sprint 5.19 beside T5-100, T7-2, T7-3, T4-31 and T5-99 (a train of six and the lead's plan branch), semi-auto (maintainer)
- done: sprint 5.19 activity 🟢, every turn (prompt, reply, tools, files, spend, ending, from the hooks alone), every session-API call (arguments and result) and the window's own actions (a lead marked, an ask confirmed or declined, a session started or ended) in one *Activity* view, a JSONL file a day kept 30 days, opened from the sidebar or a session's card; ADR 0025, accepted (maintainer); `pnpm e1 checks` gains `turn-fields` (#162)
- reshape: T5-100 🟢, Canopy's own session sees a repo's lead: `batch` names it and its mode with no branch, `sessions` marks it `lead`; a `/canopy:batch` start while the lead runs is refused, not warned (maintainer); Canopy's session's instructions and the `batch` skill check for a lead before starting one (#161)
- reshape: T7-2 🟢, Canopy's own session shows no *Changes* tab, and *Files* only once its folder holds something (#160)
- reshape: T7-3 🟢, a semi-auto done line out of view points from the sidebar's top, as an ask's (#159)
- reshape: T4-31 🟢, the window's changes read gets a test interval (`CANOPY_E2E_CHANGES_MS`, `SHORT_CHANGES` in `e2e/app.ts`), and `canopy.spec.ts`'s history test drops from 10.8 s to 3.5 s (#158)
- reshape: T5-99 🟢, a merged batch branch whose session ended stays in its batch while its worktree is there, so a semi-auto lead's removal of it needs no *Confirm*; a merged worktree never removed now keeps its batch's lead (#157)
- add: T4-32 ⚪, the batch's manual checks, its final text from each worker's
- add: T4-33 ⚪ (*Files*' open-file reread in e2e), T5-101 ⚪ (`turn-fields` on a live run), T5-102 ⚪ (a batch start while the lead is closed with branches), and two Deferred items for *Activity* (a call's result clipped; search and export), the batch's follow-ups

### 2026-12-14 — the batch of 2026-12-14 planned
- add: T5-100 ⚪, Canopy's own session couldn't see this repo's lead: `batch` names it with no branches, `sessions` carries it, a second lead is refused or warned, and Canopy's session and the `batch` skill check before starting one (maintainer, from Canopy's own session)
- reshape: 5.19 activity logs the window's own actions too (a lead marked, an ask's *Confirm* or refusal, a session started or ended), and runs in the batch of 2026-12-14 with T5-100, T7-2, T7-3, T4-31 and T5-99; 7.5 project-settings, with T7-1 folded in, and 7.1 fly-watch go in the batch after it (maintainer)

### 2026-12-14 — the fifth batch of 2026-12-13's manual checks
- reshape: T4-30 🟢, the fifth batch of 2026-12-13's manual checks: all 12 steps passed on a walk page; 4.4 (b) and (c) wait for the next Markdown-only gate and the next release

### 2026-12-13 — the fifth batch's retro
- add: the batch's [retro](batches/2026-12-13-5.md): 15m44s from the last *ready* to the last merge, 44 s over the measure, after the lead's own commit voided a running gate; 4.4's gate in 3m58s, from 11 min
- reshape: no commit on a train branch from its build until its merge, and a change to a worker's instruction files given by the user in its own session (the `batch` skill, maintainer)
- reshape: a boundary names the files found in the code, and a branch a later one needs messages it itself (`docs/workflow.md`, maintainer)

### 2026-12-13 — the fifth batch of 2026-12-13
- reshape: the fifth batch of 2026-12-13, sprint 4.4 beside T5-95, T5-87, T5-88, T5-66 and T5-90 (a train of six and the lead's plan branch), the train gated with 4.4's own `ci-report.ts` (maintainer); T5-86 closed with a finding and left the train
- done: sprint 4.4 ci-diet 🟢, each test once where it counts: a release is the tag's run (no dry run), no nightly or on-demand CI e2e, a push to `main` the gate checked runs nothing, `ci:report` native on Linux and quick on Markdown, the e2e suite 4 workers and 1.5 min, no retries (#146)
- fix: T5-95 🟢, a semi-auto lead's removal of an ended worker's worktree no longer asks for a *Confirm*: a batched branch stays in its batch while its worktree is there (#150)
- reshape: T5-87 🟢, a worktree's Python caches and virtualenv no longer refuse its removal: four folders join the rebuildable list, and an entry inside a rebuildable folder counts too (#147)
- reshape: T5-88 🟢, an `origin` copy its host had already deleted reads as gone, not kept: a second leased push (on no copy) after a stale-info rejection, for a removal and a start's tick; ADR 0005 noted (#148)
- reshape: T5-66 🟢, e1's `gh-telemetry-off` re-measures that `gh` with Canopy's environment sends no telemetry (#149)
- reshape: T5-90 🟢, a repo's settings page reads its setup script's trust again on window focus and when a trust answers a *Setup* tab, so a script edited on disk while it shows says so (#151)
- reshape: T5-86 🟢, finding only: the lead's tool list predated 5.24's `boundary`; the refusal already names it, no change (maintainer)
- fix: the 5.24 and 5.25 rows read again in *Plans*: each had an extra cell
- add: T4-30 ⚪, the batch's manual checks, its final text from each worker's
- add: T4-31 ⚪ (the window's *Changes* read in e2e), T5-96 ⚪ (a session's tool list after a Canopy upgrade), T5-97 ⚪ (`ghEnv` in e1), T5-98 ⚪ (more Python folders), T5-99 ⚪ (a merged worker's removal after its session ended), the batch's follow-ups (maintainer)

### 2026-12-13 — v0.5.0
- add: T4-16 🟢, v0.5.0 published

### 2026-12-13 — the CI interview
- add: sprint 4.4 ci-diet ⚪, planned from the maintainer's CI interview after v0.5.0's dry runs, next in the queue before Phase 7 goes on
- add: T5-95 ⚪, a semi-auto lead's removal of an ended worker's worktree may ask for a *Confirm* (v0.5.0's dry runs)

### 2026-12-13 — T4-29
- fix: T4-29 🟢, the plans race test keeps its PATH on CI's runners, which had turned v0.5.0's dry runs and the nightly macOS run red (#143)

### 2026-12-13 — v0.5.0 started
- reshape: T4-16 🟡, v0.5.0: the README's screenshots rerun, the version bumped

### 2026-12-13 — the fourth batch's retro, decided
- reshape: a walk's steps that change what later ones rely on come last in their part, and a step's result is read only after it ran (`CLAUDE.md`, maintainer)
- reshape: this repo's batches start with *Semi-auto* ticked (`docs/workflow.md`, maintainer; 7.6's open question)

### 2026-12-13 — the fourth batch's manual checks and retro
- reshape: T4-28 🟢, the fourth batch of 2026-12-13's manual checks: all 18 steps passed on a walk page
- add: the batch's [retro](batches/2026-12-13-4.md): the first batch inside 15 min from the last *ready* to the last merge

### 2026-12-13 — the batch of 2026-12-13 (fourth)
- reshape: the fourth batch of 2026-12-13, the T4-27 fixes before v0.5.0 (maintainer), a train of three: T5-92 with T5-89, T5-93 with T5-91 (widened), T5-28 🟢
- add: T4-28 ⚪, the batch's manual checks, walked before T4-16; its final text from each worker's manual check
- fix: T5-92 🟢, T5-89 🟢: in a repo listed through a link, an asked worktree shows once with its sessions, and a removed one goes with its ended cards (maintainer's choice) (#139)
- reshape: T5-93 🟢, a batch's lead ends with its batch, and the window knows a lead with no batch (widened by the maintainer); T5-91 🟢 with it (#140)
- fix: T5-28 🟢, a card's lead menu in every repo with an `origin`, batch or not, and a lead taken before the first batch (#138)
- add: T5-94 ⚪, T5-92's other ways in (Plans' *Start* and *New session* on an existing worktree)

### 2026-12-13 — the third batch's manual checks
- reshape: T4-27 🟢, the third batch of 2026-12-13's manual checks: 25 of 32 steps passed; T5-28 rewritten with its cause and the maintainer's fix (the card menu in any repo with an `origin`), T5-89 seen again
- add: T5-92 ⚪ (a lead's `start_sessions` worktrees shown twice in a repo listed through a link), T5-93 ⚪ (the lead ends with its batch, maintainer's choice); all four fixed before v0.5.0 (maintainer)
- reshape: a manual check's steps go on a private walk page, which Claude reads the results from (`CLAUDE.md`, maintainer)

### 2026-12-13 — the third batch's retro
- add: T5-91 ⚪, a stale *lead is gone* notice when a new lead takes over ([retro](batches/2026-12-13-3.md)); the `batch` skill: a trial at each *ready*, and a worker's notes for a later branch sent to it
- reshape: the batch of 2026-12-13 called the third, not the fourth, in its rows and sprint files

### 2026-12-13 — the batch of 2026-12-13 (third)
- reshape: the third batch of 2026-12-13, before v0.5.0 (maintainer: the next two batches as one), run as a train of six workers: T5-85, T5-82, 5.26, 1.7, 7.3 and 7.6 🟢; T5-85 and T5-82 widened mid-batch to the bugs each found (maintainer)
- add: T4-27 ⚪, the batch's manual checks, walked before T4-16
- add: T5-86, T5-87 and T5-88 ⚪, Canopy findings from a lead in another repo: `adopt`'s `boundary` missing from a session's tool list, Python's rebuildable folders refused at a cleanup, and an already-deleted branch's remote delete worded as a failure
- fix: T5-85 🟢, worktrees matched by real path, so a repo listed through a linked folder (macOS's `/var`) starts a session in a worktree it made instead of refusing it and leaving it behind, and `remove_worktree` ends the sessions running there and forgets its mark; widened mid-batch to `index.ts` (maintainer) (#133)
- fix: T5-82 🟢, *Start* from *Plans* checks `origin` as a session's start does: a clash opens the menu with 5.24's line, a merged copy's tick and the next free name; the check moved to `src/main/origin-branch.ts`, where the next free name now gives up when the worktree's folder is taken, which looped forever; widened mid-batch (maintainer) (#134)
- reshape: [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) 🟢, one *Trust this version*, in a *Setup* tab or on the repo's settings page, runs every other *Setup* tab of that repo waiting on the same text; the repo's page shows the script as *Trusted*, *Changed since you trusted it* or *Not yet trusted*, and trusts it without running it; T5-84 and T5-79 🟢; ADR 0015 amended (#131)
- reshape: [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) 🟢, the sidebar dragged from 150 to 360 px and kept, a double-click back to 240; below 180 px the spike's F (two lines per card: light, name and dot marks, then the context % and the merge label; no worktree headings, their actions in the card's right-click menu); the *asks you* pill a red dot at every width; T1-19 and T5-83 🟢; ADR 0008 noted (#132)
- reshape: [7.3 leads](sprints/phase-7/sprint-7.3-leads.md) 🟢, Canopy has a Claude Code session of its own, pinned above every repo and resumed at launch, that belongs to no repo: it reads every repo, starts a repo's lead with `/canopy:batch` after the user's *Confirm*, and is never a lead; only a repo's own sessions join its batch or lead it; a loop guard holds the next message between two sessions that woke each other 3 times without the user; the app's notices signed *the Canopy app*; ADRs 0008, 0010, 0021, 0022 and 0024 amended (#130)
- reshape: [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) 🟢, a batch's mode, manual or semi-auto, ticked on its confirmed start (pre-set from the repo's mode, else Settings' default, *Manual*); in a semi-auto batch its lead's asks about its own batch (cleanup in ADR 0005's safe case, ending its sessions, restarting a worker, `adopt`) run with no *Confirm*, logged and shown done; a new item's start, the merge and others' asks still wait; the semi-auto chip and *All to manual* in both of 1.7's looks; ADRs 0005, 0015, 0021 and 0024 amended (#135)
- add: T5-89, T5-90, T7-1, T7-2 and T7-3 ⚪, the batch's follow-ups

### 2026-12-13 — planning: 5.26 and 1.7 for the next batch; T2-35
- add: [5.26 setup-trust](sprints/phase-5/sprint-5.26-setup-trust.md) ⚪, from T5-84 and T5-79 (T5-84, T5-79 → sprint 5.26); T5-78 stays open (maintainer)
- add: [1.7 sidebar-width](sprints/phase-1/sprint-1.7-sidebar-width.md) ⚪, from T1-19 with T5-83 folded in (T1-19, T5-83 → sprint 1.7), its compact look picked from a spike of eight looks in two rounds (maintainer)
- reshape: T2-35 🟢, plans ask for dark screenshots only; a light theme that follows the system goes to Deferred (maintainer)

### 2026-12-13 — the second batch's manual checks
- reshape: T4-26 🟢, the second batch of 2026-12-13's manual checks, every one passing; follow-up T5-85 ⚪ (a repo listed through a linked path can't start a worktree session)

### 2026-12-13 — the second batch's retro
- add: T5-84 ⚪, *Trust this version* in one worktree leaves the others' setup asks for the same text waiting ([retro](batches/2026-12-13-2.md)); T1-19 ⚪, a narrower sidebar by dragging its border, with a compact look (maintainer)

### 2026-12-13 — the second batch of 2026-12-13
- reshape: the second batch of 2026-12-13, before v0.5.0 (maintainer), run as a train of three workers; 5.25 merged 5.24 in before its ready
- reshape: [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) 🟢, `adopt` an ask with the lead's boundary and place; `batch` names the lead, and a new lead is told; quieter notices around the lead's own steps; a deleted branch leaves the train; a start checks `origin`; the `batch` skill's lessons; T5-80 folded in; T5-69 to T5-73, T5-76 and T5-80 🟢; ADRs 0005, 0021, 0024 and CLAUDE.md amended (#126)
- fix: T5-77 🟢, Files says `.git` in any case, and a link into `.git` shows its own tooltip (#127)
- reshape: [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) 🟢, asks, held messages and queued messages dock under the Claude tab of the session they're for, in a *CANOPY* frame, with an *asks you* pill, a tab dot and one pointer line; no absolute path in an ask, and every first command whole; T5-81 folded in; T5-64, T5-75 and T5-81 🟢 (#125)
- reshape: 7.3's and 7.6's `touches` name 5.25's `WaitingPanel.tsx` and `AskPanel.tsx` in place of the removed `HeldMessageBar.tsx` and `AskBar.tsx`
- add: T4-26 ⚪, the batch's manual checks; T5-82, T5-83 and T2-35 ⚪, follow-ups of 5.24 and 5.25

### 2026-12-13 — the hardening batch's manual checks
- reshape: T4-25 🟢, the hardening batch's manual checks, every one passing; follow-up T5-81 ⚪ (the setup diff stays in another session's view)

### 2026-12-13 — the hardening batch's retro
- add: T5-80 ⚪, false *`main` moved* notices after a car's head moved with its tree unchanged ([retro](batches/2026-12-13.md))

### 2026-12-13 — the hardening batch
- reshape: the hardening batch of 2026-12-13, before 5.24, 5.25 and v0.5.0 (maintainer), run as a train of six workers; T5-63 decided with the maintainer: ask again when the setup script changes
- reshape: T4-22, T4-23, T4-24, T5-68 🟢, shells drop an enclosing Canopy session's API and status line; *Start*'s not-found message without backticks; worktree-local-files' own git timeout and first-command's always-false send dropped (#118)
- reshape: T5-74 🟢, `pnpm transcript` shows each session of a data folder with its prompts, answers, tool calls and any question still waiting, from Claude Code's transcripts (#119)
- fix: T5-62 🟢, `.git` refused in any case and by what a path resolves to, in Files, `show`, plan reads and the plan and setup-script paths; ADR 0014 amended (#120)
- reshape: T5-60, T5-61 🟢, `remove_worktree` refuses a skip-worktree or assume-unchanged edit, and ends its sessions before checking again (#121)
- reshape: T5-63 🟢, a changed setup script asks, showing the change, before it runs; a script resolving into `.git` refused (#122)
- reshape: T1-18 🟢, Claude Code's folder-trust prompt lights *needs you*, from its words in the session's output while no hook or registry entry has come (ADR 0003 amended); `pnpm e1 checks` gains `trust-needs-you` (#123)
- add: T4-25 ⚪, the batch's manual checks; T5-77, T5-78, T5-79 ⚪, follow-ups of T5-62 and T5-63

### 2026-12-13 — planning: 5.24, 5.25, 7.3 and 7.6, 7.1 and 7.2, 8.1 and 8.2
- add: [5.24 batch-hygiene](sprints/phase-5/sprint-5.24-batch-hygiene.md) ⚪, planned from T5-69 to T5-73 and T5-76 (T5-74 and T5-75 stay out): adopt as an ask with a boundary, who leads, quieter notices, a deleted branch leaves the train, a start checks origin; before v0.5.0
- add: [5.25 docked-asks](sprints/phase-5/sprint-5.25-docked-asks.md) ⚪, planned from T5-75 with T5-64 folded in (T5-64, T5-75 → sprint 5.25); the plans brief's decision 12 noted
- reshape: 7.3 replanned on the lead that 5.18 and T5-59 shipped, which stays per batch and implicit (maintainer): Canopy's own session, which starts a repo's lead and never is one; no other repo's session becomes a repo's lead; the app's notices re-signed; the loop guard. `push_plan`, the lead started on demand and the lead's push deny dropped; messages between leads deferred. T5-28 no longer 7.3's
- add: [7.6 modes](sprints/phase-7/sprint-7.6-modes.md) ⚪, split from 7.3: semi-auto chosen by a tick on a batch's start ask, then its lead's later asks about its own batch run with no *Confirm*; one click to manual. 7.4 and 7.5 reworded after it; the leads brief (decisions 1, 4, 5, 6, 10) and the batch-flow brief (decisions 5, 7) amended
- reshape: 7.1 fly-watch and 7.2 fly-answer amended to what shipped and was decided: Canopy's items drawn by 5.25's component, Fly's count in place of its pointer, no *clear* card (5.18's train) and none for a turn a message started, *setup failed* cards, Claude's task tools on by default; 7.2 answers every kind by a hook's reply, offers a permission prompt's session rules, and opens with trials of a card's prompt and the answer's transport; 7.1 depends on 5.25 and 5.19, whose per-turn records its feed reads (maintainer); the Fly brief and the phone brief noted
- reshape: 8.1 and 8.2 amended to build on 4.3 first-run. 8.2 extends `first-run.ts` and 4.3's pane (a git name and email check, `glab`), keeps git's fix copy-only, offers the online copy when its CLI is found, and waits for T1-18. 8.1 runs after 7.4 and 5.25, and its sweep and mockup gain 4.3's pane, the asks, a batch's states and Canopy's own words. The projects brief's decisions 2, 4 and 6 amended
- reshape: before v0.5.0 (T4-16, maintainer): a hardening batch of open tasks, then 5.24 and 5.25

### 2026-12-13 — the fourth batch's manual checks
- reshape: T4-21 🟢, the fourth batch's manual checks all pass on a build of `main`
- add: T5-71 a start doesn't check `origin` for its branch name; T5-72 `adopt` as an ask with a boundary and the batch's rules; T5-73 who leads; T5-74 `pnpm transcript`; T5-75 plan the docked asks; T5-76 a deleted branch stays in the train; T5-70 gains the lead's step before `adopt`
- reshape: `CLAUDE.md` and `docs/workflow.md` → *batch*: Claude reads the sessions' transcripts when it checks or debugs Canopy

### 2026-12-13 — the fourth batch's retro
- add: [the retro](batches/2026-12-12-4.md): 56 min from the start ask to the last merge, one gate (8m48s, passed), merged as tested; a stale lead's restart and a laptop logout under load cost about 20 min. T4-24 the last real-git timeout; T5-69 noisy notices; T5-70 the `batch` skill's lessons
- reshape: `docs/workflow.md` → *batch*: the lead's own runs go through the lock too; a sprint's `touches` in a batch names files; a check and what follows are chained with `&&`

### 2026-12-12 — the fourth batch
- reshape: T4-20 🟢, the dependencies updated before v0.5.0, with no major versions (#114)
- reshape: T5-56 🟢, the cleanup ask deletes a merged branch's copy on origin on its own tick, with the user's own `git push --delete` leased on the merged commit; `GH_TELEMETRY=false` in the environment Canopy runs `gh` with (found by 4.3) (#110)
- reshape: T5-55, T5-57, T5-59 🟢, one merge notice per train with the tree check; a closed lead with nothing left to merge gives way, a start that joins no batch says why, and `train` `adopt`; the unused typed-prompt send path and e1's `prompt-sent` removed (#115)
- reshape: T4-17 🟢, the finished-turn registry test waits for its reads, not fixed sleeps; T4-18 🟢, the real-git files' own timeouts dropped, a train's Linux rerun runs once (#112)
- reshape: T4-13 🟢, `pnpm ci:report` overlaps the Linux container's `pnpm check` with macOS's install and check, and runs macOS's e2e alone after (#111); the Deferred *A faster `pnpm ci:report`* dropped
- reshape: 4.3 first-run 🟢, with no repo listed the empty pane checks that `claude` is installed and signed in, that git is there and, optionally, `gh`, each failed one with a command to copy and *Check again*, never installing anything; the walk's small fixes (the empty pane centred, *Click +* once a repo is listed, a link to the guide); ADR 0015 amended (#109)
- reshape: T4-19 🟢, a security pass before v0.5.0, no code changed: nothing serious, six follow-ups
- add: T5-59 the stale lead (done in the batch); T4-21 the batch's manual checks; T4-22, T5-60 to T5-64 from T4-19; T5-65, T5-66 from T5-56; T5-67, T5-68 from T5-55; T1-18 and T4-23 from 4.3
- reshape: `docs/workflow.md` → *batch*: one heavy run at a time on the machine through a shared lock, and no CPU burners (maintainer, #113)

### 2026-12-12 — T5-58
- reshape: T5-58 🟢, a worktree Canopy made is removed with its local-settings link (#106)

### 2026-12-12 — the third batch's manual checks
- reshape: T5-53 🟢, the third batch of 2026-12-12's manual checks: 5.21, 5.22, 5.23, T5-45, T5-46 and T4-15 passed; T5-45 with T5-46 failed
- add: T5-58 a Canopy-made worktree refused at cleanup over its own `.claude/settings.local.json` link; T4-16 waits on it

### 2026-12-12 — the third batch's retro
- add: `docs/batches/2026-12-12-3.md`, the third batch of 2026-12-12's retro (one gate, merged as tested, 47 min from the start ask to the last merge); T5-56 remote branches outlive the cleanup; T5-57 one merge notice for a train

### 2026-12-12 — the third batch
- reshape: 5.21 prompt-argument 🟢, an ask's first command reaches Claude as its own prompt argument once any setup script passed, never typed (T5-50 🟢, #105)
- reshape: 5.22 lead-branch 🟢, a lead on `main` names its `plan-<date>` branch in a worktree of its own with `train` `own` and it rides last in its train; a found worktree gets a row and no session, and *Start a session in a new worktree* is removed; `gate` `withdrawn`; ADR 0024 amended, ADR 0015's 5.14 amendment superseded (T5-51, T5-52, T5-48 🟢, #104)
- reshape: 5.23 skills-restore 🟢, the skills carry what 5.16 weakened, a batch's workers commit and push on the start's *Confirm*, a skills sprint's checks placed in a batch (T5-44, T5-47, T5-49 🟢, #102)
- reshape: T5-45 🟢, a new worktree gets links to the repo folder's local settings and `.env*`, and is checked clean and on its branch; ADR 0009 amended (#100)
- reshape: T5-46 🟢, `remove_worktree` takes ignored files the main folder holds identically, and names them in the ask (#99)
- reshape: T4-14 🟢, every real-git test file gets 30 s from `useTempRepo`; T5-4 🟢, *Plans*' first-open flake traced to an answer before the repos loaded, fixed by 5.12, and an e2e test that forces it (#101)
- reshape: T4-15 🟢, the README's quick start to a first batch, the guide read as a newcomer, every screenshot retaken with `plans.png` (#103); T4-16 runs `pnpm screenshots`
- add: T5-54 copy a new worktree's local files instead of linking; T5-55 the unused typed-send path; T4-17 a timing flake in the Claude adapter's tests; T4-18 the redundant real-git timeouts
- reshape: `docs/workflow.md` → *batch* and the `batch` skill: the lead decides in each boundary whether a worker runs the full e2e suite, one at a time (maintainer)

### 2026-12-12 — the batch's manual checks
- reshape: T5-43 🟢, the second batch of 2026-12-12's manual checks: 5.18, T5-34 and T2-34 passed, T5-41 failed
- add: T5-50 a first command as `claude`'s own prompt argument, not typed (trialled); T5-51 a lead's plan branch in a worktree rides outside its train; T5-52 no session in a lead's own plan worktree

### 2026-12-12 — the batch's retro
- add: `docs/batches/2026-12-12.md`, the second batch of 2026-12-12's retro; T5-47 a batch's start covers its workers' commits and pushes; T5-48 withdraw a *running* gate; T5-49 a skills sprint's check before its merge, in a batch (maintainer)

### 2026-12-12 — the batch's follow-ups
- add: T4-14 real-git tests at vitest's 5 s default under `ci:report`'s emulated Linux (from T5-34's gate)
- reshape: T5-31 🟢, `sprint-resume` read `docs/workflow.md` on 5.18 while it was open (lead)
- add: T5-43 the second batch of 2026-12-12's manual checks; T5-44 restore what 5.16 weakened in the skills (an audit of the old commands); T5-45 Canopy-made worktrees get no links to the main folder's local files; T5-46 `remove_worktree` refuses an ignored file the main folder holds identically (maintainer)

### 2026-12-12 — sprint 5.18 close
- reshape: 5.18 batch-flow 🟢 (#96): a lead's batch merges as a train (ADR 0024); notices go to the session that acts on them; the `batch` skill and a worker's steps in a batch; `pnpm ci:report --train`
- reshape: T5-33, T5-36 and T5-42 🟢 in 5.18
- reshape: the app-level manual checks (the train, its chips, its notices, a batch by hand) go into the batch of 2026-12-12's manual-check row, which the lead writes after the merge

### 2026-12-12 — T5-41
- reshape: T5-41 🟢, a sent first command whose Enter the session doesn't report as submitted within 2 s, while it still waits at its input, gets Enter once more; `prompt-sent` checks three sessions sent together and a held Enter (#95)

### 2026-12-12 — T2-34
- reshape: T2-34 🟢, *Usage*'s active and working time per session and per repo, and a card of each light's time on hovering a day's bar or a split (#94)

### 2026-12-12 — T5-34
- reshape: T5-34 🟢, a session's *another session in this folder* note worked out from the sessions running now, not stored at its start; the plans service's and `remove_worktrees`' git tests allowed 30 s (#93)

### 2026-12-12 — sprint 5.18 open
- open: 5.18 batch-flow 🟡, phase 5 🟡 again; T5-33, T5-36 and T5-42 → sprint 5.18. At the opening (maintainer): a failed train is bisected by halves unless the failure plainly belongs to one branch; no plan PR when every row of a batch exists

### 2026-12-12 — T5-40
- reshape: T5-40 🟢, the batch of 2026-12-12's manual checks all pass (T5-30, T5-29, T5-27, T5-32), in a private throwaway GitHub repo kept for manual checks (maintainer)
- add: T5-41 a `start_sessions` entry's first command typed and never sent; T5-42 `task start` lists sessions with `ListAgents`, which Canopy denies (maintainer, from T5-40)
- reshape: T5-42 → sprint 5.18, P9: the `task` skill is rewritten there (maintainer)

### 2026-12-12 — batch-flow brief; sprint 5.18 plan
- add: the [batch-flow brief](research/briefs/batch-flow-design-brief.md), from the review of the batch of 2026-12-12 (maintainer)
- plan: 5.18 batch-flow ⚪, queued at #41 before 7.3, which now depends on it; T5-33 and T5-36 → sprint 5.18. At planning (maintainer): in a batch only the lead edits the roadmap
- add: 5.19 activity and 5.20 canopy-issues ⚪, not yet planned, queued at #50 and #51; T2-34 *Usage*'s active time and hover breakdowns
- reshape: T5-35, T5-37, T5-38 and T5-39 ✖ folded into T5-40, the batch's one manual-check row (brief, decision 12)
- add: seven deferred items from the brief, each with its trigger

### 2026-12-12 — T5-32
- reshape: T5-32 🟢, a `where: worktree` confirm names a session already running there and a batch can't start two in one worktree; the `worktree` skill starts a batch in Canopy through `start_sessions` (#91)
- add: T5-39 run T5-32's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T5-29
- reshape: T5-29 🟢, a removed worktree's branch is deleted once its head is in `origin/<default>`, by `git update-ref -d` on the checked head, not `git branch -d` against the main folder's checkout (#90)
- add: T5-38 run T5-29's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T5-30
- reshape: T5-30 🟢, the `task`, `sprint-start` and `sprint-resume` skills compare with `origin/<default>` after a fetch, not a local default branch that may lag (#89)

### 2026-12-12 — T5-27
- reshape: T5-27 🟢, `start_session` and `start_sessions` take a plan item's `item`, its branch and folder named as *Start* names them (#87)
- meta: a close runs `pnpm ci:report` once, on the work, before its done row; `pnpm check`, not `pnpm ci:local`, before the PR (maintainer)
- add: T5-37 run T5-27's manual check once the batch is on `main` (deferred)

### 2026-12-12 — T1-17
- reshape: T1-17 🟢, T1-16's race test tries a new child when the exit wins the race, instead of failing the run (#88)

### 2026-12-12 — sprint 7.3 plan; T5-26
- plan: 7.3 leads ⚪, queued at #41, from the leads brief; T5-28 → sprint 7.3. Split at planning (maintainer): the permission mode per project and the spend warning → 7.5 project-settings ⚪, queued at #48, not yet planned
- reshape: T5-26 🟢, `CLAUDE.md`'s rule on which `plugin/` a session runs reworded

### 2026-12-12 — next batch
- reshape: T4-12 🟢, CI's nightly macOS schedule kept: 2026-12-11's night ran `e2e` and passed, late (maintainer)
- add: T5-32 `start_sessions` starts a second session in a worktree that has one (maintainer)
- add: T5-33 a branch cut from an unpushed `main` reads as merged once a PR carries that commit, T5-34 the *another session in this folder* note set once and never updated (maintainer)
- add: T5-35 T5-30's manual check, deferred to the batch on main; T5-36 the worktree skill compares with origin's default (maintainer, from T5-30)

### 2026-12-11 — after the batch
- reshape: T5-24 🟢 and T5-25 🟢, the batch's manual checks run together in one build of `main` (maintainer)
- add: T5-27 `start_sessions` takes no plan item, T5-28 the card menu only in a batch, T5-29 a merged branch kept when the main folder lags, T5-30 `/canopy:task start` reads the local `main`, T5-31 recheck `/canopy:sprint-resume` on an open sprint (maintainer)
- add: T5-26 `CLAUDE.md` says the maintainer's Canopy passes the main checkout's `plugin/`, true only of `pnpm dev` (maintainer, from 5.16)

### 2026-12-11 — sprint 5.16 close
- reshape: 5.16 one-workflow 🟢, this repo runs the `canopy` plugin's skills (`/canopy:<name>`), `.claude/commands/` gone, its own rules in `docs/workflow.md`; `CLAUDE.md` → *Toolchain* says one e2e spec is `pnpm e2e e2e/<name>.spec.ts`, with no `--` (maintainer, from T5-23); Phase 5 🟢, all its sprints done
- drop: Deferred, moving this repo's own `.claude/commands/` onto the `canopy` plugin, taken up by the maintainer ahead of its trigger and done by 5.16
- add: T5-25 run 5.16's manual checks with T5-24, once the batch (5.17, T5-20, T5-23, 5.16) is on `main` (maintainer: deferred)

### 2026-12-11 — T5-23
- reshape: T5-23 🟢, a session with no Canopy name is *Session N* for good, kept across restarts, its label on the card's tooltip; a notice names its session in one parenthesis; ADR 0022 amended (#84)

### 2026-12-11 — sprint 5.17 close
- reshape: 5.17 coordinated-start 🟢, one ask per batch to start, remove or end (up to 12), an ask's first command sent once Claude is ready and setup passed, the *Setup* tab out of the way with a mark on the card
- add: T5-24 run 5.17's manual checks once the batch (5.17, T5-23, 5.16) is on `main` (maintainer: deferred)
- add: T1-17 T1-16's race test fails when the child's exit wins the race (maintainer)

### 2026-12-11 — sprint 5.16 open
- reshape: 5.16 one-workflow 🟡 (planned 2026-12-11), in its own worktree, with 5.12 and 5.15 merged; it merges after 5.17, T5-20 and T5-23, so no open branch loses `.claude/commands/` mid-flight; the skills keep their own descriptions (maintainer)

### 2026-12-11 — sprint 5.17 open
- reshape: 5.17 coordinated-start 🟡, in its own worktree beside 5.16, T5-20 and T5-23: a batch holds up to 12, and a first command that isn't sent is told to the repo's lead when one is set (maintainer)

### 2026-12-11 — manual checks (5.15, 5.12)
- reshape: T5-21 🟢 and T5-22 🟢, 5.15's and 5.12's manual checks passed in a build from `main`, prepared, walked and then verified from the repos and Canopy's log (maintainer)
- add: T5-23 an unnamed lead goes by two names in the log and its notices (maintainer)

### 2026-12-11 — the batch checked against the leads brief
- reshape: 7.1's queue row keeps the leads brief's text (restarts after 7.3), which PR #79's merge had dropped; its sprint file depends on 7.3 and notes what the restart keeps and adds
- reshape: 8.1 depends on 7.4, as 7.3 and 7.4 add strings too; its mockup offers *Fly*'s name among its choices, as the leads brief's decision 13 leaves it (maintainer)

### 2026-12-11 — sprint 5.12 close
- reshape: 5.12 batch-coordination 🟢: ownership warnings from each sprint's `touches`, a repo's lead picked from its card for Canopy's notices, and a *`main` moved* notice; ADRs 0004, 0018, 0022 and 0023 amended
- add: T5-22 run 5.12's manual checks once it's on `main` (maintainer: deferred until the merge)

### 2026-12-11 — sprint 5.15 close
- add: T5-21 run 5.15's manual check on `main` (deferred by the maintainer); 5.15 deep-ids 🟢, sprint ids with further levels read, nested in *Plans*, started and taken by the plugin's skills (#65)

### 2026-12-11 — sprint 5.15 open
- add: 5.15 deep-ids 🟡, from #65: sprint ids with further levels, nested in *Plans* after a spike, and taken by the workflow plugin's skills

### 2026-12-11 — sprints 8.1, 8.2, 5.16 and 5.17 plan
- add: 8.1 words planned, after 7.2: the mockup and the `--append-system-prompt` trial at the opening; one table of the words, *Fly* and *Lead* among them, kept by an e2e test; *Claude's words* per project with an e1 check (maintainer)
- add: 8.2 create planned, after 8.1: a welcome with first-run checks; *Create a project* under the projects folder, the layout stored or found there; a private online copy only when ticked (maintainer)
- add: 5.16 one-workflow planned, after 5.12 and 5.15: `.claude/commands/` replaced by the plugin's skills through *Workflow plugin*, this repo's own rules in `docs/workflow.md`; the Deferred row leaves at its close (maintainer)
- add: 5.17 coordinated-start planned, after 5.12 and before 7.3: one ask per batch to start, remove or end; an ask's first command sent after setup passes; the *Setup* tab out of the way (maintainer; reviewed by the repo's lead against the leads brief)

### 2026-12-11 — T5-20
- add: T5-20 a *merges after* on a task's id never clears once that task's session ends (T2-21 waited on a merged T2-33)
- reshape: T5-20 covers a sprint's id too, read from the main folder's plan while it lags `origin` (5.12 waited on a merged 5.15)
- reshape: T5-20 reads the plan as `origin/<default>` has it, for an item whose branch was deleted after its merge (maintainer)
- reshape: T5-20 🟢, a *merges after* on an item clears once it merged, with its session or branch gone (#82)

### 2026-12-11 — T2-21
- reshape: T2-21 🟢, file and shell tabs reorder by dragging, as VS Code's; a dragged tab carries no path, so a terminal ignores it (#78)

### 2026-12-11 — T1-16
- reshape: T1-16 🟢, a resize on an ending terminal no longer throws in main: `PtySession` stops at node-pty's `close`, and a hidden run's uncaught errors go to stderr (#76)

### 2026-12-11 — T4-12
- add: T4-12 CI's nightly macOS run hasn't tested a night: one started 15 h late and found no runner, the next hadn't started (maintainer)

### 2026-12-11 — T2-33
- reshape: T2-33 🟢, a new untitled file from a double-click on *Files*' tab strip, kept across a restart; ADR 0008 amended for `untitled.json` (#75)

### 2026-12-11 — leads and modes brief
- add: the [leads brief](research/briefs/leads-design-brief.md) (`/interview`): *Canopy*, a session of Canopy's own, always on, and a *lead* per project; three modes (manual, semi-auto, full-auto) per project; a lead's Markdown plan pushes; a spend warning; 7.3 leads and 7.4 full-auto in Phase 7 (maintainer)
- reshape: Phase 7's order is 7.3, 7.1, 7.2, 7.4, after 5.17; 7.1, opened and paused for the interview, restarts after 7.3, its layout pick and hook trial kept in the Fly brief; the page keeps the name *Fly* for now (maintainer)
- reshape: the Fly brief's decision 1 (no master session) and the sessions brief's decision 2 (a coordinator is an option) amended by the leads brief (maintainer)

### 2026-12-11 — T5-19
- reshape: T5-19 🟢, a free name for each running session of a repo, and `message`'s refusal for a shared name lists the ids (#74)

### 2026-12-11 — sprint 5.12 open
- reshape: 5.12 batch-coordination 🟡, in its own worktree in the batch of 2026-12-11: a planned overlap (the editor's own `touches` covers the file too) isn't warned; `touches` read as *Plans* reads the file, live in a worktree; merges after T5-19 and 5.15 and before 7.1 (maintainer)

### 2026-12-11 — manual checks (5.11, 5.14, 5.13)
- reshape: 5.11's, 5.14's and 5.13's deferred manual checks passed on `main`, in a dev Canopy beside the packaged one; T5-17's code spans seen in the *Messages* tab (maintainer)
- add: T5-19 two running sessions can share a name (maintainer, 5.14's manual check)
- add: T2-33 a new untitled file from a double-click on *Files*' tab strip (maintainer)
- add: T1-16 a resize on an ending terminal throws in main (maintainer)

### 2026-12-11 — sprint 5.13 close
- no downstream changes: 5.13 plans-several 🟢, a repo's several roadmaps, a key per extra plan, a tab each in *Plans*, keyed *Start*, the session API and the plugin's skills (#53); its manual check runs in the maintainer's Canopy after the merge (maintainer)

### 2026-12-10 — sprint 5.14 close
- no downstream changes (the manual check runs after the merge, maintainer)

### 2026-12-10 — sprint 5.11 close
- no downstream changes (the live `glab` check of `remove_worktree`'s merged-MR check is #70; the manual checks run after the merge, maintainer)

### 2026-12-10 — sprints 7.1 and 7.2 plan
- add: 7.1 fly-watch planned, from the Fly brief: depends on 5.11 only; Canopy's own asks get their buttons in Fly in 7.1, Claude's dialogs *Open* only until 7.2; a *turn ended* card leaves once looked at, in the session or in Fly (maintainer)
- add: 7.2 fly-answer planned, after 7.1: each kind's answer path filled in at its start from 7.1's trial; a question card offers a typed answer if the trial shows it can be sent; a prompt from a card is multi-line, at most 8 KiB (maintainer)

### 2026-12-10 — sprint 5.11 open
- reshape: 5.11 session-actions 🟡: `show`'s link in the caller's *Messages* tab, ADR 0021 amended, and `remove_worktree`'s merged check squash-aware through `gh` or `glab` in repos with *Issues* on (ADR 0020 amended; maintainer)

### 2026-12-10 — T5-17
- reshape: T5-17 🟢, a waiting session's mark on a third line of its card, so the context bar keeps its % and age (maintainer, variant A of four); code spans as code in the message logs (#68)

### 2026-12-10 — T5-18
- reshape: T5-18 🟢, *clear* is told once per head; a hold and its release, or another branch's put-ahead, send nothing again (maintainer); ADR 0023 amended (#67)

### 2026-12-10 — T5-16
- reshape: T5-16 🟢, `/worktree` and the plugin's worktree skill run no check in each new worktree, only the clean-tree and branch checks (#66)

### 2026-12-10 — sprint 5.14 open
- reshape: 5.14 session-names opened in its own worktree, beside 5.11 and merged after it; main finds an added worktree every 10 s itself, focused or not, and types an item's command only with the repo's *Plans* on (maintainer)

### 2026-12-10 — sprint 5.13 open
- open: 5.13 plans-several 🟡, from #53, in a worktree beside 5.11 and 5.14 and merged after both; keyed ids as `ops-1.2`; where detection looks is the repo's choice; `depends_on` within its own plan; P3's layout from a spike (maintainer)

### 2026-12-10 — 5.11 split; 5.13 before 5.12
- add: 5.14 session-names, split from 5.11: names in worktrees, labels from the user's own prompt, a session in each added worktree (maintainer)
- reshape: 5.11 session-actions keeps the asks and the tools that act; 5.13 plans-several moves ahead of 5.12, run beside 5.11 and 5.14 and merged after them; 5.12 after all three (maintainer)

### 2026-12-10 — manual checks (5.7, T5-15, T1-15, T2-29, T2-30)
- reshape: 5.7's deferred manual check and T5-15's passed on `main`; T1-15, T2-29 and T2-30 checked on `main` too, and T2-32's e1 watch passed live (maintainer); T5-17 also renders code spans in the *Messages* tab

### 2026-12-10 — T5-17
- add: T5-17 a waiting session's card squeezes its context bar (maintainer, 5.7's manual check)
- add: T5-18 a *clear* notice re-sent when nothing about the branch changed (maintainer, 5.7's manual check)

### 2026-12-10 — sprint 5.7 close
- reshape: 5.7 merge-order 🟢: Canopy keeps a batch's merge order (ADR 0023): `batch`, `gate` and `merge_after` in the session API, *clear*, *merged* and *ended* notices from Canopy, chips and a menu on each worktree's title row, waiting marks on the cards, and the workflow's steps; `depends_on:` in a sprint file
- reshape: 5.12 batch-coordination gains a *`main` moved* notice for a direct commit to `main`, which 5.7's notices don't cover (maintainer)

### 2026-12-10 — Fly and projects briefs; sprints 5.11, 5.12, 5.13 planned; T5-16
- add: Phase 7 Fly, from the Fly brief (`/interview`): a page that drives every session, before Phase 6, in two sprints, 7.1 fly-watch and 7.2 fly-answer (maintainer)
- reshape: Phase 6 runs after Phase 7; 6.3 carries Fly's answers instead of its own typed keys (maintainer)
- add: 5.11 session-actions planned, after 5.7: the session's requests confirmed in the window, names in worktrees, labels from the user's prompt, a session in each added worktree (maintainer)
- add: 5.12 batch-coordination planned, after 5.11: ownership warnings from `touches`, a coordinator picked from its card (maintainer)
- add: 5.13 plans-several planned (#53), after 5.12 and before Phase 7: a key per extra plan (maintainer)
- reshape: Phase 7 is *Fly*, not *Control*; a card can wait under *Not yet* (maintainer, after review)
- add: Phase 8 Projects, from the projects brief (`/interview`): one plain vocabulary (set C), Claude's words matched per project, *Create a project* and first-run help, in 8.1 words and 8.2 create, after Phase 7 and before Phase 6 (maintainer)
- add: T5-16 drop `/worktree`'s `pnpm check` in each new worktree, 80% of a batch's machine time (maintainer)

### 2026-12-10 — T2-30
- reshape: T2-30 🟢, the session API's light in the window's words: *finished* and *seen* from what the window reports, checked in main against its state (#62)

### 2026-12-10 — T2-29
- reshape: T2-29 🟢, the light tells `/resume` (*seen*) from `/clear` (*idle*) from the conversation's start the adapter reports; `resume-clear-before-prompt` in `pnpm e1 checks` (#61)

### 2026-12-10 — T1-15
- reshape: T1-15 🟢, a dismissed worktree's mark is dropped once git no longer lists it, so one made again at its path shows (#60)

### 2026-12-10 — T5-15
- reshape: T5-15 🟢, `/canopy:plan-init` offers `/canopy:interview` first and drafts from its brief; its manual check after the merge (#59)

### 2026-12-10 — T2-32
- reshape: T2-32 parked ⚪ (maintainer): Claude Code reports no usage credits; `statusline-windows` in `pnpm e1 checks` watches for a new `rate_limits` window (#58)

### 2026-12-10 — sprint 5.7 open
- reshape: 5.7 merge-order 🟡, in its own worktree; at its opening the window's batch view was picked (a chip on each worktree's title row), a new ADR 0023 for the batch, the close steps report the gate, and a branch whose session is closed stays in the batch (maintainer). Its Phase 5 row moved from the Execution queue to Phase 5's Sprints table

### 2026-12-10 — batch rows
- add: T1-15 (#43), T2-32 (#55), T5-15 plan-init offers the interview (maintainer)

### 2026-12-10 — v0.4.0
- add: T4-11 🟢, v0.4.0 published

### 2026-12-10 — sprint 5.7 plan
- add: 5.7 merge-order planned: the sessions brief's step 5.7 split into 5.7 (the merge order, notices, waiting marks), 5.11 session-actions (`start_session`, `remove_worktree`, `end_session`, confirmed in the window; `show`, `rename_session`) and 5.12 batch-coordination (ownership warnings, the coordinator setting); the merge order dynamic, not set by the user (decision 9 amended; maintainer)

### 2026-12-10 — T5-14
- reshape: T5-14 🟢: 5.10's manual checks passed on `main` (maintainer)

### 2026-12-09 — sprint 5.10 close
- reshape: 5.10 message-names 🟢: an unnamed session is *Session N* in the log, the sessions tool and the `from-name`; the reply line gives the sender's id; a session's *Messages* tab shows its own messages, as a chat; ADR 0022 amended
- reshape: T5-13 🟢, built by sprint 5.10
- add: T5-14 run 5.10's manual checks on `main` after its merge (maintainer)

### 2026-12-09 — sprint 5.10 open
- open: 5.10 message-names 🟡, from T5-13 (→ sprint 5.10), in a worktree beside T4-10; the log as a chat (spike D), *Session N* numbered by the window and sent to main with the start request, a name two repos share goes to the sender's repo first (maintainer)

### 2026-12-09 — manual checks (2.14, 5.9, 5.6)
- reshape: T2-31, T5-12 🟢: 2.14's and 5.9's manual checks passed on `main` (maintainer); 5.6's five passed too, and its first found T5-13

### 2026-12-09 — T5-13
- add: T5-13 a message's reply address doesn't work when its sender has no name (maintainer, 5.6's manual checks)
- reshape: T5-13 widened to one name for an unnamed session across the log, the sessions tool and the `from-name`, and the log's layout (maintainer)
- reshape: T5-13 also narrows a session's *Messages* tab to that session's messages; the repo row's ✉ keeps the repo's log (maintainer)

### 2026-12-09 — T4-10
- add: T4-10 `pnpm ci:report`'s Linux run keeps no pnpm store between runs, so it downloads every package again (maintainer)
- reshape: T4-10 🟢, `ci:report`'s Linux install keeps pnpm's store in its cache volume; a warm install 6s, from 50s cold (#56)

### 2026-12-09 — sprint 5.6 close
- no downstream changes: 5.6 messages 🟢, sessions message each other through Canopy (the `message` tool, the trust rule, a log per repo, the inbox posted to with no token; ADR 0022); manual checks after the merge (maintainer)

### 2026-12-09 — sprint 5.9 close
- reshape: 5.9 plan-init 🟢: `/canopy:plan-init` drafts a first roadmap from what a repo has; *Plans* has a tab per repo, one with no plan offering *Start a plan* (the plugin turned on first if off) and then *Turn on Plan source*; `plugin-loads` counts the plugin's skills
- add: T5-12 run 5.9's manual checks on `main` after its merge (maintainer)
- reshape: plans brief, decision 8 noted: every repo has a tab
- reshape: `/sprint-start` and the plugin's skill read a Next hint against the briefs' dated notes (sprint 5.9 retro)

### 2026-12-09 — sprint 2.14 close
- reshape: 2.14 seen-light 🟢, and Phase 2 🟢 again: a seen turn is a green ring (*Seen*), *idle* only before any turn; ADRs 0003 and 0017 amended, the guide's light table updated
- add: T2-29 tell `/resume` from `/clear` in the light (the adapter reports a `SessionStart`'s source), the gaps accepted at 2.14's opening (maintainer)
- add: T2-30 the session API's light in the window's words, after 5.6 (maintainer)
- add: T2-31 run 2.14's manual checks on `main` after its merge (maintainer)

### 2026-12-09 — T2-26
- reshape: T2-26 🟢, the compaction tick follows a `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` in the user's and the folder's settings files' `env`; ADR 0011 amended; e1 check `settings-env` (#47)

### 2026-12-09 — T4-9
- add: T4-9 🟢, CI's macOS `e2e` job leaves pushes to `main` and runs nightly when `main` moved since the last successful nightly run; `pnpm ci:report` checks out a shared clone, not a worktree (maintainer) (#52)

### 2026-12-09 — T2-22
- reshape: T2-22 🟢, the links e2e test's Linux flake was the test typing ahead of `clear`; it now waits for the shell after `clear` and each print (#51)

### 2026-12-09 — T5-11
- reshape: T5-11 🟢, the fake `claude`'s `work` sets registry `busy` before its `UserPromptSubmit`, so a turn left running isn't ended by the held idle (#45)

### 2026-12-09 — T4-8
- reshape: T4-8 🟢, sprint and task PRs are gated by a local `pnpm ci:report` posting `ci:local (macOS)` and `ci:local (Linux)` (Docker); CI's jobs leave those PRs, its macOS job moves to pushes to `main`, runs on demand and on a PR labelled `macos-e2e`; Release's dry run leaves PRs (maintainer's option 1, then Linux local too) (#50)

### 2026-12-09 — T1-14
- reshape: T1-14 🟢, the e1 harness README's checks table gains `ready-after-trust`, `plugin-loads`, `plugin-survives` and `issues-cli`, and says seventeen scenarios run at once (#44)

### 2026-12-09 — T5-11
- add: T5-11 the fake `claude`'s `work` leaves the registry idle, so `session-api.spec.ts` flakes on CI's macOS (maintainer)

### 2026-12-09 — sprint 5.9 open
- reshape: 5.9 plan-init 🟡: every repo gets a tab in *Plans*, one with no plan showing *Start a plan*; with the plugin off it offers to turn it on; the session runs in the repo's own folder (maintainer)

### 2026-12-09 — sprint 2.14 open
- reshape: 2.14 seen-light 🟡, and Phase 2 🟡 while it runs; P3 decided in the window from main's existing state notices, with two gaps accepted: `/resume` inside a session goes grey until its next turn, and `/clear` in a reopened session before any prompt stays dim (maintainer)

### 2026-12-09 — sprint 5.6 open
- open: 5.6 messages 🟡, from the sessions brief, in a worktree beside 2.14, 5.9, T5-8, T2-22, T2-26 and T1-14, merging last; the `message` tool runs with no Claude Code prompt, the log keeps 30 days (maintainer)

### 2026-12-09 — manual checks
- reshape: T2-28, T5-9, T5-10 🟢: 2.12's, 5.8's and 5.4's manual checks passed on `main` (maintainer); T5-9's not-logged-in step left to the e2e test

### 2026-12-09 — sprint 5.4 close
- reshape: 5.4 session-api 🟢: Canopy's MCP server in every session it starts, read-only (sessions, repos, any repo's plan); sessions from the plan named `<repo>-<id>`; each session's inbox kept for 5.6; ADR 0021; e1 checks `session-api` and `session-name`
- add: T5-10 run 5.4's manual checks on `main` after its merge (maintainer)
- add: T1-14 the e1 harness README's checks table gains 5.2's and 5.3's checks
- add: T4-8 a shorter macOS CI job, on hold (maintainer doubts the impact)

### 2026-12-09 — sprint 5.8 close
- reshape: 5.8 issues 🟢: *Plans* lists a repo's open issues through the user's `gh` or `glab` once its *Issues* setting is on; rows and issues linked both ways; *Add to plan* types the add step; `/task add #<n>`; ADR 0020; `issues-cli` in `pnpm e1 checks`
- add: T5-9 run 5.8's manual checks on `main` after its merge (maintainer)
- reshape: the issues brief gains a dated note for the sprint's decisions

### 2026-12-09 — sprint 5.8 open
- reshape: 5.8 issues 🟡, opened in its own worktree beside 5.4, 2.12, T2-27, T5-7, T1-13 and T1-11; at the opening the maintainer chose `glab` for any non-GitHub host, a named issue's state read once with `issue view`, the last list kept in memory, and an `issues-cli` check in `pnpm e1 checks` (P10) (maintainer)

### 2026-12-09 — sprint 2.12 close
- reshape: 2.12 artifacts 🟢: a badge on the card opens the session's latest published artifact (address kept in main, `https` only); an artifact's watch no longer lights *background*; ADR 0003 amended; `artifact-watch` in `pnpm e1 checks`, live only with `--live-artifacts`
- add: T2-28 run 2.12's manual check on `main` after its merge (maintainer)
- reshape: Phase 2 🟢 again now that 2.12 is closed

### 2026-12-09 — T5-7
- reshape: T5-7 🟢, done and dropped tasks fold under a toggle in the *Plans* view; its e2e step found T5-8 (#38)

### 2026-12-09 — T1-11
- reshape: T1-11 🟢, `pnpm e1 watch` runs the adapter's rule and polling (#37)

### 2026-12-09 — T2-27
- reshape: T2-27 🟢, a click on a session opens its *Claude* tab (#36)

### 2026-12-09 — sprint 5.4 open
- open: 5.4 session-api 🟡 (planned 2026-12-09), in a worktree beside 5.8, 2.12, T2-27, T5-7, T1-13 and T1-11; it gains P0, the upgrade regression on Claude Code 2.1.340 before its trial (maintainer)

### 2026-12-09 — T5-8
- add: T5-8 *Plans* can miss an edit made while it reads the plan (found by T5-7, maintainer)
- reshape: T5-8 🟢, *Plans* reads a plan again when it changed during the read; T5-4 looked at with it, not the same race, and stays ⚪ (#46)

### 2026-12-09 — T1-13
- reshape: T1-13 🟢, a failed startup says why and quits (#35)

### 2026-12-09 — sprint 2.12 open
- reshape: 2.12 artifacts 🟡, opened beside 5.4, 5.8 and four tasks; the trial runs as an `artifact` scenario of `pnpm e1 checks`, live only with `--live-artifacts`; the card shows the latest artifact only (maintainer)
- reshape: Phase 2 🟡 while 2.12 is open

### 2026-12-09 — maintainer's comments
- add: T2-27 a click on a session opens its *Claude* tab (maintainer)
- add: T5-7 done tasks in the *Plans* view, under a toggle (maintainer)
- add: brief, sessions working together (`docs/research/briefs/sessions-design-brief.md`): Canopy as the hub of messages between sessions; Phase 5 grows to 5.4 session-api, 5.6 messages, 5.7 batch-coordination (maintainer)
- add: brief, issues in *Plans* (`docs/research/briefs/issues-design-brief.md`) (maintainer)
- add: 5.8 issues ⚪ (queue #28, before 5.4), 2.14 seen-light ⚪ (#30, after 2.12), 5.9 plan-init ⚪ (#31) (maintainer)
- add: 5.4 session-api ⚪ (#29, beside 5.8): the API in every Canopy session, apart from the workflow plugin; read-only first (maintainer)

### 2026-12-09 — v0.3.0
- add: T4-6 🟢, v0.3.0 published
- add: T4-7 move to `tar` 8 once the build tools take it; Dependabot's security update for it fails (maintainer)
- reshape: T4-7 ⏸ waits for a stable `electron-builder` on `tar` 8; alerts #26 and #27 dismissed as build-time only (maintainer)

### 2026-12-09 — sprint 5.5 close
- reshape: 5.5 task-start 🟢: *Start* on a task types `/task start <id>` (`/canopy:task start <id>` with the plugin on, `Work on <id> (its row in <plan file>)` without the workflow), never cut; the new `start` step in both copies of `/task` reads the whole row, marks it 🟡, lists the other open work and sessions, and offers a sprint when the task is bigger; worktree folders from *Start* named from the item's id; slugs without trailing filler words; ADR 0009 amended. Its manual checks found two *Start* bugs from 5.2, fixed: no base when the item's branch existed, and a branch held by a deleted worktree folder
- reshape: T5-6 🟢 (sprint 5.5)
- reshape: T5-3 🟢, its remaining checks finished (maintainer)

### 2026-12-08 — T5-5
- reshape: T5-5 🟢, a busy *Start* in the *Plans* view: *Starting…* on the row and in the menu, failures on the row (#33)

### 2026-12-08 — sprint 5.5 open
- reshape: 5.5 task-start 🟡, in its own worktree beside T5-5, which merges first. At the opening (maintainer): a name typed over the branch's in *Start*'s menu names the folder too, as today; `PlanStartMenu.tsx` shared with T5-5; the bare `/task start <id>` typed whenever the repo has a `task` command or skill; how the step finds sessions left to its opening trial
- reshape: T5-6 → sprint 5.5

### 2026-12-08 — sprint 5.5 plan
- add: 5.5 task-start ⚪, from T5-6: *Start* on a task types `/task start <id>`, a new workflow step; *Start* names worktree folders as `/worktree` does. Queue #27, beside T5-5, which merges first; 5.4 stays the session API (maintainer)
- reshape: T5-6 → sprint 5.5 (planned)

### 2026-12-08 — manual checks of the day's merges
- reshape: T2-25 🟢 and T5-2 🟢, every check passed (maintainer); T5-3 🟡, run in part, three checks still to run
- add: T5-5 a busy *Start* in the *Plans* view (maintainer, from T5-3)
- add: T5-6 *Start* on a task types `/task start <id>`, a new step that reads the whole row, marks it 🟡, checks the other open work and offers a sprint when it's bigger; *Start* names worktrees as `/worktree` does (maintainer, from T5-3)

### 2026-12-08 — sprint 5.2 close
- reshape: 5.2 start-from-plan 🟢: *Start* and a right-click menu of places on each sprint and task row; the prompt typed on the adapter's ready signal, with 5.3's `canopy:` prefix when the plugin is on; *start in* defaults; the per-repo setup script; ADRs 0003, 0009 and 0015 amended; `ready-after-trust` in `pnpm e1 checks`. Its Phase 5 row moved from the Execution queue to the phase's table
- add: T5-3 5.2's manual checks, deferred until it's on `main` (maintainer)
- add: T1-13 say why and quit when startup fails, instead of hanging with no window (maintainer)
- add: T5-4 the start-from-plan e2e test's one timeout as *Plans* first opened (maintainer)

### 2026-12-08 — sprint 5.3 close
- T2-22: the flaky Linux link test failed again in 5.3's Release dry run; its rerun passed
- reorder: 5.3 workflow-plugin 🟢 merges after 2.11 and ahead of 5.2 instead of last; 5.2 brings `main` in, resolves its overlaps with 5.3 and passes `canopy:` to its typed prompt when *Workflow plugin* is on (maintainer)
- reshape: the Deferred row on extracting the workflow commands is done; it becomes moving this repo's own commands onto the plugin, once the plugin has been lived with in another repo

### 2026-12-08 — sprint 2.11 close
- add: T2-25 run 2.11's manual checks on `main` after its merge (titles, a real PR's badge, a worktree removed by hand)
- add: T2-26 see a `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` set in the user's settings files' `env` (maintainer)
- reshape: 2.11 session-cards 🟢: two-line session cards, banded titles, a gone mark, a PR badge and a compaction tick; P5's + on a gone worktree is gone, not disabled. Phase 2 🟢 again, with 2.12 planned

### 2026-12-08 — sprint 2.11 open
- reshape: 2.11 session-cards 🟡, in its own worktree; Phase 2 🟡 again. The Plan stands; `state.ts` is left to T1-10. Its `pr` trial runs on its own draft PR, and the compaction trial before the spike (maintainer)

### 2026-12-08 — sprint 2.13 close
- reshape: 2.13 chrome-spike 🟢: one Claude browser for every session works today; a browser per repo or session rests on an undocumented variable; a browser in Canopy's pane is blocked
- add: T2-23 a README note on giving Claude in Chrome its own Chrome profile, chosen once with `/chrome` (maintainer)
- add: T2-24 the macOS "access your data from other apps" notice when `claude --chrome` runs under Canopy (maintainer)
- defer: a browser per repo or session that Canopy launches, until Claude Code documents choosing a browser at launch (maintainer)

### 2026-12-08 — sprint 2.13 open
- open: 2.13 chrome-spike 🟡, in a worktree beside T1-10, T2-18, 2.11, 5.2 and 5.3; Phase 2 stays 🟢 until 2.11 opens, as planned. The Plan is unchanged; the maintainer signs in to the throwaway Chrome profile when the trial asks (maintainer)

### 2026-12-08 — T2-18
- reshape: T2-18 🟢: the 2026-12-07 `statusline-cost-switch` FAIL was the harness's `/exit` beating the status line's last report, not a Claude Code change; the harness waits for it, and the check calls a lost one a WARN (#27)

### 2026-12-08 — T1-10
- reshape: T1-10 🟢, a permission prompt's late `PreToolUse` keeps *needs you*; `permission-order` re-checks it (#28)

### 2026-12-08 — sprint 5.3 open
- reshape: 5.3 workflow-plugin 🟡, in its own worktree; merges last, after T1-10, T2-18, 2.11 and 5.2 (maintainer)
- 5.3's opening trial on Claude Code 2.1.339: `--plugin-dir` loads with no prompt of its own and survives `/clear`, `/compact`, `/resume` and `--resume`; a plugin command typed with arguments must be namespaced (`/canopy:sprint-start <id>`), which 5.2's typed prompt follows
- 5.3: the plugin is named `canopy` and its steps are skills (maintainer)
- 5.3's duplicate unnumbered row in the Execution queue dropped; #26 is its row
- add: T5-2 5.3's manual checks, deferred until it's on `main` (maintainer)

### 2026-12-08 — sprint 5.2 open
- open: 5.2 start-from-plan 🟡 (planned 2026-12-08)
- reshape: 5.2 types its prompt from main once the Claude adapter says the session is ready (the registry entry, which appears only after the trust prompt; no hook fires at startup on 2.1.339), with a `ready-after-trust` check in `pnpm e1 checks` (opening trial; maintainer)
- reshape: the per-repo setup script leaves Phase 3's hold for 5.2: a repo file turned on per repo, run in a *Setup* tab beside Claude in each new worktree Canopy makes; Canopy links no files itself (maintainer)

### 2026-12-08 — sprints 5.2 and 5.3 plan
- plan: 5.2 start-from-plan ⚪, queued at #25: a hover *Start* and a right-click menu; sprints and tasks start in a new worktree by default, set app-wide and per repo (maintainer)
- plan: 5.3 workflow-plugin ⚪, queued at #26: all eight commands in the plugin; this repo keeps its own commands until the plugin has been lived with elsewhere (maintainer)
- 2.11, 2.13, 5.2, 5.3, T1-10 and T2-18 run in parallel worktrees; merge order T1-10, T2-18, 2.11, 5.2, 5.3, with 2.13 any time (maintainer)

### 2026-12-08 — T1-12
- add: T1-12 re-measure the signals after Claude Code 2.1.339, before six parallel worktrees (2.11, 2.13, 5.2, 5.3, T1-10, T2-18) (maintainer)
- reshape: T1-12 🟢: every signal holds on 2.1.339; the harness reads the question dialog's new hint line

### 2026-12-08 — feedback; sprints 2.11–2.13 plan; Phase 6 Phone
- plan: 2.11 session-cards ⚪, queued at #22: two-line cards, titles that stand out, a gone worktree made plain, an open PR's badge and a compaction tick, from a spike (maintainer)
- plan: 2.12 artifacts ⚪, queued at #23, after 2.11: an artifact's badge and a watch not lit as *background*, its trial at the opening (maintainer)
- plan: 2.13 chrome-spike ⚪, queued at #24: a browser per session for Claude in Chrome, spiked before anything is built (maintainer)
- Phase 2 stays 🟢 until 2.11 opens (maintainer)
- add: Phase 6 Phone ⚪, from the [phone brief](research/briefs/phone-design-brief.md) (`/interview`, maintainer): Canopy controlled from a phone over the user's own VPN, after Phase 5

### 2026-12-07 — v0.2.0
- add: T4-5 🟢, v0.2.0 published
- add: T2-22 the terminal-links end-to-end test is flaky on Linux (the v0.2.0 Release run)

### 2026-12-07 — manual checks on `main`
- reshape: T2-19 (2.9), T2-20 (2.10) 🟢; 1.6's three checks passed (maintainer)
- reshape: T5-1 (5.1) 🟢 except the overlays and the live follow of a worktree's edit, left to daily use (maintainer)

### 2026-12-07 — sprint 2.10 close
- reshape: 2.10 session-tabs 🟢: the shells in a panel under the session's tabs, shown under *Claude*, *Changes* and *Files* (⌘J, resizable); every opened file a tab in *Files*, keeping its edits, place and undo; T2-13, T2-15 🟢
- reshape: Phase 2 🟢, all its sprints done
- add: T2-20 2.10's manual checks, deferred until the parallel sprints are on `main` (maintainer)
- add: T2-21 reorder file and shell tabs by dragging, the sprint's open question (maintainer)

### 2026-12-07 — sprint 5.1 close
- reshape: 5.1 plans-view 🟢: a *Plans* view beside *Usage* reads each repo's plan across its open branches, overlaid from their merge base; the plan format (`docs/plan-format.md`) and ADR 0018; *Plan source* per repo; ADR 0013 amended. Phase 5 stays 🟡 for 5.2–5.4
- add: T5-1 5.1's manual checks, deferred until the parallel sprints are on `main` (maintainer)

### 2026-12-07 — sprint 2.10 open
- open: 2.10 session-tabs 🟡, queued at #21; T2-13, T2-15 → sprint 2.10. Chosen from a spike at opening (maintainer): the shells in a panel under the tabs, shown under every tab; every opened file a tab, no preview tab

### 2026-12-07 — sprint 2.9 close
- reshape: 2.9 terminal-links 🟢: ⌘-click paths (to *Files* or the editor) and links (to the browser) in the terminals, drops type paths; ADR 0019; T2-12, T2-14, T2-17 🟢
- reshape: P7 a drag from *Files* lands on a terminal's tab, since a session shows one tab at a time (maintainer)
- add: T2-19 2.9's manual checks, deferred until the parallel sprints are on `main` (maintainer)
- add: Deferred, a shell's paths read from its own folder after `cd` (OSC 7)

### 2026-12-07 — sprint 1.6 close
- reshape: 1.6 lights-agents 🟢; T1-9 and T1-6 🟢 sprint 1.6: a background agent's light stays *background*, and an early Esc ends the turn (ADR 0003, amended)
- add: T1-10 and T2-18, the full `pnpm e1 checks` run's two FAILs, added mid-sprint
- add: T1-11 `pnpm e1 watch` runs the adapter's rule

### 2026-12-07 — sprint 1.6 open
- open: 1.6 lights-agents 🟡, queued at #19; T1-9 and T1-6 → sprint 1.6
- add: T1-10 a permission prompt can show *working* (async hook order); T2-18 `statusline-cost-switch` failed after `/resume`. Both from 1.6's full `pnpm e1 checks` run, failing with `main`'s rule too
- the trials at opening: a background agent's own tool hooks carry `agent_id` and turned the light *working* (T1-9's cause), the registry stays `busy` while it runs, and it can ask for permission; an Esc 50 ms after Enter makes the registry `idle` before the prompt's hook arrives (T1-6's cause). The rule remembers that the turn ended, so an answered agent prompt returns to *background* (maintainer; sprint 1.6 Log)

### 2026-12-07 — T4-3
- reshape: T4-3 🟢, `pnpm screenshots` builds the app and rewrites the README's screenshots (#22)

### 2026-12-07 — T2-16
- reshape: T2-16 🟢, long lines wrap in *Files* when Settings → Terminal → Editor → *Wrap long lines* is on (#21)

### 2026-12-07 — T2-11
- reshape: T2-11 🟢, the DOMPurify override dropped (#20); upgrading Monaco once it vendors a patched DOMPurify stays its follow-up

### 2026-12-07 — sprint 2.9 open
- open: 2.9 terminal-links 🟡, queued at #20; T2-12, T2-14, T2-17 → sprint 2.9. Chosen at opening (maintainer): a path outside the session's folder opens in the *Open in…* editor; links open on ⌘-click; a dropped file is typed as an absolute path, escaped as Terminal does; a drag from *Files* counts as a drop
- reshape: Phase 2 🟡 again, for 2.9 and 2.10

### 2026-12-07 — sprint 5.1 open
- open: 5.1 plans-view 🟡 (planned 2026-12-07); Phase 5 🟡
- decide: placement from the spike, a *Plans* view beside *Usage* (maintainer); the format names task branches too;
  open branches are those not merged into the default branch (sprint 5.1 Log)

### 2026-12-07 — feedback; Phase 5 Plans
- add: T1-9 a background agent shows *working*, not *background*; T2-16 wrap lines in *Files*; T2-17 drop a file onto a terminal to type its path (maintainer)
- add: Phase 5 Plans ⚪, from the [plans brief](research/briefs/plans-design-brief.md) (`/interview`, maintainer); it settles the Deferred row on extracting the workflow commands (its step 5.3)
- plan: 5.1 plans-view ⚪, queued at #18

### 2026-12-06 — v0.1.0 released; feedback
- reshape: T4-2 🟢, v0.1.0 published; Phase 4 🟢
- add: T2-12 file paths and T2-14 web links clickable in the terminals; T2-13 several files open as tabs; T2-15 rethink the + tab for shells, each with its options (maintainer)

### 2026-12-06 — sprint 2.8 close
- reshape: 2.8 lights-usage 🟢: the light as an edge bar and a header pill, and a *Usage* view over `usage.json` (ADR 0017)
- reshape: Phase 2 🟢, all its sprints done; its Ships names usage over time

### 2026-12-06 — sprint 2.8 open
- open: 2.8 lights-usage 🟡, before T4-2. From a spike: the light as a thick edge bar on each sidebar row, the header's dot a pill; a *Usage* view with hand-made SVG charts over a daily-totals `usage.json` (maintainer)
- the cost trial at opening: `/clear` resets `cost.total_cost_usd` to 0, `/resume <id>` and `--resume` take the conversation's saved total, `/compact` keeps counting; so its increase is counted per conversation (sprint 2.8 Log)
- reshape: T4-2 waits for 2.8 to merge (maintainer)

### 2026-12-06 — Dependabot alerts
- add: T4-4 recheck the 19 dismissed Dependabot alerts (build-time only, through `electron-builder`) once it takes `tar` 8 (maintainer)

### 2026-12-06 — sprint 4.2 close
- reshape: 4.2 docs 🟢: a README of Canopy as it is, with screenshots from `tools/screenshots/` replaying a real Claude screen, install from 4.1's builds and a first session; `docs/guide.md`; T4-1
- add: T4-2 tag `v0.1.0` and publish the release; Phase 4 stays 🟡 until it's out, since its exit is a stranger installing from the README
- add: T4-3 a `pnpm screenshots` script, left out while 4.1 owned `package.json`

### 2026-12-06 — sprint 4.1 close
- reshape: 4.1 build 🟢: `pnpm dist`, ad-hoc signed macOS `.dmg` files and a Linux AppImage, a tag-driven draft release with a dry run on packaging PRs, ADR 0016 accepted
- add: T2-11 drop the DOMPurify override, which never reaches the build (Monaco vendors its own)
- reshape: T1-5 🟢, done in sprint 4.1

### 2026-12-06 — sprint 4.2 open
- open: Phase 4 🟡; 4.2 docs 🟡, beside 4.1 build. Screenshots replay a real Claude screen through the fake `claude`, from a committed script under `tools/screenshots/`; *Settings* and the lights legend among them; user docs are the README plus `docs/guide.md` (maintainer)
- reshape: T4-1 🟢 sprint 4.2; the check ran at opening and the name is kept (maintainer)

### 2026-12-06 — sprint 4.1 open
- open: Phase 4 🟡; 4.1 build 🟡, beside 4.2 docs. macOS `.dmg` for Apple silicon and Intel plus a Linux x64 AppImage; a `v*` tag builds a draft release; version 0.1.0 (maintainer)
- reshape: `pnpm dev` keeps its data in its own `canopy-dev` folder and starts fresh, since a packaged `Canopy` and dev's `canopy` are one folder on a case-insensitive disk (maintainer); the packaged app honours `CANOPY_USER_DATA_DIR` and `CANOPY_HIDE_WINDOW`, so it can be tested safely
- reshape: T1-5 → sprint 4.1

### 2026-12-06 — T2-10
- reshape: T2-10 🟢, a `/compact` in a real session showed *working* until it ended (maintainer)

### 2026-12-06 — sprint 2.7 close
- reshape: 2.7 harness 🟢 (`pnpm e1 checks`, and a compacting session shows *working*); T1-7 and T2-1 🟢
- add: T2-10 run a `/compact` in a real session after the merge

### 2026-12-06 — sprint 2.5 close
- reshape: 2.5 git history 🟢: the push status, the *Graph* and a commit's files and diffs, read-only; ADR 0013 amended

### 2026-12-06 — sprint 2.6 close
- reshape: 2.6 look 🟢, with T2-5 🟢; the repo row's *New session* became a + (P6)

### 2026-12-06 — sprint 2.6 open
- open: 2.6 look 🟡. Every button in the window gets the new look, not just the sidebar's; the prototype shows both repo shadings (one panel for every repo, or a tint per repo); long repo names stop shrinking on hover (sprint 2.4 close) (maintainer)
- reshape: T2-5 → sprint 2.6 (maintainer)

### 2026-12-06 — sprint 2.5 open
- open: 2.5 git history 🟡. A commit opens to its files and their diffs; the graph shows VS Code's *Auto* refs (the branch, its upstream, the base); the push status counts commits to push and to pull (maintainer)

### 2026-12-06 — sprint 2.7 open
- open: 2.7 harness 🟡 — `pnpm e1 checks` re-measures every Claude Code behaviour Canopy depends on; T1-7 and T2-1 → sprint 2.7. Widened from T1-7 to ADR 0003's amendments too (maintainer)
- T2-1's trial run at opening: `/compact` keeps the session id and sends no `SessionEnd`, as assumed (sprint 2.7 Log)
- reshape: 2.7 also shows a compacting session as *working*; the trial found it shown *idle* (maintainer)

### 2026-12-06 — sprint 2.4 close
- reshape: 2.4 settings 🟢, with found worktrees, collapsing, and T1-8, T2-7, T2-8 🟢
- add: T2-9 check *Open in…* with Cursor, Zed and a custom command where they're installed

### 2026-12-06 — 2.4 collapse; 2.5 git history and 2.6 look queued
- reshape: 2.4 also lets each repo and each worktree group collapse in the sidebar, remembered across restarts (maintainer)
- add: 2.5 git history ⚪ — the branch's push status and the repo's history graph in the *Changes* tab, read-only (maintainer)
- add: 2.6 look ⚪ — softer buttons and a shade per repo in the sidebar, prototype first (maintainer)

### 2026-12-06 — sprint 2.4 open
- open: 2.4 settings 🟡. A trial settled which `claude` flags Settings refuses: `--bare` and `--safe-mode` skip Canopy's hooks
- reshape: 2.4 also shows worktrees found in a repo's git in the sidebar, greyed until added (maintainer)
- add: T1-8 the light turns red again after a quick answer to a question; T2-8 Shift+Enter in Claude's tab. Both, and T2-7, → sprint 2.4 (maintainer)

### 2026-12-06 — sprint 2.4 plan
- plan: 2.4 settings ⚪ — a Settings view in the main window with worktree defaults, the *Open in…* editor, terminal and Monaco text, Claude's path and extra flags, and per-repo worktree choices (maintainer chose the scope and layout)
- reshape: the per-repo setup script stays in Phase 3, on hold, not in 2.4 (maintainer)

### 2026-12-06 — git actions and Phase 3 on hold; 2.4 settings
- reshape: Phase 2's git panel stops at its read side (sprint 2.2); stage, commit, push, pull and switch branch ⏸, with a Deferred row (maintainer)
- reshape: Phase 3 worktree lifecycle ⏸, with a Deferred row; the per-repo setup script may move to 2.4 as a setting (maintainer)
- add: 2.4 settings ⚪ (app-wide and per-repo settings; the worktree choice leaves the sidebar), queued next (maintainer)

### 2026-12-05 — T2-4, T2-6, T2-7
- add: T2-6 fresh-setup fixes — Electron's binary on install, Node and pnpm setup docs, an e2e race, e2e with the window hidden (done, #11)
- add: T2-7 keys typed before a session has started are dropped (#12)
- reshape: T2-4 🟢, a pnpm override pins DOMPurify 3.5.1, since Monaco 0.58.0 still pins 3.4.17 (#11)

### 2026-12-05 — sprint 2.3 close
- reshape: T2-2 🟢, its four manual checks of *Changes* passed in sprint 2.3
- add: T2-4 clear the DOMPurify alerts that come in through Monaco
- add: T2-5 make the lights' meanings easy to recall (a legend or clearer tooltips)

### 2026-12-05 — sprint 2.3 plan and open
- add: 2.3 files 🟡 (a Files tab: tree and light edits in Monaco; ADR 0014). Saved with ⌘S, delete to the Trash after a confirm, ignored files dimmed, one open file at a time (maintainer)
- reshape: T2-2 → sprint 2.3, run last with 2.3's own manual checks (maintainer)

### 2026-12-05 — T2-3
- add: T2-3 fix the e2e race between a prompt and quitting (done)

### 2026-12-05 — sprint 2.2 close
- add: T2-2 run 2.2's manual checks of *Changes*; the next Phase 2 sprint opens with them

### 2026-12-05 — sprint 2.2 open
- 2.2 changes 🟡. *Changes* goes right after *Claude*; whitespace-only changes are hidden by default, with a toggle
  (maintainer)

### 2026-12-05 — sprint 2.1 close
- reshape: Phase 2 also ships session and plan usage (sprint 2.1)
- reshape: T1-7 also covers `/resume` and `/clear` inside a session and the status line's JSON
- add: T2-1 trial `/compact` inside a session with Canopy's hooks

### 2026-12-05 — sprint 2.1 amend
- reshape: 2.1 adds usage: each session's context and cost, and the plan's 5-hour and weekly limits at the bottom of
  the sidebar, from a status line Canopy passes per session, keeping the user's own (ADR 0011). 2.2's ADRs
  renumbered to 0012 and 0013 (maintainer)

### 2026-12-05 — sprint 2.1 open
- Phase 2 in progress; 2.1 tabs 🟡. ⌘W closes a shell tab, and shell tabs show the program running in them
  (maintainer)

### 2026-12-05 — sprints 2.1 and 2.2 plan
- add: 2.1 tabs (tabs per session, shells, Open in VS Code) and 2.2 changes (uncommitted changes and their diff in Monaco), queued after 1.3. Layout chosen from a prototype: tabs, one view at a time (maintainer)

### 2026-12-05 — 1.3 notify on hold
- reshape: 1.3 notify ⏸ (notifications, Dock badge, mute, Focus); the lights are enough for now. A Deferred row names the trigger. Phase 1 stays 🟡 until it resumes

### 2026-12-05 — sprint 1.5 close
- add: T1-7 the `--resume` trial in the E1 harness, re-checked after Claude Code upgrades

### 2026-12-05 — sprint 1.5 open
- open: saved sessions come back after a restart and reopen with `--resume` in their own folder
- reorder: 1.5 before 1.3 (maintainer)

### 2026-12-04 — sprint 1.4 close
- reshape: sprint 1.5 reopens each session in its own folder, a worktree included

### 2026-12-04 — sprint 1.4 open
- open: a worktree for a second session; per-repo ask/always/never setting (`repos.json` version 2); adding a worktree's folder adds its repo

### 2026-12-04 — sprint 1.4 plan
- plan: a worktree for a second session — new (from the default branch) or existing; list rows show branch and age
- reorder: 1.4 before 1.3 (maintainer: parallel sessions on one repo shouldn't share a folder)

### 2026-12-04 — sprint 1.2 close
- reshape: sprint 1.2 gained a sixth light, *background* (maintainer's testing); ADR 0003 amended, brief noted
- add: T1-6 Esc within ~250 ms of a prompt can leave the light *working*
- reshape: sprint 1.4 also decides whether the list shows more than label and light (1.2's open question)

### 2026-12-04 — sprint 1.2 open
- open: several sessions, list grouped by repo, status lights; T1-3 → sprint 1.2
- reshape: quitting asks first while a session is working or needs you (open question settled at opening)

### 2026-12-04 — sprint 1.2 plan
- plan: several sessions, list grouped by repo, status lights, repos saved, end-to-end test; T1-3 → sprint 1.2 (planned)
- decided: a second session on a repo runs in the same folder until 1.4; the end-to-end test uses a fake `claude` and runs in CI on macOS; a running session can be stopped from the list after a confirm

### 2026-12-04 — sprint 1.1 close
- add: T1-5 drop the Electron release-age exemption once it's past the limit
- reshape: sprint 1.2 also adds an end-to-end window test and replaces the debug line with the lights

### 2026-12-04 — sprint 1.1 open
- open: Electron shell and one Claude session; T1-1, T1-2, T1-4 → sprint 1.1

### 2026-12-04 — Phase 1 planned
- split: Phase 1 into sprints 1.1 shell, 1.2 lights, 1.3 notify, 1.4 worktree-start, 1.5 resume; 1.1 planned in full
- decided: React + electron-vite (ADR 0007 in 1.1); permission mode left to the user's settings (T1-4)

### 2026-12-04 — sprint 0.2 close
- add: Phase 1 tasks T1-1 to T1-4 from E1's findings (trust prompt, node-pty packaging, interrupts, permission mode)
- reshape: Phase 0 done; Phase 1 sprints are split at its planning, seeded by ADRs 0003 and 0006

### 2026-12-04 — sprint 0.2 open
- no downstream changes; light-state meanings settled (see the sprint Log)

### 2026-12-04 — sprint 0.1 close
- no downstream changes

### 2026-12-04 — sprint 0.1 open
- add: roadmap created from the design brief; phases 0–4, sprints 0.1 (🟡) and 0.2 (⚪), task T4-1, deferred list

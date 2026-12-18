---
sprint: "5.28"
phase: 5
title: Skills in any repo — the workflow rules any repo needs moved into the skills, proven in a second repo
status: closed
planned: 2026-12-18
opened: 2026-12-18
closed: 2026-12-18
branch: sprint-5.28-skills-any-repo
base: main
depends_on: ["5.27"]
touches:
  - plugin/reference/conventions.md
  - plugin/skills/batch/SKILL.md
  - plugin/skills/task/SKILL.md
  - plugin/skills/sprint-start/SKILL.md
  - plugin/skills/sprint-close/SKILL.md
  - plugin/skills/worktree/SKILL.md
  - plugin/skills/plan-batch/SKILL.md
  - src/main/workflow-plugin.test.ts
  - docs/workflow.md
  - CLAUDE.md
issues: [164]
---

# Sprint 5.28 — Skills in any repo — the workflow rules any repo needs moved into the skills, proven in a second repo

- **Phase:** 5 — Plans
- **Artifact:**
  - Every workflow rule in `docs/workflow.md` and every workflow lesson in `CLAUDE.md` marked generic, this repo's,
    or stale, with the generic ones in the skills or `conventions.md`, worded without this repo's names, tools or
    dates, and both files shorter.
  - A unit test that fails when `plugin/` names this repo's tools or paths outside a marked example.
  - A throwaway Python repo where the skills alone start and close a task, and run a batch of two to merge.
- **Goal:** a repo with *Workflow plugin* on and no workflow rules of its own gets the lessons this repo learned,
  and its sessions find its own check and host.
- **Seed:** the [follow-ups brief](../../research/briefs/followups-design-brief.md) (2026-12-18), decisions 12 and
  13 and the *Trial* criterion; [#164](https://github.com/eyalalon171/canopy/issues/164).

## Plan

- [x] **P1 The review, rule by rule**: a table in this file's Log of every rule under `docs/workflow.md`'s headings
  and every workflow lesson in `CLAUDE.md` (*Where things go*, *Workflow*, *Branches, worktrees and commits*,
  *Toolchain*'s gate and test rules, *Working together*), each marked **generic**, **this repo's** or **stale**, with
  where it goes. `CLAUDE.md`'s product rules are not in it (brief, decision 12).
- [x] **P2 The generic ones move**: each into the skill whose step it changes, or `conventions.md` when it holds for
  every skill, in the user's words without this repo's names, tools or dates; where it needs a value the repo knows
  (the check, the gate, the files every branch adds to), the skill says how to find it in the repo's rules and what
  to propose when none says (`conventions.md`'s table of rules). #164's eight examples are all placed.
- [x] **P3 Both files shorter**: `docs/workflow.md` keeps only this repo's rules (its tools, paths and lock), and
  `CLAUDE.md`'s moved lessons each become a pointer or go; the line counts before and after are in the Log (188 and
  438 at planning).
- [x] **P4 A guard on the skills' words**: a unit test in `workflow-plugin.test.ts` reads every file under `plugin/`
  and fails on `pnpm`, `ci:report`, `e2e/`, `canopy-e1` or this repo's own paths outside a line marked as an example
  (`for example`, `e.g.`, or a list of several tools' commands), naming the file and line. Run once with a planted
  `pnpm ci:report` line, failing.
- [x] **P5 The trial repo**: a throwaway Python repo under `canopy-e1/`, outside this repo, with pytest, a short
  `CLAUDE.md` of its own, a plan of three small tasks in Canopy's format, no `docs/workflow.md`, and a private
  throwaway GitHub origin (brief, decision 13). Its setup steps go in the Log without local paths; its transcripts
  stay out of this repo.
- [x] **P6 The task trial, before the merge**: in a session started with `claude --plugin-dir <worktree>/plugin` in
  the trial repo, `/canopy:task start` and `/canopy:task close` on one task run its check as `pytest` and open its PR
  on GitHub, found from the repo itself, and the transcript shows no `pnpm`, `ci:report` or `e2e/` (read with
  `pnpm transcript`; the brief's *Trial* criterion, first half).
- [x] **P7 T5-135, folded in** (the lead's boundary, 2026-12-18): `batch`'s step 5 names the gate to use when the
  repo's rules name none, worded for any repo, and `sprint-start`'s batch step says when the draft PR opens, as
  `sprint-close` does; both read again in a fresh read of the changed skills.
- [x] **P8 T5-145, folded in** (the lead, 2026-12-18): `batch`'s Rules cap a message between sessions at five
  lines, while a worker's end message carries rows, follow-ups and a manual check; the cap now names the messages it
  covers and the end message as its one exception, and `task` and `sprint-close` say so where they send it.

## Testing

### Automated tests

- [ ] The batch's train gate passes with this branch in it (the lead's); the worker runs the typecheck, lint, a format
  check and `vitest related` on every changed file (done, the Close).
- [x] `workflow-plugin.test.ts`: the guard on the skills' words (P4), run once with a planted line, failing.

### Manual verification

- [x] P6's task trial, before the merge, with its transcript read.
- [ ] In the batch's walk, after the merge, in a build of `main`: the trial repo listed in Canopy with *Workflow
  plugin* on, `/canopy:batch` on two of its tasks runs to merge with one gate, its steps finding `pytest` and GitHub
  themselves, and no `pnpm`, `ci:report` or `e2e/` in any session's transcript (the brief's *Trial* criterion, second
  half). It needs the built app, so it waits for the walk (`docs/workflow.md` → *batch*).

## Parallel work

In Session 1's batch of 2026-12-18 (semi-auto), approved by the user at its start; this branch is 11th, the last of
the workers, before the lead's `plan-2026-12-18`.

- **Boundary** (the lead's start prompt): the Plan, P1 to P7, and `touches`, with T5-135 folded in (P7). Shortening
  `docs/workflow.md` and `CLAUDE.md`'s workflow lessons as P3 plans is in scope; `CLAUDE.md`'s product rules stay.
  P5's trial repo is a throwaway Python repo under the e1 harness's `canopy-e1/`, named with a first letter no other
  walk repo uses, with a private throwaway GitHub origin made with the user's `gh`; its transcripts stay out of this
  repo. No roadmap rows on this branch: the 5.28 and T5-135 rows, a Changelog line, the manual check and the
  follow-ups go to the lead in the end message.
- **5.27 record** comes first, a chain (`merge_after` 5.27, declared): both edit `conventions.md`, the `task`,
  `sprint-close`, `batch` and `plan-batch` skills and `CLAUDE.md` → *Where things go*. This branch merges 5.27's pushed
  head in before its *ready*, keeping both, and moves 5.27's new rules where P2 says if any read as this repo's. 5.27
  says each push.
- **T5-140** (with T5-138, the `worktree` skill's local files) edits `plugin/skills/worktree/SKILL.md` first
  (`merge_after` T5-140, declared): this branch merges its pushed head in and keeps its wording. T5-140 says when.
- **Stays out of** `src/` but `src/main/workflow-plugin.test.ts`, `e2e/`, `tools/` and the roadmap.
- **Tests that drive what this reshapes:** `e2e/workflow-plugin.spec.ts` (the plugin passed to a session), run at
  the close; `src/main/workflow-plugin.test.ts`, which this branch owns in the batch.
- **Close:** every heavy run through `lockf -k /tmp/canopy-batch-8.lock <command>`, one at a time: `pnpm typecheck`,
  `pnpm lint`, `pnpm exec prettier --check` and `pnpm exec vitest related --run` on every changed file, then
  `pnpm e2e e2e/workflow-plugin.spec.ts`; never `pnpm check`, `ci:report` or `ci:local`. Then a push, the draft PR and
  `gate` with `kind: check` on the pushed head.

## Open questions

- Whether the trial's batch runs semi-auto or full-auto: settled when the walk is written, by what the batch's
  other checks need.

## Log

- 2026-12-18 — planned; seed: the [follow-ups brief](../../research/briefs/followups-design-brief.md), decisions 12
  and 13.
- 2026-12-18 — opened (planned 2026-12-18), in Session 1's batch; T5-135 folded in as P7 by the lead's boundary;
  `merge_after` 5.27 and T5-140 declared.
- 2026-12-18 — **P1, the review.** Every rule under `docs/workflow.md`'s headings (W: *Every skill*, B: *batch*, S:
  *sprint-close*, T: *task*, K: *worktree*) and every workflow lesson in `CLAUDE.md` (C), marked **generic** (moved
  to the place named), **repo's** (kept in its file, shorter) or **stale** (already in a skill, or contradicted by a
  later rule: removed). `CLAUDE.md`'s product rules are not in it (brief, decision 12). #164's eight examples are
  marked ①–⑧.

  | # | Rule | Mark | Where it goes |
  |---|---|---|---|
  | W1 | Sprint ids are `<phase>.<n>`, no deeper ids | repo's | stays |
  | W2 | `api.ts`, the preload and `main/index.ts`: a block of one's own at each end | repo's ⑤ | stays (the list); the generic rule, an owner for each file every branch adds to, is conventions' new table row and `batch` step 1 |
  | W3 | `styles.css`: rules beside their component's, never at the end | generic part ⑤ | `batch` step 1 *Order* (each adds beside its kin); the file stays |
  | W4 | `e2e/`, its helpers and the fake `claude` get an owner | generic part ⑤ | `batch` step 1 (tests, their helpers and fakes); the paths stay |
  | W5 | The e1 harness's four check lists: one owner or an order | repo's | stays, shorter |
  | W6 | A UI change looked at in the built app, by a task and a sprint | repo's | stays (the `task` skill's close already names a look in the running app where the repo asks) |
  | W7 | Dark screenshots only | repo's | stays |
  | W8 | Decision records are the ADRs | repo's | stays |
  | B1 | The train's gate is `pnpm ci:report --train` | repo's | stays; with no repo gate named, `batch` step 5's default (P7) |
  | B2 | A worker's close: narrowed checks on every changed file, data and styles included; the test runner's config runs the whole unit suite; the whole check once, in the train's gate | generic ① | conventions, *A worker's close in a batch*; `task` close step 2 and `sprint-close`'s batch step 4 point there; the commands stay |
  | B3 | A change that may differ on Linux runs the Linux check before *ready* | generic part | conventions, *A worker's close*; `batch` step 1's boundary; the command stays |
  | B4 | A failing test is the branch's until it fails without it | generic | conventions, *A worker's close* |
  | B5 | A Markdown-only commit after a passed check runs only the format check | generic ② | conventions, *A worker's close*; the command stays |
  | B6 | The lead decides whether a worker runs the full e2e | stale | `batch` step 1 already says it |
  | B7 | One heavy run at a time, through the lock; no CPU burners | generic ③, mostly stale | `batch` step 1 *Load* had it; "a loop takes the lock for one run at a time" and the stubbed clock added; the lock's path stays |
  | B8 | The lead's own runs go through the lock too | generic ③ | `batch` step 1 *Load* |
  | B9 | `touches` names files, not folders | generic | conventions, *What the plan looks like*, the sprint file |
  | B10 | A boundary names the files the lead found in the code | generic ④ | `batch` step 1 |
  | B11 | A branch a later one needs messages that branch itself | stale | `batch` step 3 already says it |
  | B12 | A check and what follows are chained with `&&` | generic ⑥ | conventions, *Rules every skill keeps* |
  | B13 | The lead reads the sessions' transcripts when Canopy looks wrong | generic part | `batch`, *The lead's part*; `pnpm transcript` stays |
  | B14 | The lead's `plan-<date>` in a worktree; the lead in the main checkout | stale, mostly | `batch` step 2 has it; the reason (the maintainer's `pnpm dev`) stays |
  | B15 | The merge in order with a fetch after each; the Linux half's one rerun on timeouts | stale; repo's | `batch` step 6 has the order; the rerun stays |
  | B16 | A branch that merged another train branch in is checked for *mergeable* once the earlier ones merged | generic ⑦ | `batch` step 6 |
  | B17 | The batch's mode is the user's tick; the lead never asks | stale ⑧; repo's | `batch` step 2 already says "never ask"; this repo's semi-auto default stays |
  | B18 | The batch's manual checks are one row, walked after the merge | stale | `batch` step 1 |
  | B19 | A skills sprint in a batch checks before its merge only what needs it open | stale; repo's | `sprint-close`'s batch step 5 has it; the `--plugin-dir` form stays |
  | B20 | The retro against the batch-flow brief, in `docs/batches/` | repo's | stays |
  | S1 | The check before a close is `pnpm check`; packaging runs `dist` | repo's | stays, moved to *Every skill* with T1 |
  | S2 | In a batch the close is `pnpm check` and its e2e | stale | contradicted by B2 (2026-12-14); removed |
  | S3 | A skills sprint's fresh read: `claude -p`, a small model, read-only tools, no stdin, no Canopy variables, `~/.claude.json`'s keys | generic part | `sprint-close` step 7; the plugin folder and model stay |
  | S4 | Licence notices in the build | repo's | stays |
  | S5 | The gate is `pnpm ci:report`, once, before the close | repo's | stays, shorter; the order is `sprint-close` steps 4 and 14 |
  | S6 | A PR from a branch of this repo starts no GitHub job | repo's | stays |
  | S7 | The CI box and Tests filled in the close itself | stale | `sprint-close` step 9 |
  | S8 | The Markdown-only exception | stale; repo's | `sprint-close` step 14 has the rule; the script's part is in S5 |
  | T1 | Before `close`'s PR: `pnpm check`, packaging | repo's | merged into *Every skill* |
  | T2 | In a batch, `close` runs `pnpm check` | stale | contradicted by B2; removed |
  | T3 | The gate before the done row | repo's | stays (the commands); the order is `task` close steps 5 and 6 |
  | K1 | Install, `.canopy/setup.sh`, Canopy's links | repo's | stays as it was (T5-140's area) |
  | K2 | Side by side: temporary data folders, never `pnpm dev` | repo's | stays |
  | K3 | A task in its worktree runs `pnpm check` | stale | *Every skill*'s check and `task`'s close |
  | C1 | *Where things go*: tasks, sprints, ADRs, interviews, issues, workflow changes, no auto-memory | repo's | stays |
  | C2 | *Workflow*: the plugin's skills, `docs/workflow.md` wins | repo's | stays |
  | C3 | Branch names for sprints, tasks and planning; merge style | repo's | stays |
  | C4 | In Canopy, the merge order and the train | stale, mostly | `batch`; a short pointer stays |
  | C5 | A branch is merged when its PR is | stale | conventions, *Reading state* |
  | C6 | Reading state reads every open branch | stale | conventions |
  | C7 | Each branch its own rows; the lead's alone in a batch | stale | conventions |
  | C8 | Worktrees only when two sessions work at once | stale | `worktree` |
  | C9 | Commits when asked; a worker with no ask | repo's | stays, shorter |
  | C10 | Push, PRs, merge only when asked; full-auto's `merge` | repo's | stays |
  | C11 | Trial-merge before bringing `main` in; fetch again before the merge | generic | `sprint-close` step 2 (`task` close step 2 points to it); a pointer stays |
  | C12 | A shared type's changed meaning greps every open branch | generic | conventions, *Reading state*; a pointer stays |
  | C13 | Switch branches only clean; never stash | stale | conventions, *Rules every skill keeps* |
  | C14 | `pnpm check`; read a check's exit code | repo's; generic part | the exit code to conventions, *Rules*; the command stays |
  | C15 | `ci:local`, `ci:report`, the Markdown-only skip, CI on GitHub | repo's | stays |
  | C16 | Check *mergeable* before waiting on a PR's runs | stale | `task` close step 5, `sprint-close` step 4 |
  | C17 | In a batch the gate is the train's; a worker's narrowed checks | repo's; generic part | B2's place; a pointer stays |
  | C18 | Tests: Vitest, e2e, no retries, budgets, a real key, hover effects | repo's | stays |
  | C19 | A test of a fix fails with the fix out | generic | conventions, *Rules*; stays in *Toolchain* with its history |
  | C20 | Values crossing main and the window; one spec without `--`; full e2e for a light's meaning; the state rule; upgrades | repo's | stays |
  | C21 | Propose, then act; `AskUserQuestion` | stale | conventions, *Rules*; one line stays with the worker's go-ahead |
  | C22 | Spike before deciding; a static page with a switcher; a private artifact; three or four variants | generic | `sprint-start` step 6; the Playwright and `.look/` parts stay |
  | C23 | Read the reference before building on a tool | generic | `sprint-start` step 6 |
  | C24 | Trials: smallest first, read saved runs, never write what every session reads, the exact form shipped, only an inbox it started | generic part | `sprint-start` step 6; e1's saved runs, `~/.claude.json` and the inbox stay |
  | C25 | Trial while planning; a CLI's positional argument behind a flag | stale; repo's | `sprint-start` step 6 had the first; the second stays |
  | C26 | Stub native dialogs; a new way into a view | repo's | stays |
  | C27 | A manual check: prepared, walked, verified; settings named; a walk page; *Editor*; no close timing; a step that changes later ones last; read from what it left behind | generic part | `sprint-close` step 5; `canopy-e1/`, Canopy's settings, the sidebar's buttons, session numbers and `pnpm transcript` stay |
  | C28 | In a batch, manual checks are one row after the merge | stale | `batch` step 1; one line stays |
  | C29 | A UI change looked at in the built app; never touch the maintainer's Canopy; real tools; signals; the fake; keys; trust; skills on the branch's copy | repo's | stays |
  | C30 | Dates absolute; propose a fix when a mistake repeats | stale; repo's | conventions has dates; the second stays |

- 2026-12-18 — **P2 and P7**: the generic rules placed as the table says; T5-135's two gaps worded for any repo:
  `batch` step 5 names the gate when the repo's rules name none (the whole check, end-to-end tests included, on the
  train's commit in a clean detached worktree, and CI where a run reaches it; proposed once and offered for the
  repo's rules), and `sprint-start`'s batch step says the draft PR opens at the close. Conventions' table of rules
  gains *The gate* and *Files every branch adds to*.
- 2026-12-18 — **P3**: `docs/workflow.md` 188 → 99 lines, `CLAUDE.md` 438 → 373, its product rules unchanged; 100 and
  378 once 5.27 and T5-140 were merged in (5.27's *Where things go* bullet, T5-140's *worktree* lines).
- 2026-12-18 — **P4**: `workflow-plugin.test.ts`'s guard now reads each plugin file by line and names `file:line`:
  `pnpm`, `ci:report`, `canopy-e1`, `e2e/`, this repo's code, `.canopy/` and its own docs fail outside a line marked
  as an example (`for example`, `e.g.` or `such as` on it or the line before, or three tools' commands); a dated
  rule, `CANOPY_` and a home folder fail anywhere. A planted `` Then run `pnpm ci:report` on the pushed head. `` at
  the end of `skills/task/SKILL.md` failed it with `skills/task/SKILL.md:233 pnpm` and `… ci:report`; removed.
- 2026-12-18 — **P5**: the trial repo is *quill*, under the e1 harness's `canopy-e1/` (no other walk repo starts
  with q): `git init -b main`, a `pyproject.toml` with pytest as a dev dependency (`uv sync`), one helper
  (`collapse_spaces`) and its tests, a `CLAUDE.md` of four lines (`uv run pytest` runs the tests; no workflow rules),
  a GitHub Actions CI running `uv run pytest` on a push to `main` and on PRs, and `docs/roadmap.md` in Canopy's format
  with three ⚪ tasks (T1-1 `slugify`, T1-2 `word_count`, T1-3 `title_case`); no `docs/workflow.md`. Its origin is a
  private throwaway GitHub repo, `quill-canopy-trial`, made with `gh repo create --private`.
- 2026-12-18 — **P6, the task trial**: a session started with `claude -p` in *quill*, with this branch's
  `--plugin-dir`, `claude-sonnet-5-5`, tools limited to reading, editing, `git`, `gh` and `uv`, no input, and none
  of Canopy's or the parent session's environment variables; four turns: `/canopy:task start T1-1` (it stopped on
  `main` and offered a branch here or `/canopy:worktree`), "create the branch here", "go ahead", and
  `/canopy:task close T1-1`. It found `uv run pytest` as the check in the repo's `CLAUDE.md` before any edit, read
  `conventions.md`, cut `task-t1-1-slugify` from `origin/main`, marked the row 🟡, proposed and waited, then
  committed, pushed, opened draft PR #1, checked *mergeable*, watched CI's `test` job pass on the head, committed the
  🟢 row with a Changelog entry, and marked the PR ready; it merged nothing. Its transcript's 39 tool calls and its
  text hold no `pnpm`, `ci:report` or `e2e/`. `~/.claude.json`'s keys were the same before and after. Seen: after the
  🟢 row's push it ran `uv run pytest` and didn't watch CI on that commit, as the skill lets "a repo that lets such
  a push through on its check alone" do, though this repo's rules don't say so (a follow-up).

- 2026-12-18 — 5.27's head `b24d856` merged in: one conflict in `conventions.md`, two sections added at one place,
  both kept; its new rules are all generic, so none moved. **P8**: T5-145 folded in by the lead; the five-line cap in
  `batch`'s Rules names the messages it covers and the worker's end message as its one exception.
- 2026-12-18 — T5-140's head `87e4d7e` merged in, no conflict, its `worktree` skill and `docs/workflow.md` wording
  kept; the stale K3 bullet, restored with that section, removed.

## Close

- **Outcome:** the workflow rules any repo needs are in the plugin: `conventions.md` gains *A worker's close in a
  batch*, *The gate* and *Files every branch adds to* in its table of rules, and five rules every skill keeps;
  `batch`, `sprint-start`, `sprint-close` and `task` gain the lessons their steps need (the Log's review, rule by
  rule). `docs/workflow.md` keeps only this repo's rules (188 → 100 lines, T5-140's merged in), `CLAUDE.md` its own lessons and pointers
  (438 → 378 lines, 5.27's merged in; its product rules unchanged). `workflow-plugin.test.ts` guards the skills' words by line. T5-135's
  two gaps are closed (P7), and T5-145's (P8). In a throwaway Python repo, *quill*, `/canopy:task` started and closed a task with
  `uv run pytest` and GitHub found from the repo (P6). 5.27's head is merged in, keeping both.
- **Tests:** the worker's close, through the batch's lock, on the 17 files changed since `origin/main` (5.27's
  merged in): `pnpm typecheck` 0, `pnpm lint` 0, `pnpm exec prettier --check` 0, `pnpm exec vitest related --run`
  76 passed in 3 files, `pnpm e2e e2e/workflow-plugin.spec.ts` 1 passed (4.9 s). The guard failed once with a
  planted line (the Log). The train's gate is the lead's.
- **Manual verification:** P6's task trial passed before the merge (the Log). The batch half of the brief's *Trial*
  criterion needs the built app and goes to the lead for the batch's manual-check row: *quill* listed in Canopy with
  *Workflow plugin* on, `/canopy:batch T1-2 T1-3` run to merge with one gate, its steps finding `uv run pytest` and
  GitHub themselves, and no `pnpm`, `ci:report` or `e2e/` in any session's transcript. T1-1's PR #1 is open, ready,
  and unmerged.
- **Decisions recorded:** none; the brief's decisions 12 and 13 hold.
- **Retro:** the fresh read (`claude -p`, `claude-haiku-5-5`, read-only tools, this branch's plugin) answered its
  twelve checks from the right lines and found two gaps between the skills (conventions' default gate left out the
  end-to-end tests that `batch`'s names; `sprint-close`'s batch step 14 didn't name a docs-only close's format
  check), both fixed. Of the review's 72 rules, 23 were marked generic in whole or part, 34 this repo's in whole or part, and 24 stale in whole or part: already in a skill, or contradicted by a later rule
  (S2 and T2 still said a worker runs `pnpm check`, which B2 replaced on 2026-12-14). The trial cost four turns and
  found no `pnpm` anywhere; its one gap (below) is in how a skill reads a repo with no rule for a docs-only push.
- **Deferred:** none of the Plan. One follow-up, to the lead: after the 🟢 row's push, a repo whose rules don't say
  whether a docs-only push needs the gate again got the check alone, with CI on that commit unwatched (P6's trial).
- **Deviations:**
  ```yaml
  - action: reshape
    target: T5-135
    change: 🟢, folded into 5.28 (P7)
    rationale: the lead's boundary folded it in; both gaps worded for any repo
  - action: reshape
    target: T5-145
    change: 🟢, folded into 5.28 (P8)
    rationale: the lead folded it in mid-batch; the cap names what it covers, for any repo
  - action: add
    target: a follow-up, no id
    change: the default for a docs-only push after a passed gate, in conventions' table of rules
    rationale: P6's trial, task close step 6
  ```
- **Next hint:** the batch walk's *quill* half (the batch of two tasks) is the brief's last *Trial* criterion.

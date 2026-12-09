---
sprint: "5.9"
phase: 5
title: Start a plan for a repo
status: in-progress
planned: 2026-12-09
opened: 2026-12-09
closed:
branch: sprint-5.9-plan-init
base: main
depends_on: []
touches:
  - plugin/skills/plan-init/
  - plugin/README.md
  - src/main/plans/
  - src/main/workflow-plugin.test.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/main/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/README.md
  - README.md
  - docs/guide.md
  - docs/plan-format.md
issues: []
---

# Sprint 5.9 — Start a plan for a repo

- **Phase:** 5 — Plans
- **Artifact:** a `/canopy:plan-init` skill in the workflow plugin that drafts a roadmap in Canopy's plan format
  from what a repo already has, and a tab in *Plans* for every repo, where one with no plan shows "No plan yet" and
  *Start a plan*, which starts a session with the skill typed
- **Goal:** a repo with no plan gets a readable first plan in one session, without the user writing the format by
  hand.
- **Seed:** the maintainer's comments, 2026-12-09: "Maybe we need a canopy skill that creates a roadmap file from a
  current repo?"; skill plus empty state (maintainer, 2026-12-09)

## Plan

- [ ] **P1 Trial at the opening, with the skill as shipped** (`CLAUDE.md`: the exact form; a skill change checked in
  a throwaway repo that carries the branch's copy): a draft `plan-init` skill with the real `claude` (Haiku) and
  `--plugin-dir` in two throwaway repos, one small app with a README and TODOs and one with almost nothing. Recorded
  in the Log: what it read, the questions it asked, whether the file it wrote reads in *Plans* with no "couldn't
  read" rows, and that it committed nothing
- [ ] **P2 The skill** (`plugin/skills/plan-init/SKILL.md`), generic as the plugin's others:
  - takes an optional path, `docs/roadmap.md` by default, and refuses when a file is already there, pointing at
    `/canopy:task` and `/canopy:sprint-plan`;
  - reads what the repo has: README, docs, package files, open TODO and FIXME notes, recent history, and open issues
    through `gh` or `glab` when they're logged in;
  - proposes phases and a first set of tasks and asks at most one round of questions (`AskUserQuestion`);
  - writes the roadmap in the format (`docs/plan-format.md`): Phase overview, Execution queue, each phase's Sprints
    and Tasks tables, Deferred, Changelog; no sprint files unless the user asks;
  - asks before writing, commits nothing, and ends by saying how to turn on *Plan source* for the repo
- [ ] **P3 A tab per repo in *Plans*:** every repo Canopy knows gets a tab, not only those with a plan source on
  (maintainer, 2026-12-09). A repo with no source shows "No plan yet" and, below it, its *Issues* section as a repo
  with a plan does (5.8's Next hint). The empty state that sends the user to Settings goes
- [ ] **P4 *Start a plan*:** shows in the "No plan yet" tab of a repo with no source whose default path has no file,
  and in the tab of a repo whose source is on but whose file is missing (typed with that path). It opens a session in
  the repo's own folder (maintainer, 2026-12-09) with `/canopy:plan-init` typed by main, not sent. With the repo's
  *Workflow plugin* off, it says the skill needs it and offers to turn it on, then starts the session (maintainer,
  2026-12-09)
- [ ] **P5 After the skill writes:** a repo with no source whose default file has the format's headings shows, in
  its tab, the offer to turn on *Plan source* that Settings shows today (5.1), within 2 s of the file appearing;
  one click turns it on and the tab shows the plan
- [ ] **P6 `pnpm e1 checks`' `plugin-loads`** counts the new skill (`CLAUDE.md`: a sprint that depends on a trial adds
  its check); its row in the e1 harness README's checks table, after T1-14 adds that table
- [ ] **P7 The docs** list `/canopy:plan-init` and *Start a plan*: the plugin's README, the README, the guide's
  *Plans* and *The workflow plugin*, and `docs/plan-format.md`'s *Keeping a plan in the format*

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] The plugin's skill parses and is listed (`workflow-plugin.test.ts`); `pnpm e1 checks --only plugin-loads`
  passes with it
- [ ] `plans-view.test.ts`: which tab shows the plan, "No plan yet" with *Start a plan*, the *Plan source* offer, or
  a missing file with *Start a plan*
- [ ] Main: a start with the plan-init flag types `/canopy:plan-init` (with the path when the source is on) only for
  a listed repo with the plugin on; refused otherwise
- [ ] e2e (`plans.spec.ts`, fake `claude`): a repo with no plan has a tab with *Start a plan*; with the plugin off the
  click offers to turn it on, and after it a session starts in the repo's folder with `/canopy:plan-init` typed, not
  sent; a roadmap written then shows the *Plan source* offer, and its click shows the plan

### Manual verification
- [ ] In a throwaway repo: *Start a plan*, turn the plugin on, Enter, answer the questions: a `docs/roadmap.md` that
  *Plans* offers to turn on and then reads with no "couldn't read" rows, and nothing committed
- [ ] In a repo with a plan: `/canopy:plan-init` refuses and points at `/canopy:task`

## Parallel work

5.8 issues, which the planned file named, merged on 2026-12-09 (#40); its *Issues* section is now below the plan in
`PlansView.tsx`, and P3 puts it under the "No plan yet" tab too.

Running beside 5.9, each in its own worktree, all cut from `main` at `c352862`: **5.6 messages**, **2.14
seen-light**, **T5-8** (with T5-4) plans race, **T2-22** flaky Linux link test, **T2-26** autocompact env, **T1-14**
e1 README table. Who owns what (from the maintainer's planning session):

- **T5-8 merges before 5.9.** It owns `src/main/plans/service.ts` and its test, and `e2e/plans.spec.ts`, while it
  fixes `#readAll` taking signatures after reading. 5.9's main code goes in `src/main/plans/` outside `service.ts`'s
  read path; `main` comes in before 5.9 touches `plans.spec.ts`. T5-8 also checks T5-4's start-from-plan test, which
  P3 reshapes: once every repo has a tab, a test that picks the first tab or counts tabs needs the repo named, and
  5.9 rewrites it in the merge.
- **`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`:** 5.9's additions in one block of its own at
  the end, commented "sprint 5.9"; 5.6 does the same. The one exception is a field on `StartSessionRequest` beside
  5.8's `issue`, which main reads to type the prompt; tell 5.6 if it adds one there too.
- **`tools/e1-harness/src/checks.ts` and `e2e/fake-agent/`:** additive only (5.6 and 2.14 touch them too). T1-14 owns
  `tools/e1-harness/README.md`'s checks table; 5.9 adds its row after T1-14 merges.
- **`PlansView.tsx`, `plans-view.ts` and the plans styles** are 5.9's in this batch. 2.14 edits `App.tsx`,
  `styles.css` and `README.md` too: 5.9's edits there stay in the *Plans* parts (the view's props, `.plans-*` rules,
  the README's *Plans* and plugin lines).
- **2.14 changes the light after a finished turn:** once it merges, that light is no longer `idle`, so an e2e wait
  for `data-light="idle"` after a turn breaks. 2.14 rewrites the existing waits. A new 5.9 step that waits for a
  turn to end asks 2.14's session which value to wait for, or is fixed when `main` comes in after 2.14 merges. P4's
  e2e step needs no such wait: it checks the typed prompt, and no turn is run.

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (skill plus the "No plan yet" state,
  maintainer).
- 2026-12-09 — opened (planned 2026-12-09), in worktree mode beside 5.6, 2.14, T5-8, T2-22, T2-26 and T1-14. The open
  questions settled (maintainer): every repo gets a tab in *Plans*, so a repo with no plan has a place to show; with
  the plugin off, *Start a plan* offers to turn it on; the session runs in the repo's own folder. The file reshaped
  for it: P3 is the tab per repo, P5 brings 5.1's *Plan source* offer into the tab, and the touches gain `App.tsx`,
  the e1 README and the guide.

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**

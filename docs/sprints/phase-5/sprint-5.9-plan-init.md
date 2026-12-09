---
sprint: "5.9"
phase: 5
title: Start a plan for a repo
status: closed
planned: 2026-12-09
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-5.9-plan-init
base: main
depends_on: []
touches:
  - plugin/skills/plan-init/
  - plugin/README.md
  - plugin/reference/conventions.md
  - src/main/plans/
  - src/main/workflow-plugin.test.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/main/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/TerminalPane.tsx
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

- [x] **P1 Trial at the opening, with the skill as shipped** (`CLAUDE.md`: the exact form; a skill change checked in
  a throwaway repo that carries the branch's copy): a draft `plan-init` skill with the real `claude` (Haiku) and
  `--plugin-dir` in two throwaway repos, one small app with a README and TODOs and one with almost nothing. Recorded
  in the Log: what it read, the questions it asked, whether the file it wrote reads in *Plans* with no "couldn't
  read" rows, and that it committed nothing
- [x] **P2 The skill** (`plugin/skills/plan-init/SKILL.md`), generic as the plugin's others:
  - takes an optional path, `docs/roadmap.md` by default, and refuses when a file is already there, pointing at
    `/canopy:task` and `/canopy:sprint-plan`;
  - reads what the repo has: README, docs, package files, open TODO and FIXME notes, recent history, and open issues
    through `gh` or `glab` when they're logged in;
  - proposes phases and a first set of tasks and asks at most one round of questions (`AskUserQuestion`);
  - writes the roadmap in the format (`docs/plan-format.md`): Phase overview, Execution queue, each phase's Sprints
    and Tasks tables, Deferred, Changelog; no sprint files unless the user asks;
  - asks before writing, commits nothing, and ends by saying how to turn on *Plan source* for the repo
- [x] **P3 A tab per repo in *Plans*:** every repo Canopy knows gets a tab, not only those with a plan source on
  (maintainer, 2026-12-09). A repo with no source shows "No plan yet" and no *Issues* section: the issues brief's
  rule from 5.8 stands, and *Start a plan* is the way in (maintainer, 2026-12-09). The empty state that sends the
  user to Settings goes
- [x] **P4 *Start a plan*:** shows in the "No plan yet" tab of a repo with no source whose default path has no file,
  and in the tab of a repo whose source is on but whose file is missing (typed with that path). It opens a session in
  the repo's own folder (maintainer, 2026-12-09) with `/canopy:plan-init` typed by main, not sent. With the repo's
  *Workflow plugin* off, it says the skill needs it and offers to turn it on, then starts the session (maintainer,
  2026-12-09)
- [x] **P5 After the skill writes:** a repo with no source whose default file has the format's headings shows, in
  its tab, the offer to turn on *Plan source* that Settings shows today (5.1), within 2 s of the file appearing;
  one click turns it on and the tab shows the plan
- [x] **P6 `pnpm e1 checks`' `plugin-loads`** counts the new skill (`CLAUDE.md`: a sprint that depends on a trial adds
  its check); its row in the e1 harness README's checks table, after T1-14 adds that table
- [x] **P7 The docs** list `/canopy:plan-init` and *Start a plan*: the plugin's README, the README, the guide's
  *Plans* and *The workflow plugin*, and `docs/plan-format.md`'s *Keeping a plan in the format*

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] The plugin's skill parses and is listed (`workflow-plugin.test.ts`); `pnpm e1 checks --only plugin-loads`
  passes with it
- [x] `plans-view.test.ts`: which tab shows the plan, "No plan yet" with *Start a plan*, the *Plan source* offer, or
  a missing file with *Start a plan*
- [x] Main: a start with the plan-init flag types `/canopy:plan-init` (with the path when the source is on) only for
  a listed repo with the plugin on; refused otherwise
- [x] e2e (`plans.spec.ts`, fake `claude`): a repo with no plan has a tab with *Start a plan*; with the plugin off the
  click offers to turn it on, and after it a session starts in the repo's folder with `/canopy:plan-init` typed, not
  sent; a roadmap written then shows the *Plan source* offer, and its click shows the plan

### Manual verification
- [x] In a throwaway repo: *Start a plan*, turn the plugin on, Enter, answer the questions: a `docs/roadmap.md` that
  *Plans* offers to turn on and then reads with no "couldn't read" rows, and nothing committed. Passed on `main`
  (2026-12-09, maintainer, T5-12)
- [x] In a repo with a plan: `/canopy:plan-init` refuses and points at `/canopy:task`. Passed on `main` (2026-12-09,
  maintainer, T5-12)

## Parallel work

5.8 issues, which the planned file named, merged on 2026-12-09 (#40); its *Issues* section is below the plan in
`PlansView.tsx`, and stays off a tab with no plan source (the issues brief's rule from 5.8).

Running beside 5.9, each in its own worktree, all cut from `main` at `c352862`: **5.6 messages**, **2.14
seen-light**, **T5-8** (with T5-4) plans race, **T2-22** flaky Linux link test, **T2-26** autocompact env, **T1-14**
e1 README table. Who owns what (from the maintainer's planning session):

- **T5-8 merges before 5.9.** It owns `src/main/plans/service.ts` and its test while it fixes `#readAll` taking
  signatures after reading; 5.9 stays out of `service.ts`'s read path (`#readAll` and the signatures) until it
  merges. T5-8 leaves `e2e/plans.spec.ts` unchanged (told 2026-12-09), so that file is 5.9's with no ordering. P3
  reshapes T5-4's start-from-plan test there: once every repo has a tab, a test that picks the first tab or counts
  tabs names its repo.
- **`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`:** 5.9's additions in one block of its own at
  the end, commented "sprint 5.9"; 5.6 does the same. The one exception is a field on `StartSessionRequest` beside
  5.8's `issue`, which main reads to type the prompt; tell 5.6 if it adds one there too.
- **`tools/e1-harness/src/checks.ts` and `e2e/fake-agent/`:** additive only (5.6 and 2.14 touch them too). T1-14 owns
  `tools/e1-harness/README.md`'s checks table; 5.9 adds its row after T1-14 merges.
- **`PlansView.tsx`, `plans-view.ts` and the plans styles** are 5.9's in this batch. 2.14 edits `App.tsx`,
  `styles.css` and `README.md` too: 5.9's edits there stay in the *Plans* parts (the view's props, `.plans-*` rules,
  the README's *Plans* and plugin lines).
- **2.14 changes the light after a finished turn:** once it merges, that light is no longer `idle`, so an e2e wait
  for `data-light="idle"` after a turn breaks: a seen finished turn's light is `seen` (told 2026-12-09); waits
  before any turn stay `idle`. 2.14 rewrites the existing waits; a new 5.9 wait after a turn becomes `seen` when
  `main` comes in after 2.14. P4's e2e step needs no such wait: it checks the typed prompt, and no turn is run.
  2.14 also gives `SessionEntry` a required `hasTurn: boolean`, set in `sessionRequested`'s entry a few lines above
  5.9's `planInit` spread (told 2026-12-09): git keeps both sides. 5.9 adds no `SessionEntry` literal of its own, only
  an optional field; any it adds later needs `hasTurn: false`, and typecheck names each.

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (skill plus the "No plan yet" state,
  maintainer).
- 2026-12-09 — opened (planned 2026-12-09), in worktree mode beside 5.6, 2.14, T5-8, T2-22, T2-26 and T1-14. The open
  questions settled (maintainer): every repo gets a tab in *Plans*, so a repo with no plan has a place to show; with
  the plugin off, *Start a plan* offers to turn it on; the session runs in the repo's own folder. The file reshaped
  for it: P3 is the tab per repo, P5 brings 5.1's *Plan source* offer into the tab, and the touches gain `App.tsx`,
  the e1 README and the guide.
- 2026-12-09 — **P1 trial**, real `claude` 2.1.340 (Haiku), the branch's `plugin/` loaded with `--plugin-dir`, the
  draft `plugin/skills/plan-init/SKILL.md` as it ships, typed as `/canopy:plan-init` and sent. Two throwaway repos in
  stable folders under `canopy-e1/`, neither with a remote; the user's own permission mode (auto). About four turns.
  - **Listed** as `/canopy:plan-init (canopy)` with its description in the `/` list.
  - **A small app** (a Node CLI: README with a *Planned* list, `package.json`, three TODOs and a FIXME, three
    commits): it read `conventions.md`, the README, package file, sources, the notes and the log, and said there was
    no remote so no issues. It proposed three phases (the first 🟡) and five tasks, one per note, the README's plans
    folded in; no sprints, nothing deferred. One round of two questions (`AskUserQuestion`, recommended first), then
    a separate yes before writing `docs/roadmap.md`, naming the path. Its hand-over named *Plans*' offer, the Settings
    path, `/canopy:task`, `/canopy:sprint-plan` and `/canopy:commit-message`.
  - **A near-empty repo** (`# scratch` and a one-line `main.py`): it didn't invent work. Its one question offered an
    empty skeleton (recommended), *I'll describe the work* or no plan; the skeleton is one 🟡 phase with every table
    empty but its header.
  - **Both files read clean** through Canopy's own `parseRoadmap`: no problems, and `looksLikeCanopyFormat` true, so
    5.1's offer to turn on *Plan source* shows. **Nothing committed** in either (`git log`, `git status`: only
    `docs/` untracked). The model wrote task notes such as `` `src/count.js` FIXME `` into `Source`, which the format
    leaves free.
  - **Refusal:** after `/clear`, `/canopy:plan-init` in the repo with its new roadmap named the file, left it
    untouched and pointed at `/canopy:task` and `/canopy:sprint-plan`.
  - `~/.claude.json`'s top-level keys unchanged; `projects` gained the two trial folders' trust, as expected. The
    trial's driver (`.look/`) and the two `docs/` folders were deleted after.
- 2026-12-09 — T5-8 leaves `e2e/plans.spec.ts` alone (canopy-b3): it is 5.9's with no ordering; `service.ts`'s read
  path stays T5-8's until it merges.
- 2026-12-09 — **P2–P5 built.** The skill as trialled, plus `conventions.md` pointing a repo with no roadmap at it.
  Main: `src/main/plans/init.ts`, what a repo's plan path holds (`noPlanState`: the source's path when on, else the
  default; `format`, `other` or `none`) and the prompt (`/canopy:plan-init`, with a source's other path), typed only
  in the repo's own folder with its plugin on; a `planInit` flag on `StartSessionRequest` beside 5.8's `issue`,
  carried through `model.ts` and `TerminalPane.tsx` as `issue` is (2.14 told: three lines beside `issue` in
  `model.ts`); one call, `noPlanState`, in a 5.9 block. A source that's on and finds its file again asks the service
  to read now (its public `refresh`), so `service.ts` is untouched. The window: a tab per repo whose folder is there;
  "No plan yet" with *Start a plan*, the plugin offer (*Turn on and start*), *Turn on Plan source*, or a file not in
  the format with *Plan source…*; a source whose file is missing gets *Start a plan* too when nothing is at its
  path; the tab asks main every second while it shows. `plans.spec.ts`' first test now opens on the repo's tab (the
  old "No repo has a plan source yet" and *Open Settings* went) and turns the source on from Settings' sidebar
  button; a new test walks *Start a plan* to the plan. `pnpm check` passed (773 unit tests); `plans.spec.ts` 4 of 4.
- 2026-12-09 — looked at in the built app (hidden window, fake `claude`): the three no-plan states, the plugin offer,
  the session with `/canopy:plan-init` typed, and the offer after a roadmap appeared, switching from the session to
  *Plans* and back. A tab looked unselected in a shot taken within the buttons' 0.12 s transition; settled, it's
  right. Once in ~15 runs the first open of *Plans* didn't show a source-on repo's plan within 5 s: T5-4's symptom,
  told to the batch's coordinator for T5-8; not reproduced with capture on.
- 2026-12-09 — **correction to P3** (maintainer): a tab with no plan source shows no *Issues* section. The opening
  had read 5.8's Next hint as putting it there, against the issues brief's amendment in 5.8 ("no section for now;
  5.9's *Start a plan* is its way in"); the brief stands. `PlansView.tsx` shows the section only with a source on, and
  the e2e test asserts there's none under "No plan yet".
- 2026-12-09 — **P6, the check:** `plugin-loads` counts the skills the plugin ships (its `skills/` folders) rather than
  eight, and records how many (`canopyShipped`); a saved run from before is scored against eight. Live on 2.1.340:
  PASS, 9 listed of 9, the user's 14 skills and 32 MCP servers still loaded. Its row in the e1 README's table waits
  for T1-14. **P7:** the README, the plugin's README, the guide's *Plans* and *The workflow plugin*, and the plan
  format's opening name `/canopy:plan-init` and *Start a plan*.
- 2026-12-09 — `main` brought in (T1-14, #44; T5-11's row): a Changelog conflict, both kept. The e1 README's
  `plugin-loads` row now says it lists every skill the plugin ships, nine since 5.9; no scenario was added, so the
  count of scenarios stands. P6 done.

## Close

- **Outcome:** a repo with no plan gets one from a session. The workflow plugin has a ninth skill,
  `/canopy:plan-init` (`plugin/skills/plan-init/SKILL.md`): it reads what the repo has, proposes phases and tasks,
  asks one round of questions, writes the roadmap in the plan format after a yes, refuses when a plan is there, and
  commits nothing. *Plans* has a tab for every repo (`PlansView.tsx`, `plans-view.ts`). One with no plan shows "No
  plan yet" and *Start a plan*, which opens a session in the repo's own folder with the skill typed by main, never
  sent, first offering to turn the repo's *Workflow plugin* on. Once a roadmap in the format is there, the tab offers
  *Turn on Plan source* within 2 s. A source whose file is missing gets *Start a plan* too. Main's side is
  `src/main/plans/init.ts` (`noPlanState`, the prompt) and a `planInit` flag on `StartSessionRequest`. `plugin-loads`
  in `pnpm e1 checks` counts the skills the plugin ships. The README, the plugin's README, the guide and the plan
  format name it. Branch `sprint-5.9-plan-init`, [PR #49](https://github.com/eyalalon171/canopy/pull/49).
- **Tests:** `pnpm ci:local` passed on the closing tree: 774 unit tests, 30 e2e. The P1 trial and `pnpm e1 checks
  --only plugin-loads` passed live on Claude Code 2.1.340 (9 of 9 skills listed). After `main` came in
  (T5-11, T5-8, T2-22, T4-8, T4-9, T2-26 and 2.14), `pnpm check` passed (802 tests), and `pnpm ci:report` on the PR's
  head `0f93e89` posted `ci:local (macOS)` success (`pnpm ci:local`, 2m43s) and `ci:local (Linux)` success (`pnpm
  check` in Docker, 1m51s), in the batch's merge order.
- **Manual verification:** deferred by the maintainer to after the merge, on `main`, as T5-12.
- **ADRs written:** none. ADR 0013 noted (the one read of a plan path now answers format, other file or nothing).
- **Retro:**
  - *Surprises* (observed; none chosen by the maintainer): 5.8's Next hint was read as putting *Issues* under a tab
    with no plan, against the issues brief's own note from 5.8, and corrected mid-sprint. The opening trial's skill
    worked as drafted on Haiku in both repos, with no rewrite. Once in ~15 look runs, the first open of *Plans* missed
    a repo's plan for 5 s, T5-4's symptom, passed to T5-8.
  - *Durable:* `/sprint-start` step 3, and the plugin's `sprint-start` skill: a Next hint is read against the briefs'
    dated notes, and when they seem to disagree the brief wins and the question goes to the maintainer before the
    Plan is written (applied).
- **Deferred:** the manual checks → T5-12.
- **Deviations:**
  ```yaml
  - action: add
    target: T5-12
    change: run 5.9's manual checks on main after the merge
    rationale: the maintainer deferred them to after the merge
  - action: reshape
    target: docs/research/briefs/plans-design-brief.md
    change: a dated note on decision 8, every repo has a tab and one with no plan offers Start a plan
    rationale: 5.9 changed where the view's tabs come from
  - action: reshape
    target: .claude/commands/sprint-start.md, plugin/skills/sprint-start/SKILL.md
    change: a Next hint is read against the briefs' dated notes; the brief wins
    rationale: the sprint's retro
  ```
- **Next hint:**

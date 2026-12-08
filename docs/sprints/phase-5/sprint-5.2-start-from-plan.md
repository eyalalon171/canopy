---
sprint: "5.2"
phase: 5
title: Start from the plan
status: closed
planned: 2026-12-08
opened: 2026-12-08
closed: 2026-12-08
branch: sprint-5.2-start-from-plan
base: main
depends_on: []
touches:
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/ShellPanel.tsx
  - src/renderer/src/styles.css
  - src/main/plans/
  - src/main/worktrees.ts
  - src/main/settings-store.ts
  - src/main/repo-store.ts
  - src/main/sessions.ts
  - src/main/shells.ts
  - src/main/index.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/index.ts
  - src/shared/api.ts
  - src/preload/
  - tools/e1-harness/src/checks.ts
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0009-creating-worktrees.md
  - docs/adr/0015-settings.md
  - docs/research/briefs/canopy-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 5.2 — Start from the plan

- **Phase:** 5 — Plans
- **Artifact:** in the *Plans* view, each sprint and open task row starts a session in one click: in a new worktree on
  the branch name the plan format gives it, in the repo's folder, or in the worktree already on that branch. The
  session's first prompt (`/sprint-start <id>` or a short task line) is typed and not sent. A new worktree Canopy makes
  runs the repo's setup script, when the repo has turned one on, in a *Setup* tab beside Claude.
- **Goal:** go from an item of the plan to a session working on it without retyping ids, branch names or prompts, in
  a worktree that's ready to work in.
- **Seed:** the [plans brief](../../research/briefs/plans-design-brief.md), step 2 (decision 9); 5.1's Next hint:
  the view's rows carry `data-sprint` and `data-task`, and the format already names their branches. The setup script
  is the [design brief](../../research/briefs/canopy-design-brief.md)'s decision 4, taken off hold for this sprint
  (maintainer, 2026-12-08, at the opening).

## Plan

- [x] **P1** A sprint row (planned, in progress or on hold, never done) and an open task row show a *Start* button on
  hover. A click starts a session in the item's default place (P3) with its prompt typed (P4). A row whose item
  already has a running session (on its branch, or started from it in this run) shows *Show session* instead, which
  selects that session and closes the view.
- [x] **P2** A right-click on the same rows opens a menu of every place:
  - a new worktree on the format's branch name: `sprint-<phase>.<n>-<slug>` for a sprint,
    `task-t<phase>-<n>-<slug>` for a task, the slug from the item's title, editable before it's made (ADR 0009);
  - the repo's own folder;
  - the existing worktree already on that branch, when there is one (offered first, and the default then).

  A branch that exists with no worktree is checked out in the new worktree rather than cut again.
- [x] **P3** **Defaults in Settings** (maintainer): app-wide, with a per-repo override, *Sprints start in* and
  *Tasks start in*, each *a new worktree* (the default for both), *the repo's folder* or *ask* (the P2 menu). ADR
  0015 amended.
- [x] **P4** **The typed prompt** (brief, decision 9):
  - a sprint: `/sprint-start <id>`;
  - a task: `Work on T<phase>-<n>: <task>`.

  **Main types it once the agent says the session is ready for input** (maintainer, 2026-12-08, from the opening
  trial; see Log), never on the session's first output: a new worktree first shows Claude Code's trust prompt, which
  drops typed text. Nothing is sent: nothing runs until the user presses Enter. The prompt is built by one function in
  `src/main/plans/`, whose command prefix 5.3 sets when a repo's *Workflow plugin* is on (`/canopy:sprint-start`, from
  5.3's trial).
- [x] **P5** **The adapter's ready signal** (ADR 0004): `AgentAdapter` gains a way to say a session is ready for input.
  Claude's: its registry entry (`~/.claude/sessions/<pid>.json`, the `status` ADR 0003 already reads) first seen,
  which appears only after the trust prompt is accepted. If the user answers *No, exit*, nothing is typed. ADR 0003
  noted (a new use of a field it already names).
- [x] **P6** Starting from an item uses the same main-side calls as *New session* and its worktree (ADR 0009). The
  window names the repo and the item's id; main finds the item in the repo's plan again and derives the branch name
  and the prompt there, so nothing the window sends becomes a branch name or a typed command unchecked.
- [x] **P7** The new session's row shows in the sidebar under its worktree, selected, with the view closed. The
  *Plans* row then shows *Show session* (P1).
- [x] **P8** **A per-repo setup script** (maintainer, 2026-12-08): Settings → repo → *Setup script*, off by default,
  a path inside the repo (e.g. `.canopy/setup.sh`) checked as *Plan source*'s path is (relative, no `..`, not under
  `.git`, no control characters), and at run time as an executable regular file inside the repo. Kept in `repos.json`.
- [x] **P9** **When it runs:** in every new worktree Canopy makes (from *Plans*, the *New session* dialog, or a repo
  set to *always*), never in a folder Canopy only found or the user added. The session's shell panel opens with a
  *Setup* tab that runs the script directly (no shell between Canopy and it), in the new worktree, with the repo's
  folder in `CANOPY_REPO_PATH`. Claude starts at the same time with its prompt typed, so the 10 s criterion holds; the
  tab shows the script's output and its exit code when it ends. Canopy itself links no files and assigns no ports:
  that is the script's work.
- [x] **P10** ADR 0009 amended (a worktree named by the plan's branch name, an existing branch checked out, the setup
  script); ADR 0015 amended (*start in* defaults, *Setup script*: what it may run); the design brief's decision 4 noted
  (the setup script off hold, Canopy linking nothing); `CLAUDE.md`'s *Settings run only what ADR 0015 names* names
  the setup script.
- [x] **P11** `docs/guide.md` describes starting from the plan, the two settings, and the setup script with an example
  (`pnpm install`, linking `.env` files from `$CANOPY_REPO_PATH`).

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [x] Unit: the branch name from a sprint and from a task, with a slug from a title with spaces, punctuation and
  non-ASCII; the default place from the settings (app-wide, per repo, *ask*); the typed prompt per kind, and with a
  prefix; main refuses an id that isn't in the repo's plan
- [x] Unit (`worktrees.test.ts`, real git): a new worktree on a branch that doesn't exist, and on one that exists
  with no worktree
- [x] Unit: the Claude adapter's ready signal from a registry entry appearing (a test registry folder); nothing typed
  when the session exits first
- [x] Unit: the setup script's path check, and its run-time check (a missing file, a link out of the repo, a file
  that isn't executable)
- [x] e2e (`e2e/plans.spec.ts`, fake `claude`): from a sprint row to a session in a new worktree on its branch name
  with `/sprint-start <id>` typed and not submitted; from a task row the same with the task line; right-click lists
  the places; a row with a running session shows *Show session*, which selects it. The fake `claude` writes a registry
  entry as the real one does (measured in this sprint's opening trial, cited in its comments)
- [x] e2e: a repo with a setup script on: a new worktree opens a *Setup* tab running it beside Claude, with its output
  and exit code; with it off, no tab
- [x] **Brief criterion (step 2):** from an item to a session with its prompt typed, in a new worktree, in two
  clicks and under 10 s (a timed e2e step, and the manual check below)
- [x] `pnpm e1 checks` gains **`ready-after-trust`** (CLAUDE.md: a sprint that depends on a trial adds its check): in
  a fresh folder the trust prompt shows and the registry entry stays missing, then the session ends without accepting
  (no trust written to the user's Claude Code config); in a trusted folder text typed on the entry's first `idle` lands
  in the input box intact. No tokens
- [x] **Keys with the real `claude`** (CLAUDE.md: a change to how keys reach a session): in the hidden window, start
  from an item in a trusted folder and in a new worktree, accept the trust prompt, read the screen: the prompt typed
  once, not submitted

### Manual verification

Deferred until 5.2 is on `main` (maintainer, 2026-12-08, at the close): **T5-3**.

- [ ] In this repo's *Plans* view, *Start* on a planned sprint: a worktree on `sprint-<id>-<slug>`, a session in it
  with `/sprint-start <id>` typed after the trust prompt is answered, within 10 s of the first click; Enter opens the
  sprint as `/sprint-start` does
- [ ] A task's *Start* with *Tasks start in* set to each of the three choices
- [ ] With a setup script on for this repo (`pnpm install` and the `.env` links `/worktree` makes), a new worktree's
  *Setup* tab installs and ends with 0, while Claude waits with its prompt typed
- [ ] Switch to another session and back, and open and leave *Settings*: the view and its rows' *Show session*
  stay right

## Parallel work

Runs beside 2.11 session-cards, 2.13 chrome-spike, 5.3 workflow-plugin, T1-10 and T2-18, each in its own worktree.
Merge order (maintainer, 2026-12-08, changed the same day): T1-10, T2-18, 5.3, 2.11, **5.2**; 2.13 any time. Before
`/sprint-close` marks the PR ready, T1-10, T2-18, 5.3 and 2.11 have merged; `main` is brought in (a merge) after each,
with `pnpm ci:local`. T1-10, T2-18 and 2.13 were brought in on 2026-12-08.

- **With 2.11:** both change `App.tsx`, `api.ts`, the preload and `main/index.ts`. 2.11 changes the sidebar's session
  rows; 5.2 changes how a session starts and the *Plans* view, and stays out of the rows and `state.ts`. Both now
  touch the Claude adapter (`claude/index.ts`; 5.2 also `adapter.ts`) and `tools/e1-harness/src/checks.ts`: 5.2's
  ready signal and `ready-after-trust` sit in blocks of their own (2.11 told, 2026-12-08). 2.11 merges first; 5.2
  keeps both.
- **With 5.3:** both add settings (`SettingsView.tsx`, `settings-store.ts`, `repo-store.ts`, ADR 0015): 5.2 the
  *start in* defaults and *Setup script*, 5.3 the *Workflow plugin*, each in a block of its own; both touch
  `claude/index.ts` and `checks.ts`. 5.3 now merges first (5.3, 2026-12-08), so **5.2 wires the prefix when it
  brings 5.3 in**: main's plan-start host passes `commandPrefix: 'canopy:'` to `startPrompt` when
  `repos.workflow(repoPath)` is on, with a test. 5.3's overlaps: `repo-store.ts` (`workflow`, `setWorkflow`),
  `api.ts` and the preload (`setWorkflowPlugin`), `main/index.ts` (start and reopen pass the plugin), `SettingsView.tsx`
  (*Workflow plugin* under *Plan source*), `adapter.ts` and `claude/index.ts`, and ADR 0015's amendment.
- **With T1-10:** it changes `state.ts`; 5.2 doesn't.
- **Tests:** 2.11 changes the sidebar's rows, which `e2e/plans.spec.ts`'s new steps select after a start (P7): 5.2,
  merging after 2.11, rewrites those selectors when it brings 2.11 in. 5.2's *Setup* tab sits in 2.10's shell panel,
  which no other open sprint's test drives.

## Open questions

- **The typed command in a repo using 5.3's plugin:** settled by 5.3's trial (2026-12-08): with the plugin on, 5.2
  types `/canopy:sprint-start <id>`, the one form that always reaches the plugin's skill; a bare name runs the repo's
  own command when it has one of that name. 5.2 types the bare form, and the prefix is wired when 5.3 is brought in
(P4; above).

## Log

- 2026-12-08 — planned; seed: the plans brief, step 2. Chosen in planning (maintainer): a hover *Start* plus a
  right-click menu; sprints and tasks start in a new worktree by default, each with a setting app-wide and per repo.
- 2026-12-08 — opened (planned 2026-12-08). Trial at the opening, real `claude` 2.1.339, nothing submitted, in a
  scratch repo and its worktrees:
  - a new worktree folder shows the trust prompt ("This folder is part of the repository at … Saying yes trusts that
    whole repository"), with *No, exit* selected;
  - text typed into it (`/sprint-start 5.2`, `Work on T1-10: …`) is dropped: no exit, the selection doesn't move, and
    the input box is empty once trust is accepted. T2-7's held keys, sent on first output, would lose the prompt;
  - the registry entry is missing while the trust prompt shows, and appears `idle` about 70 ms after the input box is
    drawn, after trust in a new folder and about 520 ms after start in a trusted one. Text typed then lands intact
    (`❯ /sprint-start 5.2`);
  - no hook fires at startup: no `SessionStart` before a prompt in either folder, only `SessionEnd` when the session
    was killed. So hooks can't be the ready signal.

  The scratch repo's trust was accepted once, which wrote it into the maintainer's Claude Code config, as any first
  run in a folder does. Decided (maintainer): main types the prompt on the adapter's ready signal (P4, P5), adding to
  the Claude adapter beside 2.11 and 5.3; and the setup script comes back from Phase 3's hold (P8, P9): a repo file
  turned on per repo, run in a *Setup* tab beside Claude in every new worktree Canopy makes, linking and ports left to
  the script.
- 2026-12-08 — built P1–P9 with their unit tests, and the plans e2e test of starting from the plan. Three findings on
  the way to its first pass:
  - **A test whose app data sits under the temporary folder's real path opens no window.** `/private/var/…` makes
    `<data>/run/hooks-<pid>.sock` 105 bytes, past the 104 a Unix socket's path may take: `listenForHooks` throws, and
    `void main()` drops the rejection, so the app hangs with no window and no message. The test keeps its app data
    under the link macOS gives the folder. The silent hang predates this sprint (a task for the maintainer to
    weigh: say why, and quit, when startup fails).
  - **The *Start* column hid under the right column.** The open tasks table took its width from its longest
    unbreakable words, and the new column pushed it past its card, under *Deferred*: a click on a task's *Start*
    reached the card instead. Its cells now break long words (`overflow-wrap: anywhere`), and the table fits.
  - **The fake `claude` wrote its registry entry before drawing its prompt**, the reverse of the order measured above,
    so the typed text sometimes landed before `> `. It now writes it once the prompt is drawn. All 22 e2e tests pass.
- 2026-12-08 — `pnpm e1 checks` gains the `ready` scenario and its check **`ready-after-trust`**, real `claude`
  2.1.339, nothing submitted. Its fixture is cut from the first run, which went through the trust prompt. PASS on
  that run and on a second in the then-trusted folder:
  - in a fresh folder the trust prompt shows, the registry entry stays missing, and letters typed into the prompt are
    dropped; the session is killed there, so the folder is never trusted;
  - in a trusted folder the entry appears 57 ms after the input box is drawn (36 ms on the second run), and text typed
    the moment it appears lands whole: `❯ Work on a test of when text lands`.
- 2026-12-08 — **keys check with the real `claude`** (CLAUDE.md), in the hidden built app, with the fixture plan in a
  scratch repo; nothing submitted:
  - a task started in the repo's folder, and a sprint started in a new worktree, both showed the trust prompt with
    nothing typed into it. A parent folder's trust doesn't carry to a repo inside it;
  - with the repo's trust accepted in the first session, its prompt (`❯ Work on T2-17: Drop a file onto Claude's
    tab…`) appeared 188 ms later, whole and not sent;
  - the sprint started after that went straight to its input box, since trusting a repo covers its worktrees (as the
    worktree's trust prompt says), and `❯ /sprint-start 1.3` was typed, not sent.

  Accepting the scratch repo's trust wrote it into the maintainer's Claude Code config, as the opening trial did.
- 2026-12-08 — the e2e test also turns the setup script off on the repo's page, and checks that the next new worktree
  opens no *Setup* tab. Its checkbox shows what main saved, so the test clicks it and waits: Playwright's `uncheck()`
  reads the box at once, before the save comes back. One run timed out waiting for sprint 1.3's row as *Plans* first
  opened; it didn't recur in the next five runs, and it's noted here in case it does. `pnpm ci:local` passes: 564 unit
  tests, 22 e2e tests.
- 2026-12-08 — `main` brought in twice: T1-10, T2-18 and 2.13, then 2.11. The conflicts were both sides adding at
  the same place (`api.ts`, the preload, the e1 checks, their tests and fixture, the roadmap), kept with 2.11's first.
  `e2e/plans.spec.ts`'s selectors still match 2.11's session cards (`.session[data-session-key]`), so none needed
  rewriting; a screenshot shows the started session as a selected card under its worktree's title. `pnpm ci:local`
  passes: 592 unit tests, 23 e2e tests. 5.3 (#30) is still to come.
- 2026-12-08 — `main` brought in with 5.3 (#30); 5.2 is now the last open branch. Twelve conflicts, each both sides
  adding at the same place, kept with 5.3's first: in Settings its *Workflow plugin*, then 5.2's *Sprints/Tasks start
  in*; ADR 0015's amendments in merge order. The fake `claude` keeps 5.3's `plugins:` line and writes its registry
  entry after the prompt, as before. The harness's `launch` takes both 5.3's terminal size and 5.2's folder.
  **The plugin's prefix is wired** (5.3, 2026-12-08): main's plan-start host passes `commandPrefix: 'canopy:'` when
  `repos.workflow(repoPath)` is on, and the e2e test, with the plugin on, sees `/canopy:sprint-start 1.3` typed. The
  guide says so. `pnpm ci:local` passes: 609 unit tests, 24 e2e tests.

## Close

- **Outcome:** a *Start* on each startable sprint and task row in *Plans*, and a right-click menu of every place.
  The session opens in a new worktree on the plan's branch name (an existing branch checked out), the worktree
  already on it, or the repo's folder. Its prompt is typed once the agent says Claude is ready, and never sent:
  `/sprint-start <id>`, `/canopy:sprint-start <id>` with 5.3's plugin on, or `Work on <id>: <text>`. *Sprints/Tasks
  start in* in Settings, app-wide and per repo. A per-repo setup script, run directly in a *Setup* tab of each new
  worktree Canopy makes, with the repo's folder in `CANOPY_REPO_PATH`. The adapter's ready signal (`whenReady`,
  Claude's registry entry first seen); `ready-after-trust` in `pnpm e1 checks`. Code in `src/main/plans/start*.ts`,
  `src/main/setup-script.ts`, `src/renderer/src/PlanStartMenu.tsx` and `RepoStartFields.tsx`; the guide's *Starting
  from the plan* and *The setup script*.
- **Tests:** `pnpm ci:local` passes on the branch with `main` brought in (all of T1-10, T2-18, 2.11, 2.13 and 5.3):
  609 unit tests in 54 files and 24 e2e tests. `ready-after-trust` passed twice against the real `claude` 2.1.339, and
  the keys check with the real `claude` passed in the hidden built app (Log). CI passed on
  [#32](https://github.com/eyalalon171/canopy/pull/32), Ubuntu and macOS:
  [run 48101276091](https://github.com/eyalalon171/canopy/actions/runs/48101276091).
- **Manual verification:** deferred until 5.2 is on `main` (maintainer): T5-3. Screenshots of the built app with the
  fake `claude` covered *Start* on hover, the menu, *Setup · done* after switching sessions and back, *Show session*,
  both Settings pages, and the started session as one of 2.11's cards.
- **ADRs written:** none new. Amended: 0003 (the registry entry's first appearance as the ready signal), 0009
  (worktrees from the plan, an existing branch checked out, the setup script), 0015 (*start in*, and what the setup
  script may run). The design brief's decision 4 amended (the setup script off hold); `CLAUDE.md`'s settings rule
  names the setup script.
- **Retro:**
  - Surprises: no hook fires at startup on 2.1.339, which left the registry as the only ready signal; the merge order
    moved twice, so 5.2 brought `main` in three times and wired 5.3's prefix itself; 2.11's cards kept the markup the
    plans test selects, so the planned selector rewrite wasn't needed; a pre-existing silent startup hang, found
    through an e2e test's long data path.
  - Durable (maintainer: as recommended): `CLAUDE.md` — the e2e fake replays measured sequences in their measured
    order; a parent folder's trust doesn't reach a repo inside it, so a real-`claude` check keeps its repo in one
    stable folder under `canopy-e1/`. `e2e/app.ts` — `launchCanopy` refuses an app data path whose hook socket would
    pass 103 bytes, saying why, rather than waiting 30 s for a window.
- **Deferred:**
  - the manual checks → T5-3;
  - the silent hang when startup fails → T1-13;
  - the start-from-plan e2e test's one timeout as *Plans* first opened → T5-4.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.2 start-from-plan
    change: 🟢; its Phase 5 row moved from the Execution queue, where the plan left it, to the phase's Sprints table
    rationale: closed; the row was misplaced since the planning commit
  - action: add
    target: Phase 5 Tasks
    change: T5-3 5.2's manual checks, after it merges
    rationale: the maintainer runs them on main
  - action: add
    target: Phase 1 Tasks
    change: T1-13 say why and quit when startup fails
    rationale: found in the sprint (Log); predates it
  - action: add
    target: Phase 5 Tasks
    change: T5-4 the start-from-plan test's one timeout
    rationale: seen once in about ten runs; maintainer chose a task now
  ```
- **Next hint:** 5.4, the session API, is Phase 5's last sprint; T5-1 to T5-3 are the phase's manual checks, all on
  `main` once 5.2 merges.

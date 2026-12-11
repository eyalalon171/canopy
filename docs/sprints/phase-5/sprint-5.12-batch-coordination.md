---
sprint: "5.12"
phase: 5
title: Ownership warnings and a coordinator for Canopy's notices
status: closed
planned: 2026-12-10
opened: 2026-12-11
closed: 2026-12-11
branch: sprint-5.12-batch-coordination
base: main
depends_on: ["5.7"]
touches:
  - src/main/batch/
  - src/main/messages/center.ts
  - src/main/plans/canopy-format.ts
  - src/main/plans/canopy-format.test.ts
  - src/main/plans/source.ts
  - src/main/plans/service.ts
  - src/main/plans/service.test.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/index.test.ts
  - src/main/agents/claude/edits.ts
  - src/main/agents/claude/edits.test.ts
  - src/main/sessions.ts
  - src/main/sessions.test.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/batch.ts
  - src/shared/plan.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/batch-view.ts
  - src/renderer/src/styles.css
  - e2e/fake-agent/claude
  - e2e/batch-coordination.spec.ts
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - .claude/commands/worktree.md
  - plugin/skills/worktree/
  - docs/plan-format.md
  - docs/adr/0018-plan-format.md
  - docs/adr/0022-messages-between-sessions.md
  - docs/adr/0023-merge-order.md
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.12 — Ownership warnings and a coordinator for Canopy's notices

- **Phase:** 5 — Plans
- **Artifact:** a session that edits a file another open sprint branch lists in its `touches` is told at once which
  branch has it, so it can message that branch's session; and a repo's notices can go to one coordinating session,
  picked from its card in the window, instead of to each session they concern.
- **Goal:** no merge conflict lands on a file nobody knew was shared, and a batch can still run through a coordinator
  when the maintainer wants one, with no relaying by hand either way.
- **Seed:** the [sessions brief](../../research/briefs/sessions-design-brief.md), decisions 2 and 10, and step 5.7
  split in three (sprint [5.7](sprint-5.7-merge-order.md)'s *Decisions at planning*).

### Decisions at planning (maintainer, 2026-12-10)

- **Ownership is read from each sprint file's `touches:`**, already in every sprint's front matter: no new field, and
  the plan format only names a key it already allows. Tasks have no file, so only sprint branches warn.
- **The coordinator is picked in the window:** a session card's right-click, *Canopy's notices go here*, one per repo,
  marked on its card. Its notices then go to it alone, and when it ends they go to each session concerned again.
- **Order:** after 5.7 (which it builds on) and 5.11, then 5.13. Moved after 5.13 and 5.14 (maintainer,
  2026-12-10): they run beside 5.11, and this sprint needs 5.11's card menu.

### Decisions at the opening (maintainer, 2026-12-11)

- **A planned overlap isn't warned:** when the editor's own sprint file's `touches` also covers the file (the file,
  or a folder above it), Canopy says nothing. Both sprints' starts compared their `touches`, so the overlap is known;
  the warning is for the one nobody planned. In this batch 5.12 and 7.1 share seven such paths, each a notice that
  would say nothing new.
- **Merge order:** after T5-19 and 5.15 (whose plan reader this sprint extends), before 7.1 (the Execution
  queue's order).
- **`touches` is read as *Plans* reads the file:** an added worktree's copy live, uncommitted edits included, within
  2 s; a branch checked out nowhere at *Plans*' 10 s rhythm. A repo with no plan source warns nothing, as its batch
  reads no `depends_on`.

## Plan

- [x] **P1 What's owned:** for each repo, each open sprint branch's `touches` (files, and folders ending in `/`), read
  from its sprint file on that branch as *Plans* reads the file's `branch:` (ADR 0018). It's kept fresh with the plan:
  an edit to the sprint file in its worktree counts within 2 s, uncommitted or not; a commit on a branch checked out
  nowhere within 10 s while the window has focus. A repo whose plan source is off has no owners.
- [x] **P2 The warning:** a session's `PreToolUse` for `Edit` or `Write` (`file_path`) or `NotebookEdit` (`notebook_path`) names a file
  inside another open branch's `touches`. Canopy then sends the editing session a notice from Canopy, through 5.6's
  delivery and log: "`<file>` is in `<id>`'s `touches` (branch `<branch>`, session `<name>`): message it if your
  change affects it." It reaches the session within its next tool call (the brief's criterion), and goes once per
  session, file and other branch. **None goes when the editor's own sprint's `touches` covers the file too** (a planned
  overlap; decided at the opening). The file path is read from the tool call's input in the Claude adapter
  (`edits.ts`, ADR 0004) and made relative to the session's folder; one outside it is ignored. An edit through `Bash`
  (`sed`, a script) isn't seen, a gap the guide states. A `pnpm e1 checks` scenario measures each tool's
  `PreToolUse` path on the real `claude` (`CLAUDE.md`: a sprint that depends on a measured signal adds its check).
- [x] **P3 The coordinator:** a session card's right-click *Canopy's notices go here* makes it its repo's coordinator,
  one at a time; choosing another moves it. Its card shows the mark, and the repo's Settings page shows it with
  *Clear*. While it's set, 5.7's *clear*, *merged* and *ended* notices go to the coordinator alone, each naming the
  sessions it concerns and their ids. P2's warnings still go to the editing session, with a copy to the coordinator.
  When the coordinator ends, or the mark is cleared, notices go to each session concerned again, and the window says
  so on the repo's log. The mark is kept in memory only.
- [x] **P3a `main` moved** (added at 5.7's close, maintainer, 2026-12-10): when `origin/<default>` moves with no
  batch branch merged (a direct commit, such as a roadmap edit), Canopy tells each open branch whose gate it moves
  under, once per new commit, through the same notices: "`main` moved to `<sha>`: bring it in" (or, when only
  Markdown came in, that its gate still counts once a check passes). 5.7 tells only of merges; a branch otherwise
  learns it needs `main` from its chip and card alone.
- [x] **P4 The workflow:** `/worktree` step 7 (and the plugin's copy) says the split of shared files is what each
  sprint's `touches` and *Parallel work* say, and that Canopy warns on an edit inside another's `touches`.
- [x] **P5 Docs:** ADR 0022 amended (notices to a coordinator; the ownership notice); `docs/plan-format.md` and ADR
  0018 name `touches` as a key Canopy reads; a dated note on the sessions brief's decisions 2 and 10; `docs/guide.md`.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [x] Unit: the match of a file against `touches` (a file, a folder, outside both, the editor's own sprint also
  covering it: no notice); the path read from `Edit`, `Write` and `NotebookEdit` inputs, and one outside
  the session's folder; once per session, file and branch; P3a's notice once per new commit, none for a merge; the routing with and without a coordinator, and after it ends
- [x] e2e (`e2e/batch-coordination.spec.ts`, the fake `claude`): two worktree sessions on sprint branches whose files
  list `src/a.ts` and `src/b.ts`; the first's `Edit` of `src/b.ts` gets the notice naming the second's branch before
  its next tool call ends, timed; a second edit of it gets none, nor does an edit of a file both list; a coordinator picked from the card's right-click gets
  the next *merged* notice and the other session doesn't, and after the coordinator ends the next notice goes to the
  session concerned

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  two sprint sessions; one edits a file in the other's `touches` and messages it; a third session is made the
  coordinator and relays the next merge. **Deferred** until 5.12 is on `main` (maintainer, 2026-12-11): T5-22.

## Parallel work

- **After 5.7, 5.11, 5.14 and 5.13:** all on `main` before this sprint starts, so it brings nothing in by hand. It builds on
  5.7's `src/main/batch/` (notices and their routing) and its card line, and on 5.11's card right-click menu.
- **The batch of 2026-12-11**, all cut from `main` at `1b91032`: T5-19, 5.15, 5.12, 7.1, T2-33, T2-21, and
  `plan-2026-12-11` (planning only). Merge order: **T5-19 → 5.15 → 5.12 → 7.1**, from the coordinating session on `main`
  (declared: `merge_after` T5-19 and 5.15).
- **T5-19** (unique names) changes `find()` in `src/main/messages/center.ts` and the naming of sessions in worktrees.
  5.12's notice routing sits in the same file: keep both when `main` comes in after it.
- **5.15** (deep sprint ids, #65) owns the plan reader (`canopy-format.ts`, `read.ts`, `src/shared/plan.ts`): ids may
  gain levels (`2.4.1`). When it merges, re-read 5.12's own code that parses `touches` or matches a sprint id or
  branch, not only the merge-tree result (the shared-type rule in `CLAUDE.md`). Its sprint file isn't written yet;
  compare its `touches` once it is.
- **7.1** (Fly) edits `src/main/agents/claude/hooks.ts` (task hooks and `buildHookSettings` tests) and
  `src/main/agents/adapter.ts`; 5.12 reads `PreToolUse` in a file of its own (`edits.ts`) and needs no change to the
  hooks, which already forward it. Both add blocks to `src/main/index.ts`, `src/shared/api.ts`,
  `src/preload/index.ts`, `src/renderer/src/App.tsx` and `e2e/fake-agent/claude`: keep each other's. No e2e test of
  7.1's drives a card's right-click menu, which 5.12 grows. 7.1 merges after 5.12 and declares it.
- **T2-21 and T2-33** edit *Files*' tab strip (`FilesPane.tsx`, `files-view.ts`), which 5.12 doesn't touch.

## Open questions

- **Tasks' ownership:** a task branch has no `touches`. It is warned when it edits a sprint's file but warns nobody
  itself, unless `/task start` records what it touches. Revisit if a conflict lands on a task's file.

## Log

- 2026-12-10 — planned; seed: the sessions brief's decisions 2 and 10, after 5.7's split; ownership from `touches`
  and a coordinator picked from its card (maintainer)
- 2026-12-10 — P3a added at 5.7's close (maintainer): a *`main` moved* notice for a direct commit to `main`, which
  5.7's notices don't cover
- 2026-12-11 — opened (planned 2026-12-10); a planned overlap isn't warned; after T5-19 and 5.15, before 7.1 (maintainer)
- 2026-12-11 — edit tools: the hooks reference documents `Edit` and `Write` with an absolute `tool_input.file_path`;
  Claude Code 2.1.345 has no `MultiEdit` tool (its binary names it only in a deny-rule note), and `NotebookEdit` takes
  `notebook_path`. P2 watches those three; no saved e1 run had an edit, so a new check measures them
- 2026-12-11 — 5.15 (via the coordinator) asks that a branch's owner be found through `branchItem`
  (`src/main/batch/rule.ts`), not a `<phase>.<n>` pattern of 5.12's own, so its deeper ids work
- 2026-12-11 — `pnpm e1 checks --only edit-paths` (new; 2.1.345, Haiku) PASS: `Write`, `Edit` and `NotebookEdit`
  each name the file's absolute path at `PreToolUse`, 3 to 17 ms before `PostToolUse`. Claude Code names the path
  with its folder resolved (`/private/var/…` for a session started in `/var/…`), so main reads the path against the
  session's folder both as given and resolved. Two first runs taught the check its form: an edit's permission prompt
  isn't one `turn` answers (it runs in `acceptEdits`), and `NotebookEdit`, a deferred tool here, is refused before
  its `PreToolUse` until the notebook is read. Its fixture keeps the hooks' names and paths, the folder neutral
- 2026-12-11 — deviation: no session card had a right-click menu (5.11 put its asks in the sidebar's top bar, 5.7's
  menu is on the worktree title row). 5.12 adds the card's first, opened as the title row's is (`popupMenu`)
- 2026-12-11 — deviation: the plans were read only when the window gained focus or asked, and the repos load after
  the live checks start, so a hidden or never-focused window had no plan, and the batch no `depends_on` or
  `touches` (the e2e's first run). The live check now reads a repo with a source on that hasn't been read yet
  (`src/main/plans/service.ts`, outside the planned `touches`; 5.15 told). Its unit test fails without it
- 2026-12-11 — `SessionEvents` and `SessionSink` gain a required `edit`; 7.1, which merges after, told what its code
  that builds one needs (`CLAUDE.md`'s shared-type rule)
- 2026-12-11 — the coordinator's mark, from four variants in the built app (beside the name, an icon, a line of its
  own, a pill on the second line): **a line of its own**, `📣 Canopy's notices come here`, as the waiting mark's
  (maintainer). Beside the name it cut the name to "Sessio…"; the e2e checks it sits below the name
- 2026-12-11 — T5-19 merged into `main` (Canopy's *merged* notice). Trial merge of `origin/main` with this work: one
  conflict, the Changelog's two new entries, a keep-both; `src/main/messages/center.ts` (T5-19's `find()`, 5.12's
  `tellUser`) and `src/main/index.ts` merge cleanly. `pnpm check` and the full `pnpm e2e` (43) pass before it
- 2026-12-11 — T2-33 merged into `main` too. Trial merge again: still one conflict, the Changelog (5.12's entry
  beside T2-33's and T5-19's, keep-both); `src/shared/api.ts`, `src/preload/index.ts`, `App.tsx` and `styles.css`
  (T2-33's untitled tabs beside 5.12's coordinator) merge cleanly
- 2026-12-11 — the role is called the repo's **lead** where a user reads it (the log's two lines when it changes, the
  guide), as the leads brief (plan-2026-12-11-2) names it, so 7.3 renames no text (maintainer). The code keeps
  `coordinator` for 7.3 to rename with the rest; the ADRs and the sessions brief's note say what 5.12 decided
- 2026-12-11 — `origin/main` (T5-19, T2-33) merged in, the Changelog kept-both; `pnpm check` passes. The full
  `pnpm e2e` then failed once on this sprint's spec: under the full run's load the batch formed before the plan's
  first read, and the edit came in between, unwarned (the warning reads `touches` from the plan as last read). It
  passed three times alone. The spec now waits for the plan tool's answer before the first edit; the full run passes
  (45). An edit in the first second after Canopy starts, before its first read, isn't warned
- 2026-12-11 — `merge_after` on T5-19 declared again on its branch, `task-t5-19-unique-names`, and the one on the
  item dropped: a task's id doesn't resolve once its session is gone, so the merged T5-19 would have kept 5.12
  waiting (T5-20, from the coordinating session). The one on 5.15 resolves through the plan
- 2026-12-11 — 5.15 merged (#80) and brought in: `canopy-format.ts` kept 5.12's `pathsIn()` beside 5.15's comment
  (keep-both), the Changelog both closes; 5.15's close had taken T5-21 too, so 5.12's manual check is T5-22. 5.12's
  owner lookup goes through `branchItem` and matches rows by branch, so deeper ids need no change; a unit test of a
  `sprint-1.2.1-c` owner fails with `branchItem`'s two-level pattern back
- 2026-12-11 — gate passed on `7cb296b`, yet `batch` kept 5.12 *waiting on 5.15*, merged as #80: Canopy read the
  plan from the repo's local `main`, still at `7d5d045` with no 5.15 row, and 5.15's branch was deleted, so the id
  resolved to nothing (T5-20's case, for a sprint). The declaration on 5.15 dropped, as it merged; 5.12 then clear.
  Told the coordinating session, for T5-20

## Close

- **Outcome:** a session about to edit (`Edit`, `Write`, `NotebookEdit`) a file another open sprint branch lists in
  its `touches`, when its own sprint's doesn't, is told at once which branch has it and that branch's sessions, once
  per session, file and branch (`src/main/batch/ownership.ts`, `src/main/agents/claude/edits.ts`). A running session
  picked from its card's right-click menu, *Canopy's notices go here*, becomes the repo's lead: its card shows
  *📣 Canopy's notices come here*, *Settings* shows it with *Clear*, and Canopy's notices go to it alone, naming the
  sessions they concern, with a copy of each ownership warning; when it ends or is cleared, the repo's log says so.
  A *`main` moved* notice tells each open branch of a direct commit to `main`. `pnpm e1 checks`' new `edit-paths`
  re-measures the edit tools' paths. The plans are now read at the live check when a repo hasn't been read yet.
  Workflow: `/worktree` step 7 and its plugin copy. PR: [#81](https://github.com/eyalalon171/canopy/pull/81).
- **Tests:** `pnpm ci:local` passed on `94828fe` (`main` with #79 in): 97 unit files, 1065 tests; 46 e2e specs,
  the new `e2e/batch-coordination.spec.ts` among them. `pnpm e1 checks --only edit-paths` PASS on Claude Code 2.1.345.
  `pnpm ci:report` on the PR's head `7cb296b` (5.15 in, and a unit test of a deeper id's owner): `ci:local (macOS)`
  passed (`pnpm ci:local`, 4m54s, 97 files and 1085 tests, the e2e specs), `ci:local (Linux)` passed (`pnpm check`,
  1m50s, Docker).
- **Manual verification:** deferred until 5.12 is on `main` (maintainer, 2026-12-11), as T5-22, the coordinating
  session's choice: 7.3 starts from a check that passed rather than running it.
- **ADRs written:** none new. Amended: [0004](../../adr/0004-agent-adapter-boundary.md) (`SessionEvents.edit`),
  [0022](../../adr/0022-messages-between-sessions.md) (the ownership notice, the lead, *`main` moved*),
  [0023](../../adr/0023-merge-order.md) (*`main` moved*, routing to the lead); noted in
  [0018](../../adr/0018-plan-format.md) (`touches:`). The sessions brief's decisions 2 and 10 have dated notes.
- **Retro:**
  - *Surprised us:* the session card had no right-click menu, so 5.12 added the first; the plans were never read in
    a window that hadn't gained focus, found by the e2e's first run; Claude Code names an edit's path with its folder
    resolved (`/private/var/…`); `NotebookEdit` is refused before its `PreToolUse` until the notebook is read; the
    full e2e run's load put the batch ahead of the plan's first read; `main` moved six times during the sprint
    (T5-19, T2-33, T1-16, T2-21, #77, #79), every conflict a keep-both one in the roadmap or the sessions brief; a
    `merge_after` on a task's id stopped resolving once its session ended (T5-20).
  - *Do differently, made durable:* **fetch again right before the merge itself** (`CLAUDE.md`, the trial-merge
    rule): #77 landed between the trial and the approved merge, with two conflicts no one had named.
  - The mark's look was settled from four variants in the built app (a line of its own); the role's user-facing name
    became *lead* mid-sprint, from the leads brief, so 7.3 renames only code.
- **Deferred:**
  - Manual verification → T5-22 (Phase 5 Tasks).
  - A task branch has no `touches`, so it owns nothing and warns nobody (the open question) → for 7.3, which
    reshapes who is told; the guide says so.
  - An edit in the first second after Canopy starts, before its first read of the plan, isn't warned → for 7.3.
  - The code's `coordinator` names (`setCoordinator`, `.coordinator-mark`, `RepoBatch.coordinator`) → 7.3 renames
    them with the rest of the lead.
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 5 Tasks
    change: T5-22 run 5.12's manual checks once it's on main
    rationale: the maintainer deferred them until the merge; the coordinating session placed them in a task
  ```
- **Next hint:** 5.15 merges first; when it does, bring `main` in and re-read `pathsIn`, `sprintRowOf` and the
  owner lookup against deep ids (`2.4.1`) before the merge. 7.3 builds the lead on `setCoordinator` and the routing in
  `src/main/batch/service.ts`.

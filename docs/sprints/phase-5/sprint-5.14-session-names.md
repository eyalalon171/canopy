---
sprint: "5.14"
phase: 5
title: Sessions named after their work, and one in each added worktree
status: closed
planned: 2026-12-10
opened: 2026-12-10
closed: 2026-12-10
branch: sprint-5.14-session-names
base: main
depends_on: []
touches:
  - src/main/agents/claude/state.ts
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/worktrees.ts
  - src/main/repos.ts
  - src/main/repo-store.ts
  - src/main/worktree-sessions.ts
  - src/main/api/session-api.ts
  - src/main/plans/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/label.ts
  - src/preload/index.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/NewWorktreeSessionField.tsx
  - e2e/canopy.spec.ts
  - e2e/session-actions.spec.ts
  - e2e/fake-agent/claude
  - e2e/session-names.spec.ts
  - e2e/messages.spec.ts
  - tools/e1-harness/
  - .claude/commands/worktree.md
  - plugin/skills/worktree/
  - docs/adr/
  - docs/guide.md
issues: []
---

# Sprint 5.14 — Sessions named after their work, and one in each added worktree

- **Phase:** 5 — Plans
- **Artifact:** a session Canopy starts in a linked worktree is named after its item or branch; a session's label
  comes only from the user's own first prompt; and a worktree that's added to the sidebar gets a session of its own,
  with its item's start command typed.
- **Goal:** every session in the sidebar says what it works on, and a worktree made for a batch needs no session
  started by hand.
- **Seed:** split from sprint [5.11](sprint-5.11-session-actions.md) at planning (maintainer, 2026-12-10): its P1,
  P7, P8 and P9, with their decisions, tests and checks. 5.11 keeps the asks and the tools that act.

### Decisions at planning (maintainer, 2026-12-10, from 5.11's)

- **A worktree that's added gets a session.** When a worktree is added to the sidebar, by hand or automatically,
  Canopy starts a Claude Code session there if none runs in it yet: a per-repo setting, on by default. A worktree a
  session's `/worktree` made gets its item's start command typed, not sent.
- **Sessions in worktrees are named after their work.** On a `sprint-*` or `task-*` branch, after the item, as a
  session from the plan already is (`<repo>-<id>`, sprint 5.4); on any other branch, `<repo>-<branch>`, with `/` made
  `-`. A name already given is kept, and 5.11's `rename_session` lets a session set its own. The evidence: seven
  sessions started by hand on 2026-12-10 showed as *Session 2* to *Session 8*, matched to their work by folder.
- **A label comes from the user's own first prompt.** T2-32's session, whose first input was a coordinating session's
  start message, was labelled `<\agent-message from="…">…`, and its `from-name` followed.
- **Split from 5.11** (maintainer, 2026-12-10): run beside it, and merge after it (`merge_after` 5.11 at
  `/sprint-start`), as both edit `sessions.ts`, `index.ts` and the shared API.

### Decisions at the start (maintainer, 2026-12-10)

- **Main finds new worktrees itself, every 10 s:** today a repo's worktrees are read only while the window has focus
  (`useRepoWorktrees.ts`), and found ones are added during that read (`repoWorktrees` in `repos.ts`). For P4's
  "window focused or not", main also runs `git worktree list` every 10 s for each repo that adds found worktrees at
  once, rather than watching `.git/worktrees/`.
- **With the repo's *Plans* off, nothing is typed** (the open question at planning): a worktree on a `sprint-*` or
  `task-*` branch still gets its session and its P2 name, but the item's command is typed only when the repo's plan
  source is on.
- **P4's setting is kept in `repos.json`** (`repo-store.ts`), as ADR 0015 keeps every per-repo choice, and shown on
  the repo's page in `SettingsView`; `settings-store.ts` holds only *General*'s.

## Plan

- [x] **P1 Trial first** (`CLAUDE.md`, sprint 1.5 retro): find what gives a session a first prompt that starts
  `<agent-message` (or `<\agent-message`). The saved `pnpm e1 checks` runs of 2026-12-06 to 2026-12-09 show only
  `<cross-session-message` and `<task-notification>` prompts, which `isUserPrompt` already skips. Try, in one pinned
  throwaway session (`CLAUDE.md`: a trial never writes what every session reads): a subagent's hand-back, and a
  message from a session with a subagent running. Record the prompt's start and which hook carries it in the Log
  before P3 is built; add the form to `pnpm e1 checks` if a check can provoke it.
- [x] **P2 Names in worktrees:** a session Canopy starts in a linked worktree (by hand, from *Start*, from 5.11's
  `start_session` or P4) gets `<repo>-<id>` on a `sprint-<id>-…` or `task-t<id>-…` branch, else `<repo>-<branch>`.
  The repo's own folder is unchanged. A name already given is never replaced. Checkable: a session started by hand in
  the worktree on `task-t1-15-dismissed-worktree` is listed by the `sessions` tool, the sidebar and the log as
  `canopy-T1-15`, as one started from the plan item T1-15 is.
- [x] **P3 Labels from the user's prompt:** a session's label (`labelFromPrompt`) comes only from the first prompt the
  user typed. Every machine-made prompt P1 found is skipped as `<cross-session-message` already is, so until the user
  prompts, a session is its P2 name or *Session N*. Checkable: a session whose first input is a Canopy message keeps
  *Session N*; after the user's first prompt, its label is that prompt.
- [x] **P4 A session in each added worktree:** a per-repo setting, *Start a session in a new worktree*, on by
  default (ADR 0015). When a worktree is added while Canopy runs (the found row's *Add*, or at once when the repo adds
  found worktrees), main starts a session there within 10 s, window focused or not, unless one runs there. Not for a
  dismissed worktree, nor for worktrees Canopy makes itself (they already get one), nor for every worktree on
  launch. Main finds a worktree added while the window isn't focused by its own 10 s read. On a `sprint-*` or
  `task-*` branch with the repo's plan source on (with it off, nothing is typed), the item's start command is typed and
  not sent (`/sprint-start <id>` or `/task start <id>`, with `canopy:` when *Workflow plugin* is on, as 5.2 and 5.5
  type). The setup script doesn't run: it runs only in worktrees Canopy makes (`CLAUDE.md`).
- [x] **P5 Docs:** ADR 0021 amended (the names in worktrees, superseding its naming bullet's "any other session keeps
  Claude Code's own name"), after 5.11's amendment; ADR 0015 (P4's setting); `/worktree` (and the plugin's copy) says
  the new worktree's session starts in Canopy with its command typed, when it runs inside Canopy; `docs/guide.md`.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [x] Unit: P2's names (sprint, task, other branch, a `/` in it, the repo's folder, a name already given)
- [x] Unit: P3 with the prompt P1 recorded, its fixture cut to the fields the code reads (`CLAUDE.md`); run once with
  the fix taken out, and it must fail (sprint 2.12 retro)
- [x] e2e (`e2e/session-names.spec.ts`, the fake `claude`): `git worktree add` on a `task-t9-9-…` branch in a repo set
  to add found worktrees: within 10 s a session runs there, named `<repo>-T9-9`, with `/task start T9-9` typed and
  not sent; with the setting off, none starts; a session whose first input is a message keeps *Session N*

### Manual verification
- [x] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  `/worktree` in a session makes a task's worktree, and its session appears named after the task with `/task start`
  typed; a session messaged before its first prompt keeps its name, and takes the label of the prompt typed after.
  Passed on `main` (2026-12-11, maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one, in `canopy-e1/batch-5.7`: after the
  found row's *Add* (the repo shows found worktrees), a session started in T1-3's worktree as `app-T1-3` with
  `/canopy:task start T1-3` typed; a messaged *Session N* kept its name until the maintainer's own prompt labelled it.
  Found T5-19: a second session the maintainer started in that worktree was named `app-T1-3` too

## Parallel work

- **Beside 5.11 session-actions,** split from it, which merges first; this branch brings `main` in after it. Both
  edit `sessions.ts`, `session-store.ts`, `worktrees.ts`, `index.ts`, `src/shared/api.ts` and `src/preload/index.ts`:
  5.11 adds the asks and the tools that act, this branch the names, labels and the start in added worktrees; each
  keeps the other's block. Both amend ADR 0021, `docs/guide.md` and `/worktree`: this branch adds its own dated
  amendment after 5.11's. `start_session` (5.11) names its session through this branch's P2 once both are in.
  5.11 also edits `src/main/agents/claude/commands.ts` and `hooks.ts` (the allow list as its own list) and
  `src/main/api/protocol.ts`; this branch edits `commands.ts` only if P2 needs the `-n` it passes, keeping 5.11's
  blocks when it brings `main` in.
  **What 5.11 builds for this branch** (agreed with 5.11's session, 2026-12-10): a session's name in the window
  (`SessionEntry.name`, the start and reopen results carrying it, a rename pushed from main, and the card showing
  name, else label, else *Session N*, as `shownName` does), so P2 sets names in main only and its sidebar check waits
  for 5.11's merge; and one way for main to start a session the window shows, `startFromMain({repoPath, folder,
  name?, prompt?})` in `index.ts`, which P4 calls with no ask (its name wins over a plan item's; its prompt is typed,
  never sent). P4 builds the setting, the 10 s read and the choice to start, and calls it once 5.11 is on `main`.
  Its shape as committed on 5.11's branch: a start under a ticket the window brings back as `fromMain`, whose name
  comes first in `startSession` (then the plan item's, then P2's), and which selects its card unless told not to:
  5.11 builds `select: false`, which adds the card without moving the selection; P4 passes it for a worktree added
  at once, so keys the user is typing elsewhere don't land in it; a found row's *Add* selects its session.
- **Other sprints' tests this one reshapes:** `e2e/messages.spec.ts` (5.6's and 5.10's): its sessions were sent to
  by their labels and *Session N*, but its repos started each session after the first in a new worktree, which P2
  names after its branch (`repo-a-session-2`). Its two repos now start every session in their own folder
  (`'never'`), so the tests stay about labels; P2's names get `e2e/session-names.spec.ts`. 5.11 also edits that spec
  (an entry kind, a second bar); this branch keeps its waits when it brings `main` in.
- **Beside 5.13 plans-several,** which merges after this branch and adds its plan key to P2's names. Both edit
  `src/main/repo-store.ts` (P4's setting here, its *Plan source* with several plans there) and `SettingsView`; 5.13
  keeps this branch's block.
- **The order is kept by hand** (5.11, then 5.14, then 5.13): the maintainer's Canopy 0.4.0 predates 5.7's
  `merge_after`. Before asking for the merge, check with the coordinating session that 5.11 is on `main`.
- **Beside T5-16** (`/worktree`'s per-worktree check), which merges first and edits step 6 of the same command.

## Log

- 2026-12-10 — planned, split from 5.11 (maintainer): its P1, P7, P8 and P9
- 2026-12-10 — opened (planned 2026-12-10), in its own worktree, on Claude Code 2.1.341. This session has no
  `merge_after` tool, so *Parallel work* keeps the order (after 5.11)
- 2026-12-10 — P1, from saved data before any trial: two sessions' transcripts from today (5.11's and T2-32's, both on
  2.1.341, both started in Canopy on Opus) hold the prompt that labelled them. A subagent's report is queued as a
  prompt starting `<agent-message from="<agent id>">` then a line `[Subagent hand-back] …`, and Canopy's label (cut to
  40 characters) shows `UserPromptSubmit` carried it, past `isUserPrompt`. Both subagents (an Explore and a web-fetch
  agent) ran in the session's first turn, after a Canopy message that was correctly skipped, so the hand-back was the
  first prompt that wasn't.
- 2026-12-10 — P1 trial, smallest first. `pnpm e1 checks --only background-agent` on 2.1.341 passes as before: its
  Haiku session's background agent wakes it with `<task-notification>` only, no `<agent-message>`. One trivial
  Explore subagent from this session (Canopy-started, Opus) reproduced it: the agent ended with its `SubagentHandback`
  call, and two prompts were queued, `<agent-message from="…">` with the hand-back, then `<task-notification>`. So
  the hand-back form depends on something besides the version (the model, or the account's rollout), and the e1
  harness's Haiku sessions don't meet it. `~/.claude.json`'s keys and projects were the same before and after.
- 2026-12-10 — P3: `isUserPrompt` skips `<agent-message` beside the other two machine-made starts, so the label,
  the saved session and the API's directory, which all take the adapter's filtered prompt, skip a hand-back. Its unit
  test fails with the start taken out. `pnpm e1 analyze` on a copy of the saved E1 run of 2026-12-09: the verdict is
  unchanged (52 transitions, 4 sessions).
- 2026-12-10 — P1, what turns the hand-back on: **auto mode**. Asked whether to check it on another model
  (maintainer: try Sonnet, then Opus in every run), the e1 runs in default mode got only `<task-notification>` on
  Sonnet and on Opus too, and on Haiku after a message posted to the inbox; the subagents' metadata matched this
  session's but for the reminder its subagent got (*Your final report is delivered through SubagentHandback*).
  Claude Code's own text says a hand-back report passes "auto mode's review", and this repo's sessions run in auto
  mode, the e1 harness's in default: on Haiku in `--permission-mode auto` the report came as `<agent-message
  from="…">` on `UserPromptSubmit`, and no notification after it. Of this repo's transcripts since 2.1.337, every
  session that ran a subagent outside the harness had hand-backs (12 of 12), and none in it (0 of 12). So the check
  stays on Haiku, not Opus: new e1 check `subagent-handback`, in auto mode, started by a message posted to its inbox
  as a coordinated session is, in the trusted `check-background-agent` folder (a new folder would add a trust entry
  to `~/.claude.json`, whose keys and projects were unchanged after each of the five runs). 20 s a run; its fixture
  cut to the marks and hooks the check reads; its tests fail with `<agent-message` taken out of the filter.
- 2026-12-10 — P2 in main: a session started in a linked worktree with no plan item gets `-n` after its branch
  (`worktreeSessionName`): the item on a `sprint-*` or `task-t*` branch by the batch's own `itemOf`, so a task's
  session is `canopy-T1-15` whichever way it starts (the checkable said `t1-15`, against the decision's "as a session
  from the plan already is"), else `<repo>-<branch>`; none for a detached HEAD. A reopen keeps the saved name, and
  sessions saved before keep none. The sidebar shows no session's name today (only its label or *Session N*), and
  5.11's `rename_session` needs it there too: asked the coordinator which branch brings `name` into the window.

- 2026-12-10 — P4 in main, behind its own seam: *Start a session in a new worktree* in `repos.json`
  (`newWorktreeSession`, written only when off), its checkbox under the repo's *Worktrees* in Settings, and
  `WorktreeSessions` (`src/main/worktree-sessions.ts`). Main reads every repo that adds found worktrees at once and has
  the setting on every 10 s through `repoWorktrees`, which now tells what git listed and what it added; the window's
  own reads tell it the same. A worktree added at once gets a session only when the read before didn't list it, so
  a repo's first read after launch, and one switched to adding found worktrees, start none; the found row's *Add*
  (or Settings') starts one. None where a session runs, in a worktree Canopy made (`madeWorktrees`), or twice within
  30 s. The typed prompt is *Start*'s own (`promptFor`), so nothing is typed with the plan off or without the item.
  The start itself is a no-op until 5.11's `startFromMain` is on `main`.

- 2026-12-10 — full `pnpm e2e`: 33 passed, 2 failed, both in `e2e/messages.spec.ts` and both P2's doing. A second
  session in a repo set to start one in a new worktree is now named after its branch, and the `message` tool finds a
  session by its label only when it has no name: the `sessions` tool listed `name=repo-names-session-2`, and
  `to="Session 2"` was refused. The spec's repos now start every session in their own folder; both pass.

- 2026-12-10 — `main` brought in (maintainer), 18 commits: T5-16, T5-17, T5-18 and the 7.1 and 7.2 plan; the
  roadmap's Changelog kept both sides, as the trial merge named. P5's parts that don't wait on 5.11: `/worktree`'s
  echo and the plugin's copy say a worktree added in Canopy gets its session with the command typed; ADR 0015
  amended for *Start a session in a new worktree*; the guide's *Repos, sessions and worktrees* and Settings. ADR
  0021's amendment and the guide's names wait for 5.11's merge.

- 2026-12-10 — `main` brought in again (maintainer) with 5.11 (#71): `index.ts` kept both imports, and the name's
  order is the agreed one, `fromMain?.name ?? sessionName(item) ?? worktreeSessionName` (P2); the roadmap took 5.11's
  rows from `main` and this branch's own. P4's seam now calls `startFromMain`, with `select: false` for a worktree
  added at once.
- 2026-12-10 — P2–P4 checked end to end: `e2e/session-names.spec.ts`, three tests on the fake `claude`, whose new
  `handback` replays the hand-back as the e1 run measured it (registry busy throughout, Stop 1.2 s after the prompt,
  then idle). A worktree made with `git worktree add` on `task-t1-6-…` (the fixture roadmap's open T1-6, not the
  plan's T9-9) in a repo that adds found worktrees gets a session within 15 s while the hidden window has no focus,
  named `names-T1-6` on its card and with `-n`, `/task start T1-6` typed and the light idle, the user's session still
  selected; the worktree there at launch gets none; with the Settings checkbox off, a new one gets none in 12 s. A
  found row's *Add* starts one, selected, `found-fix-scroll` for `fix/scroll`. A hand-back as the first input keeps
  *Session 1*, and the prompt after labels it. Run with each fix taken out: without `<agent-message` in the filter
  the card read `<agent-message from="a0123456789abcdef">…`; without P2's name no card named `names-T1-6` came.
  The checkbox first didn't change on a click (it waited for main's answer), so it is its own field now, holding the
  choice as *Workflow plugin*'s does. Unit tests cover the branch names; the repo's own folder keeping no name is
  covered by `messages.spec`'s sessions there, and a reopen keeping its saved name by the existing reopen path,
  unchanged.
- 2026-12-10 — other sprints' tests P2 and P4 reshape, found by a full `pnpm e2e` (5 failed): 5.11's `start_session`
  and `remove_worktree` tests expected *Session 2* and *Session 3* for sessions in worktrees, now
  `act-repo-task-t9-asked` and `rm-repo-task-t8-done`; `canopy.spec`'s restart test waited for a worktree session's
  label on its card, now in the card's title under its name (the `turn` helper reads the title); its found-worktrees
  and collapsing tests click a found row's *Add* and then its **+**, which now made two sessions, so both turn the
  new setting off first, keeping what they test.
- 2026-12-10 — P5: ADR 0021 amended after 5.11's (names in worktrees superseding "any other session keeps Claude
  Code's own name"; labels only from the user's prompt), and the guide's card text.

## Close

- **Outcome:** every session in a linked worktree is named after its work (`<repo>-<id>` on a sprint's or task's
  branch, `canopy-T1-15` as from the plan; else `<repo>-<branch>`), and the card shows it; a label comes only from
  the user's own prompt, never from a subagent's hand-back (`<agent-message from="…">`, in auto mode); and a worktree
  added to the sidebar while Canopy runs gets a session of its own, its item's command typed and not sent, behind a
  per-repo setting on by default, *Start a session in a new worktree*. Code in `src/main/agents/claude/state.ts`,
  `src/main/api/session-api.ts` (`worktreeSessionName`), `src/main/worktree-sessions.ts`, `src/main/repos.ts`,
  `src/main/repo-store.ts` and the window's `NewWorktreeSessionField.tsx`; the e1 check `subagent-handback`; docs in
  ADRs 0021 and 0015, the sessions brief, `docs/guide.md`, `/worktree` and the plugin's copy.
- **Tests:** `pnpm ci:local` passed at the close (986 unit tests, 41 e2e). Each fix was run once taken out and its
  test failed: the filter's unit test, the e1 check's tests, and `e2e/session-names.spec.ts` (the hand-back labelled
  the card; without P2's name no card was named). The e1 check `subagent-handback` passed on 2.1.341 in auto mode
  on Haiku. `pnpm e1 analyze` on a copy of the saved E1 run of 2026-12-09: verdict unchanged.
  `pnpm ci:report` on [#72](https://github.com/eyalalon171/canopy/pull/72)'s head 86d608a: `ci:local (macOS)` passed
  (4m14s) and `ci:local (Linux)` passed (1m35s). This session's Canopy predates 5.7's `gate` tool, so the result is
  recorded here only.
- **Manual verification:** deferred to after the merge to `main` (maintainer, 2026-12-10), in the maintainer's own
  Canopy, as 5.11's: `/worktree` in a session makes a task's worktree, and its session appears named after the task
  with `/task start` typed; a session messaged before its first prompt keeps its name, and takes the label of the
  prompt typed after. Passed there on 2026-12-11 (maintainer), in a dev Canopy from `main` with its own data folder, beside the packaged one; found T5-19.
- **ADRs written:** none new. ADR 0021 amended (names in worktrees, labels only from the user's prompt), ADR 0015
  amended (*Start a session in a new worktree*); a note on the sessions brief's decision 13.
- **Retro:**
  - *Surprises:* the hand-back form comes with auto mode, not with a model: every session outside the harness runs
    in auto mode and the harness's in default. The first trials varied the model, and the check's model was chosen on
    that wrong reading before the cause showed (the check stays on Haiku, in auto mode).
  - *Durable:* none (maintainer).
- **Deferred:** the manual verification → after the merge (above). Nothing else.
- **Deviations:**
  ```yaml
  - action: none
    target: roadmap
    change: no downstream changes; the manual check runs after the merge
    rationale: every Plan item was built as planned; the e2e used the fixture plan's open T1-6 for the plan's T9-9
  ```
- **Next hint:** 5.13 brings `main` in: its tests that expect *Session N* or a label on the card of a session in a
  worktree need that session's name.

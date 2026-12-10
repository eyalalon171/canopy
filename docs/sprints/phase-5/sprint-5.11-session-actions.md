---
sprint: "5.11"
phase: 5
title: Sessions ask Canopy to act, confirmed in the window
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-5.11-session-actions
base:
depends_on: []
touches:
  - src/main/asks/
  - src/main/api/tools.ts
  - src/main/api/session-api.ts
  - src/main/agents/claude/state.ts
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/worktrees.ts
  - src/main/repos.ts
  - src/main/settings-store.ts
  - src/main/plans/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/label.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/session-actions.spec.ts
  - .claude/commands/worktree.md
  - plugin/skills/worktree/
  - docs/adr/
  - docs/research/briefs/sessions-design-brief.md
  - docs/research/briefs/plans-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.11 — Sessions ask Canopy to act, confirmed in the window

- **Phase:** 5 — Plans
- **Artifact:** a session can ask Canopy to start a session, remove a merged worktree or end a session, and each ask
  waits in the window until the maintainer confirms it; it can also show the maintainer a file, a diff or a plan row,
  and rename itself. Sessions in worktrees are named after their item or branch, a label comes only from the user's
  own prompt, and a worktree that's added gets a session of its own.
- **Goal:** sessions stop asking the maintainer to do by hand what Canopy can do on one confirm, and every session in
  the sidebar says what it works on.
- **Seed:** sprint [5.7](sprint-5.7-merge-order.md)'s *Decisions at planning* (the sessions brief's step 5.7 split in
  three); the [plans brief](../../research/briefs/plans-design-brief.md)'s decision 12; the
  [sessions brief](../../research/briefs/sessions-design-brief.md)'s decision 13; the
  [Control brief](../../research/briefs/control-design-brief.md)'s decision 9; the maintainer's points of 2026-12-10
  (below).

### Decisions at planning (maintainer, 2026-12-10)

- **A worktree that's added gets a session.** When a worktree is added to the sidebar, by hand or automatically,
  Canopy starts a Claude Code session there if none runs in it yet: a per-repo setting, on by default. A worktree a
  session's `/worktree` made gets its item's start command typed, not sent.
- **Sessions in worktrees are named after their work.** On a `sprint-*` or `task-*` branch, after the item, as a
  session from the plan already is (`<repo>-<id>`, sprint 5.4); on any other branch, `<repo>-<branch>`, with `/` made
  `-`. A name already given is kept, and `rename_session` lets a session set its own. The evidence: seven sessions
  started by hand on 2026-12-10 showed as *Session 2* to *Session 8*, matched to their work by folder.
- **A label comes from the user's own first prompt.** T2-32's session, whose first input was a coordinating session's
  start message, was labelled `<\agent-message from="…">…`, and its `from-name` followed.
- **`remove_worktree` covers the safe case only:** nothing uncommitted, the branch merged, no files only that
  worktree has beyond rebuildable ones. Anything else is refused with the reason; ADR 0005's carry-over stays Phase
  3's.
- **The confirms are a list main keeps** (Control brief, decision 9), shown in the sidebar's top bar as held messages
  are, so 7.1's Control page can list the same items.
- **Order:** right after 5.7 in the Execution queue, run beside it; 5.7 merges first.

## Plan

- [ ] **P1 Trial first** (`CLAUDE.md`, sprint 1.5 retro): find what gives a session a first prompt that starts
  `<agent-message` (or `<\agent-message`). The saved `pnpm e1 checks` runs of 2026-12-06 to 2026-12-09 show only
  `<cross-session-message` and `<task-notification>` prompts, which `isUserPrompt` already skips. Try, in one pinned
  throwaway session (`CLAUDE.md`: a trial never writes what every session reads): a subagent's hand-back, and a
  message from a session with a subagent running. Record the prompt's start and which hook carries it in the Log
  before P8 is built; add the form to `pnpm e1 checks` if a check can provoke it.
- [ ] **P2 The asks, in main** (`src/main/asks/`): each ask has an id, the caller's session, its kind, the words of
  what will happen, its choices and its time. It is kept in memory and dropped when its caller ends. The window shows
  waiting asks in the sidebar's top bar beside held messages, each with *Confirm* and *Decline*. Nothing acts before
  *Confirm*. The tool answers at once ("waiting for the user's OK in Canopy"), and the outcome reaches the caller as
  a notice from Canopy through 5.6's delivery and log. The tools that act stay out of the session's allow list (ADR
  0021): Claude Code may prompt as well, but only the window's *Confirm* acts.
- [ ] **P3 `start_session`:** a known repo (the caller's by default) and a place: its folder, a new worktree on a
  named branch from the default branch, or an existing worktree by its branch; an optional prompt of at most 8 KiB,
  typed and not sent once the adapter says Claude is ready, as *Start* from *Plans* does (5.2). The confirm shows the
  repo, the place, the branch and the prompt's full text. A declined ask leaves no worktree, branch or session behind
  (the plans brief's criterion).
- [ ] **P4 `remove_worktree`:** one of the caller's repo's linked worktrees, by its branch. In main, in order, stopping
  at the first that fails with its reason: nothing uncommitted or untracked (outside ignored files); the branch's head
  is in `origin/<default>`; no ignored files beyond the rebuildable ones (`node_modules/`, build output, links back to
  the main folder). The confirm says the worktree's Claude Code history stays under `~/.claude/projects/` (ADR 0005,
  step 4), and that a session running there ends first. `git worktree remove` without `--force`. Deleting the branch
  is a separate checkbox, off by default, run as `git branch -d`, never `-D`.
- [ ] **P5 `end_session`:** its own session or another running in its repo, ended as the sidebar's stop ends it; the
  confirm names the session and its branch.
- [ ] **P6 No confirm:** `show` offers the maintainer a link (a file at a line in *Files*, a file's diff in *Changes*,
  a row in *Plans*) that opens only when clicked; a path is the caller's folder's own, checked in main (ADR 0013).
  `rename_session` sets the caller's own name: plain characters, at most 40, not another running session's name in
  its repo. Kept in `sessions.json` and passed with `-n` on a reopen.
- [ ] **P7 Names in worktrees:** a session Canopy starts in a linked worktree (by hand, from *Start*, from
  `start_session` or P9) gets `<repo>-<id>` on a `sprint-<id>-…` or `task-t<id>-…` branch, else `<repo>-<branch>`.
  The repo's own folder is unchanged. A name already given is never replaced. Checkable: a session started by hand in
  the worktree on `task-t1-15-dismissed-worktree` is listed by the `sessions` tool, the sidebar and the log as
  `canopy-t1-15`.
- [ ] **P8 Labels from the user's prompt:** a session's label (`labelFromPrompt`) comes only from the first prompt the
  user typed. Every machine-made prompt P1 found is skipped as `<cross-session-message` already is, so until the user
  prompts, a session is its P7 name or *Session N*. Checkable: a session whose first input is a Canopy message keeps
  *Session N*; after the user's first prompt, its label is that prompt.
- [ ] **P9 A session in each added worktree:** a per-repo setting, *Start a session in a new worktree*, on by
  default (ADR 0015). When a worktree is added while Canopy runs (the found row's *Add*, or at once when the repo adds
  found worktrees), main starts a session there within 10 s, window focused or not, unless one runs there. Not for a
  dismissed worktree, nor for worktrees Canopy makes itself (they already get one), nor for every worktree on
  launch. On a `sprint-*` or `task-*` branch with the repo's plan source on, the item's start command is typed and
  not sent (`/sprint-start <id>` or `/task start <id>`, with `canopy:` when *Workflow plugin* is on, as 5.2 and 5.5
  type). The setup script doesn't run: it runs only in worktrees Canopy makes (`CLAUDE.md`).
- [ ] **P10 Docs:** ADR 0021 amended (the action tools, the asks, the names in worktrees, superseding its naming
  bullet's "any other session keeps Claude Code's own name"); ADR 0015 (P9's setting); a dated note on ADR 0005 (a
  session's removal, the safe case only); dated notes on the sessions brief's decision 13 and the plans brief's
  decision 12; `/worktree` (and the plugin's copy) says the new worktree's session starts in Canopy with its command
  typed, when it runs inside Canopy; `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the asks list (confirm, decline, caller ended); `remove_worktree`'s checks on fixtures (dirty, untracked,
  unmerged, an ignored file outside the rebuildable list, rebuildable only, merged and clean); P7's names (sprint,
  task, other branch, a `/` in it, the repo's folder, a name already given); `rename_session`'s refusals
- [ ] Unit: P8 with the prompt P1 recorded, its fixture cut to the fields the code reads (`CLAUDE.md`); run once with
  the fix taken out, and it must fail (sprint 2.12 retro)
- [ ] e2e (`e2e/session-actions.spec.ts`, the fake `claude`): a session calls `start_session` for a new worktree and
  nothing exists until *Confirm*; *Decline* leaves no worktree, branch or session; *Confirm* gives a session there
  with its prompt typed and not sent, named after its branch; `remove_worktree` on a dirty worktree is refused with
  the reason and on a merged, clean one removes it, keeping the branch; `end_session` ends the other session after
  *Confirm*; `show` puts a link in the window that opens *Files* at the line only when clicked; `rename_session`
  renames the sidebar's card; `show` and `rename_session` run with no prompt, the action tools are absent from the
  session's `--settings` allow list
- [ ] e2e: `git worktree add` on a `task-t9-9-…` branch in a repo set to add found worktrees: within 10 s a session
  runs there, named `<repo>-t9-9`, with `/task start T9-9` typed and not sent; with the setting off, none starts

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  a session asks to start another in a new worktree, and the maintainer confirms it in the top bar; `/worktree` in a
  session makes a task's worktree, and its session appears named after the task with `/task start` typed; after that
  branch merges, a session asks to remove its worktree, and the maintainer confirms it; a session renames itself and
  shows a file.

## Parallel work

- **Beside 5.7 merge-order,** which merges first; this branch brings `main` in after it. Both add tools to
  `src/main/api/tools.ts` and wire them in `session-api.ts`, `index.ts`, `src/shared/api.ts`, `src/preload/index.ts`
  and `src/renderer/src/App.tsx`: each adds its own block, and this branch keeps 5.7's. 5.7 owns `src/main/batch/`
  and the cards' waiting line; this branch owns `src/main/asks/` and the sidebar's top bar. Both amend ADR 0021 and
  `docs/guide.md`: this branch adds its own dated amendment after 5.7's. Both touch `/worktree`: 5.7 its order steps
  3 and 7, this branch its session start.
- **T2-30 api-light** (its branch changes `src/main/api/tools.ts`, `src/shared/api.ts`, `index.ts` and the preload):
  whichever merges second keeps the other's change.
- **T1-15 dismissed-worktree** merged on 2026-12-10 (#43): a dismissed mark is dropped once git no longer lists the
  worktree, so a worktree made again at that path is new, and P9 starts a session there.
- **5.12 batch-coordination** depends on 5.7 and comes after this sprint.

## Open questions

- **Where `show`'s link appears** (P6): on the caller's card, in its *Messages* tab, or in the top bar; a mockup of
  three or four variants at `/sprint-start` (`CLAUDE.md`).
- **One ADR or an amendment** (P10): ADR 0021 amended, or a new ADR for actions and the asks, decided at the start.
- **A worktree added while its repo's *Plans* is off** (P9): a session starts with nothing typed, as for any other
  branch, unless the start shows a reason to read the plan anyway.

## Log

- 2026-12-10 — planned; seed: 5.7's *Decisions at planning*, the Control brief (decision 9), and the maintainer's
  points of 2026-12-10 on sessions in added worktrees, names after the branch, and labels from Canopy's messages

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

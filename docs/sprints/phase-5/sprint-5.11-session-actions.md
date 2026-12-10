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
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/worktrees.ts
  - src/main/repos.ts
  - src/main/plans/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/fake-agent/claude
  - e2e/session-actions.spec.ts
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
  and rename itself. (Names in worktrees, labels from the user's prompt and a session in each added worktree went to
  sprint [5.14](sprint-5.14-session-names.md) at planning.)
- **Goal:** sessions stop asking the maintainer to do by hand what Canopy can do on one confirm.
- **Seed:** sprint [5.7](sprint-5.7-merge-order.md)'s *Decisions at planning* (the sessions brief's step 5.7 split in
  three); the [plans brief](../../research/briefs/plans-design-brief.md)'s decision 12; the
  [sessions brief](../../research/briefs/sessions-design-brief.md)'s decision 13; the
  [Fly brief](../../research/briefs/fly-design-brief.md)'s decision 9; the maintainer's points of 2026-12-10
  (below).

### Decisions at planning (maintainer, 2026-12-10)

- **Split at planning** (maintainer, 2026-12-10): names in worktrees, labels from the user's own prompt and a session
  in each added worktree (this file's P1, P7, P8 and P9 as first planned) are sprint
  [5.14](sprint-5.14-session-names.md), run beside this one and merged after it.
- **`remove_worktree` covers the safe case only:** nothing uncommitted, the branch merged, no files only that
  worktree has beyond rebuildable ones. Anything else is refused with the reason; ADR 0005's carry-over stays Phase
  3's.
- **The confirms are a list main keeps** (Fly brief, decision 9), shown in the sidebar's top bar as held messages
  are, so 7.1's Fly page can list the same items.
- **Order:** right after 5.7 in the Execution queue, run beside it; 5.7 merges first.

## Plan

- [ ] **P1 The asks, in main** (`src/main/asks/`): each ask has an id, the caller's session, its kind, the words of
  what will happen, its choices and its time. It is kept in memory and dropped when its caller ends. The window shows
  waiting asks in the sidebar's top bar beside held messages, each with *Confirm* and *Decline*. Nothing acts before
  *Confirm*. The tool answers at once ("waiting for the user's OK in Canopy"), and the outcome reaches the caller as
  a notice from Canopy through 5.6's delivery and log. The tools that act stay out of the session's allow list (ADR
  0021): Claude Code may prompt as well, but only the window's *Confirm* acts.
- [ ] **P2 `start_session`:** a known repo (the caller's by default) and a place: its folder, a new worktree on a
  named branch from the default branch, or an existing worktree by its branch; an optional prompt of at most 8 KiB,
  typed and not sent once the adapter says Claude is ready, as *Start* from *Plans* does (5.2). The confirm shows the
  repo, the place, the branch and the prompt's full text. A declined ask leaves no worktree, branch or session behind
  (the plans brief's criterion).
- [ ] **P3 `remove_worktree`:** one of the caller's repo's linked worktrees, by its branch. In main, in order, stopping
  at the first that fails with its reason: nothing uncommitted or untracked (outside ignored files); the branch's head
  is in `origin/<default>`; no ignored files beyond the rebuildable ones (`node_modules/`, build output, links back to
  the main folder). The confirm says the worktree's Claude Code history stays under `~/.claude/projects/` (ADR 0005,
  step 4), and that a session running there ends first. `git worktree remove` without `--force`. Deleting the branch
  is a separate checkbox, off by default, run as `git branch -d`, never `-D`.
- [ ] **P4 `end_session`:** its own session or another running in its repo, ended as the sidebar's stop ends it; the
  confirm names the session and its branch.
- [ ] **P5 No confirm:** `show` offers the maintainer a link (a file at a line in *Files*, a file's diff in *Changes*,
  a row in *Plans*) that opens only when clicked; a path is the caller's folder's own, checked in main (ADR 0013).
  `rename_session` sets the caller's own name: plain characters, at most 40, not another running session's name in
  its repo. Kept in `sessions.json` and passed with `-n` on a reopen.
- [ ] **P6 Docs:** ADR 0021 amended (the action tools and the asks); a dated note on ADR 0005 (a session's removal,
  the safe case only); dated notes on the sessions brief's decision 13 and the plans brief's decision 12;
  `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the asks list (confirm, decline, caller ended); `remove_worktree`'s checks on fixtures (dirty, untracked,
  unmerged, an ignored file outside the rebuildable list, rebuildable only, merged and clean); `rename_session`'s
  refusals
- [ ] e2e (`e2e/session-actions.spec.ts`, the fake `claude`): a session calls `start_session` for a new worktree and
  nothing exists until *Confirm*; *Decline* leaves no worktree, branch or session; *Confirm* gives a session there
  with its prompt typed and not sent; `remove_worktree` on a dirty worktree is refused with
  the reason and on a merged, clean one removes it, keeping the branch; `end_session` ends the other session after
  *Confirm*; `show` puts a link in the window that opens *Files* at the line only when clicked; `rename_session`
  renames the sidebar's card; `show` and `rename_session` run with no prompt, the action tools are absent from the
  session's `--settings` allow list

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  a session asks to start another in a new worktree, and the maintainer confirms it in the top bar; after that
  worktree's branch merges, a session asks to remove it, and the maintainer confirms it; a session renames itself and
  shows a file.

## Parallel work

- **Beside 5.7 merge-order,** which merges first; this branch brings `main` in after it. Both add tools to
  `src/main/api/tools.ts` and wire them in `session-api.ts`, `index.ts`, `src/shared/api.ts`, `src/preload/index.ts`
  and `src/renderer/src/App.tsx`: each adds its own block, and this branch keeps 5.7's. 5.7 owns `src/main/batch/`
  and the cards' waiting line; this branch owns `src/main/asks/` and the sidebar's top bar. Both amend ADR 0021 and
  `docs/guide.md`: this branch adds its own dated amendment after 5.7's.
- **Beside 5.14 session-names** (maintainer, 2026-12-10), split from this sprint, which merges after it: both edit
  `sessions.ts`, `session-store.ts`, `worktrees.ts`, `index.ts`, `src/shared/api.ts` and `src/preload/index.ts`; this
  branch adds the asks and the tools that act, 5.14 the names, labels and the start in added worktrees. 5.14 amends
  ADR 0021 after this branch. `start_session`'s session gets 5.14's name once both are in.
- **Beside 5.13 plans-several,** which merges after this branch and 5.14, and edits `tools.ts` and the shared API too:
  each keeps the other's block.
- **Beside T5-17** (the waiting mark on the cards), which merges first and edits `App.tsx`'s cards; this branch owns
  the sidebar's top bar.
- **T2-30 api-light** merged on 2026-12-10: the `sessions` tool reports the window's light (*finished* or *seen*);
  the action tools leave it as it is.
- **5.12 batch-coordination** depends on 5.7 and comes after this sprint and 5.13.

## Open questions

- **Where `show`'s link appears** (P5): on the caller's card, in its *Messages* tab, or in the top bar; a mockup of
  three or four variants at `/sprint-start` (`CLAUDE.md`).
- **One ADR or an amendment** (P6): ADR 0021 amended, or a new ADR for actions and the asks, decided at the start.

## Log

- 2026-12-10 — planned; seed: 5.7's *Decisions at planning*, the Fly brief (decision 9), and the maintainer's
  points of 2026-12-10 on sessions in added worktrees, names after the branch, and labels from Canopy's messages
- 2026-12-10 — split (maintainer): P1, P7, P8 and P9 went to sprint 5.14 session-names; P2–P6 and P10 renumbered P1–P6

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

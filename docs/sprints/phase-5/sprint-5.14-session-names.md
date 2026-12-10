---
sprint: "5.14"
phase: 5
title: Sessions named after their work, and one in each added worktree
status: in-progress
planned: 2026-12-10
opened: 2026-12-10
closed:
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
  - src/main/plans/start.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/label.ts
  - src/preload/index.ts
  - src/renderer/src/SettingsView.tsx
  - e2e/fake-agent/claude
  - e2e/session-names.spec.ts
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

- [ ] **P1 Trial first** (`CLAUDE.md`, sprint 1.5 retro): find what gives a session a first prompt that starts
  `<agent-message` (or `<\agent-message`). The saved `pnpm e1 checks` runs of 2026-12-06 to 2026-12-09 show only
  `<cross-session-message` and `<task-notification>` prompts, which `isUserPrompt` already skips. Try, in one pinned
  throwaway session (`CLAUDE.md`: a trial never writes what every session reads): a subagent's hand-back, and a
  message from a session with a subagent running. Record the prompt's start and which hook carries it in the Log
  before P3 is built; add the form to `pnpm e1 checks` if a check can provoke it.
- [ ] **P2 Names in worktrees:** a session Canopy starts in a linked worktree (by hand, from *Start*, from 5.11's
  `start_session` or P4) gets `<repo>-<id>` on a `sprint-<id>-…` or `task-t<id>-…` branch, else `<repo>-<branch>`.
  The repo's own folder is unchanged. A name already given is never replaced. Checkable: a session started by hand in
  the worktree on `task-t1-15-dismissed-worktree` is listed by the `sessions` tool, the sidebar and the log as
  `canopy-t1-15`.
- [ ] **P3 Labels from the user's prompt:** a session's label (`labelFromPrompt`) comes only from the first prompt the
  user typed. Every machine-made prompt P1 found is skipped as `<cross-session-message` already is, so until the user
  prompts, a session is its P2 name or *Session N*. Checkable: a session whose first input is a Canopy message keeps
  *Session N*; after the user's first prompt, its label is that prompt.
- [ ] **P4 A session in each added worktree:** a per-repo setting, *Start a session in a new worktree*, on by
  default (ADR 0015). When a worktree is added while Canopy runs (the found row's *Add*, or at once when the repo adds
  found worktrees), main starts a session there within 10 s, window focused or not, unless one runs there. Not for a
  dismissed worktree, nor for worktrees Canopy makes itself (they already get one), nor for every worktree on
  launch. Main finds a worktree added while the window isn't focused by its own 10 s read. On a `sprint-*` or
  `task-*` branch with the repo's plan source on (with it off, nothing is typed), the item's start command is typed and
  not sent (`/sprint-start <id>` or `/task start <id>`, with `canopy:` when *Workflow plugin* is on, as 5.2 and 5.5
  type). The setup script doesn't run: it runs only in worktrees Canopy makes (`CLAUDE.md`).
- [ ] **P5 Docs:** ADR 0021 amended (the names in worktrees, superseding its naming bullet's "any other session keeps
  Claude Code's own name"), after 5.11's amendment; ADR 0015 (P4's setting); `/worktree` (and the plugin's copy) says
  the new worktree's session starts in Canopy with its command typed, when it runs inside Canopy; `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: P2's names (sprint, task, other branch, a `/` in it, the repo's folder, a name already given)
- [ ] Unit: P3 with the prompt P1 recorded, its fixture cut to the fields the code reads (`CLAUDE.md`); run once with
  the fix taken out, and it must fail (sprint 2.12 retro)
- [ ] e2e (`e2e/session-names.spec.ts`, the fake `claude`): `git worktree add` on a `task-t9-9-…` branch in a repo set
  to add found worktrees: within 10 s a session runs there, named `<repo>-t9-9`, with `/task start T9-9` typed and
  not sent; with the setting off, none starts; a session whose first input is a message keeps *Session N*

### Manual verification
- [ ] In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own (the steps
  are given at the close), in a throwaway repo that carries this branch's workflow (`CLAUDE.md`, sprint 5.5 retro):
  `/worktree` in a session makes a task's worktree, and its session appears named after the task with `/task start`
  typed; a session messaged before its first prompt keeps its name, and takes the label of the prompt typed after.

## Parallel work

- **Beside 5.11 session-actions,** split from it, which merges first; this branch brings `main` in after it. Both
  edit `sessions.ts`, `session-store.ts`, `worktrees.ts`, `index.ts`, `src/shared/api.ts` and `src/preload/index.ts`:
  5.11 adds the asks and the tools that act, this branch the names, labels and the start in added worktrees; each
  keeps the other's block. Both amend ADR 0021, `docs/guide.md` and `/worktree`: this branch adds its own dated
  amendment after 5.11's. `start_session` (5.11) names its session through this branch's P2 once both are in.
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

---
sprint: "1.4"
phase: 1
title: A worktree for a second session
status: planned              # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened:
closed:
branch: sprint-1.4-worktree-start
base:
depends_on: ["1.2"]
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - docs/adr/
  - README.md
issues: []
---

# Sprint 1.4 — A worktree for a second session

- **Phase:** 1 — Radar
- **Artifact:** "New session" on a repo that already has a session offers a new git worktree — a sibling folder on a
  new branch — or one of the repo's existing worktrees, so parallel sessions stop sharing a folder. Each session's row
  shows its branch and how long since its light last changed.
- **Goal:** two sessions on one repo can no longer overwrite each other's edits, without leaving Canopy.
- **Seed:** brief decision 4; roadmap rows 1.4 (incl. 1.2's open question on the list); ADR 0005 (removal, Phase 3);
  maintainer's choices 2026-12-04 (Log).

## Plan

- [ ] **P1 When to offer.** "New session" on a repo with no session running in it, and no other worktrees, starts in
  the repo's folder at once, as in 1.2. Otherwise it opens a dialog in the window with three choices: **new worktree**
  (the default), **an existing worktree**, or **the repo's own folder** — the last with 1.2's warning when a session
  already runs there. Esc or Cancel starts nothing.
- [ ] **P2 New worktree.** One name field, pre-filled (`session-<n>`), checked with `git check-ref-format --branch`.
  The folder is `<repo>-<name>` beside the repo and the branch is `<name>`, started from the **repo's default branch**
  — `origin/HEAD`'s target (e.g. `origin/main`), else a local `main` or `master`, else the main folder's HEAD — with no
  fetch and no upstream set (`git worktree add --no-track -b <name> <folder> <base>`). The dialog names the base and
  its commit before you confirm ("from origin/main at 3f2a1c0, 2 days old"). An existing folder or branch is refused
  with a message; nothing is ever overwritten.
- [ ] **P3 Existing worktrees.** The dialog lists the repo's linked worktrees from `git worktree list --porcelain`
  (folder name and branch; detached HEAD shown as such). Picking one starts the session there; nothing is created. A
  worktree whose folder is gone shows as missing and can't be picked.
- [ ] **P4 Sessions in worktrees.** A worktree session sits under its repo in the list and runs `claude` in the
  worktree folder, with Canopy's hooks as any other. The pane header names the folder and branch. In a new folder
  Claude Code asks to trust it; the user answers in the terminal (T1-1).
- [ ] **P5 List rows (1.2's open question).** Under each session's label, a second line: its branch, the worktree's
  folder name when it isn't the repo's own, and the time since its light last changed ("4 min"). The branch is read
  at start and at the end of each turn (Claude can switch branches); the age updates every 30 s.
- [ ] **P6 Nothing is removed.** Ending or removing a session leaves its worktree and branch on disk; Canopy deletes
  no folder and no branch in this sprint. Safe removal is Phase 3 (ADR 0005).
- [ ] **P7 ADR 0009 — creating worktrees:** where they go, how they're named, the base branch and why there's no
  fetch or upstream, and that creation never overwrites.
- [ ] **P8 End-to-end test.** A second session on a repo opens the dialog; a new worktree is created from the
  default branch of a local bare "origin" and the session runs in it (the fake `claude` prints its folder); the list
  shows the branch; a name that exists is refused; an existing worktree can be picked; nothing is deleted.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR (both runners); `pnpm e2e` passes on macOS
- [ ] Git operations against real git in temporary repos: default-branch resolution (origin/HEAD, no remote,
  detached), worktree listing, creation, refusal of an existing folder, branch or bad name, no upstream set
- [ ] Window model: dialog choices, worktree sessions under their repo, row details and age

### Manual verification
- [ ] The maintainer starts two sessions on one of their repos: the second goes into a new worktree, both work
  without touching each other's files, and the list shows each branch.
- [ ] A worktree made with `/sprint-worktree` shows in the dialog and a session starts in it.

## Open questions

- The brief's per-repo setting to force *always* or *never* a worktree: add it in this sprint (a field in
  `repos.json`, so a version change under ADR 0008), or wait until the dialog has been used?
- Sprint 1.5 reopens sessions after a restart: it must save each session's folder (worktree or not). Nothing to do
  here beyond keeping the folder on the session.

## Log

- 2026-12-04 — planned; seed: roadmap row 1.4, brief decision 4, sprint 1.2 close. Maintainer chose: 1.4 before 1.3;
  the new branch starts from the repo's default branch; the name is typed (pre-filled); the dialog lists existing
  worktrees; list rows show the branch and the age of the light.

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

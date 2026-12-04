---
sprint: "1.4"
phase: 1
title: A worktree for a second session
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed: 2026-12-04
branch: sprint-1.4-worktree-start
base: main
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
  shows its branch and how long since its light last changed. Each repo can be set to ask, always or never use a
  worktree.
- **Goal:** two sessions on one repo can no longer overwrite each other's edits, without leaving Canopy.
- **Seed:** brief decision 4; roadmap rows 1.4 (incl. 1.2's open question on the list); ADR 0005 (removal, Phase 3);
  maintainer's choices 2026-12-04 (Log).

## Plan

- [x] **P1 When to offer** (repo set to *ask*, the default). "New session" on a repo with no session running in it,
  and no other worktrees, starts in the repo's folder at once, as in 1.2. Otherwise it opens a dialog in the window
  with three choices: **new worktree**, **an existing worktree**, or **the repo's own folder** — the last with 1.2's
  warning when a session already runs there. The repo's folder is pre-selected when no session runs in it (brief
  decision 4: the first session runs there), otherwise *new worktree*. Esc or Cancel starts nothing.
- [x] **P2 New worktree.** One name field, pre-filled (`session-<n>`), checked with `git check-ref-format --branch`.
  The folder is `<repo>-<name>` beside the repo and the branch is `<name>`, started from the **repo's default branch**
  — `origin/HEAD`'s target (e.g. `origin/main`), else a local `main` or `master`, else the main folder's HEAD — with no
  fetch and no upstream set (`git worktree add --no-track -b <name> <folder> <base>`). The dialog names the base and
  its commit before you confirm ("from origin/main at 3f2a1c0, 2 days old"). An existing folder or branch is refused
  with a message; nothing is ever overwritten.
- [x] **P3 Existing worktrees.** The dialog lists the repo's linked worktrees from `git worktree list --porcelain`
  (folder name and branch; detached HEAD shown as such). Picking one starts the session there; nothing is created. A
  worktree whose folder is gone shows as missing and can't be picked.
- [x] **P4 Per-repo setting** (brief decision 4). Each repo's row has a *Worktrees* choice: **ask** (default, P1),
  **always** (a second session goes straight into a new worktree with the pre-filled name; the dialog opens only if
  that name is taken) or **never** (always the repo's folder, as in 1.2). Saved in `repos.json`, which becomes
  version 2: a version-1 file is read and upgraded on the next save; a newer version is still never overwritten
  (ADR 0008).
- [x] **P5 Adding a worktree's folder.** Adding a folder that is a linked worktree of another repo adds that repo
  (the main folder from `git worktree list --porcelain`) and says so ("Added canopy; canopy-fix-login is one of its
  worktrees"); if the repo is already listed, nothing is added and the message says so. The worktree then shows in
  that repo's dialog (P3). On load, a saved entry that is a linked worktree is folded into its repo the same way (or
  dropped if the repo is already listed). When the main folder is gone or the repo is bare, the worktree stays a repo
  of its own, as in 1.2.
- [x] **P6 Sessions in worktrees.** A worktree session sits under its repo in the list and runs `claude` in the
  worktree folder, with Canopy's hooks as any other. The pane header names the folder and branch. In a new folder
  Claude Code asks to trust it; the user answers in the terminal (T1-1).
- [x] **P7 List rows (1.2's open question).** Under each session's label, a second line: its branch, the worktree's
  folder name when it isn't the repo's own, and the time since its light last changed ("4 min"). The branch is read
  at start and at the end of each turn (Claude can switch branches); the age updates every 30 s.
- [x] **P8 Nothing is removed.** Ending or removing a session leaves its worktree and branch on disk; Canopy deletes
  no folder and no branch in this sprint. Safe removal is Phase 3 (ADR 0005).
- [x] **P9 ADR 0009 — creating worktrees:** where they go, how they're named, the base branch and why there's no
  fetch or upstream, and that creation never overwrites.
- [x] **P10 End-to-end test.** A second session on a repo opens the dialog; a new worktree is created from the
  default branch of a local bare "origin" and the session runs in it (the fake `claude` prints its folder); the list
  shows the branch; a name that exists is refused; an existing worktree can be picked; nothing is deleted.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (both runners); `pnpm e2e` passes on macOS
- [x] Git operations against real git in temporary repos: default-branch resolution (origin/HEAD, no remote,
  detached), worktree listing, creation, refusal of an existing folder, branch or bad name, no upstream set
- [x] Window model: dialog choices and default, worktree sessions under their repo, row details and age
- [x] Repo store: setting saved and loaded; a version-1 file is read and upgraded; a newer version is not overwritten
- [x] Adding a worktree's folder resolves to its repo (real git): already listed, main folder gone, bare repo; a saved
  worktree entry is folded on load

### Manual verification
- [x] The maintainer starts two sessions on one of their repos: the second goes into a new worktree, both work
  without touching each other's files, and the list shows each branch.
- [x] Setting a repo to *always* skips the dialog; *never* starts in the repo folder; both survive a restart.
- [x] A worktree made with `/sprint-worktree` shows in the dialog and a session starts in it.

## Open questions

- Sprint 1.5 reopens sessions after a restart: it must save each session's folder (worktree or not). Nothing to do
  here beyond keeping the folder on the session.

## Log

- 2026-12-04 — planned; seed: roadmap row 1.4, brief decision 4, sprint 1.2 close. Maintainer chose: 1.4 before 1.3;
  the new branch starts from the repo's default branch; the name is typed (pre-filled); the dialog lists existing
  worktrees; list rows show the branch and the age of the light.
- 2026-12-04 — opened (planned 2026-12-04). Maintainer settled the open question: the per-repo *ask / always /
  never* setting comes in this sprint (P4, `repos.json` version 2). P1 refined: the dialog pre-selects the repo's
  folder when no session runs there. Plan items renumbered P1–P9.
- 2026-12-04 — added P5 (maintainer): adding a linked worktree's folder adds its main repo instead, and saved worktree
  entries are folded into their repo on load. Items renumbered P1–P10.
- 2026-12-04 — step 1, git and storage in main: `git.ts` (local git only, repo-redirecting `GIT_*` variables
  dropped), `worktrees.ts` (default base, list, resolve a worktree's repo, name check and suggestion, create) and
  `repos.json` version 2 (choice per repo, saved worktrees folded on load), all tested against real git. Found: a
  worktree whose repo folder was moved is unreadable to git itself (its `.git` file points nowhere), so it's refused
  like any non-repo; git orders linked worktrees itself, so only the repo's own folder is promised first.
- 2026-12-04 — step 2, main ↔ window: `CanopyApi` gains `setWorktrees`, `worktreeOptions`, `checkWorktreeName`,
  `createWorktree` and `onBranch`; `startSession` takes a `folder` and returns it with its branch. Main checks every
  call (`repos.ts`): the repo must be listed and there, a session folder must be the repo's own or one of its
  worktrees, and a new worktree's base must be a full commit id (the one the dialog showed). Sessions now start only
  in a listed repo. A session's branch is re-read at each `turn_ended`; a repo can't be removed while a session runs
  in any of its folders. Adding a folder says when it was a worktree or already listed.
- 2026-12-04 — step 3, the window: the New session dialog (`NewSessionDialog.tsx`, an HTML `<dialog>`, so Esc
  cancels), the *Second session* choice under each repo (shown on hover, or always when not *Ask*), each session's
  folder, branch and light age on its row (`stamp` keeps the clock out of the reducer), and the folder and branch in
  the pane header. The 1.2 end-to-end test now goes through the dialog for its shared-folder session. Checked in the
  built app with the fake `claude` against a throwaway repo with an origin and worktrees: defaults, a bad name, a
  new worktree from `origin/main`, an existing worktree, and the note when a worktree's folder is added.
- 2026-12-04 — step 4: ADR 0009 accepted. Step 5, end to end: a second test drives a repo cloned from a local bare
  "origin" and one commit ahead of it, with a worktree made by git. Covered: adding the worktree's folder adds the repo
  with its note; the first session's dialog pre-selects the repo folder; the second's defaults to a new worktree
  `session-2` from `origin/main` (not the local `main`), refuses a taken branch, and runs in `shop-feat-search` with
  no upstream; a branch switched during a turn shows at its end; an existing worktree can be picked; Esc starts
  nothing; *always* and *never* skip the dialog; after Stop and quit every worktree folder and branch is still there
  and `repos.json` keeps the choice. The fake `claude` gained `where` (prints its folder) and `newbranch` (real `git
  switch` within a turn). Stable over three repeat runs (~2 s for the new test).
- 2026-12-04 — maintainer's manual checks all passed. Closed.
- 2026-12-04 — after the close, CI's macOS end-to-end run failed: the dialog's Start button "not stable" for 30 s.
  Cause, reproduced locally by forcing classic scrollbars (the kind that take space, as on a machine with no
  trackpad) and shrinking the window: a terminal's fixed-size screen stuck out of a pane a few pixels, the page grew
  scrollbars, the terminals shrank and refitted, the scrollbars went, and so on every frame — everything centred,
  like the dialog, shook. Present since 1.2 at some window sizes; the dialog made it visible. Fix: the page never
  scrolls and each terminal clips its screen (`styles.css`); measured stable over 40 frames at six window sizes.
- 2026-12-04 — so a local run sees what CI sees (maintainer): the end-to-end test now draws classic scrollbars, and a
  third test checks the window holds still at five sizes (it fails without the fix, at 900×600); `pnpm ci:local` runs
  CI's steps. CI no longer runs on draft PRs: on ready PRs, pushes to `main` and on demand.

## Close

- **Outcome:** New session on a repo that's busy or has worktrees opens a dialog: a new worktree (`<repo>-<name>`
  beside the repo on branch `<name>`, from `origin/HEAD` with no fetch and no upstream), an existing worktree, or the
  repo's own folder. Each repo has a *Second session* choice (ask, new worktree, repo folder) in `repos.json`
  version 2. Adding a worktree's folder adds its repo. Rows show branch, worktree and the light's age. Nothing is
  removed. [PR #5](https://github.com/eyalalon171/canopy/pull/5); code in `src/main/{git,worktrees,repos}.ts`,
  `src/main/repo-store.ts`, `src/renderer/src/NewSessionDialog.tsx`; ADR 0009.
- **Tests:** `pnpm check` passes (148 tests, git operations against real git); `pnpm e2e` passes, 2 tests, stable over
  repeat runs. CI on PR #5: Linux ✅; macOS first failed on a layout loop with classic scrollbars, fixed (Log), then
  see the PR.
- **Manual verification:** confirmed by the maintainer (2026-12-04): two sessions on one of their repos, the second in
  a new worktree, each branch in the list; a `/sprint-worktree` worktree picked from the dialog; *always* and *never*
  skip the dialog and survive a restart.
- **ADRs written:** 0009 (creating worktrees), accepted.
- **Retro:**
  - Surprised: adding a folder that is itself a worktree wasn't planned until the maintainer asked at the opening;
    it became P5. Otherwise the plan held.
  - Durable: after a UI change, look at it in the built app (fake `claude`, stubbed dialogs, screenshots) before
    handing it to the maintainer → `CLAUDE.md`, *Working together*. Sprint 1.5 restores each session in its own
    folder, worktree included → roadmap row 1.5.
- **Deferred:** none.
- **Deviations:**
  ```yaml
  - action: reshape
    target: sprint 1.5 resume
    change: reopening restores each session in its own folder (a worktree included) under its repo
    rationale: since 1.4 a session may run in a worktree; the link noted when 1.4 was planned
  ```
- **Next hint:** 1.5 saves each session's repo and folder (`SessionEntry.repoPath`, `.folder`) and must cope with a
  worktree that's gone since; 1.3 is unchanged by this sprint.

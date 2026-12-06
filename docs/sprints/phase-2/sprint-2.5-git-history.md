---
sprint: "2.5"
phase: 2
title: Git history — push status and a history graph in Changes
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed:
branch: sprint-2.5-git-history
base: main
depends_on: ["2.2"]
touches:
  - src/main/
  - src/preload/
  - src/shared/api.ts
  - src/renderer/src/ChangesPane.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/ (new files for the graph)
  - e2e/
  - docs/adr/0013-what-the-window-may-read.md
  - README.md
issues: []
---

# Sprint 2.5 — Git history: push status and a history graph in Changes

- **Phase:** 2 — Workspace
- **Artifact:** the *Changes* tab shows whether the session's branch is pushed: commits to push (↑) and to pull
  (↓), counted against the last fetch, or *not published*. The count is on the tab and in a branch line at the top of
  the pane. Under the changes list is a *Graph* of the branch's history, laid out as VS Code's *Graph* lays it out.
  Clicking a commit lists its changed files, and clicking a file shows its diff in the right pane. All of it is
  read-only, and Canopy never fetches.
- **Goal:** see what a session has committed, and whether it is pushed, without leaving Canopy.
- **Seed:** the maintainer's comment during sprint 2.4 (its Log, 2026-12-06), queued as roadmap row 2.5. 2.4's Next
  hint: start from how VS Code's *Graph* lays out the history. Choices settled at opening (maintainer, 2026-12-06):
  a commit opens to its files and their diffs; the graph shows VS Code's *Auto* refs; the push status counts both
  ahead and behind.

## Plan

- [ ] **P1 Read the reference first.** Read VS Code's lane layout (`src/vs/workbench/contrib/scm/browser/scmHistory.ts`,
  MIT) and how its *Graph* rows look. Note in the Log how lanes, colours and merges are drawn, and whether Canopy
  adapts that code or writes its own. Any adapted code keeps VS Code's MIT notice in its file header.
- [ ] **P2 Push status, read in main.** For the session's folder, main reads the branch, its upstream, and the
  commits ahead and behind it (`git rev-list --left-right --count @{u}...HEAD`), from local refs only. It also reads
  when the folder last fetched (the age of `FETCH_HEAD`). The states are: counts; *not published* (no upstream); the
  upstream configured but its remote branch gone; a detached HEAD; and not a git folder. Unit tests cover each state
  against real git, with a local bare repo as the remote. No command fetches or touches the network.
- [ ] **P3 Push status, shown.** The *Changes* tab shows `↑2 ↓1` after its count, or nothing when both are 0. A
  branch line at the top of the pane shows the branch, its upstream and the counts, or *not published*, plus "fetched
  3 h ago" and a tooltip saying Canopy doesn't fetch. A commit or a push made in the session's terminal shows within
  one read: 3 s while the tab is shown, otherwise on the session's next state change.
- [ ] **P4 History, read in main.** `git log --topo-order` over VS Code's *Auto* refs: `HEAD`, its upstream if it
  has one, and the base branch (the repo's default branch, found as `worktrees.ts` finds it) when it differs. Each
  commit has its hash, parents, author, date, subject and refs. The first page has 50 commits, and more load when
  the list is scrolled to its end. Main chooses the refs: the window sends only a session and a page. Unit tests run
  against real git: a linear history, a branch ahead of its base, a merge, and an empty repo.
- [ ] **P5 The graph.** A *Graph* section under the changes list, in the left column of *Changes*. Each row has its
  lane graphic, subject, author and relative date. The current branch, its upstream and the base carry labels.
  Commits to push and commits to pull are marked apart, as VS Code marks outgoing and incoming. The lane layout is a
  pure function, unit-tested on a linear history, a branch, a merge, crossing lanes and a lane that ends. Hovering a
  row shows the full message, author, date and short hash.
- [ ] **P6 A commit's files and their diffs.** Clicking a commit opens it to list its changed files against its first
  parent, with letters and paths as in the changes list (a root commit lists every file as added). Clicking a file
  shows its diff in the right pane, in the same read-only Monaco view as uncommitted changes, with *Show whitespace*
  honoured. The caps are ADR 0013's: 1,000 files, 1 MB per side, binary files and submodules shown as a reason.
- [ ] **P7 ADR 0013 amended** for history. The window names a session, and a commit only as a row main listed for
  that session (a full 40-character hash). A file's sides are read only as a row of that commit's list
  (`git cat-file` on `<hash>:<path>` and `<parent>:<path>`), with the path checked as before. The maintainer accepts
  it.
- [ ] **P8 Kept across switches and reads.** Switching to another session and back keeps the open commit, its
  selected file and the graph's scroll position. A new commit appears at the top within one read, and doesn't close
  an open commit or reset the scroll.
- [ ] **P9 Edges.** A repo with no commits, a folder that isn't in git, a gone folder, a closed session (read from
  its saved folder, as *Changes* is), and a detached HEAD each show a plain message or a sensible graph, never an
  error. A long history pages without freezing the window: one read at a time, as 2.2's list does.
- [ ] **P10 End-to-end test and a look.** An e2e test with the fake `claude`, a temp repo and a local bare remote
  checks the following: *not published* on a new branch; `↑1` after a commit once the branch is pushed; the graph
  lists the commit; clicking it lists its file; clicking the file shows its diff. Before it's handed to the
  maintainer, Claude checks it in the built app with the window hidden, takes screenshots, and switches to another
  session and back. README updated.

## Testing

### Automated tests
- [ ] `pnpm ci:local` passes (`pnpm check` + `pnpm e2e`), and CI passes on the sprint PR
- [ ] Push status: each P2 state, with real git and a local bare remote (`src/main/*.test.ts`)
- [ ] History: P4's histories with real git; paging returns no commit twice and skips none
- [ ] Lane layout: P5's shapes, as a pure function
- [ ] ADR 0013's history rule: a hash main didn't list, a path not in the commit's list, `..` and an option-like path
  are each refused
- [ ] e2e: P10's flow

### Manual verification
- [ ] The maintainer opens *Changes* on a sprint branch that isn't pushed and sees *not published*. After a push from
  the session's terminal it reads `↑0`, and after a commit `↑1`, within 3 s.
- [ ] On a worktree session, the graph shows the branch against `main` with its labels, and commits to push marked.
- [ ] A commit opens to its files, a file shows its diff, and the selection survives a switch to another session and
  back.
- [ ] After a `git fetch` in a shell tab that brings in new commits, `↓n` shows, and "fetched" reads "just now".

## Parallel work

Runs beside **2.6 look** (worktree `canopy-2.6`) and **2.7 harness** (worktree `canopy-2.7`). Neither has a sprint
file yet; each sprint edits only its own roadmap rows.

- **2.6 look** restyles buttons and the sidebar's repo shading, in `styles.css` and the sidebar part of `App.tsx`.
  2.5 stays out of the sidebar. In `styles.css`, 2.5 adds its rules in new blocks after the `.changes-*` ones and
  restyles no shared button class, so a merge conflict is at most a rebase of neighbouring lines. Whichever sprint
  merges second checks the graph's buttons (*Load more*, a commit's toggle) under 2.6's new look.
- **2.7 harness** works in `tools/e1-harness/`, which 2.5 doesn't touch.
- No shared ports or app data: each worktree runs its own built app, and e2e uses temporary folders.

## Open questions

- How the changes list and the graph share the left column. Proposed: the changes list takes up to half the column
  and scrolls, and the graph takes the rest. Each section header collapses its section, as in VS Code. Settled when
  P5 is first seen in the built app.

## Log

- 2026-12-06 — opened; seed: roadmap row 2.5 (sprint 2.4 Log, the maintainer's comment) and 2.4's Next hint. Read
  for the opening: VS Code's docs on the Source Control Graph and the 1.93/1.94 release notes. The *Auto* filter is
  "the current history item reference, its remote, and an optional base". Selecting a commit expands its files, and
  a file opens its diff. Incoming and outgoing commits are shown only when there's an upstream. The VS Code repo is
  MIT. `scmHistory.ts` couldn't be read (GitHub answered 429), so P1 reads it. Trial, this repo: `git rev-list
  --left-right --count main@{u}...main` gives `0 0`, a branch without an upstream fails with "no upstream
  configured", and a 50-commit `git log --topo-order` over three refs takes ~25 ms.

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

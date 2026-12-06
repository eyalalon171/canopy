---
sprint: "2.5"
phase: 2
title: Git history — push status and a history graph in Changes
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed: 2026-12-06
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

- [x] **P1 Read the reference first.** Read VS Code's lane layout (`src/vs/workbench/contrib/scm/browser/scmHistory.ts`,
  MIT) and how its *Graph* rows look. Note in the Log how lanes, colours and merges are drawn, and whether Canopy
  adapts that code or writes its own. Any adapted code keeps VS Code's MIT notice in its file header.
- [x] **P2 Push status, read in main.** For the session's folder, main reads the branch, its upstream, and the
  commits ahead and behind it (`git rev-list --left-right --count @{u}...HEAD`), from local refs only. It also reads
  when the folder last fetched (the age of `FETCH_HEAD`). The states are: counts; *not published* (no upstream); the
  upstream configured but its remote branch gone; a detached HEAD; and not a git folder. Unit tests cover each state
  against real git, with a local bare repo as the remote. No command fetches or touches the network.
- [x] **P3 Push status, shown.** The *Changes* tab shows `↑2 ↓1` after its count, or nothing when both are 0. A
  branch line at the top of the pane shows the branch, its upstream and the counts, or *not published*, plus "fetched
  3 h ago" and a tooltip saying Canopy doesn't fetch. A commit or a push made in the session's terminal shows within
  one read: 3 s while the tab is shown, otherwise on the session's next state change.
- [x] **P4 History, read in main.** `git log --topo-order` over VS Code's *Auto* refs: `HEAD`, its upstream if it
  has one, and the base branch (the repo's default branch, found as `worktrees.ts` finds it) when it differs. Each
  commit has its hash, parents, author, date, subject and refs. The first page has 50 commits, and more load when
  the list is scrolled to its end. Main chooses the refs: the window sends only a session and a page. Unit tests run
  against real git: a linear history, a branch ahead of its base, a merge, and an empty repo.
- [x] **P5 The graph.** A *Graph* section under the changes list, in the left column of *Changes*. Each row has its
  lane graphic, subject, author and relative date. The current branch, its upstream and the base carry labels.
  As in VS Code, a dashed *Outgoing changes ↑n* row sits above the branch's head and an *Incoming changes ↓n* row
  where the upstream's commits join, only when there's an upstream (maintainer, 2026-12-06). The lane layout is a
  pure function, unit-tested on a linear history, a branch, a merge, crossing lanes and a lane that ends. Hovering a
  row shows the full message, author, date and short hash.
- [x] **P6 A commit's files and their diffs.** Clicking a commit opens it to list its changed files against its first
  parent, with letters and paths as in the changes list (a root commit lists every file as added). Clicking a file
  shows its diff in the right pane, in the same read-only Monaco view as uncommitted changes, with *Show whitespace*
  honoured. The caps are ADR 0013's: 1,000 files, 1 MB per side, binary files and submodules shown as a reason.
- [x] **P7 ADR 0013 amended** for history. The window names a session, and a commit only as a row main listed for
  that session (a full 40-character hash). A file's sides are read only as a row of that commit's list
  (`git cat-file` on `<hash>:<path>` and `<parent>:<path>`), with the path checked as before. The maintainer accepts
  it.
- [x] **P8 Kept across switches and reads.** Switching to another session and back keeps the open commit, its
  selected file and the graph's scroll position. A new commit appears at the top within one read, and doesn't close
  an open commit or reset the scroll.
- [x] **P9 Edges.** A repo with no commits, a folder that isn't in git, a gone folder, a closed session (read from
  its saved folder, as *Changes* is), and a detached HEAD each show a plain message or a sensible graph, never an
  error. A long history pages without freezing the window: one read at a time, as 2.2's list does.
- [x] **P10 End-to-end test and a look.** An e2e test with the fake `claude`, a temp repo and a local bare remote
  checks the following: *not published* on a new branch; `↑1` after a commit once the branch is pushed; the graph
  lists the commit; clicking it lists its file; clicking the file shows its diff. Before it's handed to the
  maintainer, Claude checks it in the built app with the window hidden, takes screenshots, and switches to another
  session and back. README updated.

## Testing

### Automated tests
- [x] `pnpm ci:local` passes (`pnpm check` + `pnpm e2e`), and CI passes on the sprint PR
- [x] Push status: each P2 state, with real git and a local bare remote (`src/main/*.test.ts`)
- [x] History: P4's histories with real git; paging returns no commit twice and skips none
- [x] Lane layout: P5's shapes, as a pure function
- [x] ADR 0013's history rule: a hash main didn't list, a path not in the commit's list, `..` and an option-like path
  are each refused
- [x] e2e: P10's flow

### Manual verification
- [x] The maintainer opens *Changes* on a sprint branch that isn't pushed and sees *not published*. After a push from
  the session's terminal it reads `↑0`, and after a commit `↑1`, within 3 s.
- [x] On a worktree session, the graph shows the branch against `main` with its labels, and commits to push marked.
- [x] A commit opens to its files, a file shows its diff, and the selection survives a switch to another session and
  back.
- [x] After a `git fetch` in a shell tab that brings in new commits, `↓n` shows, and "fetched" reads "just now".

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

- ~~How the changes list and the graph share the left column~~ — settled 2026-12-06: *Uncommitted* up to half the
  column, *Graph* the rest, each section folding, as built and checked by the maintainer.

## Log

- 2026-12-06 — opened; seed: roadmap row 2.5 (sprint 2.4 Log, the maintainer's comment) and 2.4's Next hint. Read
  for the opening: VS Code's docs on the Source Control Graph and the 1.93/1.94 release notes. The *Auto* filter is
  "the current history item reference, its remote, and an optional base". Selecting a commit expands its files, and
  a file opens its diff. Incoming and outgoing commits are shown only when there's an upstream. The VS Code repo is
  MIT. `scmHistory.ts` couldn't be read (GitHub answered 429), so P1 reads it. Trial, this repo: `git rev-list
  --left-right --count main@{u}...main` gives `0 0`, a branch without an upstream fails with "no upstream
  configured", and a 50-commit `git log --topo-order` over three refs takes ~25 ms.

- 2026-12-06 — P1: read VS Code's `scmHistory.ts` and `scmHistoryViewPane.ts` (MIT, `main` as of 2026-12-06).
  - **Lanes.** Each row's input lanes are the row above's output lanes. The commit takes the first lane holding its
    hash, or a new one on the right. In the output, that lane continues as its first parent, and any other lane
    holding the same hash ends there, which draws as a curve into the commit. Further parents get new lanes on the
    right. A lane whose position moves left curves across, with a 5 px radius.
  - **Geometry.** One SVG per row, 22 px high, with lanes 11 px apart. A commit is a circle of radius 5. A merge is
    two rings, and the head is a ring with a dot.
  - **Colours.** A lane takes its ref's colour: blue for the branch, purple for its upstream, orange for the base.
    Other lanes rotate through five colours.
  - **Incoming and outgoing.** VS Code doesn't mark each commit. It adds a dashed *Outgoing Changes* row above the
    head and an *Incoming Changes* row where the upstream's commits join, at their merge base with the branch.
  - **Rows.** A row has the lanes, the subject, the author, and branch labels: the first coloured ref by name, the
    rest as icons grouped by colour. The date and full message are in the hover. Commits load a page at a time,
    with a *Load more* row at the end, or as the list scrolls.
  - **Decided.** Canopy adapts the lane layout into a pure function and keeps VS Code's MIT notice in its header. The
    drawing is its own, in React. Asked of the maintainer: incoming and outgoing shown as VS Code does (P5 updated),
    and a relative date added to each row.

- 2026-12-06 — the maintainer's own Canopy: they run it with `pnpm dev` from the main checkout, and every instance
  without `CANOPY_USER_DATA_DIR` shares its app data. Rule added to `CLAUDE.md`, *Working together*, and sent to the
  2.6, 2.7 and other open Canopy sessions. The 2.6 session then found that sessions inside that Canopy inherit
  `ELECTRON_RENDERER_URL`, so a Canopy launched from them, `pnpm e2e` included, loads the running dev server's page
  rather than its own build. Confirmed here. Every run in this sprint drops it (`env -u ELECTRON_RENDERER_URL`).
  2.6 drops it in the e2e launch.

- 2026-12-06 — P2–P6 built.
  - **Main** (`src/main/history.ts`) reads the push status, the history, a commit's files and their sides. It runs
    git only on local refs. Each worktree keeps its own `FETCH_HEAD` (trial), so "fetched" is the newest one across
    the repo's worktrees. For a branch that isn't published, the status also counts the commits no remote branch has
    (what a first push would send), so the tab can show `↑3` there too.
  - **The lane layout** (`history-graph.ts`) is adapted from VS Code's, with its MIT notice. Two changes, both for a
    root commit: lanes beside one go on past it instead of vanishing, and a root commit's own lane ends.
  - **The pane** has the branch line, then two sections that fold: *Uncommitted*, up to half the column, and *Graph*.
    The side column widened from 280 to 340 px.
  - **Tests:** 18 unit tests against real git and a local bare remote, 7 for the layout, and an e2e test of the flow.
- 2026-12-06 — P7: ADR 0013 amended for history, *Proposed* until the maintainer accepts it. P8 and P10: checked in
  the built app, window hidden, with a scratch script (not committed). The shop repo has a merged branch, a tag, a
  topic branch two commits ahead and one behind (fetched), an uncommitted file, and 70 more commits. All of these
  render: lanes, the merge, the coloured labels, the dashed *Outgoing ↑2* and *Incoming ↓1* rows, an open commit and
  its diff (`36752bd5 ↔ 21387449`). A second session (a worktree on a new branch, *not published*) and back keeps
  the scroll (300 px), the open commit and the diff. Scrolling to the end loads the next page (50 → 80). README
  updated. `pnpm ci:local` passes: 351 unit tests, 14 e2e.

- 2026-12-06 — manual checks, maintainer: all four pass (*not published*, then a push and a commit; a worktree
  session's graph against `main`; a commit's files and diff kept across a switch; `↓n` after a fetch). Still open: P7's
  acceptance, and P9's closed session and detached HEAD, which haven't been looked at in the window.

- 2026-12-06 — P7: the maintainer accepted ADR 0013's amendment. They also had the `CLAUDE.md` rule extended to
  `ELECTRON_RENDERER_URL`.
- 2026-12-06 — P9, checked in the built app, window hidden, with a scratch script (not committed). Nothing showed an
  error, and the page logged none.
  - **A detached HEAD:** the branch line reads *Detached HEAD · never fetched*, and the graph has HEAD's ring on its
    commit, with `main` labelled one commit above.
  - **A repo with no commits:** no branch line, and *No commits yet*.
  - **A folder renamed away while shown:** *Folder gone* within one read, and the branch line goes.
  - **A closed session after a restart:** it reads its saved folder as before, with the same branch line and graph.
  - **A folder that isn't in git:** the window can't reach it, since Canopy doesn't add one as a repo. Main's answer
    (*not-git*) is unit-tested.

## Close

- **Outcome:** the *Changes* tab shows whether the session's branch is pushed: `↑2 ↓1` on the tab and a branch line
  at the top of the pane, *not published* (with its commits no remote has) or *upstream gone*, and when the repo last
  fetched. Canopy never fetches. Under the uncommitted changes, a *Graph* of VS Code's *Auto* refs (the branch, its
  upstream, the base) lays the history out as VS Code does, with its *Outgoing* and *Incoming* rows. A commit opens
  to its files, and a file to its diff in Monaco. All of it is read-only and kept per session across switches. Branch
  `sprint-2.5-git-history`. The main files are `src/main/history.ts`, `src/renderer/src/history-graph.ts` (adapted
  from VS Code's, MIT), `HistoryGraph.tsx`, `history-view.ts` and `ChangesPane.tsx`. Also from this sprint, not in
  its Plan: the `CLAUDE.md` rule that Claude never touches the maintainer's own Canopy (its app data, and the dev
  server's renderer URL).
- **Tests:** `pnpm ci:local` passes: 351 unit tests (25 new: 18 for main's reads against real git and a local bare
  remote, 7 for the lane layout) and 14 e2e tests (one new: history). CI on [PR #15](https://github.com/eyalalon171/canopy/pull/15) passed on
  macOS and Ubuntu ([run 47643130045](https://github.com/eyalalon171/canopy/actions/runs/47643130045)), started on
  demand: marking the PR ready started no run. Sprint 2.6 merged meanwhile; `main` was merged in (its colour
  variables and row-like buttons applied to the graph's styles), and CI passed again on the merge
  ([run 47644590203](https://github.com/eyalalon171/canopy/actions/runs/47644590203)). The graph was checked in the
  built app under 2.6's look, as the Next hint asked.
- **Manual verification:** confirmed by the maintainer: all four checks. Checked by Claude in the built app, window
  hidden: P8 (a switch and back keeps the scroll, the open commit and its diff; paging) and P9 (a detached HEAD, no
  commits, a folder gone while shown, a closed session after a restart).
- **ADRs written:** none new. Amended: 0013 (what the window may read of a branch's history), accepted by the
  maintainer.
- **Retro:**
  - **Surprises:**
    - Sessions inside the maintainer's `pnpm dev` Canopy inherit `ELECTRON_RENDERER_URL`, so a Canopy launched from
      them, `pnpm e2e` included, loads the running dev server's page and not its own build. Sprint 2.6 found it.
      Data stayed apart, but tests and screenshots would have been of the wrong code.
    - The minifier dropped VS Code's MIT notice from the built app; the close caught it. It's now a `/*! @license`
      comment, and the build keeps it.
    - Each worktree keeps its own `FETCH_HEAD`, while the remote branches it updates are shared, so "fetched" is the
      newest across the repo's worktrees.
    - VS Code's lane code drops the lanes beside a root commit. Canopy's keeps them (a repo with two roots).
    - A scripted edit to this sprint file dropped its *Close* heading in a commit; restored in this close.
  - **Durable** (applied in this close):
    - `CLAUDE.md` → *Third-party code*: the notice reaches the built app, in a `/*! @license` comment, checked in
      `out/`;
    - `/sprint-close` step 7: build, and check each third-party notice the sprint added is in `out/`.
    - Earlier in the sprint: `CLAUDE.md` → *Never touch the maintainer's own Canopy*, then extended to
      `ELECTRON_RENDERER_URL`.
- **Deferred:** none from the Plan. Dropping `ELECTRON_RENDERER_URL` in the e2e launch itself is sprint 2.6's, on its
  branch. Until it merges, a run from inside the maintainer's Canopy uses `env -u` (`CLAUDE.md`).
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.5 git history
    change: 🟢, the push status, the Graph and a commit's files and diffs, read-only; ADR 0013 amended
    rationale: the plan's ten items are done and the maintainer's checks passed
  ```
- **Next hint:** 2.6 look restyles the buttons. Whichever of 2.5 and 2.6 merges second checks the graph's *Load
  more* and the section headers under the new look.

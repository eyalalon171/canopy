---
sprint: "2.2"
phase: 2
title: A Changes tab — what the session changed, and its diff
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-05
opened: 2026-12-05
closed: 2026-12-05
branch: sprint-2.2-changes
base: main
depends_on: ["2.1"]
touches:
  - package.json
  - pnpm-lock.yaml
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - docs/adr/
  - README.md
  - CONTRIBUTING.md
issues: []
---

# Sprint 2.2 — A Changes tab: what the session changed, and its diff

- **Phase:** 2 — Workspace
- **Artifact:** a *Changes* tab right after *Claude* in each session's strip (2.1), before the shell tabs, with a
  count of changed files. It
  lists the session's uncommitted changes: staged, unstaged and untracked files, against `HEAD`. Clicking a file
  shows its diff in Monaco's diff view, read-only, with syntax colours. Monaco enters Canopy here (ADR 0012), and so
  does a rule for what the window may read of a session's folder (ADR 0013). *(Renumbered 2026-12-05: 2.1
  took ADR 0011 for usage.)*
- **Goal:** the maintainer reviews what Claude changed without opening VS Code. This is the read half of the brief's
  git panel; staging and committing come in 2.4.
- **Seed:** brief decision 6 and Accepted defaults → *Git panel v1* (diff); roadmap Phase 2; the Monaco trial while
  planning (Log).

## Plan

- [x] **P1 Monaco, from the app's own files** (ADR 0012).
  - **Package:** `monaco-editor` (MIT), pinned to an exact version. The ESM editor, with the features viewing needs
    and the basic language definitions for colours. No language services.
  - **Loading:** its worker is bundled by Vite and loaded from the app's files. Nothing comes from a CDN, so no
    `@monaco-editor/react` default loader.
  - **CSP:** unchanged. The trial ran under today's policy with no violation.
  - **Startup cost:** Monaco is loaded the first time a *Changes* tab opens. The window's startup script stays about
    today's size (~1.1 MB in the trial build; the full Monaco bundle was ~8 MB). The build output shows both.
  - **Licence:** its licence and third-party notices are kept for packaging (Phase 4).
- [x] **P2 What the window may read** (ADR 0013).
  - **Session id, not a path:** the window asks by session id. Main uses that session's own folder, never a folder
    path from the window.
  - **Paths in the folder:** a file path must be one the status list returned. It must be relative, with no `..`,
    and once resolved it must be inside the folder; a link that points outside is refused.
  - **git:** runs with `--` before paths and with the redirecting variables dropped (`git.ts`).
  - **2.3 builds on it:** the file tree and editing apply the same rule.
- [x] **P3 The list.**
  - **Source:** `git status --porcelain=v2 -z --untracked-files=all` in the session's folder (trial 2026-12-05).
  - **Groups**, as VS Code's Source Control shows them:
    - *Staged*: `HEAD` → index;
    - *Changes*: index → working tree, with untracked files marked U;
    - *Conflicts*: listed only.
  - **Each row:** a status letter (M, A, D, R, U), the file's name, and its folder dimmed. A rename shows
    old → new.
  - **Count:** the tab shows the number of changed files.
  - **No list:** "No changes", or "Not a git folder" or "Folder gone" when there's nothing to read.
  - **A cap:** past 1,000 files, the list shows the first 1,000 and "N more".
- [x] **P4 The diff.** Clicking a row shows Monaco's diff view, read-only.
  - **Which two versions:** `HEAD` against the index for a staged row; the index against the working tree for an
    unstaged one; empty against the file for an untracked one. A deleted file shows its old text against empty.
  - **Width:** side by side, and one column when the tab is narrower than ~900 px. Monaco does this itself (trial).
  - **Colours:** language by file extension; Canopy's dark theme.
  - **Copy:** text can be selected and copied from either side.
  - **Whitespace** (maintainer, 2026-12-05): changes only in leading or trailing whitespace are hidden by default,
    as VS Code does (`ignoreTrimWhitespace`). A *Show whitespace* toggle in the tab shows them; it applies to every
    diff until Canopy quits and isn't saved.
  - **No text diff:** binary files (git's numstat `-`, or a NUL byte in the first 8 KB) and files over 1 MB on
    either side show "Binary file" or "Too large to show here" instead.
- [x] **P5 Keeping it current.**
  - **When:** the list is re-read when the tab is shown, when the session's light changes (so the count follows
    Claude's turns), every 3 s while the tab is shown, and by a *Refresh* button.
  - **The open diff:** it updates in place and keeps its scroll position. A file that drops off the list leaves "No
    longer changed".
- [x] **P6 Memory.** With 4 sessions (fake `claude`) and a diff open, the app's memory (`app.getAppMetrics()`) is
  measured and logged. Brief success measure: under 800 MB without the `claude` processes. Monaco with one diff
  added ~84 MB to the window in the trial.
- [x] **P7 Docs.** ADRs 0012 and 0013 and the ADR index; README feature list; CONTRIBUTING's code map.

## Testing

### Automated tests
- [x] `pnpm ci:local` passes before the PR is marked ready, and CI passes on the sprint PR
- [x] Unit tests, against real git in temporary repos (`test-git.ts`):
  - parsing porcelain v2: staged, unstaged, both, untracked, deleted, renamed, conflicted, paths with spaces and
    non-ASCII;
  - each side's text;
  - binary and too-large detection;
  - the path rule: `..`, an absolute path, a path not in the list, and a link out of the folder are all refused.
- [x] e2e, with the fake `claude` and its temporary repo:
  - change a file, add one and stage one; the *Changes* tab shows the count, the groups and the rows;
  - clicking a row shows the diff with the new line;
  - a whitespace-only change shows no difference until *Show whitespace* is on;
  - no CSP violation or page error in the console.

### Manual verification
- [ ] During a real Claude session, the maintainer watches the count follow Claude's edits and reads a diff
  without opening VS Code
- [ ] A worktree session's *Changes* shows that worktree's changes, not the repo folder's
- [ ] Narrowing the window switches the diff to one column; copy from the diff works
- [ ] A binary file and a renamed file show sensibly

## Open questions

- ~~Whitespace-only changes~~ — settled 2026-12-05 (maintainer): hidden by default, with a *Show whitespace* toggle
  (P4).
- ~~The branch against its base~~ — uncommitted only for now (maintainer, 2026-12-05). It can come back if worktree
  sessions that commit make it needed.

## Log

- 2026-12-05 — planned; seed: brief decision 6, *Git panel v1*, roadmap Phase 2. Trials and choices while planning:
  - **Uncommitted changes only** (maintainer), against `HEAD`, grouped as VS Code does.
  - **Monaco trial** in a throwaway clone (scratchpad, not kept): `monaco-editor` 0.58.0, its diff view in the built
    app's sandboxed window (`file://`, ADR 0007).
    - **CSP:** no change needed; no violation or page error.
    - **Worker and font:** the editor worker (687 KB) and the codicon font load from the app's own files. The diff
      was computed in ~100 ms.
    - **Width:** side by side at 1440 px wide, and one column by itself at 1000 px (`useInlineViewWhenSpaceIsLimited`,
      breakpoint 900).
    - **Memory:** the window used 198 MB with Monaco and one diff, against 114 MB without.
    - **Size:** script grew from ~1.1 MB to ~8 MB with every feature and language registered; P1 trims and defers
      it.
  - **git status trial:** `--porcelain=v2 -z --untracked-files=all` gives a staged-and-unstaged file as `MM`, a
    rename as a `2 R.` entry with its old path, untracked files one by one, and a binary file as `-` in
    `--numstat`.
- 2026-12-05 — opened (planned 2026-12-05). Re-checked with the maintainer: the plan as written; *Changes* goes right
  after *Claude*; whitespace-only changes hidden by default with a toggle. `monaco-editor` is still 0.58.0 (MIT).
- 2026-12-05 — P1–P7 built. What the build settled:
  - **Size** (P1): the window's startup script stays 1.09 MB. Monaco is its own chunk, 5.6 MB, plus a 0.69 MB worker,
    a 172 KB stylesheet and the 155 KB icon font, all loaded on the first diff; `index.html` loads none of them.
    Trimming to the features a read-only diff needs took it from ~8 MB to 5.6 MB.
  - **Memory** (P6): with 4 sessions (fake `claude`) and a diff open, 568 MB in all: main 183, GPU 97, utility 48,
    window 240 (`app.getAppMetrics()`, working set). Under the brief's 800 MB. No console error or warning.
  - **No optional locks:** every git call now runs with `GIT_OPTIONAL_LOCKS=0`. Without it, `git status` refreshes
    the index under its lock, and Canopy reads it every 3 s while Claude or the user may be running git there.
  - **Binary test:** a NUL in the first 8,000 bytes of either side, which is git's own test, so no separate
    `--numstat` run.
  - **Closed rows:** *Changes* also works for a session from an earlier run, in the folder it was saved with.
  - **Found looking at the built app** (screenshots): a rename with no edits showed two identical sides and nothing
    else, so a line above the diff now names the path and what it compares (*HEAD ↔ Index*, *Index ↔ Working Tree*,
    *Untracked*, and "renamed from …"). And switching sessions dropped the open diff, so each session keeps its own.
  - **Tabs:** ⌘2 is *Changes* and the menu says so; shells start at ⌘3. Closing the first shell still goes back to
    *Claude*, as in 2.1, not to *Changes*.
  - **Tests:** git's own behaviour corrected two of my expectations: a file too unlike its old self after `git mv`
    is listed as an add and a delete, not a rename; the tests now follow git.

## Close

- **Outcome:** each session's strip has a *Changes* tab right after *Claude*, counting its changed files. It lists the
  uncommitted changes grouped as VS Code does (*Staged*, *Changes*, *Conflicts*), and a clicked file's diff shows in
  Monaco, read-only, side by side or in one column when narrow, with a line naming what it compares. Whitespace-only
  changes are hidden until *Show whitespace* is on. The list follows the folder every 3 s while shown and on each
  light change; each session keeps its open diff. Monaco loads from the app's own files on the first diff. Closed
  rows have *Changes* too. `src/main/changes.ts`; `src/renderer/src/ChangesPane.tsx`, `DiffView.tsx`, `monaco.ts`,
  `changes-view.ts`, `useChangeList.ts`; `e2e/`. PR: see the branch's PR.
- **Tests:** `pnpm ci:local` passes: 262 unit tests (real git in temporary repos for the list, the sides, binary and
  too-large files and the path rule) and 9 e2e tests (the *Changes* tab with the whitespace toggle and no console
  error among them). CI passed on [#8](https://github.com/eyalalon171/canopy/pull/8), macOS and Linux
  ([run](https://github.com/eyalalon171/canopy/actions/runs/47550178649)).
- **Manual verification:** deferred by the maintainer (on their phone, 2026-12-05) to task T2-2: the count following
  a real Claude session, a worktree session's changes, one column and copy, a binary and a renamed file. Screenshots
  of the built app (wide, narrow, rename, binary, four sessions) were checked and shown instead.
- **ADRs written:** 0012 (Monaco, from the app's own files) and 0013 (what the window may read of a session's
  folder), both Accepted 2026-12-05.
- **Retro:**
  - **Surprises:** the screenshots found two gaps the plan missed: a rename with no edits showed identical sides and
    nothing else (now a line above the diff says what it compares), and switching sessions lost the open diff (now
    kept per session). Git's own behaviour corrected two test expectations.
  - **Do differently:** picture a rename with no edits and a session switch while planning a view.
  - **Durable:** two `CLAUDE.md` lines: the window reads the user's files only as ADR 0013 allows (Product rules),
    and switch sessions while looking at a UI change in the built app.
- **Deferred:** the four manual checks → T2-2, which the next Phase 2 sprint opens with.
- **Deviations:**
  ```yaml
  - action: add
    target: T2-2
    change: run 2.2's four manual checks with a real Claude session
    rationale: the maintainer was away from the machine at close; the next sprint opens with them
  ```
- **Next hint:** the next Phase 2 sprint (2.3, *Files*, not yet planned) opens with T2-2's manual checks of
  *Changes*; its file tree and editor follow ADR 0013 and reuse `monaco.ts` (ADR 0012).

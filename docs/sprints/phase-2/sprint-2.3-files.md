---
sprint: "2.3"
phase: 2
title: A Files tab — the session's folder as a tree, and light edits in Monaco
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-05
opened: 2026-12-05
closed: 2026-12-05
branch: sprint-2.3-files
base: main
depends_on: ["2.2"]
touches:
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

# Sprint 2.3 — A Files tab: the session's folder as a tree, and light edits in Monaco

- **Phase:** 2 — Workspace
- **Artifact:** a *Files* tab after *Changes* in each session's strip. On the left, the session's folder as a tree:
  folders first, ignored files dimmed, changed files tinted as in *Changes*. On the right, the clicked file in Monaco,
  editable, saved with ⌘S. Rows can be created, renamed, moved and deleted (to the Trash, after a confirm). Canopy
  writes to the user's files for the first time here, under a rule of its own (ADR 0014, building on 0013).
- **Goal:** the maintainer looks through and lightly edits a session's files without opening VS Code. Heavy edits
  stay with *Open in VS Code* (brief decision 6).
- **Seed:** brief decision 6 (a file tree: open, move, rename, new, delete; a Monaco editor: view, copy, light
  edits); roadmap Phase 2; ADRs 0012 and 0013; 2.2's Next hint; task T2-2.

## Plan

- [x] **P1 What Canopy may write** (ADR 0014, building on ADR 0013).
  - **Same shape as reading:** the window names a session and a path relative to its folder, never an absolute path.
    Main checks the path (relative, no `.`, `..` or empty name, no NUL) and that it resolves inside the folder.
  - **`.git` is off limits:** not listed in the tree, and nothing is read or written under it.
  - **Never an overwrite by accident:** *New*, *Rename* and *Move* refuse a name that exists. *Save* writes only if
    the file on disk is still the one that was opened (its content hash); otherwise it asks (P4).
  - **Links:** a link is listed with its target, and opened or followed only if the target is inside the folder.
    *Rename*, *Move* and *Delete* act on the link itself, never on what it points to.
  - **Delete goes to the system Trash** (`shell.trashItem`), after a confirm that main shows, so the window can't
    skip it. Never a permanent delete (CLAUDE.md: never destroy user work).
- [x] **P2 The tree.**
  - **Tab:** *Files*, after *Changes*: *Claude* · *Changes* · *Files* · shells. ⌘3 opens it, and shells start at ⌘4.
  - **Order:** folders first, then files, by name, ignoring case, as VS Code does.
  - **Lazy:** a folder's entries are read when it's first opened. A folder of over 5,000 entries shows the first
    5,000 and "N more".
  - **Ignored files** are dimmed (`git check-ignore`, per folder read), as VS Code shows them. `node_modules` costs
    nothing until it's opened.
  - **Changed files** are tinted with their *Changes* letter colour, from the list 2.2 already reads.
  - **Kept current:** open folders are re-read when the tab is shown, when the session's light changes, every 3 s
    while shown, and on *Refresh*, as *Changes* is (2.2, P5).
  - **Kept per session:** each session keeps which folders are open and which file is shown, across switches.
- [x] **P3 The editor.**
  - **Opening:** clicking a file opens it in Monaco, with its language by extension and Canopy's dark theme.
  - **Saving:** ⌘S saves. An unsaved file shows a dot on its row and on the *Files* tab.
  - **What works:** copy, find (⌘F), and undo and redo. No language services (ADR 0012); features are added to
    `monaco.ts` by name.
  - **Read only:** binary files and files over 1 MB open read-only with a note, as in *Changes*. A folder that's gone
    says so.
- [x] **P4 When the file changes on disk** (Claude edits files all the time).
  - **No edits of mine:** the open file reloads in place and keeps its scroll position.
  - **With unsaved edits:** a bar says "Changed on disk", offering *Reload* (drops my edits) or *Keep mine*. Saving
    after *Keep mine* asks before overwriting.
  - **Deleted on disk:** a bar says so. Saving recreates the file, after asking.
- [x] **P5 New, rename, move, delete.**
  - **New file** and **New folder:** in the clicked folder (or the top), named inline. The new file opens.
  - **Rename:** inline, on the row. A name with `/` moves it into another folder in the session's folder.
  - **Move:** drag a row onto a folder.
  - **Delete:** confirm, then Trash (P1).
  - **Where:** each comes from a right-click menu on a row or on the empty tree, and *New file* also from a button.
  - **After each:** the tree re-reads, and an open file follows its rename or move.
- [x] **P6 Unsaved edits are never lost silently.**
  - Opening another file asks *Save*, *Don't save* or *Cancel*. So do removing the session's row and quitting
    Canopy, the last added to the quit question (`quit.ts`).
  - Switching sessions or tabs keeps the unsaved text.
- [x] **P7 Docs.** ADR 0014 and the ADR index; ADR 0013 notes that 0014 builds on it; README feature list;
  CONTRIBUTING's code map; CLAUDE.md's product rule on reading names writing too.
- [x] **P8 Manual checks, last** (maintainer, 2026-12-05: away from the computer until then): 2.2's four (task
  T2-2) and this sprint's, under *Manual verification*. Anything that fails is fixed in this sprint before it closes.

## Testing

### Automated tests
- [x] `pnpm ci:local` passes before the PR is marked ready, and CI passes on the sprint PR
- [x] Unit tests, against real files and real git in temporary folders:
  - listing a folder: order, ignored, links in and out, the cap, `.git` hidden;
  - saving with the opened hash: written, or refused when the file changed;
  - new, rename, move: written, or refused for an existing name, `..`, an absolute path, a path into `.git`, or a
    link out of the folder;
  - delete calls the Trash (stubbed) only after the confirm says yes.
- [x] e2e, with the fake `claude`, and the Trash and dialogs stubbed so nothing reaches the maintainer's Trash:
  - open a file, edit it, ⌘S; the dot goes, the file on disk has the edit, and *Changes* counts it;
  - a file changed on disk while open and unedited reloads; with edits, the bar shows;
  - new file, rename, delete;
  - no CSP violation or page error in the console.

### Manual verification
- [x] T2-2, 2.2's four checks of *Changes*: the count follows Claude's edits; a worktree session shows that
  worktree's changes; narrowing switches the diff to one column, and copy works; a binary and a renamed file show
  sensibly
- [x] While a real Claude session edits a file the maintainer has open, its view follows; with unsaved edits, the bar
  shows and nothing is overwritten
- [x] A worktree session's *Files* shows that worktree's folder
- [x] Dragging a row onto a folder moves it (not in the e2e test: native drag and drop)
- [x] A deleted file is in the Trash and can be put back from there
- [x] Quitting with an unsaved file asks first

## Open questions

Settled at the close (maintainer, 2026-12-05), as recommended:

- *Move to…* field: none. Rename with `/` and dragging cover moves; add a field only if dragging proves awkward.
- A file Claude renames while open shows "Deleted on disk"; following it needs a signal Canopy doesn't have.

## Log

- 2026-12-05 — planned; seed: brief decision 6, roadmap Phase 2, ADRs 0012 and 0013, 2.2's Next hint, task T2-2.
  Chosen by the maintainer: saved with ⌘S, with a dot for unsaved; delete moves to the Trash after a confirm; ignored
  files shown dimmed; one open file at a time.
- 2026-12-05 — opened (planned 2026-12-05). The maintainer moved the manual checks, T2-2's included, to the end (P8):
  they are away from the computer until then.
- 2026-12-05 — built P1–P7. `src/main/files.ts` holds the rule (ADR 0014, Proposed), tested against real files, links
  and git (`files.test.ts`, 8 tests); the window side is `FilesPane.tsx`, `CodeEditor.tsx`, `files-view.ts` (helpers,
  tested) and `useFolders.ts`. Trial: `git check-ignore -z` needs `--stdin`, so paths go in on stdin
  (`gitMaybeWithInput`); without it nothing was dimmed.
- 2026-12-05 — two races found by the e2e test, both fixed: ⌘S straight after typing saved the text before the last
  keystroke (React hadn't rendered it), so the editor now hands its own text to save; and fast typing lost keystrokes,
  because a render one keystroke behind replaced the editor's text. The editor now takes text from React only when it
  comes from disk (`OpenFile.load`). The test passed 5 times out of 5 after.
- 2026-12-05 — decisions made while building: a file with no editable text (binary, not UTF-8, over 1 MB) shows a
  note instead of the editor, as *Changes* does, rather than opening read-only; rename with `/` moves within the
  renamed row's folder, and moving up or across is by dragging (onto a folder, or onto the tree's empty space for
  the top); keys on a focused row: Enter opens, F2 renames, ⌘⌫ or Delete moves to the Trash, as in VS Code.
- 2026-12-05 — `pnpm ci:local` passes (278 unit tests, 10 e2e). Looked at the built app with the fake `claude`,
  switching to a second session and back: the open folders, the open file, its unsaved edit and the "Changed on disk"
  bar all stayed; a second session has its own tree. Memory with four sessions and a file open: 534 MB (2.2: 568 MB).
  Left: P8, the manual checks, for when the maintainer is at the computer.
- 2026-12-05 — P8: the maintainer ran all ten manual checks with real Claude sessions, T2-2's four included; all
  passed. They asked whether the light goes stale when a turn ends on *Files*: a run with the fake `claude` showed
  it turns green (*finished, not seen yet*) and goes to idle on returning to *Claude*, as designed in 2.1; the
  maintainer had forgotten what green means (task T2-5).

## Close

- **Outcome:** each session's strip has a *Files* tab after *Changes* (⌘3; shells now start at ⌘4). On the left, the
  session's folder as a tree: folders first, opened on click, capped at 5,000 entries, `.git` hidden, ignored files
  dimmed, changed files and their folders tinted with their *Changes* letter. On the right, the clicked file in Monaco,
  saved with ⌘S, with a dot on the row and the tab while unsaved. A file changed on disk reloads in place, or, with
  unsaved edits, shows a bar with *Reload* and *Keep mine*. New file and folder, rename (a `/` moves), drag to move,
  and delete to the Trash after main asks, from a right-click menu, a button and keys. Unsaved edits are asked about
  before opening another file, removing the row and quitting. Canopy writes to the user's files for the first time,
  under ADR 0014. `src/main/files.ts`; `src/renderer/src/FilesPane.tsx`, `CodeEditor.tsx`, `files-view.ts`,
  `useFolders.ts`; `e2e/`. PR [#10](https://github.com/eyalalon171/canopy/pull/10).
- **Tests:** `pnpm ci:local` passes: 278 unit tests (the write rule against real files, links and git in temporary
  folders; the window's helpers; the quit question) and 10 e2e tests, the *Files* test among them with the Trash and
  dialogs stubbed (5 of 5 repeated runs). CI passed on [#10](https://github.com/eyalalon171/canopy/pull/10), macOS
  and Linux ([run](https://github.com/eyalalon171/canopy/actions/runs/47561633301)).
- **Manual verification:** all ten confirmed by the maintainer with real Claude sessions (2026-12-05): T2-2's four
  checks of *Changes*, and 2.3's six (the open file follows Claude and the bar protects unsaved edits; a worktree
  session's folder; dragging moves; delete goes to the Trash and back; quitting asks; the look of the tree).
- **ADRs written:** 0014 (what Canopy may write in a session's folder), Accepted 2026-12-05. ADR 0013 notes it.
- **Retro:**
  - **Surprises:** the e2e test caught two races where React rendered a keystroke behind Monaco: ⌘S saved the text
    before the last keystroke, and fast typing lost keys when an older buffer replaced the editor's text. Both came
    from React owning text that Monaco edits. A trial showed `git check-ignore -z` needs `--stdin`. GitHub flagged
    DOMPurify, which Monaco brought in with 2.2.
  - **Do differently:** with an editor that holds its own text (Monaco, xterm), let it own the text from the start
    and pass text in only when it comes from outside.
  - **Durable:** a CONTRIBUTING note that Monaco owns the text it edits (`OpenFile.load`); task T2-5 for the lights'
    meanings.
- **Deferred:** none of the plan. New: T2-4 (DOMPurify alerts) and T2-5 (a light legend), both Phase 2 tasks.
- **Deviations:**
  ```yaml
  - action: reshape
    target: T2-2
    change: done (🟢); its four manual checks passed in sprint 2.3
    rationale: run last in 2.3 with real Claude sessions, as the maintainer asked
  - action: add
    target: T2-4
    change: clear the DOMPurify alerts that come in through Monaco
    rationale: GitHub flagged them on the 2.3 push; Canopy isn't affected, but the alerts stay open until the version changes
  - action: add
    target: T2-5
    change: make the lights' meanings easy to recall (a legend or clearer tooltips)
    rationale: the maintainer read green (finished, not seen yet) as a stale light
  ```
- **Next hint:** Phase 2's remaining work is the git panel's write side (stage, commit, push, pull, switch branch),
  not yet planned as a sprint; it writes through git rather than files, so it needs its own rule next to ADR 0014.

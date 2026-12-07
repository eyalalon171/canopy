---
sprint: "2.10"
phase: 2
title: Session tabs
status: closed
planned:
opened: 2026-12-07
closed: 2026-12-07
branch: sprint-2.10-session-tabs
base: main
depends_on: []
touches:
  - src/renderer/src/App.tsx
  - src/renderer/src/FilesPane.tsx
  - src/renderer/src/CodeEditor.tsx
  - src/renderer/src/files-view.ts
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/TerminalPane.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/styles.css
  - src/main/menu.ts
  - src/shared/api.ts
  - e2e/session-tabs.spec.ts
  - e2e/canopy.spec.ts
  - tools/screenshots/
  - docs/images/
  - docs/guide.md
issues: []
---

# Sprint 2.10 — Session tabs

- **Phase:** 2 — Workspace
- **Artifact:** a session pane whose top tabs are *Claude*, *Changes* and *Files*, with the shells in a panel
  under them, as VS Code's terminal panel, shown under every tab, and a *Files* tab whose open files sit as tabs above
  the editor, each keeping its unsaved edits and place.
- **Goal:** keep a shell in view while Claude works or a diff is read, and keep several files a click away, without
  losing either one's state.
- **Seed:** roadmap T2-13 (several files as tabs in *Files*) and T2-15 (rethink the shells' + tab), both from the
  maintainer; settled by a spike at this sprint's opening (Log).

## Plan

### Shells in a panel (T2-15)

- [x] **P1** The session's top tab bar holds only *Claude*, *Changes* and *Files*. Its shells sit in a panel under
  the shown tab, the same panel under all three: a row of shell tabs (labelled as today, *Shell 1 · npm* while a
  program runs, × to close, after asking if a command runs), a *+ New shell* at the row's end, and the open shell's
  terminal below.
- [x] **P2** The panel shows and hides with ⌘J (Ctrl+Shift+J on Linux, where Ctrl+J belongs to the shell) and with a
  *Shells* toggle at the right of the top tab bar that counts the open shells. Its top edge drags to resize it, with
  room kept for both halves. Opening a shell shows the panel; closing the last hides it. Whether it shows, and its
  height, are kept per session across switches (not across restarts, which end shells anyway).
- [x] **P3** With Claude and a shell both in view, keys reach only the terminal that has focus; a click focuses one.
  ⌘T opens a shell in the panel and focuses it. ⌘W closes the panel's shell when focus is in the panel, the open file's
  tab when *Files* shows and focus is outside the panel (P8), and nothing on *Claude* or *Changes*. ⌘1–⌘3 and
  Ctrl+Tab move between the three top tabs.
- [x] **P4** Both terminals fit: resizing the panel or the window refits Claude's terminal and the shell, and their
  processes get the new size; scrollback stays across hiding the panel, switching tabs and switching sessions.
- [x] **P5** Sprint 2.9's links and drops still work: a file dropped on the *Claude* tab or on a shell's tab in the
  panel types its path there (`tabDropHandlers`, one spread per terminal tab); a ⌘-clicked path in either terminal
  opens in *Files*.

### Files open as tabs (T2-13)

- [x] **P6** Opening a file (a click in the tree, *New File*, a ⌘-clicked path in a terminal) opens it in a tab above
  the editor, or shows its tab if it's open; opening another file never asks about unsaved edits. Every file gets a
  tab until it's closed (no preview tab; spike choice). Tabs are kept per session across switches, not across
  restarts, as the open file is today.
- [x] **P7** Each tab keeps its unsaved edits, scroll position, cursor and undo history when another is shown. A tab
  with unsaved edits shows a dot in place of its ×; so does its tree row, and the *Files* tab shows one while any file
  has unsaved edits.
- [x] **P8** A tab closes with its ×, a middle click, or ⌘W (P3). Closing one with unsaved edits asks first (Save,
  Don't Save, Cancel, as today), and the tab beside it shows.
- [x] **P9** The tree's actions keep the tabs right: a rename or move renames the tabs inside it, a file moved to the
  Trash (after its question) closes its tab. A shown tab is read again as the open file is today (reloaded in place,
  or the *Changed on disk* bar when it has unsaved edits); a hidden one is read again when shown, and saving still
  never replaces a file changed on disk without asking (ADR 0014).
- [x] **P10** Each tab shows the file's name, with its path in a tooltip and the parent folder beside two tabs of the
  same name. The row scrolls sideways when full, keeping the shown tab in view.
- [x] **P11** What *Files* gained since 2.3 still works on every tab: *Wrap long lines* (T2-16), the editor's font
  size, and sprint 2.9's opening at a line and revealing a path in the tree.

### Docs

- [x] **P12** `docs/guide.md` describes the panel and the file tabs, and its shortcut table has ⌘J and the new ⌘W.
  The README's screenshots are taken again (`pnpm screenshots`) once 2.9 and 5.1 are on `main`.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR; `pnpm ci:local` before the PR is marked ready
- [x] Unit tests: the file tabs' state (open, show, close and its neighbour, rename and move, Trash, same-name labels)
  in `files-view.test.ts`; the panel's state per session and the top tabs' ⌘1–⌘3 and Ctrl+Tab in `model.test.ts`; ⌘J
  and the platform keys in `menu.test.ts`
- [x] `e2e/session-tabs.spec.ts` (new): a shell in the panel stays in view under *Changes* and *Files*; ⌘J hides and
  shows it; ⌘W closes the focused shell; two file tabs keep their unsaved edits across a tab and a session switch;
  closing a tab with unsaved edits asks (the dialog stubbed); a rename in the tree renames its tab; a dropped *Files*
  entry on a panel shell's tab types its path. Today's shells test moves here from `canopy.spec.ts`, rewritten for
  the panel

### Manual verification
- [x] Claude, in the hidden built app with the real `claude`: type in Claude's terminal, click the shell, type there;
  each terminal gets only its own keys, and nothing is submitted (CLAUDE.md: a change to how keys reach a session)
- [x] Claude looks at screenshots of the built app (both halves resized, file tabs full, a switch to another session
  and back), then the maintainer runs the branch's build: a test watcher in the panel while Claude works, several
  files open with unsaved edits — Claude's look done; the maintainer's run deferred to `main` (T2-20)

## Parallel work

Other worktrees open at the same time (2026-12-07): sprints 1.6 lights-agents, 2.9 terminal-links and 5.1
plans-view. Merge order: 1.6 → 2.9 → 5.1 → 2.10, so this sprint brings `main` in again before its close.

- **2.9 (uncommitted in its worktree when this opened):** adds `tabDropHandlers` to the *Claude* tab and each shell's
  tab, `goTo`/`reveal` to `FilesPane` and `CodeEditor`, and `folder` and the drag data to `FilesPane`. This sprint
  builds on them: its `FilesPane` and tab bar are reshaped after reading 2.9's tree, and once 2.9 merges, `main` comes
  in before the work on them goes further.
- **5.1:** owns the sidebar's *Plans* button and the covered-pane state (`plansOpen` beside `settingsOpen` and
  `usageOpen`) in `App.tsx`; this sprint stays out of both. Once 5.1 is on `main`, a test fixture that builds a `Repo`
  or checks `repos.json` needs `plan: { kind: 'none' }` (repos.json version 4).
- **`App.tsx`:** this sprint owns the session pane's tab bar and the terminals' area below it.
- **e2e:** tests go in the new `e2e/session-tabs.spec.ts`. The only change to `canopy.spec.ts` is moving its shells
  test out. `e2e/app.ts` is 5.1's, `e2e/fake-agent/` is 1.6's.
- **ADRs:** none expected (no new read, write or process). If one is needed it takes 0020 (5.1 has 0018, 2.9 has
  0019).

## Open questions

- Reordering file tabs and shell tabs by dragging: left out unless asked; a tab dragged today would carry no path.

## Log

- 2026-12-07 — opened; seed: roadmap T2-13 and T2-15. `main` brought in (fast-forward to `af7bd05`: T2-11, T2-16,
  T4-3). Spike (static page, scratchpad, not kept): shells as (a) one *Shells* tab with its own row, (b) top-level tabs
  with a *+ New shell* menu, (c) a panel under the tabs; file tabs as every file a tab, or a VS Code preview tab. The
  maintainer chose (c), shown under every tab, and every file a tab.
- 2026-12-07 — P1–P4 and P6–P10 built, before 2.9 merges (its drop handlers and `goTo` come in with `main`, P5 and
  P11). The panel is `ShellPanel.tsx`; the model keeps a `panel` per session (shown, the shell it shows, whether the
  user last worked in it, its height). A `tab` action with a shell's key shows that shell in the panel, so 2.9's
  `tabDropHandlers` callbacks need no change. Two terminals now show at once, so each pane takes the focus only when
  the user last worked there (`focused`), tracked from focus events on the tab's area and the panel. ⌘W closes the
  panel's shell when the panel has the focus, else the shown file's tab in *Files*. A turn that ends while a shell has
  the focus under *Claude* counts as seen: Claude's terminal is in view.
- 2026-12-07 — *Files* keeps `tabs` and `shown` in place of one `file`. Each open file has its own Monaco model, keyed
  by session and path, which outlives the editor: undo, scroll and cursor survive switching tabs and leaving *Files*.
  A closed tab drops its model. A rename moves a tab's unsaved text to a new model, losing its undo history (VS Code
  keeps it; not worth the bookkeeping here). The tab row hides its scrollbar, which covered the names when the row was
  full, and scrolls with the wheel instead.
- 2026-12-07 — `e2e/session-tabs.spec.ts`: the shells test moved from `canopy.spec.ts` and rewritten for the panel
  (shown under every tab, ⌘J, the drag that resizes it, ⌘W, a second session's own panel), and a file tabs test (edits,
  place and undo kept, same-name labels, rename, ⌘W, the question on an unsaved close). `pnpm check` and `pnpm e2e`
  (17 tests) pass. Screenshots of the hidden built app checked, a switch to another session and back included; a
  closed shell's × showed through the hidden panel, fixed.
- 2026-12-07 — the real `claude` 2.1.337 in this worktree's folder, hidden window, nothing submitted: with Claude's
  terminal and a shell both in view, each got only the keys typed while it had the focus.
- 2026-12-07 — `main` brought in (`9dec9f2`: sprints 1.6 and 2.9). 2.9's `tabDropHandlers` spread moved with the
  shell tabs into the panel; its ⌘-click opens a path in a file tab, at its line, with the folder revealed in the tree.
  Its `e2e/terminal-links.spec.ts` now opens the shell from the *Shells* toggle, finds the shell's tab in the panel,
  and drags a *Files* entry onto that tab (the drop the session-tabs test was to cover), so P5 and P11 are tested
  there and in `e2e/wrap.spec.ts`; the font size is an editor option, untouched by the per-file models. `pnpm check`
  (482 tests) and `pnpm e2e` (20 tests) pass. P12's screenshots wait on 5.1.
- 2026-12-07 — `main` brought in again (`df4b3a2`: sprint 5.1). Its *Plans* view covers the session pane as
  *Settings* and *Usage* do, so the shells' panel hides under it too; the only conflict was the Changelog. `pnpm check`
  (522 tests) and `pnpm e2e` (21 tests) pass. The README's screenshots taken again (`pnpm screenshots`); the *Files*
  shot now opens two files, to show the tabs.
- 2026-12-07 — CI on PR #26 failed on macOS, passed on Linux: 2.9's link test prints its lines in the shell, which now
  opens in a panel a third of the pane high. In a small window that is 12 rows, so the first printed row scrolled away
  and xterm no longer drew it (reproduced at 1024×640). The test now drags the panel to its full height and clears the
  shell before printing; it passes at that size and the usual one.
- 2026-12-07 — **Manual checks on `main`** (maintainer): all passed (T2-20), with every parallel sprint and task merged.

## Close

- **Outcome:** the session's top tabs are *Claude*, *Changes* and *Files*; its shells sit in a panel under them,
  shown under all three (`ShellPanel.tsx`; ⌘J or the *Shells* toggle, its top edge resizes it, kept per session).
  With two terminals in view, only the one last worked in takes the focus. *Files* opens every file as a tab above the
  editor (`files-view.ts`, `FilesPane.tsx`), each with its own Monaco model (`CodeEditor.tsx`), so unsaved edits,
  place and undo survive switching tabs, tabs and sessions. ⌘W closes the panel's shell or the shown file's tab. The
  guide, the README and its screenshots show both. Brought in 1.6, 2.9 and 5.1 along the way.
- **Tests:** `pnpm ci:local` passes on the closed branch: 522 unit tests, 21 e2e tests (the two in
  `e2e/session-tabs.spec.ts`, and 2.9's `terminal-links.spec.ts` rewritten for the panel). CI on
  [PR #26](https://github.com/eyalalon171/canopy/pull/26): the first run failed on macOS (the link test's rows in a
  small window, Log); after the test's fix, [run 47804260065](https://github.com/eyalalon171/canopy/actions/runs/47804260065)
  passed on macOS and Linux.
- **Manual verification:** the real `claude` with a shell beside it, keys reaching only the focused terminal
  (confirmed, no tokens); Claude's look at the built app's screenshots (confirmed). The maintainer's own run is
  deferred to `main`, with the other merged sprints' checks: T2-20.
- **ADRs written:** none. The sprint adds no read, write or process; ⌘J and the panel are UI.
- **Retro:**
  - *Surprised us:* bringing 2.9 in meant rewriting its e2e test, which drove the shells as top-level tabs; *Parallel
    work* had named the shared code, not the shared tests. Two terminals in view needed a rule for which takes the
    focus (the one last worked in), which the plan's "keys reach only the focused one" didn't say. A closed shell's ×
    showed through the hidden panel with every test green; only the screenshots caught it.
  - *Do differently, now rules:* a sprint's *Parallel work* names the other open sprints' tests that drive what it
    reshapes, and `/worktree`'s overlap check counts tests (`.claude/commands/sprint-start.md`, `worktree.md`). A
    Playwright script that looks at the built app runs from a gitignored `.look/` in the checkout, since one in the
    scratchpad can't import `@playwright/test` (`CLAUDE.md`, *Spike before deciding*).
- **Deferred:** the maintainer's manual run → T2-20. Reordering tabs by dragging (the open question) → T2-21.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.10 session-tabs; T2-13; T2-15
    change: 🟢
    rationale: the Plan is done; the maintainer's manual run waits on main (T2-20)
  - action: reshape
    target: Phase 2
    change: 🟢
    rationale: all its sprints are done
  - action: add
    target: T2-20
    change: 2.10's manual checks, run on main with the other merged sprints'
    rationale: deferred by the maintainer, as T2-19 and T5-1 were
  - action: add
    target: T2-21
    change: reorder file and shell tabs by dragging
    rationale: the sprint's open question, kept rather than dropped (maintainer)
  ```
- **Next hint:** T2-19, T2-20 and T5-1 are one session of manual checks on `main`; run them together.

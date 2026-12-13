---
sprint: "1.7"
phase: 1
title: Sidebar width — dragged narrower or wider, with a compact look below 180 px
status: done
planned: 2026-12-13
opened: 2026-12-13
closed: 2026-12-13
branch: sprint-1.7-sidebar-width
base: origin/main
depends_on: []
touches:
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/sidebar-width.ts
  - src/renderer/src/sidebar-width.test.ts
  - e2e/sidebar-width.spec.ts
  - docs/adr/0008-app-data-on-disk.md
  - docs/guide.md
issues: []
---

# Sprint 1.7 — Sidebar width — dragged narrower or wider, with a compact look below 180 px

- **Phase:** 1 — Radar
- **Artifact:**
  - The sidebar's right border drags it narrower or wider, and the width is kept across restarts.
  - Below 180 px its cards take a compact look of two lines: light, name and marks, then the context as a % and the
    branch's merge label.
  - At every width, a card that asks shows its whole name: the *asks you* pill becomes a red dot (T5-83).
- **Goal:** the maintainer gives the terminal more room and still reads, for every session, its light, name, context
  and where its branch stands in the merge.
- **Seed:** T1-19 (the maintainer, 2026-12-13) and T5-83 (sprint 5.25), from the spike of 2026-12-13.

### Decisions at planning (maintainer, 2026-12-13)

- **The compact look is the spike's F**, picked from eight looks in two rounds. The first round (light and name
  only; dots for marks; a rail of lights; two slim lines) was refused: the maintainer wants the light, the card's
  title, the context % and the merge label. In the second round, a one-line card (light, name, %, label) cut the label
  to a sliver below about 200 px, and one-line cards under slim worktree headings cut names to a few letters at
  150 px.
- **T5-83: the pill becomes a red dot** after the name, named in a tooltip, at every width.
- **The compact look's marks are dots**: red for *asks you*, purple for an open PR, amber for a setup change, each
  named in a tooltip.

## Plan

- [x] **P1 The border drags.** The sidebar's right border takes a drag from 150 to 360 px.
  - The cursor shows it can be dragged, and the border lights in the accent colour while hovered or dragged.
  - The terminals refit once, when the drag ends, not on every frame (sprint 1.4's Log: a refit per frame
    flickers).
  - A double-click on the border puts it back to 240 px.
  - The width is kept across a quit and relaunch, in the window's own storage (`localStorage`, under the app's data
    folder), since it is the window's own look. A value that doesn't check out is read as 240. ADR 0008 names it.
- [x] **P2 The compact look, below 180 px** (the spike's F).
  - Each session's card has two lines. Line one: its light, its name, then its marks as dots. Line two: its context
    as a % on the left, its branch's merge label on the right (`1 · clear`, `2 · needs main`, `waits`, as the
    worktree row says today, with its tooltip and right-click menu).
  - The worktree headings go: each card carries its branch's label. A worktree with no session (found, or its
    session ended) keeps a slim row with its name, and a gone one its *folder gone* row. The heading's actions (a new
    session in the worktree, *Hide*) move to the card's right-click menu.
  - The repo's heading keeps its name and chips. Its ✉ and + show on hover. *Add repository…* reads *+ Add*.
  - A card's own actions (*Stop*, or *Reopen* and ×) go to its right-click menu, with the heading's: on the card,
    a selected card's *Stop* cut *Session 4* to *Ses…* at 150 px (the spike's F has none; decided in the sprint). The
    repo's *Remove* stays out of its row on hover, where it pushed the name out; it shows in the full look.
  - At 150 px, every card's name shows at least its first five characters before the ellipsis, and the label shows
    whole or shortened with an ellipsis, never past the sidebar's edge.
  - Dragging back past 180 px brings the full look back.
- [x] **P3 A card that asks keeps its name** (T5-83). The *asks you* pill becomes a red dot after the name, in both
  looks, its tooltip as the pill's today. At 240 px, a card named *Session 2* with the dot and *Stop* shows its whole
  name.
- [ ] **P4 What the batch adds in the sidebar follows both looks.** 7.3's pinned *Canopy* card and 7.6's mode chip on
  the repo's row are built in this batch beside 1.7. 1.7 merges before them, and each of them merges 1.7's ready head
  in and builds its piece in both looks.
- [x] **P5 Docs.** ADR 0008: the sidebar's width in the window's storage. `docs/guide.md`: dragging the sidebar, and
  the compact look.

## Testing

### Automated tests
- [x] `pnpm check` passes. The gate is the train's in a lead's batch.
- [x] Unit tests (`sidebar-width.ts`): the width's clamp to 150–360; a stored value that's missing, not a number or
  out of range read as 240; compact below 180.
- [x] `e2e/sidebar-width.spec.ts`, with the fake `claude`, asserting each look in the DOM (`CLAUDE.md` → *An e2e test
  of a hover or key-held effect*):
  - a drag of the border to 160 px: the compact look (two lines, the % and the label on line two, no worktree
    heading), and the terminal refit after the drag;
  - a relaunch keeps 160 px; a double-click brings 240 back with the full look;
  - at 240 px, an asking card shows the red dot and its whole name (the label's width not cut).

### Manual verification
- [x] Before the close, the built app in both looks, with a switch to another session and back (`CLAUDE.md` → *Look
  at a UI change in the built app*), as screenshots in the Log.
- [ ] In the batch's manual-check row: the maintainer drags the sidebar to its narrowest during a batch and reads every
  session's light, name, % and label; a relaunch keeps the width.

## Parallel work

- **In the batch of 2026-12-13 (the fourth of the day)**, led by Session 3, beside T5-85, T5-82, 5.26, 7.3 and 7.6.
  Fourth in the train, after T5-85, T5-82 and 5.26, before 7.3 and 7.6. Canopy keeps the train's order, so this
  branch declares no `merge_after`.
- **Owns:** the sidebar's cards and headings in `src/renderer/src/App.tsx`, their rules in
  `src/renderer/src/styles.css`, `src/renderer/src/sidebar-width.ts` with its test, and `e2e/sidebar-width.spec.ts`;
  ADR 0008's note and `docs/guide.md`'s sidebar part.
- **7.3 leads** pins *Canopy*'s card at the top of the sidebar, and **7.6 modes** adds a mode chip to the repo's row
  and *All to manual* at the sidebar's top. Both edit `App.tsx` and `styles.css`, and both merge after 1.7 (P4), so
  this branch keeps its changes to the sidebar's own parts, and they build their pieces in both looks.
- **5.25's** docked asks and the sidebar's pointer line stay as they are; only the card's pill changes (P3).
- **Stays out of `e2e/app.ts`** (7.3's in this batch): a change there asks Session 3 first.
- **Other work's tests this reshapes:** `e2e/docked-asks.spec.ts` (the *asks you* pill, now a dot) and
  `e2e/batch.spec.ts` (the worktree row's chip): this branch runs and updates them, as it merges first.
- **Runs:** every heavy run through `lockf -k /tmp/canopy-batch-7.lock <command>`, one at a time. The close is
  `pnpm check`, then `e2e/sidebar-width.spec.ts`, `e2e/docked-asks.spec.ts` and `e2e/batch.spec.ts`, a push, and
  `gate` with `kind: check` on the pushed head; never `pnpm ci:report` or `ci:local`. No roadmap row or Changelog line
  on this branch: they go to Session 3 in the end message.

## Open questions

- None. *The widest width* stays 360 px: the opening found no reason to change it.

## Log

- 2026-12-13 — planned; seed: T1-19 and T5-83, from the lead's spike of 2026-12-13 (eight looks in two rounds;
  F picked)
- 2026-12-13 — opened (planned 2026-12-13), in Session 3's batch
- 2026-12-13 — P1: `sidebar-width.ts` keeps the width (150–360, 240 by default, `localStorage`
  `canopy.sidebarWidth`; a stored value that isn't a whole number in range reads as 240). While the border is held,
  the session pane keeps its width (`flex: none` at the width it had), so the terminals refit once, at the drag's end;
  the window clips the pane meanwhile. The border also takes ← and → (10 px). The e2e test asserts the terminal's drawn
  width is unchanged mid-drag and wider after; without the pane's hold it fails (939 → 1010 px mid-drag)
- 2026-12-13 — P2, P3: the compact card renders its own two lines (the % and the merge chip, its tooltip as the
  heading's), and what it leaves out (the lead line, message counts, the artifact) goes in its tooltip; *setting up*
  and *setup failed* keep their line. Worktrees with sessions render their cards with no heading. The *asks you* dot
  is a button that opens the ask's session on its *Claude* tab. `docked-asks.spec.ts` now looks for the dot
- 2026-12-13 — looked at in the built app (hidden window, its own app data, the fake `claude`), one repo with three
  worktrees in a batch, a PR, an ask: 240, 200 mid-drag, 170, 150, a switch to another session and back, then a
  double-click to 240. At 150 the selected card's *Stop* cut *Session 4* to *Ses…*, and the repo row's hover brought
  in *Remove*, which pushed the name out: both moved (P2's line on actions). The five-character e2e check first
  counted characters under the ellipsis; it now takes the ellipsis's width off, and fails with *Stop* put back (3)
- 2026-12-13 — P4 is 7.3's and 7.6's: each merges this branch's ready head and builds its piece in both looks

## Close

- **Outcome:** the sidebar's right border drags it from 150 to 360 px, lit in the accent while hovered or dragged,
  and the terminals refit once, when the drag ends; the width is kept in the window's `localStorage` across a
  relaunch, and a double-click puts back 240. Below 180 px each card has two lines, the spike's F: its light, name and
  dot marks (red asks you, purple PR, amber setup changed, each named in its tooltip), then its context % and its
  branch's merge label with the heading chip's tooltip. Worktree headings go; their actions and the card's own
  (*Stop*, or *Reopen* and ×) are in the card's right-click menu, with the branch's *Hold* and *Put ahead*. At every
  width the *asks you* pill is a red dot after the name, a button to the ask (T5-83). P1, P2, P3 and P5; P4 is 7.3's
  and 7.6's.
- **Tests:** `pnpm check` passes (110 files, 1329 tests). `pnpm e2e e2e/sidebar-width.spec.ts e2e/docked-asks.spec.ts
  e2e/batch.spec.ts`: 8 of 8 in 1.0 min, on the code's head. With the fix taken out: the pane's hold during the drag
  (the terminal's drawn width moved mid-drag, 939 → 1010 px), and *Stop* back on the compact card (a name showed 3
  characters at 150 px), each failed the new spec.
- **Manual verification:** the built app in both looks before the close (the Log): 240, 200 mid-drag, 170 and
  150, a switch to another session and back, a double-click to 240. The maintainer's check is in the batch's
  manual-check row: drag the sidebar to its narrowest during a batch, read every session's light, name, % and label;
  a relaunch keeps the width.
- **Decisions recorded:** ADR 0008 noted (the width in the window's `localStorage`, not a file of its rules).
- **Retro:** a look question has its first answer in the built app, not the spike: the spike's F showed no *Stop*,
  and only the screenshot of a selected card at 150 px showed *Stop* would cut its name to *Ses…*, as the repo row's
  hover brought in *Remove*. And a test that measures what text shows has to count the ellipsis: the first measure
  passed with *Stop* on the card, as characters behind the ellipsis still sit inside the box. Run each check once
  with its fix out, as `CLAUDE.md` says: both runs found it.
- **Deferred:** none.
- **Deviations:**
  ```yaml
  - action: changed
    target: P2, the compact card's actions
    change: Stop, Reopen and × go to the card's right-click menu, not the card; the repo row's Remove isn't shown
      on hover in the compact look
    rationale: on the card they cut a selected card's name below five characters at 150 px, and Remove pushed the
      repo's name out
  - action: added
    target: P1
    change: the border takes ← and → (10 px each) when focused
    rationale: a separator the keyboard can reach; cheap with the same clamp and save
  ```
- **Next hint:** 7.3 and 7.6 merge this branch's ready head and build the pinned *Canopy* card and the mode chip in
  both looks; the compact card's menu (`compactMenu` in `App.tsx`) is where a card's new action goes below 180 px.

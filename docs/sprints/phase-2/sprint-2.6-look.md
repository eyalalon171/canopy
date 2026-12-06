---
sprint: "2.6"
phase: 2
title: Look
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed:
branch: sprint-2.6-look
base: main
depends_on: []
touches:
  - src/renderer/src/styles.css
  - src/renderer/src/App.tsx
  - src/renderer/src/Light.tsx
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/FilesPane.tsx
  - src/renderer/src/ChangesPane.tsx
  - src/renderer/src/NewSessionDialog.tsx
  - e2e/canopy.spec.ts
issues: []
---

# Sprint 2.6 — Look

- **Phase:** 2 — Workspace
- **Artifact:** One button style used across the window, built on the colour variables now kept in `styles.css`.
  Each repo in the sidebar is shaded apart from the sidebar's background, the selected session keeps a shade of its
  own, and each light's meaning can be looked up in the window. All three follow the look the maintainer picks from
  a prototype.
- **Goal:** Canopy looks softer and more modern, and its sidebar is easier to read at a glance.
- **Seed:** roadmap 2.6 look (maintainer, 2026-12-06); sprint 2.4 Close (a long repo name still shrinks on hover);
  T2-5 (folded in at opening, maintainer).

## Plan

- [ ] **P1** **Prototype first.** A throwaway HTML page in the scratchpad, never merged, showing the sidebar (two or
  three repos with worktrees, sessions in every light, one selected) and a strip of the window's other buttons
  (Settings, Files, Changes, the reopen bar, the new-session dialog), in two or three looks that differ in button
  shape and fill. The page shows both repo shadings: every repo on the same soft panel, and each repo with its own
  faint tint. It also shows one or two places for a legend of the lights. The maintainer picks a button look, a
  shading and a legend place, recorded in the Log; P2–P5 build that choice.
- [ ] **P2** **Colours as variables.** The colours used in `styles.css` are CSS custom properties declared once in
  `:root` (backgrounds, borders, text, accent, the lights' colours). No rule outside `:root` names a hex colour,
  except those the code keeps elsewhere on purpose (xterm's and Monaco's themes), each with a comment.
- [ ] **P3** **One button style.** Every `<button>` in the window — the sidebar's, *Settings*, *Files*, *Changes*,
  the reopen bar's and the new-session dialog's — uses the chosen look: radius, fill, border, hover, pressed,
  focus ring (`:focus-visible`) and disabled. None shows Chromium's default grey button. Text-like buttons (the
  ▾ arrows, session rows) keep no fill but take the same hover and focus ring.
- [ ] **P4** **Repos shaded.** Each repo in the sidebar, with its worktrees and sessions, sits on the chosen
  shading, apart from the sidebar's background. The selected session's shade stays distinct from it, and a
  collapsed repo keeps its shade. With the per-repo tint, a repo keeps the same tint across restarts and after
  another repo is removed.
- [ ] **P5** **Lights explained (T2-5).** Each light's tooltip says what it means, not just its name (*Finished*
  says it hasn't been looked at yet). The legend sits where P1 chose and lists all eight lights with their shapes.
- [ ] **P6** **Long repo names.** A long repo name no longer shrinks when hovering shows *Remove*: the button
  overlays the end of the row, or the name already leaves room for it.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:local` passes before the PR is marked ready
- [ ] A check that no rule in `styles.css` outside `:root` names a hex colour, except the ones P2 lets through (P2)
- [ ] The e2e test's existing selectors still find every button. Its screenshots are taken, and a test reads a
  light's tooltip text (P5)
- [ ] With the per-repo tint: a unit test that a repo's tint stays the same when another repo is added or removed
  (P4)

### Manual verification
- [ ] Claude looks at the built app in the hidden window (`CANOPY_HIDE_WINDOW=1`) with the e2e fake `claude`,
  stubbed dialogs and screenshots: the sidebar with several repos and sessions in different lights, *Settings*,
  *Files*, *Changes*, the new-session dialog, then switches to another session and back
- [ ] The maintainer checks the look in daily use: buttons, repo shading, the selected session, the legend, a long
  repo name on hover, keyboard focus moving through the sidebar with Tab

## Parallel work

Runs beside **2.5 git history** (branch `sprint-2.5-git-history`) and **2.7 harness**
(branch `sprint-2.7-harness`). Neither had a sprint file when 2.6 opened.

- **Shared with 2.5:** `src/renderer/src/styles.css` and `ChangesPane.tsx`. 2.6 moves colours into variables and
  restyles buttons; 2.5 adds the push status and history graph to *Changes*. To keep conflicts small, 2.6 changes
  the existing rules in place and doesn't reorder the file, and *Changes* gets only the shared button style. Whichever
  merges second brings `main` in and moves its new rules onto the variables (2.5) or the button style (2.6).
- **Shared with 2.7:** none expected. 2.7 works on the E1 harness (`tools/e1-harness/`). If it touches `e2e/`, the
  e2e test is the shared file.
- **Roadmap:** each sprint edits only its own rows. The Changelog and Execution queue are where merges may conflict.
- **Local state:** each worktree's `pnpm dev` and e2e runs use their own build output. Don't run two windows on the
  same Canopy data folder at once.

## Log

- 2026-12-06 — opened; seed: roadmap 2.6 look. Settled at opening (maintainer): the prototype is the sprint's first
  step; every button in the window gets the new look, not just the sidebar's; the prototype shows both repo
  shadings (the same panel for every repo, or a tint per repo); T2-5 is folded in. The long-name fix comes from 2.4's
  Close.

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

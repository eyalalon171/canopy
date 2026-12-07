---
sprint: "2.6"
phase: 2
title: Look
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-06
closed: 2026-12-06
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
  - src/renderer/src/repo-tint.ts
  - src/renderer/src/styles.test.ts
  - tsconfig.node.json
  - tsconfig.web.json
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

- [x] **P1** **Prototype first.** A throwaway HTML page in the scratchpad, never merged, showing the sidebar (two or
  three repos with worktrees, sessions in every light, one selected) and a strip of the window's other buttons
  (Settings, Files, Changes, the reopen bar, the new-session dialog), in two or three looks that differ in button
  shape and fill. The page shows both repo shadings: every repo on the same soft panel, and each repo with its own
  faint tint. It also shows one or two places for a legend of the lights. The maintainer picks a button look, a
  shading and a legend place, recorded in the Log; P2–P5 build that choice.
- [x] **P2** **Colours as variables.** The colours used in `styles.css` are CSS custom properties declared once in
  `:root` (backgrounds, borders, text, accent, the lights' colours). No rule outside `:root` names a hex colour,
  except those the code keeps elsewhere on purpose (xterm's and Monaco's themes), each with a comment.
- [x] **P3** **One button style.** Every `<button>` in the window — the sidebar's, *Settings*, *Files*, *Changes*,
  the reopen bar's and the new-session dialog's — uses the chosen look (*Soft*: filled, 6px radius, no border; the
  main action of each place in the accent blue): radius, fill, border, hover, pressed, focus ring
  (`:focus-visible`) and disabled. None shows Chromium's default grey button. Text-like buttons (the
  ▾ arrows, session rows) keep no fill but take the same hover and focus ring.
- [x] **P4** **Repos shaded.** Each repo in the sidebar, with its worktrees and sessions, sits on a faint tint of
  its own with a thin stripe of that hue on its left, apart from the sidebar's background. The tint comes from the
  repo's path, so nothing is stored: a repo keeps the same tint across restarts and after another repo is added or
  removed. The selected session's shade (with an accent stripe) stays distinct from every tint, and a collapsed
  repo keeps its tint.
- [x] **P5** **Lights explained (T2-5).** Each light's tooltip says what it means, not just its name (*Finished*
  says it hasn't been looked at yet). A **?** beside the *Canopy* title opens a legend of all eight lights with their shapes and meanings, and
  closes with Esc or a click elsewhere.
- [x] **P6** **Long repo names.** The repo row's *New session* becomes a **+**, as on worktree rows (its tooltip
  and accessible name still say *New session in …*), so a long repo name keeps more room, and showing *Remove* on
  hover doesn't squeeze it to a few letters.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:local` passes before the PR is marked ready
- [x] A check that no rule in `styles.css` outside `:root` names a hex colour, except the ones P2 lets through (P2)
- [x] The e2e test's existing selectors still find every button. Its screenshots are taken, and a test reads a
  light's tooltip text (P5)
- [x] A unit test that a repo's tint depends only on its path: the same across calls, unchanged when another repo
  is added or removed (P4)

### Manual verification
- [x] Claude looks at the built app in the hidden window (`CANOPY_HIDE_WINDOW=1`, and `CANOPY_USER_DATA_DIR` set to a
  temporary folder, never `pnpm dev`) with the e2e fake `claude`, stubbed dialogs and screenshots: the sidebar with
  several repos and sessions in different lights, *Settings*, *Files*, *Changes*, the new-session dialog, then
  switches to another session and back
- [x] The maintainer checks the look in daily use: buttons, repo shading, the selected session, the legend, a long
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
- 2026-12-06 — P1: the prototype (a throwaway HTML page in the scratchpad, rendered with headless Chromium) showed
  three button looks (A Soft, B Outline, C Pill), three repo shadings (one panel, a tint per repo, a sunken
  sidebar), two legend places (a footer strip, a ? beside the title) and two fixes for long names (*Remove* over
  the name, *New session* as +). The maintainer picked **A Soft**, **a tint per repo**, **the ? beside the title**
  and **New session as +**. P3–P6 now name those choices.

- 2026-12-06 — P2–P6 built. Colours: 43 variables in `:root`, the values unchanged; `styles.test.ts` fails on any
  colour outside `:root` and on an undeclared variable (a variable set from code, a repo's tint, carries a
  fallback). The test reads the file with `node:fs`, since Vitest empties CSS imports, `?raw` included, so it's
  type-checked with the Node code (`tsconfig.node.json`) rather than adding Node's types to the window's. Buttons:
  one `:where(button…)` rule, weaker than any class, so text-like buttons keep their own rules; `primary` on *Add
  repository…*, *Reopen all*, *Reopen* and the dialog's *Start*. Repo tints: a hue from an FNV-1a hash of the path
  (`repo-tint.ts`), set as two variables on the repo's `<li>`. The legend is a native popover anchored to the ?
  (Esc and a click elsewhere close it). The repo row's *New session* is a + whose accessible name is still *New
  session in …*, so the e2e selectors held.
- 2026-12-06 — Found while looking at the built app: Claude's sessions here run inside the maintainer's `pnpm dev`
  Canopy, so their environment has `ELECTRON_RENDERER_URL` pointing at its dev server, and a Canopy launched from
  them (`pnpm e2e` included) loaded the running Canopy's page instead of the build: the first screenshots showed the
  old look. Its data stayed separate (`CANOPY_USER_DATA_DIR`). The e2e launch now drops the variable; a manual
  launch must too.
- 2026-12-06 — Looked at in the hidden window with the fake `claude` and a temporary data folder: the sidebar with
  four tinted repos and sessions working, in the background, idle and needing you; a long name on hover (*Remove*
  shown, the name kept to "a-repositor…" where it was "a-…"); the legend, closed with Esc; the new tooltips;
  *Changes*, *Files*, *Settings* and the new-session dialog; a switch away and back; the focus ring with Tab.
  `pnpm check` (332 unit tests) and `pnpm e2e` (13) pass.
- 2026-12-06 — The maintainer looked at and tested the built app: everything works as planned.

## Close

- **Outcome:** Canopy has one soft button style across the window (filled, rounded, the main action of each place
  in blue), each repo in the sidebar on a faint tint of its own taken from its path, the selected session with its
  own shade and an accent stripe, tooltips that say what each light means and a *?* legend beside the title, and a
  *+* for a repo's *New session*, so long names keep their room. Every colour in `styles.css` is a variable in
  `:root`. Not in the Plan: the e2e launch no longer loads a running Canopy's dev server (Log). Branch
  `sprint-2.6-look`; the main files are `src/renderer/src/styles.css`, `repo-tint.ts`, `Light.tsx` and
  `styles.test.ts`.
- **Tests:** `pnpm ci:local` passes: 332 unit tests (six new: the styles check, repo tints), 13 e2e tests (the first
  extended: a light's tooltip and the legend). CI on [PR #14](https://github.com/eyalalon171/canopy/pull/14) passed
  on macOS and Ubuntu ([run 47641638638](https://github.com/eyalalon171/canopy/actions/runs/47641638638)).
- **Manual verification:** checked by Claude in the hidden window with the fake `claude` and a temporary data
  folder (Log), then looked at and tested by the maintainer: all works.
- **ADRs written:** none. The tints are derived, not stored, so no data format changed; the rest is style.
- **Retro:**
  - **Surprises:**
    - Claude's sessions run inside the maintainer's `pnpm dev` Canopy, so `ELECTRON_RENDERER_URL` reached every
      Canopy launched from them, `pnpm e2e` included, and they showed the running Canopy's page instead of the
      build. Only the first screenshots, showing the old look, gave it away. The app data stayed separate.
    - Vitest empties CSS imports, `?raw` included: the styles test reads the file with `node:fs`.
    - The prototype (a static page, a switcher per choice, screenshots from headless Chromium) settled all four
      choices in one question.
  - **Durable** (all applied in this close):
    - `CLAUDE.md`: a Canopy launched from a Claude session runs without `ELECTRON_RENDERER_URL`;
    - `CLAUDE.md`: a UI spike is a static HTML page with a switcher per choice, rendered to screenshots;
    - CONTRIBUTING: colours are `:root` variables, checked by a test; buttons share one style and `primary`; the
      e2e test drops the dev-server URL. README: the *?* legend and repo tints.
- **Deferred:** nothing.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.6 look
    change: 🟢, with T2-5 done; the repo row's New session became a + (P6)
    rationale: the plan's six items are done; the prototype's picks are in the Log
  ```
- **Next hint:** 2.5 and 2.7 bring `main` in after this merges; 2.5's new styles take the `:root` variables, or
  `styles.test.ts` fails.

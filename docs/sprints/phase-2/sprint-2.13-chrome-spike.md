---
sprint: "2.13"
phase: 2
title: Chrome spike
status: planned
planned: 2026-12-08
opened:
closed:
branch: sprint-2.13-chrome-spike
base:
depends_on: []
touches:
  - docs/sprints/phase-2/sprint-2.13-chrome-spike.md
  - docs/roadmap.md
issues: []
---

# Sprint 2.13 — Chrome spike

- **Phase:** 2 — Workspace
- **Artifact:** a written verdict, in this file's Log and Close, on whether each Canopy session can have its own
  browser that Claude in Chrome drives, kept apart from the maintainer's own Chrome, and if so how. A follow-up sprint
  or task is planned from it, or a Deferred row if it can't be done.
- **Goal:** find out, cheaply, how to separate the browser Claude uses in a session from the maintainer's own, while
  keeping Claude in Chrome (the extension) rather than another browser tool.
- **Seed:** the maintainer's feedback, 2026-12-08: a browser per session tab, so Claude's browsing stays apart from
  their own Chrome. It must be Claude in Chrome, and spiked first (maintainer).

## Plan

Throwaway work only: scripts and browser profiles live in the scratchpad or a temporary folder, never in the repo,
and the maintainer's own Chrome profile is never opened or changed. Each answer cites the doc or the trial behind it.

- [ ] **P1** **Docs first** (`CLAUDE.md`: read the reference): Claude Code's Chrome page, `/chrome`, `--chrome`,
  `claudeInChromeDefaultEnabled`, `CLAUDE_CODE_ENABLE_CFC`; how Claude Code reaches the extension (a native messaging
  host or otherwise); Electron's extension support (`session.loadExtension`, Manifest V3, native messaging). As read
  in planning (2026-12-08): Claude Code lets you choose among connected browsers with `/chrome`, keeps the choice when
  another connects, works in other Chromium browsers (Edge, Brave, Arc, Vivaldi, Opera), and groups a session's tabs
  in a tab group; the docs name no profile or window option.
- [ ] **P2** **Two browsers, two sessions:** with a second Chrome instance on its own `--user-data-dir` (or a second
  Chromium browser) running the extension, signed in to the same organization, can two Claude Code sessions each
  drive a different browser at once? Is `/chrome`'s choice per session or shared, and where is it kept?
- [ ] **P3** **Chosen at launch:** can a session be started already pointed at a given browser (a flag, an env
  variable, a setting passed with `--settings`), so Canopy could pick it without the user typing `/chrome`?
- [ ] **P4** **Inside Canopy:** can an Electron view host the extension and reach Claude Code (the likely blocker:
  native messaging)? A minimal Electron script in the scratchpad, not Canopy itself.
- [ ] **P5** **Verdict and options** written up: what works (e.g. a Canopy-launched browser per session or per repo,
  a tab inside the pane, a dedicated browser chosen once), what each costs, what it would need from Canopy (a
  process it launches: ADR 0015 names what settings may run, so a new ADR), and a recommendation. The maintainer
  picks; the follow-up is planned (`/sprint-plan` or `/task`), or a Deferred row is added.

## Open questions

- **Extension install in a fresh profile:** it comes from the Chrome Web Store and needs a sign-in per profile. Is
  that a one-time step per profile Canopy could keep, or a blocker for a browser per session?
- **Per session or per repo:** if a separate browser works, is one per session needed, or is one per repo (or one
  for all of Claude) enough? Claude in Chrome already groups each session's tabs.

## Log

- 2026-12-08 — planned; seed: the maintainer's feedback in a planning session (Seed). Kept to Claude in Chrome and a
  spike first (maintainer).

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

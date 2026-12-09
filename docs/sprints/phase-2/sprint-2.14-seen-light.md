---
sprint: "2.14"
phase: 2
title: A finished turn stays green once seen
status: planned
planned: 2026-12-09
opened:
closed:
branch: sprint-2.14-seen-light
base:
depends_on: []
touches:
  - src/renderer/src/model.ts
  - src/renderer/src/Light.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - e2e/lights-agents.spec.ts
  - e2e/fake-agent/
  - tools/screenshots/
  - docs/images/
  - README.md
  - docs/research/briefs/canopy-design-brief.md
issues: []
---

# Sprint 2.14 — A finished turn stays green once seen

- **Phase:** 2 — Workspace
- **Artifact:** three lights where there were two: bright green for a finished turn not yet seen, a dimmer green
  once it's been seen, and grey only for a session with no turn yet
- **Goal:** a glance at the sidebar tells a session that has done work and waits on the user from one that hasn't
  started.
- **Seed:** the maintainer's comments, 2026-12-09: "the green light should stay even when the user sees it … a bright
  green for not viewed yet and dimmer green for already viewed"

Today *finished* (solid green) turns *idle* (a grey ring) once the user looks at the turn in *Claude*, and *idle*
also means "nothing has started". The window decides seen or not (`unseen` in `model.ts`); main's states don't
change, and *Usage* counts `turn_ended` and `idle` as one (ADR 0017), so this is the window's alone.

## Plan

- [ ] **P1 Spike for the look** (`CLAUDE.md`: a UI spike is a static HTML page with a switcher, rendered with
  Playwright's Chromium): the dim green beside today's lights, in the sidebar card, the edge bar and the pill, light
  and dark; two or three candidates (a dimmer solid, a green ring, a solid with lower opacity) and the new light's
  name (*Seen*, *Done*, *Waiting on you*). The maintainer picks from screenshots
- [ ] **P2 The new light** (`Light` in `model.ts`, `LIGHT_NAMES`, `LIGHT_MEANINGS` in `Light.tsx`): a turn ended and
  seen shows the new light; *idle* means only "nothing has run in this conversation yet"
- [ ] **P3 What has a turn:** a session counts as having a turn from its first `turn_ended` in this run; a reopened
  session whose conversation had turns (ADR 0010) starts at the new light; `/clear` (a `SessionStart` with `source:
  clear`) and a new conversation go back to *idle*; `/compact` keeps it
- [ ] **P4 Everywhere a light shows:** the card, the edge bar, the pill, the legend and the tooltips; the order of
  lights wherever they're sorted or counted (the edge bar) puts the new light between *finished* and *idle*
- [ ] **P5 The design brief's decision 3 gets a dated note** naming the three lights after a turn
- [ ] **P6 `pnpm screenshots`** rerun; `lights.png` shows the new light; the README's light list says what it means

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] `model.test.ts`: a turn ends unseen → *finished*; seen in *Claude* → the new light; another turn → *finished*
  again; `/clear` → *idle*; `/compact` keeps the new light; a reopened session with turns starts at the new light,
  one without at *idle*
- [ ] e2e (`lights-agents.spec.ts`, fake `claude`): a session's turn ends while another is selected (*finished*), then
  it's selected with *Claude* shown: its light's class is the new light's, not *idle*'s, in the DOM (`CLAUDE.md`: the
  effect itself is asserted)

### Manual verification
- [ ] In the maintainer's own sidebar for a day: a session started and never prompted is grey; one that finished and
  was looked at is dim green; a new turn makes it bright again
- [ ] Quit and reopen Canopy: a reopened session with a conversation shows dim green; `/clear` in one makes it grey

## Parallel work

Overlaps **2.12 artifacts** (planned), which changes lights and cards in the same files (`model.ts`, `Light.tsx`,
`App.tsx`, `styles.css`): run them one after the other, not in parallel; whichever is second brings `main` in first.
**T2-27** (a click opens *Claude*) also edits `model.ts`'s `select`, and changes when a turn counts as seen: if it
merges first, P3's tests use its behaviour.

## Open questions

- **The new light's name and look:** settled by P1's spike.

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (bright green unseen, dim green seen; reopened
  with turns dim, `/clear` grey, maintainer).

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

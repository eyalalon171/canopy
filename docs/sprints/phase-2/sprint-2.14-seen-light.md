---
sprint: "2.14"
phase: 2
title: A finished turn stays green once seen
status: in-progress
planned: 2026-12-09
opened: 2026-12-09
closed:
branch: sprint-2.14-seen-light
base: main
depends_on: []
touches:
  - src/renderer/src/model.ts
  - src/renderer/src/Light.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - e2e/lights-agents.spec.ts
  - e2e/canopy.spec.ts
  - e2e/artifacts.spec.ts
  - e2e/session-api.spec.ts
  - e2e/session-tabs.spec.ts
  - e2e/workflow-plugin.spec.ts
  - e2e/wrap.spec.ts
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
- [ ] **P3 What has a turn,** decided in the window from the state notices main already sends (maintainer,
  2026-12-09, at the opening): a `turn_ended` marks the session as having a turn; an `idle` notice clears it (main
  sends `idle` on a `SessionStart` other than `compact`: `/clear`, `/resume`); a reopened row (ADR 0010: saved only
  once it had a prompt) starts with it; `/compact` keeps it (main's state doesn't change). Nothing in
  `src/main/agents/claude/` changes. Two known gaps, accepted: `/resume <id>` inside a session goes grey until its
  next turn (it reaches the window as `/clear` does), and `/clear` in a reopened session before any prompt stays dim
  until the next turn (main starts at `idle` and reports only changes, so no notice comes)
- [ ] **P4 Everywhere a light shows:** the card, the edge bar, the pill, the legend and the tooltips; the order of
  lights wherever they're sorted or counted (the edge bar) puts the new light between *finished* and *idle*
- [ ] **P5 The design brief's decision 3 gets a dated note** naming the three lights after a turn
- [ ] **P6 `pnpm screenshots`** rerun; `lights.png` shows the new light; the README's light list says what it means

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] `model.test.ts`: a turn ends unseen → *finished*; seen in *Claude* → the new light; another turn → *finished*
  again; an `idle` notice (`/clear`) → *idle*; `/compact` (no notice) keeps the new light; a reopened row starts at
  the new light once its `turn_ended` is seen, and an `idle` notice in it → *idle*
- [ ] e2e (`lights-agents.spec.ts`, fake `claude`): a session's turn ends while another is selected (*finished*), then
  it's selected with *Claude* shown: its light's class is the new light's, not *idle*'s, in the DOM (`CLAUDE.md`: the
  effect itself is asserted)

### Manual verification
- [ ] In the maintainer's own sidebar for a day: a session started and never prompted is grey; one that finished and
  was looked at is dim green; a new turn makes it bright again
- [ ] Quit and reopen Canopy: a reopened session with a conversation shows dim green; after a turn in it, `/clear`
  makes it grey

## Parallel work

2.12 and T2-27, named here at planning, merged before the opening: P3 builds on T2-27's `select` (a click opens
*Claude*, so the turn is seen).

Running beside it, each in its own worktree (2026-12-09): **5.6 messages**, **5.9 plan-init**, **T5-8** (with T5-4,
the plans race), **T2-22** (flaky Linux link test), **T2-26** (autocompact env), **T1-14** (e1 README table).

- **This sprint owns** `src/renderer/src/model.ts`, `Light.tsx`, `App.tsx`'s light and card parts, the lights' rules in
  `styles.css`, and `e2e/lights-agents.spec.ts`. It stays out of `src/main/plans/`, `src/main/api/` and
  `src/main/agents/claude/`.
- **5.6 messages** adds a message mark to the session card in the same files: **2.14 merges first**, and 5.6 brings
  `main` in after it. Any test of 5.6's that finds a card by its light (`data-light`, `.light-idle`) meets the new
  light there.
- **5.9 plan-init** shares `styles.css` (the *Plans* rules, apart from the lights'), `e2e/fake-agent/` and `README.md`
  (its own sections): no order needed.
- **`e2e/fake-agent/`:** additive only, as 5.6 and 5.9 touch it too; it replays measured sequences in their measured
  order.
- **Tests that read a light:** an e2e wait for `idle` *after* a turn now meets the new light once the turn is seen.
  `idle` is asserted in `canopy.spec.ts` (30 times, the reopen and restart tests of T2-3 among them),
  `artifacts.spec.ts`, `session-api.spec.ts`, `session-tabs.spec.ts`, `workflow-plugin.spec.ts`,
  `lights-agents.spec.ts`, `terminal-links.spec.ts`, `wrap.spec.ts` and `tools/screenshots/`; this sprint rewrites
  each wait that comes after a turn, and leaves those before one. Two belong to work beside it: `session-api.spec.ts`
  (5.6 is likely to extend it: whichever merges second fixes the other's waits) and `terminal-links.spec.ts` (T2-22's
  flaky test: if that file's waits need the change, it's a one-line edit there after T2-22 merges, or T2-22 takes it
  when it brings `main` in).

## Open questions

- **The new light's name and look:** settled by P1's spike.
- **A light to the session API?** `src/main/api/tools.ts` names main's states, not the window's lights, so the new
  light doesn't reach it; left as it is unless the maintainer wants it.

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (bright green unseen, dim green seen; reopened
  with turns dim, `/clear` grey, maintainer).
- 2026-12-09 — opened (planned 2026-12-09), worktree mode. Found at the opening: main starts every session at `idle`
  and reports only changes, and sends `idle` on `/clear` and `/resume` alike. P3 decided from those notices in the
  window, with two gaps accepted (maintainer); Parallel work rewritten for the sprints beside it.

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

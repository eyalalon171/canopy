---
sprint: "2.14"
phase: 2
title: A finished turn stays green once seen
status: closed
planned: 2026-12-09
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-2.14-seen-light
base: main
depends_on: []
touches:
  - src/renderer/src/model.ts
  - src/renderer/src/Light.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/worktree-rows.ts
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

- [x] **P1 Spike for the look** (`CLAUDE.md`: a UI spike is a static HTML page with a switcher, rendered with
  Playwright's Chromium): the dim green beside today's lights, in the sidebar card, the edge bar and the pill, light
  and dark; two or three candidates (a dimmer solid, a green ring, a solid with lower opacity) and the new light's
  name (*Seen*, *Done*, *Waiting on you*). The maintainer picks from screenshots
- [x] **P2 The new light** (`Light` in `model.ts`, `LIGHT_NAMES`, `LIGHT_MEANINGS` in `Light.tsx`): a turn ended and
  seen shows the new light; *idle* means only "nothing has run in this conversation yet"
- [x] **P3 What has a turn,** decided in the window from the state notices main already sends (maintainer,
  2026-12-09, at the opening): a `turn_ended` marks the session as having a turn; an `idle` notice clears it (main
  sends `idle` on a `SessionStart` other than `compact`: `/clear`, `/resume`); a reopened row (ADR 0010: saved only
  once it had a prompt) starts with it; `/compact` keeps it (main's state doesn't change). Nothing in
  `src/main/agents/claude/` changes. Two known gaps, accepted: `/resume <id>` inside a session goes grey until its
  next turn (it reaches the window as `/clear` does), and `/clear` in a reopened session before any prompt stays dim
  until the next turn (main starts at `idle` and reports only changes, so no notice comes)
- [x] **P4 Everywhere a light shows:** the card, the edge bar, the pill, the legend and the tooltips; the order of
  lights wherever they're sorted or counted (the edge bar) puts the new light between *finished* and *idle*
- [x] **P5 The design brief's decision 3 gets a dated note** naming the three lights after a turn
- [x] **P6 `pnpm screenshots`** rerun; `lights.png` shows the new light; the README's light list says what it means

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:report`, T4-8)
- [x] `model.test.ts`: a turn ends unseen → *finished*; seen in *Claude* → the new light; another turn → *finished*
  again; an `idle` notice (`/clear`) → *idle*; `/compact` (no notice) keeps the new light; a reopened row starts at
  the new light once it has started, and an `idle` notice in it → *idle*
- [x] e2e (`lights-agents.spec.ts`, fake `claude`): a session's turn ends while another is selected (*finished*), then
  it's selected with *Claude* shown: its light's class is the new light's, not *idle*'s, in the DOM (`CLAUDE.md`: the
  effect itself is asserted)

### Manual verification
- [x] In the maintainer's own sidebar for a day: a session started and never prompted is grey; one that finished and
  was looked at is a green ring; a new turn makes it bright again. Deferred to T2-31, after the merge (maintainer).
  Passed on `main` (2026-12-09, maintainer, T2-31)
- [x] Quit and reopen Canopy: a reopened session with a conversation shows a green ring; after a turn in it, `/clear`
  makes it grey. Deferred to T2-31, after the merge (maintainer). Passed on `main` (2026-12-09, maintainer, T2-31)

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
  (its own sections): no order needed. It also adds `planInit` to `model.ts` beside `issue` (the entry, the
  `sessionRequested` action and the reducer) and `startPlanInit` to `App.tsx`, away from the lights (5.9, 2026-12-09):
  whichever merges second checks it. `SessionEntry` now requires `hasTurn`, so any entry literal 5.9 adds needs it;
  typecheck names one.
- **`e2e/fake-agent/`:** additive only, as 5.6 and 5.9 touch it too; it replays measured sequences in their measured
  order.
- **Tests that read a light:** an e2e wait for `idle` *after* a turn meets the new light once the turn is seen. The
  first e2e run found them in `canopy.spec.ts`, `artifacts.spec.ts`, `session-tabs.spec.ts` and
  `lights-agents.spec.ts`, all rewritten here, and in `tools/screenshots/`. `session-api.spec.ts`,
  `terminal-links.spec.ts`, `wrap.spec.ts` and `workflow-plugin.spec.ts` wait for `idle` only before a turn and pass
  unchanged, so T2-22 and 5.6 need nothing from this sprint there. A new e2e test of theirs that waits for `idle`
  after a turn, written before they bring `main` in, meets `seen`.

## Open questions

- **A light to the session API?** `src/main/api/tools.ts` names main's states, not the window's lights, so the new
  light doesn't reach it. Settled at the close: T2-30, after 5.6 (maintainer).

## Log

- 2026-12-09 — planned; seed: the maintainer's comments of 2026-12-09 (bright green unseen, dim green seen; reopened
  with turns dim, `/clear` grey, maintainer).
- 2026-12-09 — opened (planned 2026-12-09), worktree mode. Found at the opening: main starts every session at `idle`
  and reports only changes, and sends `idle` on `/clear` and `/resume` alike. P3 decided from those notices in the
  window, with two gaps accepted (maintainer); Parallel work rewritten for the sprints beside it.
- 2026-12-09 — P1: a static page on the real `styles.css`, four looks for the new light in the card, edge bar, pill
  and legend, rendered with Playwright's cached Chromium (the repo's Playwright wanted one not cached). Dark only:
  Canopy has no light theme. Candidates: A a dimmer solid, B a green ring, C finished's green at 40%, D a bright rim
  around a half fill. The maintainer picked **B, a green ring**, named **Seen**, knowing it differs from *idle*'s
  ring by colour alone (the lights' rule is colour and shape; D was the shape of its own). The pill: outlined in
  green. `worktree-rows.ts` joins `touches`: its `URGENCY` order is where P4's "between finished and idle" lives.
- 2026-12-09 — P2–P6 built. The window keeps `hasTurn` per session (P3); `lightOf` gives *seen* for a seen turn and
  for a started session with a turn but no state yet (a reopened one); `URGENCY` puts *seen* just above *idle*. The
  full e2e run found eight tests waiting for `idle` after a turn (and the legend's count of 8): rewritten to `seen`,
  with new checks in the real app that a reopened row is *seen* before its prompt, that `/clear` makes a session
  grey, and that `/resume` does too (the accepted gap, written into the test). The rerun of the four specs passed,
  21 tests, the new one with them. `pnpm screenshots` rerun: all six images rewritten, as each rerun does; `lights.png`
  shows *Seen* in the legend and on the tag-tests card.
- 2026-12-09 — the manual checks wait until 2.14 is on `main` (maintainer).
- 2026-12-09 — close. `pnpm ci:local` passed (760 unit, 30 e2e). Drift: `docs/guide.md`'s light table, comments in
  `src/shared/api.ts` and `src/main/api/tools.ts` (comment only, the maintainer's choice despite the boundary), and
  ADRs 0003 and 0017 amended for *seen*. The public-content scan found nothing; no third-party code.
- 2026-12-09 — CI on PR #48: the macOS job was first dropped for want of a runner, then failed twice.
  `session-api.spec.ts` was T5-11's flake, from `main`. The new seen-light test was flaky too: 3 of 10 local runs
  failed. A MutationObserver showed `working` after `compact` lasting 45 ms: `later`'s `Stop` landed after it. The
  fake's `work` leaves the registry idle (T5-11), so the held idle had already ended the turn at 1 s, and the light
  read *finished* before the `Stop` was sent. The test now waits until that `Stop` is due before `compact`: 15 of 15
  passed.
- 2026-12-09 — `main` brought in at 88d532c (T5-11, T5-8, T2-22, T4-8, T4-9, T2-26); the Changelog conflict kept
  both sides. With T5-11's fix `later`'s `Stop` ends the turn, so the test's comment now says so; the wait before
  `compact` stays as a guard. `pnpm ci:report` passed on b201172.

## Close

- **Outcome:** a finished turn stays green once seen. *Finished* (bright green) until looked at in *Claude*, then
  *Seen* (a green ring, an outlined green pill), and *Idle* (grey) only for a conversation with no turn yet: a new
  session, or one after `/clear` or `/resume`. A reopened session with a conversation starts *Seen*. The window
  decides it from main's existing state notices (`hasTurn` in `src/renderer/src/model.ts`); main's states and
  *Usage* are unchanged. The README, the guide and `lights.png` show the new light.
- **Tests:** `pnpm ci:local` passed on 2026-12-09: 760 unit tests, 30 e2e, the new
  `lights-agents.spec.ts` test of the seen light with them. Eight e2e tests that waited for `idle` after a turn (and
  the legend's count) were rewritten to `seen`, with new checks of a reopened row, `/clear` and `/resume` in the real
  app. CI on [PR #48](https://github.com/eyalalon171/canopy/pull/48): `pnpm ci:report` on b201172 posted
  `ci:local (macOS)` (`pnpm ci:local`, 2m46s) and `ci:local (Linux)` (`pnpm check` in Docker, 1m48s), both green
  (T4-8's gate; no GitHub job).
- **Manual verification:** both deferred to T2-31, after the merge (maintainer).
- **ADRs written:** none. ADR 0017 amended (a seen turn is *seen*; *Usage* still counts it as *idle*), and ADR
  0003's subagent note names *seen*.
- **Retro:**
  - *Surprises:* main starts every session at `idle` and sends only changes, so the window can't see a `/clear`
    before any turn or tell `/resume` from `/clear`; found at the opening, before any code, and the gaps were
    accepted rather than widening the sprint into the adapter (T2-29). The opening named T2-22's and 5.6's spec files
    as overlapping from a grep for `idle`; the first e2e run showed they wait for it only before a turn. P1 asked for
    light and dark, and Canopy has only dark. Spike D's faint fill didn't show in a 10px dot, which the screenshot
    caught before the question went out.
  - *Durable:* `CLAUDE.md` → *Toolchain*: a change to what a light or state means finds the tests it breaks with a
    full `pnpm e2e` run before naming another sprint's files (maintainer).
- **Deferred:** T2-29 (`/resume` vs `/clear` in the light), T2-30 (the session API's light), T2-31 (the manual
  checks).
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 2 Tasks
    change: T2-29 tell /resume from /clear in the light (the adapter reports a SessionStart's source)
    rationale: the gaps accepted at the opening (maintainer)
  - action: add
    target: Phase 2 Tasks
    change: T2-30 the session API's light in the window's words, after 5.6
    rationale: the open question, settled at the close (maintainer)
  - action: add
    target: Phase 2 Tasks
    change: T2-31 run 2.14's manual checks on main after its merge
    rationale: the manual checks wait until 2.14 is on main (maintainer)
  ```
- **Next hint:** 5.6 brings `main` in after 2.14 merges; a wait of its own for `idle` after a seen turn becomes `seen`.

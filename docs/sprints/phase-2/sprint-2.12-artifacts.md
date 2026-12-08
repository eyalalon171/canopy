---
sprint: "2.12"
phase: 2
title: Artifacts on the card
status: planned
planned: 2026-12-08
opened:
closed:
branch: sprint-2.12-artifacts
base:
depends_on: ["2.11"]
touches:
  - src/main/agents/claude/state.ts
  - src/main/agents/claude/index.ts
  - src/main/
  - src/shared/api.ts
  - src/preload/
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/Light.tsx
  - src/renderer/src/styles.css
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/scenarios.ts
  - e2e/
  - e2e/fake-agent/
  - docs/adr/0003-per-session-hook-injection.md
  - docs/guide.md
issues: []
---

# Sprint 2.12 — Artifacts on the card

- **Phase:** 2 — Workspace
- **Artifact:** a session that published a Claude artifact shows a badge on its card that opens the artifact, and
  a session that only watches its artifact no longer lights up as *background* work.
- **Goal:** see at a glance which sessions made an artifact and get to it in one click, without a watch looking like
  work in flight.
- **Seed:** the maintainer's feedback, 2026-12-08: an artifact in a session shows as the pulsing blue ring
  (*background*), and should be marked on the card, as a PR is (sprint 2.11).

## Plan

- [ ] **P1** **Trial at the opening** (maintainer, 2026-12-08): read the saved E1 runs first (`CLAUDE.md`); then a
  real session with Canopy's hooks publishes one private artifact and watches it, and the run records hooks, registry
  and status lines. It answers: which hook carries the artifact's link and title (`PostToolUse` of the publish tool,
  its `tool_response`), how the tool is named when the MCP server's name differs between setups, what `Stop`'s
  `background_tasks` lists for a watch (its `type`), and what ends the watch. The artifact is deleted after. The
  findings go in the Log, and the maintainer chooses the display (P3, P4) from them.
- [ ] **P2** The Claude adapter finds a published artifact (link and title) per session from the hook the trial
  names, and passes it on as a session link beside 2.11's PR, so the window stays agent-agnostic (ADR 0004).
- [ ] **P3** A session with an artifact shows a badge on its card (the latest artifact; its title in the tooltip).
  A click opens it in the browser through a `CanopyApi` call naming the session; main opens the link it holds, only
  `https`, never one the window sends (as 2.11, P7).
- [ ] **P4** A session whose only work left after its turn is a watch of its artifact shows the light the maintainer
  picks after the trial (e.g. *turn ended* / *idle*, or a quieter mark than *background*), and *background* still
  shows for a background shell, monitor or agent. ADR 0003 is amended with the measured signal.
- [ ] **P5** `pnpm e1 checks` gains a check of the trial's signal (sprint 2.7 retro): a replay of the trial's recorded
  sequence through the rule always, and a live run only when asked (it publishes a real artifact; Open question).
- [ ] **P6** `docs/guide.md` and the lights legend say what the badge and the watch's light mean.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [ ] Unit: the artifact's link and title from the trial's hook payloads (and a payload without one); the state rule
  for a watch vs a shell, a monitor and an agent in `background_tasks`
- [ ] `pnpm e1 analyze` on a saved E1 run keeps its verdict (`state.ts` changes)
- [ ] e2e: the fake `claude` replays the trial's measured sequence (cited); the card shows the badge, a click reaches
  the stubbed opener, and the light is P4's

### Manual verification
- [ ] A real session publishes an artifact: the badge shows within a second of the publish, opens the artifact, and
  the light settles on P4's choice; a session with a background shell still shows *background*

## Open questions

- **Live check cost:** a live `pnpm e1 checks` run of P5 publishes a real (private) artifact on the maintainer's
  account each time. Replay only, or a flag (`--live-artifacts`)?
- **Several artifacts** in one session: the latest only, or a count with a menu?
- **Whether artifacts are Claude-specific** enough to stay entirely in the adapter, with the window seeing only
  "a link with a kind", as P2 assumes.

## Log

- 2026-12-08 — planned; seed: the maintainer's feedback in a planning session (Seed). Depends on 2.11, which adds the
  card's badge and the PR link it extends. The trial waits for the opening (maintainer).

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

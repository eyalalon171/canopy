---
sprint: "2.12"
phase: 2
title: Artifacts on the card
status: closed
planned: 2026-12-08
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-2.12-artifacts
base: main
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

- [x] **P1** **Trial at the opening** (maintainer, 2026-12-08): read the saved E1 runs first (`CLAUDE.md`); then a
  real session with Canopy's hooks publishes one private artifact and watches it, and the run records hooks, registry
  and status lines. It answers: which hook carries the artifact's link and title (`PostToolUse` of the publish tool,
  its `tool_response`), how the tool is named when the MCP server's name differs between setups, what `Stop`'s
  `background_tasks` lists for a watch (its `type`), and what ends the watch. The artifact is deleted after. The
  findings go in the Log, and the maintainer chooses the display (P3, P4) from them.
- [x] **P2** The Claude adapter finds a published artifact (link and title) per session from any `PostToolUse` of the
  `claude-artifacts` server (`mcp_server.name`, or the `mcp__claude-artifacts__` tool prefix) whose response's first
  text block is JSON with an `https` `url` and a `title`: `publish_version` as measured, and `publish_files` and
  `edit_version` without naming them (maintainer, 2026-12-09). It passes the link on as a session link of kind
  *artifact* beside 2.11's PR, so the window stays agent-agnostic (ADR 0004); main keeps the URL.
- [x] **P3** A session with an artifact shows a badge on its card (the latest artifact only, its title in the
  tooltip; maintainer, 2026-12-09).
  A click opens it in the browser through a `CanopyApi` call naming the session; main opens the link it holds, only
  `https`, never one the window sends (as 2.11, P7).
- [x] **P4** A `Stop` whose only running `background_tasks` are artifact watches (`type: "monitor"`, no `command`,
  description starting `live updates for artifact`) is *finished*, as a turn with none (maintainer, 2026-12-09);
  a background shell, a real `Monitor` (it has a `command`) and a background agent still show *background*. If
  Claude Code changes the description, the light falls back to *background*. ADR 0003 is amended with the measured
  signal, and `pnpm e1 analyze` on a saved E1 run keeps its verdict.
- [x] **P5** `pnpm e1 checks` gains `artifact-watch` (sprint 2.7 retro): the publish's `PostToolUse` carries the link
  and title P2 reads, every later `Stop` lists the watch in the shape P4 matches, a real `Monitor` beside it doesn't
  match, and the light replayed through the rule is *finished* with only the watch left; the replay of the trial's
  run (its fixture) always, and the live scenario only with `--live-artifacts` (it publishes a real private
  artifact; maintainer, 2026-12-09).
- [x] **P6** `docs/guide.md` and the lights legend say what the badge and the watch's light mean.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [x] Unit: the artifact's link and title from the trial's hook payloads (and a payload without one); the state rule
  for a watch vs a shell, a monitor and an agent in `background_tasks`
- [x] `pnpm e1 analyze` on a saved E1 run keeps its verdict (`state.ts` changes)
- [x] e2e: the fake `claude` replays the trial's measured sequence (cited); the card shows the badge, a click reaches
  the stubbed opener, and the light is P4's

### Manual verification
- [ ] A real session publishes an artifact: the badge shows within a second of the publish, opens the artifact, and
  the light settles on P4's choice; a session with a background shell still shows *background*

## Parallel work

Opened 2026-12-09 beside 5.4 session-api, 5.8 issues and the tasks T2-27, T5-7, T1-13 and T1-11, each in its own
worktree. The tasks merge first, then the sprints in the order they finish; this sprint brings `main` in with a merge
before its PR is marked ready, and reruns `pnpm ci:local`.

- **T2-27** (a click opens *Claude*) edits `model.ts`'s `select` and when a turn counts as seen; it merges before
  this sprint, whose merge keeps its behaviour. Its e2e step (a session left on *Files*, then clicked) drives the card
  this sprint adds a badge to; the badge sits beside 2.11's PR badge and doesn't move the card's click target.
- **5.4 session-api** also edits the Claude adapter's `index.ts`, `hooks.ts`, `e2e/fake-agent/`,
  `tools/e1-harness/src/checks.ts` and `scenarios.ts`, and may amend ADR 0003. This sprint's e1 scenario and check
  are a block of their own; whichever merges second brings `main` in first and keeps both. **5.8 issues** adds an
  `issues-cli` check to `checks.ts` in a block of its own too: whichever merges later keeps every block.
- **T1-11** (`pnpm e1 watch` runs the adapter's rule) shares the adapter's polling with the harness; this sprint's
  change to `state.ts` is kept small so either merge order stays easy.
- **Shared files:** `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts` get one block of this
  sprint's own, commented 2.12; the second to merge keeps both blocks.
  **T1-13** (merging first) adds `startupStep = …` lines inside `main()` and replaces `void main()` with a catch:
  this sprint's block in `main()` keeps both sides, and one placed after `startupStep = 'opening the window'` is
  reported under that step if it fails.
- **2.14 seen-light** (planned) waits for this sprint and edits the same light and card files, so the light changes
  here stay tight.

## Log

- 2026-12-08 — planned; seed: the maintainer's feedback in a planning session (Seed). Depends on 2.11, which adds the
  card's badge and the PR link it extends. The trial waits for the opening (maintainer).
- 2026-12-09 — opened (planned 2026-12-08), in its own worktree beside 5.4, 5.8, T2-27, T5-7, T1-13 and T1-11.
  Settled at the opening (maintainer): the trial runs as a new `artifact` scenario of `pnpm e1 checks`, so its run is
  P5's fixture; the live scenario runs only with `--live-artifacts`, the replay always; a card shows the latest
  artifact only. Claude Code is 2.1.340, new since the last checks run (2.1.339).
- 2026-12-09 — **trial** (P1), two runs of a new `artifact` scenario of `pnpm e1 checks` on 2.1.340, Haiku, live
  only when asked (`LIVE_ONLY`, `--live-artifacts`). No saved E1 or checks run had an artifact in it. Each run
  published one private probe (*Canopy e1 probe*), deleted after; `~/.claude.json` gained only the scenario's
  folder in `projects`, trusted once (top-level keys unchanged).
  - **The publish:** `PreToolUse`, `PermissionRequest` and `PostToolUse` for `mcp__claude-artifacts__publish_version`,
    each with `mcp_server: {name: "claude-artifacts", source: "dynamic"}` (Claude Code's own server, not a plugin or
    a `.claude.json` entry). `PostToolUse`'s `tool_response` is a list of text blocks; the first is JSON with `slug`,
    `title`, `url` (`https://claude.ai/artifact/<id>`), `read` (`owner`) and `wake` (`not_armed`, `no_address`:
    "describes cloud sessions only"). The status line carries nothing about it.
  - **The watch:** the publish arms it. Every later `Stop` lists it in `background_tasks` as `{type: "monitor",
    status: "running", description: "live updates for artifact <url> (auto-armed on publish)"}`, with no `command`.
    A real `Monitor` is also `type: "monitor"`, but carries its `command` and its own description. So `type` alone
    can't tell them apart.
  - **The registry:** with only the watch left it goes `busy` → `idle` within 50 ms of the turn's `Stop`: 22 ms
    before it in two of the three turns, 47 ms after in the third. With a real monitor running it reads `shell`, as
    with a background shell; with a background agent `busy` (saved runs agree).
  - **What ends it:** not `unwatch` (`PostToolUseFailure`, HTTP 403 "subscribing requires a session credential"), and
    not the model: asked to `TaskStop` it, Haiku said its only background task was the `Monitor`; the watch isn't
    shown to it. It was still listed at the session's last `Stop`, so it lasts until the session ends. A comment
    sent to Claude on the artifact may wake a local session ("this session gets a message"); not measured.
  - A real `Monitor`'s end wakes the session with a `<task-notification>`, as a shell's does; the next `Stop` lists
    only the watch.
- 2026-12-09 — chosen from the trial (maintainer): the rule recognises the watch from the `Stop` payload (a
  `monitor` with no `command` and the *live updates for artifact* description), not from the registry, so a changed
  text falls back to *background* rather than hiding a real shell; a session with only the watch left shows
  *finished*; the badge comes from any publish of the `claude-artifacts` server with an `https` `url` and a `title`.
  Artifacts stay in the Claude adapter: the window sees a session link of kind *artifact* and its title (the last
  open question).
- 2026-12-09 — `main` brought in (T1-13, #35). **Why the ring stuck**, found while making the e2e test fail without
  the fix: the adapter reads the registry every 250 ms. A read in the ~22 ms between its `idle` and the `Stop` ends
  the turn on its own (the registry ends *working*); the `Stop` listing the watch then lit *background*, and polling
  restarted with `idle` as its baseline, so no change ever came to end it. A read after the `Stop` ended
  *background* as before. So the ring came on some turns and not others, and once on, stayed until the next turn. The
  fake `claude`'s `artifact` stretches the gap to 0.4 s so the e2e test meets the race every time; an adapter unit
  test does the same with a 10 ms poll. Both fail with the watch counted as work, and pass with the fix.
- 2026-12-09 — P2–P6 built. The window gets a `SessionLink` (`kind: 'artifact'`, `title`) on `session:link`; main
  keeps the address in `SessionLinks` and opens it on `openSessionLink(sessionId, kind)`, `https` only. The badge
  goes when the session exits. `artifact-watch` passes on the trial's second run, which is its
  fixture; it asserts the race (WARN when no `Stop` listing only the watch came just after the registry's `idle`).
  Re-scoring the saved E1 runs keeps their verdicts (one, from 2026-12-06 08:03, differs from its saved file by
  earlier sprints' changes, and `main`'s rule gives the same as this one).
- 2026-12-09 — **the badge's look**, from the built app (fake `claude`, hidden window, two sessions, a switch and
  back). A pill reading *Artifact* beside the PR badge and *Stop* cut the label to one letter in the default sidebar;
  a mark-only pill with an orange square read as a stop button (maintainer). Of four marks rendered side by side
  (a page, a diamond, ↗, the text *art*), the maintainer picked **a small page with a folded corner** in Claude's
  orange, in an outline pill like the PR's, with no text; the title stays in the tooltip.

## Close

- **Outcome:** a session that publishes a Claude artifact shows a badge on its card beside the PR badge: a small
  orange page in an outline pill, the title in its tooltip, opening the artifact in the browser. The Claude adapter
  reads the link and title from any publish of the `claude-artifacts` server (`artifacts.ts`) and reports a session
  link of kind `artifact`. Main keeps the address (`session-links.ts`) and opens it on `openSessionLink`, `https`
  only. An artifact's watch no longer lights *background* (`isArtifactWatch` in `state.ts`): the ring came from a
  registry read landing between its `idle` and the `Stop`. `pnpm e1 checks` gains `artifact-watch`, live only with
  `--live-artifacts`. PR #39.
- **Tests:** `pnpm ci:local` passed on 2026-12-09 after bringing in `main` (T1-13, T2-27, T1-11, T5-7): 664 unit,
  27 e2e. The adapter's race test and `e2e/artifacts.spec.ts` fail with the fix taken out. `artifact-watch` passes on
  the trial's run (`pnpm e1 analyze`). Re-scoring the saved E1 runs keeps their verdicts. CI on the PR:
  [#39](https://github.com/eyalalon171/canopy/pull/39),
  [run](https://github.com/eyalalon171/canopy/actions/runs/48294347882) passed on Ubuntu and macOS.
- **Manual verification:** deferred to `main` after the merge (maintainer): T2-28.
- **ADRs written:** none new; ADR 0003 amended (a published artifact's link and title, where its address is kept, and
  the watch, which isn't background work).
- **Retro:**
  - *Surprises:* the watch is a `monitor` task, the same `type` as a real `Monitor`; it lasts until the session ends,
    `unwatch` fails locally (HTTP 403), and the model doesn't see it. The ring wasn't a steady state but a race with
    the 250 ms registry read. The first e2e test passed without the fix, because the fake's order never met the
    race; the fake now stretches the measured gap. A square badge mark read as a stop button, and the look took a
    second round of four variants.
  - *Durable:* three `CLAUDE.md` lines (maintainer): a test of a fix is run once with the fix taken out, and must
    fail; after a Claude Code upgrade, `pnpm e1 checks --live-artifacts` re-measures the watch; a look question
    offers three or four variants from the start. The design brief's *Light states* gets a dated note.
- **Deferred:** the manual check with a real session → T2-28. Not measured, and no task: whether a comment sent to
  Claude on the artifact wakes a local session (it would arrive as a prompt, as any wake does).
- **Deviations:**
  ```yaml
  - action: add
    target: roadmap Phase 2 Tasks
    change: T2-28 run 2.12's manual check on main after its merge
    rationale: the maintainer checks it in daily use, as T2-25 did for 2.11
  - action: reshape
    target: roadmap Phase overview, Phase 2
    change: back to 🟢 now that 2.12 is closed; 2.14 is planned, as it was before 2.12 opened
    rationale: Phase 2 was 🟡 only while 2.12 was open
  ```
- **Next hint:** 2.14 seen-light can start: it edits the same light and card files, and the brief's *Light states*
  now carries 2.12's note beside the one it adds.

---
sprint: "1.2"
phase: 1
title: Several sessions, a list grouped by repo, and status lights
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed: 2026-12-04
branch: sprint-1.2-lights
base: main
depends_on: ["1.1"]
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - tools/e1-harness/
  - e2e/
  - package.json
  - pnpm-lock.yaml
  - eslint.config.js
  - tsconfig*.json
  - .github/workflows/ci.yml
  - docs/adr/
  - CONTRIBUTING.md
issues: []
---

# Sprint 1.2 — Several sessions, a list grouped by repo, and status lights

- **Phase:** 1 — Radar
- **Artifact:** Canopy runs several Claude sessions at once, listed under their repos, each with a light that says
  *working*, *needs you*, *finished*, *idle* or *exited*; switching between them keeps each terminal's scrollback;
  repos are remembered across restarts; an end-to-end test drives the window in CI.
- **Goal:** the first version the maintainer can use day to day instead of a VS Code window per session.
- **Seed:** roadmap Phase 1, sprint 1.2 row; sprint 1.1 Close → Next hint; ADRs 0003, 0004, 0007; task T1-3.

## Plan

- [x] **P1 `AgentAdapter` (ADR 0004).** An interface in `src/main/agents/` covering how to launch a session (command,
  arguments, environment, per-session config such as the hook settings file) and how its signals become Canopy's
  states. The Claude adapter in `src/main/agents/claude/` implements it with what 1.1 built. A lint rule
  (`no-restricted-imports`) stops code outside `src/main/agents/` from importing `agents/claude/` directly; `pnpm lint`
  fails if it does.
- [x] **P2 The ADR 0003 rule in the adapter (T1-3).** A pure function maps hook events, registry changes and the
  PTY's exit to a state, ported from the harness's `state.ts` and `combinedTimeline` with their tests. The rule has
  one copy: the harness imports it from the adapter, and `pnpm e1 merge` on the sprint 0.2 data still passes every
  criterion.
- [x] **P3 Registry, read-only.** While a session is *working*, Canopy polls `~/.claude/sessions/<pid>.json` (the
  PTY's pid) every 250 ms, reads only `sessionId` and `status`, and ignores the file if `sessionId` isn't the
  session's. A *change* of `status` to `idle` ends a turn the hooks still show as working. Pressing Esc mid-turn turns
  the light from *working* to *finished* within 1 s. No `.key` file is opened.
- [x] **P4 Several sessions.** "New session" works on any repo at any time, including one that already has a running
  session: both run in the repo's folder (worktrees come in 1.4), and the second shows a one-line note saying so. Each
  session has its own PTY, terminal and hook stream.
- [x] **P5 Session list grouped by repo.** The sidebar lists repos, each with its sessions under it. A session's label
  is the opening words of its first prompt, or "Session N" until there is one. Clicking a session shows its terminal.
- [x] **P6 Lights.** Each session shows one light, replacing 1.1's debug line:
  - *working* — after a prompt or a tool call;
  - *background* — the turn ended but a background shell, monitor or agent is still running (added 2026-12-04, Log);
  - *needs you* — a permission prompt, a question (`AskUserQuestion`), or an error (`StopFailure`), within 2 s;
  - *finished* — the turn ended and the session hasn't been looked at since;
  - *idle* — finished and looked at (selected while the window is focused), or started with no prompt yet;
  - *exited* — the process ended, whatever the hooks last said: a killed session never stays *working*.

  Each state has its own colour and shape, readable without colour (e.g. a pulse for *working*, a ring for *idle*),
  and a tooltip naming it.
- [x] **P7 Scrollback across switches.** Switching sessions keeps each terminal and its scrollback (10,000 lines per
  session) and redraws in under 300 ms; output that arrives while a session is hidden is there when it's shown.
- [x] **P8 Stop and remove.** A running session can be stopped from the list after a confirm ("End this session? Its
  conversation can be resumed later."), which ends `claude` as closing the window does. An exited session can be
  removed from the list. A repo can be removed from the list when it has no running session; its folder is never
  touched. Quitting Canopy while any session is *working* or *needs you* asks first ("N sessions are still running.
  Quit and end them?"); with none, it quits without asking.
- [x] **P9 Repos saved.** Repos are kept in a versioned JSON file in Canopy's app data and come back after a
  restart, in the same order. A repo whose folder is gone shows as missing and can't start sessions. A corrupt file is
  set aside (renamed, not deleted) and Canopy starts with an empty list. Where Canopy keeps its own data and in what
  format → **ADR 0008**.
- [x] **P10 End-to-end test.** `pnpm e2e` builds the app and drives it with Playwright's Electron support, with its
  own temporary app data and a fake `claude` first on `PATH` — a script that draws a prompt and sends real hook
  payloads through the real `nc` to Canopy's socket. The folder picker and message boxes are stubbed in the main
  process before any click. It covers: add a repo; start two sessions; lights go *working* → *needs you* → *working* → *finished* →
  *idle* on selection; scrollback survives a switch; stop with confirm → *exited*; quitting with a session *working* asks first; the repo is still listed after a
  relaunch. CI runs it on macOS.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (both runners); `pnpm e2e` passes on macOS
- [x] State rule (P2): the harness's cases plus interrupts, a stale registry `idle` at turn start (no false end),
  `SessionEnd` missing on a kill, events after exit ignored
- [x] Registry reader (P3): wrong `sessionId`, missing file, unreadable JSON, unknown `status`
- [x] Repo store (P9): round trip, missing folder, corrupt file set aside, unknown future version refused without
  overwriting
- [x] Lint rule (P1): a deliberate import of `agents/claude/` from outside fails

### Manual verification
- [x] The maintainer runs three real sessions across two repos (two on one repo) for real work, and checks that the
  lights match what each terminal shows: a permission prompt and a question turn *needs you*, Esc mid-turn turns
  *finished*, and looking at a finished session turns it *idle*.
- [x] Switching between sessions feels instant and each keeps its history; quitting and reopening Canopy keeps the
  repos.
- [x] The maintainer reacts to the light colours and shapes; changes are made in the sprint.

## Open questions

- ~~Whether the list shows anything beyond label and light~~ — moved to sprint 1.4 (maintainer, 2026-12-04, at
  close), where each session's branch matters.

## Log

- 2026-12-04 — planned; seed: sprint 1.1 Close → Next hint and roadmap row 1.2. Maintainer chose: a second session
  on a repo runs in the same folder until 1.4; the end-to-end test uses a fake `claude` on `PATH` and runs in CI on
  macOS only; a running session can be stopped from the list after a confirm.
- 2026-12-04 — opened (planned 2026-12-04). Plan unchanged except one open question settled by the maintainer:
  quitting asks first when a session is *working* or *needs you* (added to P8). Environment: macOS 27 arm64,
  `claude` 2.1.336, Node 25 locally (CI: 24), pnpm 11.29.0; latest Playwright 1.65.

- 2026-12-04 — **P1, P2 done.** `src/main/agents/adapter.ts` is the interface (prepare, launch, `sessionOf`, watch); the
  Claude adapter (`agents/claude/index.ts`) wraps 1.1's hooks code, the rule (`state.ts`) and a registry reader. The
  hook listener now passes on any JSON object and the adapter decides whose it is, so the listener knows no Claude
  field names. `no-restricted-imports` keeps code outside `src/main/agents/` out of an adapter's folder; a test lints
  probe imports with the real config. The harness re-exports the adapter's rule (one copy, run by Node's type
  stripping, so `state.ts` has no imports); re-scoring the sprint 0.2 run gives a verdict identical to the original.
  One change in meaning: `StopFailure` is *needs you*, not a separate *error* (brief decision 3); E1 saw none.
- 2026-12-04 — Registry details (P3, wiring to come): polled only while *working*; the first read is a baseline, so
  the registry's stale `idle` just after a prompt (it trails the hooks by 0.1–0.3 s) can't end the turn; an entry
  with another `sessionId` is ignored; `CLAUDE_CONFIG_DIR` is honoured. Known edge: a turn interrupted before the
  first read (under 250 ms) shows *working* until the next hook — to watch for in the manual check.
- 2026-12-04 — **P4–P6 built, P7 and most of P8 too** (they share the code). Main: a `Sessions` class runs every
  session (PTY + adapter watcher) and knows nothing about Claude; hook payloads go to the adapter's watcher. Window: a
  pure reducer (`renderer/src/model.ts`) holds sessions and lights — *finished* turns *idle* when the session is
  selected while the window has focus, and a turn that ends while the user is looking goes straight to *idle*. Every
  terminal stays mounted (stacked, `visibility: hidden`), so scrollback and hidden output survive switches. Each
  session is started once per window key, so React's development double-mount can't start a second `claude` (1.1
  could, in `pnpm dev`). Stop asks first (native dialog) and the pane then says "stopped" rather than the hang-up's
  exit code 129; exited sessions can be removed. Quitting or closing the window asks first when a session is
  *working* or *needs you*. Light shapes: pulsing dot (working), dot with a halo (needs you), solid dot (finished),
  ring (idle), dashed ring (exited); colours from the harness's `watch` output (blue, red, green, grey).
- 2026-12-04 — Checked by Claude in the built app, dialogs stubbed first: two sessions in this repo both reach *idle*
  from *starting* after `SessionStart`; the second shows the shared-folder note; switching takes ~23 ms to the second
  frame and the first session's screen is intact; Stop asks "End this session?", then *exited* and "stopped"; Remove
  selects the neighbour; quitting with no busy session doesn't ask; no `claude` left running. Found on the way:
  xterm gives its own element the class `terminal`, so the pane class is `session-terminal`. Real prompts (working,
  needs you, finished, Esc) are left to the maintainer's check — they spend tokens.
- 2026-12-04 — **P8, P9 done.** `RepoStore` keeps `repos.json` (version 1) in the app data folder: atomic writes
  (temporary file + rename), mode 0600, order kept; a folder that's gone shows the repo as *missing* and blocks new
  sessions; a corrupt file is renamed `repos.json.corrupt-<time>` and the window says so; a file whose `version` is
  newer is left alone and nothing is saved over it — checked *before* its shape, so a newer format is never mistaken
  for a corrupt one (caught while writing the tests). A repo can be removed when nothing runs in it (main checks
  too); its exited sessions go with it. **ADR 0008** (accepted by the maintainer) records the rules for all of Canopy's own data.
  `CANOPY_USER_DATA_DIR` points an unpackaged Canopy at another data folder, for tests and checks. Checked by Claude
  in the built app with a temporary data folder: a repo added in one run is listed in the next; a corrupt file is
  set aside with its content and the message shows.
- 2026-12-04 — **P10 done.** `pnpm e2e` builds the app and runs `e2e/canopy.spec.ts` with Playwright 1.65's
  Electron support. A fake `claude` (`e2e/fake-agent/claude`, a shell script) takes Canopy's real arguments and
  sends real hook payloads through `nc`; it can also write registry entries, so the test covers an interrupt with no
  hook (P3) end to end. The test covers: add a repo; two sessions (shared-folder note); *working* → *needs you* →
  *working* → *finished* while looking away → *idle* on selection; registry `busy` → `idle` ends a turn; 300 lines
  of scrollback survive a switch; Stop asks, then *exited* / "stopped"; Remove; quitting while *working* asks, Cancel
  keeps Canopy open and Quit ends it; the repo is listed after a relaunch. ~7 s; passed four runs in a row; no fake
  agent left running. Native dialogs are stubbed in `electron.launch`'s first step. CI runs it on macOS, with the
  traces uploaded on failure. Found: xterm scrolls a few lines per wheel event, so the test scrolls in steps.
- 2026-12-04 — **Maintainer finding while testing: a session with a background shell showed *idle*.** The hooks
  reference documents `background_tasks` on `Stop` (shells, monitors, background agents, …; "empty when nothing is in
  flight") but no event for a background task ending. One-session trial on Claude Code 2.1.337 (haiku, `sleep 20` in
  the background): `Stop` at 4.6 s listed the running shell and the registry said `shell`; at 23.3 s the shell ended
  and Claude was woken by a `UserPromptSubmit` whose prompt was a `<task-notification>` (registry `busy`); at 24.4 s
  `Stop` listed nothing (registry `idle`). Maintainer chose a **sixth light, *background*** (a pulsing blue ring).
  Built: `Stop` with running `background_tasks` → *background*; the registry is read during *background* too and
  its change to `idle` ends it when no wake-up comes (e.g. the user stopped the task); `<task-notification>` prompts
  never label a session; quitting asks while a session has background work. ADR 0003 amended, brief open question
  amended. `session_crons` (scheduled `/loop` runs) don't count as background work — a session with a loop would
  never look done. The E1 verdict is unchanged; the end-to-end test covers *background* and the wake-up.
- 2026-12-04 — **Maintainer finding: Esc on a question left the light red; and sessions are gone after restarting
  `pnpm dev`.** The second is expected until 1.5 (`--resume`). The first: a trial (one session, haiku) showed Esc on
  an `AskUserQuestion` and on a Bash permission prompt fires no hook, while the registry goes `waiting` → `idle`
  within 0.2 s. The registry now also ends *needs you* and is read during it; answering makes it `busy`, never
  `idle`, so it can't end a prompt the user is answering. ADR 0003 amended; the E1 verdict is unchanged; unit and
  end-to-end tests cover Esc on a prompt.
- 2026-12-04 — **Manual checks done by the maintainer** with real sessions (two on one repo): lights match the
  terminals — permission prompts and questions turn *needs you*, Esc turns *finished*/*idle*, background work shows
  *background*, looking at a finished session turns it *idle*; switching is instant and keeps history; repos come
  back after a restart; the colours and shapes are fine as they are.

## Close

- **Outcome:** Canopy runs several Claude Code sessions at once, listed under their repos, each with a light —
  *working*, *background*, *needs you*, *finished*, *idle*, *exited* — from hooks, the session registry and the
  process exit (ADR 0003, amended). Claude Code sits behind `AgentAdapter` (ADR 0004), with a lint rule guarding the
  boundary and one copy of the state rule shared with the E1 harness (T1-3). Terminals keep their scrollback across
  switches; Stop and quitting ask first; repos are saved (ADR 0008). [PR #4](https://github.com/eyalalon171/canopy/pull/4);
  `src/main/agents/`, `src/main/sessions.ts`, `src/main/repo-store.ts`, `src/renderer/src/model.ts`, `e2e/`.
- **Tests:** `pnpm check` passes (107 tests); `pnpm e2e` passes locally (~9 s) and in CI on macOS (~28 s); CI green
  on Ubuntu and macOS ([run](https://github.com/eyalalon171/canopy/actions/runs/47419374149)). Re-scoring the sprint
  0.2 run with the adapter's rule gives the original verdict after every rule change.
- **Manual verification:** confirmed by the maintainer — several real sessions (two on one repo), every light
  including *background* and Esc on a prompt, switching, repos after a restart, the colours and shapes.
- **ADRs written:** 0008 (Canopy's own data on disk); 0003 amended twice (the *background* state; the registry also
  ends *needs you* after Esc).
- **Retro:**
  - Surprises: the maintainer found two wrong lights in an hour of use, both cases E1 never tried — a background
    shell after the turn, and Esc on a question. One-prompt trials settled each in minutes and gave the fake agent
    real sequences to replay. Also: xterm gives its own element the class `terminal`; React's development double
    mount could start a second `claude` (fixed).
  - Durable, applied (`CLAUDE.md`): a new signal gets a one-session trial before it drives a light; changing the
    state rule means re-scoring a saved E1 run; the e2e fake `claude` replays measured sequences only.
- **Deferred:**
  - Esc within ~250 ms of a prompt can leave *working* → task T1-6.
  - What the list shows beyond label and light → sprint 1.4 (roadmap row).
  - Sessions don't survive a restart → sprint 1.5 (already planned).
  - Scheduled `/loop` runs (`session_crons`) don't count as background work → recorded in the Log; revisit if it
    misleads.
- **Deviations:**
  ```yaml
  - action: reshape
    target: sprint 1.2 (P6)
    change: a sixth light, background — the turn ended but a shell, monitor or agent Claude started still runs
    rationale: the maintainer saw a session with a background shell show idle; measured in a one-session trial.
  - action: add
    target: Phase 1 Tasks
    change: T1-6 Esc within ~250 ms of a prompt can leave the light working until the next hook
    rationale: a known gap in the registry baseline; neither E1 nor the maintainer hit it.
  - action: reshape
    target: sprint 1.4 row
    change: also decide whether the list shows more than label and light (branch, age of the last change)
    rationale: 1.2's open question, moved by the maintainer; branches matter once worktrees arrive.
  ```
- **Next hint:** 1.3's notifications fire on *needs you* only — never on *background* or *finished* (brief) — and the
  Dock badge counts *needs you*; the window model's lights are the source.

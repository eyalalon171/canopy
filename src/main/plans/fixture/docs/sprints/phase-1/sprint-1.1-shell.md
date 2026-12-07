---
sprint: "1.1"
phase: 1
title: Electron shell and one Claude session
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed: 2026-12-04
branch: sprint-1.1-shell
base: main
depends_on: ["0.2"]
touches:
  - package.json
  - pnpm-lock.yaml
  - pnpm-workspace.yaml
  - electron.vite.config.ts
  - tsconfig*.json
  - eslint.config.js
  - src/
  - .github/workflows/ci.yml
  - docs/adr/
  - README.md
  - CONTRIBUTING.md
issues: []
---

# Sprint 1.1 — Electron shell and one Claude session

- **Phase:** 1 — Radar
- **Artifact:** `pnpm dev` opens Canopy; you pick a repo folder and start a Claude Code session in it, in a real
  terminal inside the window, with Canopy's hooks injected and their events arriving over the socket.
- **Goal:** the skeleton every later sprint builds on — Electron + React + electron-vite, node-pty in the main
  process, xterm.js in the window, and the hook plumbing from ADRs 0003 and 0006 — proven with one session.
- **Seed:** roadmap Phase 1 (planned 2026-12-04: five sprints); ADRs 0002, 0003, 0004, 0006; tasks T1-1, T1-2, T1-4.

## Plan

- [x] **P1 Scaffold.** An electron-vite app with main, preload and a React renderer replaces the `src/index.ts`
  placeholder. `pnpm dev` opens a window titled Canopy with hot reload; `pnpm build` writes `out/`. `pnpm check`
  typechecks and lints all three parts (browser globals in the renderer, Node in main).
- [x] **P2 ADR 0007 — app structure:** React for the renderer, electron-vite for the build, and the security baseline:
  `contextIsolation` on, `sandbox` on, `nodeIntegration` off, a typed IPC surface exposed only through the preload,
  no remote content loaded.
- [x] **P3 node-pty in the main process**, built for Electron's Node ABI. On a fresh clone, `pnpm install` then
  `pnpm dev` starts a terminal without `posix_spawnp failed`: the install restores `spawn-helper`'s execute bit
  (**T1-2**) and says so if it can't.
- [x] **P4 Add a repo.** A button opens the native folder picker; a folder that isn't a git repository is refused with
  a message. The repo stays in the window for the app's lifetime (saving it across restarts is sprint 1.2).
- [x] **P5 Start a session.** "New session" on the repo starts `claude --settings <canopy hooks> --session-id <uuid>`
  in the repo folder, in a PTY shown with xterm.js: typing, colours, Unicode, copy/paste and resizing with the window
  all work. No `--permission-mode` is passed — the user's own settings decide (**T1-4**, maintainer 2026-12-04).
  `~/.claude/settings.json` is never written.
- [x] **P6 Hook plumbing (ADRs 0003, 0006).** Canopy listens on a Unix socket in a private per-user folder; the hook
  settings it writes per session use async command hooks that forward to it. A debug line under the terminal shows the
  last hook event and its age. A `UserPromptSubmit` shows there within 1 s of pressing Enter.
- [x] **P7 Trust prompt (T1-1).** In a folder Claude hasn't been told to trust, the trust prompt appears in the
  terminal and Canopy sends no keys to it; the user answers it. Hooks start arriving only after they accept.
- [x] **P8 Exit.** When `claude` exits (`/exit`, Ctrl-C twice, or killed), the pane says it exited with its code and
  offers "Start again". Closing the window ends the session's process; none is left running.
- [x] **P9 CI:** `pnpm check` on Ubuntu and macOS, and `pnpm build` on macOS.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (both runners)
- [x] Hook settings builder: the generated file has an async command hook per observed event and nothing that
  returns a decision
- [x] PTY session wrapper, driven with a shell instead of `claude`: start, write, resize, exit code, kill
- [x] Socket listener: a forwarded payload arrives parsed; malformed lines are dropped without crashing

### Manual verification
- [x] The maintainer runs `pnpm dev`, adds one of their repos, starts a session, does a small real task in it
  (including one permission prompt), resizes the window, and `/exit`s — the terminal behaves like their usual one and
  the debug line tracks each prompt.
- [x] Same in a fresh folder: the trust prompt appears and waits for them.

## Open questions

- ~~The forwarder each hook runs~~ — settled 2026-12-04: `nc -U` (Log).
- ~~An end-to-end test of the window~~ — moved to sprint 1.2 (maintainer, 2026-12-04, at close).

## Log

- 2026-12-04 — planned; seed: Phase 1 planning. Maintainer chose five sprints (1.1 shell + one session → 1.2 adapter,
  list and lights → 1.3 notifications, Dock badge, mute → 1.4 worktree on a second session → 1.5 reopen with
  `--resume`), React, electron-vite, and leaving permission mode to the user's settings (T1-4).
- 2026-12-04 — opened (planned 2026-12-04). Environment: macOS 27 arm64, Xcode tools present, `claude` 2.1.336,
  local Node 25 (`.nvmrc` and CI: 24; `engines` allows both). Latest at opening: Electron 45.6, electron-vite 6.0
  (Vite 8), React 19.3, node-pty 1.1, @xterm/xterm 6.0.
- 2026-12-04 — **Forwarder (open question 1) settled: `nc -U`.** 50 events each into a Unix socket: `nc -U` 4.8 ms,
  compiled C helper 9.2 ms, Node script 29 ms, Electron's binary with `ELECTRON_RUN_AS_NODE` 109 ms; every event
  delivered by each. The listener now takes one event per connection (no line framing), so multi-line JSON is fine
  and the command is just `nc -U "$CANOPY_HOOK_SOCKET"`. ADR 0006 amended.
- 2026-12-04 — Environment finding (maintainer's machine, not Canopy): Xcode 26.5's linker rejects the macOS 27 SDK
  that Command Line Tools 27 makes the default (`tapi error: … unknown architecture arm64e.x1-macos`). node-pty
  needs no compiling here (prebuilds), so it didn't block; a native build would. Fix: update Xcode, or point
  `SDKROOT` at Xcode's SDK.
- 2026-12-04 — Install notes: Electron 45 downloads its binary on first use, not at install. pnpm 11 holds back
  packages younger than its minimum release age; `electron@45.6.1` was added to `minimumReleaseAgeExclude`
  automatically — drop the entry once it's older.
- 2026-12-04 — **P1–P6, P8 built and checked by Claude** in the built app, driven through Chrome DevTools with the
  folder picker stubbed: a non-git folder is refused with a message; the repo is added; "New session" starts
  `claude` in it at the pane's size; the screen draws (logo, `❯` prompt, auto-mode footer); the debug line shows
  `SessionStart` ~0.2 s after start; resizing the window resizes the terminal; `/exit` typed through xterm shows
  "exited with code 0", "Start again", and `SessionEnd`. The window has no `require` or `process` (sandbox). `pnpm dev`
  runs with hot reload and no CSP errors. Fixed on the way: a black strip around the terminal (xterm.css paints its
  viewport black) and a blank debug line after exit.
- 2026-12-04 — T1-2: `pnpm install` runs `scripts/fix-spawn-helper.ts`; with the bit removed by hand it restored it
  and said so; a second run is silent.
- 2026-12-04 — P7 (trust prompt) not yet seen in the app: this repo is already trusted. Canopy never writes to a
  session it didn't receive keys for, so it can't answer the prompt; the maintainer's manual check covers it.
- 2026-12-04 — Maintainer's manual check 1 (a repo of theirs, a real exchange including an `AskUserQuestion`,
  `/exit`): header "exited with code 0", debug line `SessionEnd`. Finding: xterm's cursor kept blinking after the
  exit, so the pane looked typeable. Fixed: on exit the cursor hides, input stops, and `[session ended]` is printed.
- 2026-12-04 — Manual checks done by the maintainer: resizing reflows the terminal; in a fresh `git init` folder the
  trust prompt appeared and waited for them (**P7 / T1-1 confirmed**). Finding: the debug line is easy to miss
  (small grey text) — fine for a temporary line; 1.2's lights replace it.
- 2026-12-04 — First CI run: macOS passes; **Ubuntu failed the real-forwarder test**. OpenBSD `nc` (Linux) doesn't
  close the connection when its input ends — it waits for the other side — while Canopy waited for the close, so each
  event would have left an `nc` hanging. macOS's `-N` means something else (and broke delivery), so no single flag
  works on both. Fixed in the listener: it closes the connection as soon as the JSON object is complete, and drops
  any connection idle for 5 s. A test reproduces the waiting `nc`. ADR 0006's amendment updated.

## Close

- **Outcome:** Canopy runs: `pnpm dev` / `pnpm build` give an Electron + React app with a sandboxed window; add a repo,
  start a Claude Code session in it in an xterm.js terminal, with hooks injected per session and forwarded by
  `nc -U` to a private socket; exit and Start again. [PR #3](https://github.com/eyalalon171/canopy/pull/3);
  `src/main/`, `src/preload/`, `src/renderer/`, `src/shared/`, `scripts/fix-spawn-helper.ts`.
- **Tests:** `pnpm check` passes (46 tests: hook settings, socket listener incl. the real `nc`, PTY wrapper); CI green
  on Ubuntu and macOS, app build on macOS. The first Ubuntu run caught the hanging-`nc` bug, fixed in `496acf8`.
- **Manual verification:** confirmed by the maintainer — a real session in one of their repos (incl. a question from
  Claude), resizing, `/exit`; the trust prompt waits for them in a fresh folder.
- **ADRs written:** 0007 (app structure and security baseline); 0006 amended (`nc -U` forwarder, connection
  closing).
- **Retro:** two `CLAUDE.md` lines (*Working together*): stub native dialogs before Claude clicks through the app;
  test against the real external tool, not a mock.
- **Deferred:**
  - End-to-end window test → sprint 1.2 seed (roadmap row).
  - Drop `electron@45.6.1` from `minimumReleaseAgeExclude` once it's past the age limit → task T1-5.
  - Linux needs OpenBSD `netcat` for the forwarder → already in ADR 0006 for the Phase 4 Linux build.
  - The debug line is temporary → replaced by 1.2's lights.
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 1 Tasks
    change: T1-5 drop the electron@45.6.1 release-age exemption once it's past the limit
    rationale: keep pnpm's supply-chain guard covering Electron; the exemption was automatic.
  - action: reshape
    target: sprint 1.2 row
    change: add an end-to-end window test (Playwright's Electron support) and replacing the debug line with the lights
    rationale: 1.1's open question, moved by the maintainer; 1.2 has the UI worth guarding.
  ```
- **Next hint:** 1.2 builds `AgentAdapter` around `src/main/agents/claude/`, ports `state.ts` and `combinedTimeline`
  from the harness (T1-3), and reads the registry by the pid Canopy already has.

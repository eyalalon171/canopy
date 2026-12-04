---
sprint: "1.1"
phase: 1
title: Electron shell and one Claude session
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-04
opened: 2026-12-04
closed:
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

- [ ] **P1 Scaffold.** An electron-vite app with main, preload and a React renderer replaces the `src/index.ts`
  placeholder. `pnpm dev` opens a window titled Canopy with hot reload; `pnpm build` writes `out/`. `pnpm check`
  typechecks and lints all three parts (browser globals in the renderer, Node in main).
- [ ] **P2 ADR 0007 — app structure:** React for the renderer, electron-vite for the build, and the security baseline:
  `contextIsolation` on, `sandbox` on, `nodeIntegration` off, a typed IPC surface exposed only through the preload,
  no remote content loaded.
- [ ] **P3 node-pty in the main process**, built for Electron's Node ABI. On a fresh clone, `pnpm install` then
  `pnpm dev` starts a terminal without `posix_spawnp failed`: the install restores `spawn-helper`'s execute bit
  (**T1-2**) and says so if it can't.
- [ ] **P4 Add a repo.** A button opens the native folder picker; a folder that isn't a git repository is refused with
  a message. The repo stays in the window for the app's lifetime (saving it across restarts is sprint 1.2).
- [ ] **P5 Start a session.** "New session" on the repo starts `claude --settings <canopy hooks> --session-id <uuid>`
  in the repo folder, in a PTY shown with xterm.js: typing, colours, Unicode, copy/paste and resizing with the window
  all work. No `--permission-mode` is passed — the user's own settings decide (**T1-4**, maintainer 2026-12-04).
  `~/.claude/settings.json` is never written.
- [ ] **P6 Hook plumbing (ADRs 0003, 0006).** Canopy listens on a Unix socket in a private per-user folder; the hook
  settings it writes per session use async command hooks that forward to it. A debug line under the terminal shows the
  last hook event and its age. A `UserPromptSubmit` shows there within 1 s of pressing Enter.
- [ ] **P7 Trust prompt (T1-1).** In a folder Claude hasn't been told to trust, the trust prompt appears in the
  terminal and Canopy sends no keys to it; the user answers it. Hooks start arriving only after they accept.
- [ ] **P8 Exit.** When `claude` exits (`/exit`, Ctrl-C twice, or killed), the pane says it exited with its code and
  offers "Start again". Closing the window ends the session's process; none is left running.
- [ ] **P9 CI:** `pnpm check` on Ubuntu and macOS, and `pnpm build` on macOS.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR (both runners)
- [ ] Hook settings builder: the generated file has an async command hook per observed event and nothing that
  returns a decision
- [ ] PTY session wrapper, driven with a shell instead of `claude`: start, write, resize, exit code, kill
- [ ] Socket listener: a forwarded payload arrives parsed; malformed lines are dropped without crashing

### Manual verification
- [ ] The maintainer runs `pnpm dev`, adds one of their repos, starts a session, does a small real task in it
  (including one permission prompt), resizes the window, and `/exit`s — the terminal behaves like their usual one and
  the debug line tracks each prompt.
- [ ] Same in a fresh folder: the trust prompt appears and waits for them.

## Open questions

- **The forwarder each hook runs** (ADR 0006 consequence): users may have no `node` on their PATH (Claude Code's
  native installer doesn't need it). Candidates: `nc -U` (ships with macOS; Linux varies), Electron's own binary with
  `ELECTRON_RUN_AS_NODE` (always there, slower start), or a tiny compiled helper. Measure per-event cost at start and
  decide; amend ADR 0006 if it changes.
- **An end-to-end test** of the window (Playwright's Electron support) now, or once the session list exists (1.2)?

## Log

- 2026-12-04 — planned; seed: Phase 1 planning. Maintainer chose five sprints (1.1 shell + one session → 1.2 adapter,
  list and lights → 1.3 notifications, Dock badge, mute → 1.4 worktree on a second session → 1.5 reopen with
  `--resume`), React, electron-vite, and leaving permission mode to the user's settings (T1-4).
- 2026-12-04 — opened (planned 2026-12-04). Environment: macOS 27 arm64, Xcode tools present, `claude` 2.1.336,
  local Node 25 (`.nvmrc` and CI: 24; `engines` allows both). Latest at opening: Electron 45.6, electron-vite 6.0
  (Vite 8), React 19.3, node-pty 1.1, @xterm/xterm 6.0.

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

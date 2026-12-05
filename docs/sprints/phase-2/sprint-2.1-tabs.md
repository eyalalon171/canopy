---
sprint: "2.1"
phase: 2
title: A workspace for each session — tabs, shells, Open in VS Code
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-05
opened: 2026-12-05
closed:
branch: sprint-2.1-tabs
base: main
depends_on: ["1.5"]
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - README.md
  - CONTRIBUTING.md
issues: []
---

# Sprint 2.1 — A workspace for each session: tabs, shells, Open in VS Code

- **Phase:** 2 — Workspace
- **Artifact:** the selected session's pane has a tab strip: *Claude* first, then any number of shell tabs, each a
  shell in the session's folder, and a *+* to open another. 2.2 adds *Changes* and 2.3 adds *Files* to the same
  strip. An *Open in VS Code* button in the pane's header opens the session's folder in VS Code.
- **Goal:** the shell work and the "let me look in VS Code" moments of a session happen from Canopy's window, one
  click from Claude's terminal.
- **Seed:** brief decision 6 (Claude's terminal plus extra shell terminals, Open in VS Code); roadmap Phase 2;
  maintainer's choices at planning, 2026-12-05 (Log).

## Plan

- [ ] **P1 Tabs per session.**
  - **The strip:** a selected session's pane shows a tab strip under its header: *Claude* first, then its shells,
    then *+*. *Claude* can't be closed.
  - **Lights on the strip:** the *Claude* tab carries the session's light, so *needs you* shows while another tab
    is open.
  - **Remembered:** each session remembers its open tab. Switching sessions and back returns to it. A new or
    reopened session opens on *Claude*.
  - **Closed rows:** a closed row (from an earlier run, not reopened) shows only *Claude*, with the reopen note as
    today.
- [ ] **P2 Nothing is lost on a switch.** Every terminal (Claude's and each shell) stays mounted while hidden, as
  Claude's does since 1.2.
  - Output that arrives while a tab or a session is hidden is there when it's shown.
  - Scrollback is kept (10,000 lines each).
  - A hidden terminal keeps fitting the window.
- [ ] **P3 Shells.** *+* opens *Shell 1*, *Shell 2*, … (numbers aren't reused within a session). Each is the user's
  login shell (`$SHELL -l`; `/bin/sh` if unset), run in the session's folder: the repo's own, or its worktree.
  - **Look:** same font and scrollback as Claude's terminal.
  - **Environment:** Canopy's own, minus what would tie the shell to another program: an enclosing Claude Code
    session's variables and VS Code terminal variables, as sprint 1.5 did for `claude`. `TERM=xterm-256color`.
  - **No hooks and no light.** A shell never changes the session's light.
  - **Where:** offered for a session that is running or has exited, as long as its folder exists. A closed row offers
    it after *Reopen*.
  - **Agent-neutral:** shells are main-process code outside `agents/` (ADR 0004); they use `PtySession` as sessions
    do.
  - **Tab label:** while a program runs in it, the tab shows its name: "Shell 1 · node". At the prompt it's just
    "Shell 1". node-pty's foreground process is read about once a second while shells are open (maintainer,
    2026-12-05).
- [ ] **P4 Closing a shell.**
  - **The ×:** the tab's × ends the shell (a hang-up, as closing a terminal does).
  - **Busy shell:** if a command is running in it, Canopy asks first: "`<command>` is running in Shell 2. Close
    it?". A command is running when the terminal's foreground process group isn't the shell's own (`ps`'s
    `tpgid`; trials 2026-12-05).
  - **`exit`:** a shell that exits on its own closes its tab, and the strip shows the tab to its left.
- [ ] **P5 Shells end with their session** (maintainer, 2026-12-05).
  - **Stop:** Stop's question names the session's open shells ("…and its 2 shells") and ends them with it.
  - **Removing a row** ends its shells.
  - **Quitting** ends every shell. The quit question (1.2) also counts shells that are running a command.
  - **Not reopened:** shells aren't saved or reopened after a restart.
- [ ] **P6 Open in VS Code.** A header button opens the session's folder (the worktree, for a worktree session) in
  VS Code.
  - **macOS:** the app is found with Electron's `getApplicationInfoForProtocol('vscode://')` and opened with
    `open -a <app> <folder>`. No `code` CLI is needed: it isn't on every Mac's PATH (trial 2026-12-05).
  - **Linux:** `code <folder>`, found on the PATH.
  - **No VS Code:** when it isn't found, the button is disabled, with a tooltip saying so.
  - **Arguments:** main takes a session id, never a path from the window, and uses that session's folder. Arguments
    go to `execFile`, never through a shell.
  - **No IDE link:** opening VS Code doesn't link the Claude session to it (sprint 1.5 fix).
- [ ] **P7 Keyboard.** A *Session* menu in the app menu, which keeps the standard *Edit* menu, so copy and paste
  still work in the terminals:
  - *New Shell* ⌘T;
  - *Claude* ⌘1, and the next tabs ⌘2…⌘9;
  - *Next Tab* and *Previous Tab* ⌃Tab and ⌃⇧Tab;
  - *Close Tab* ⌘W closes the current shell tab, asking first as P4 does. On *Claude* it does nothing, so it never
    quits Canopy; quitting stays ⌘Q (maintainer, 2026-12-05).

  On Linux, Ctrl stands in for ⌘.
- [ ] **P8 Docs.** README status line and feature list; CONTRIBUTING's code map names the shells' module.

## Testing

### Automated tests
- [ ] `pnpm ci:local` passes before the PR is marked ready, and CI passes on the sprint PR
- [ ] Unit tests:
  - the tab model: per-session tabs, the remembered tab, shell numbering, a closed tab's neighbour shown;
  - the shell environment (VS Code and Claude Code variables dropped);
  - the shell manager, against a real `/bin/sh`: start, write, foreground process while `sleep` runs, end on
    session stop;
  - the VS Code command built for each platform.
- [ ] e2e, with the fake `claude` and `SHELL=/bin/sh`:
  - open a shell and see `echo` output;
  - switch to *Claude* and back: the shell's output is still there;
  - close a shell running `sleep` (the stubbed question appears) and an idle one (no question);
  - Stop the session (its question names the shells) and see the shells end;
  - *Open in VS Code* is present. The e2e doesn't click it: it would open VS Code on the maintainer's screen.

### Manual verification
- [ ] The maintainer opens two shells in a worktree session, runs commands, switches sessions and back: each tab is
  as left
- [ ] Closing a shell that runs a long command asks first; closing an idle one doesn't
- [ ] Stop on a session with shells names them and ends them
- [ ] *Open in VS Code* on a worktree session opens that worktree's folder in VS Code, and the session's header
  doesn't show an IDE link
- [ ] ⌘T, ⌘1–⌘9 and ⌃Tab work while a terminal has focus

## Log

- 2026-12-05 — planned; seed: brief decision 6, roadmap Phase 2. Trials and choices while planning:
  - **Layout:** a throwaway prototype of four layouts (scratchpad, not kept). The maintainer chose **tabs**: one view
    at a time at full size (*Claude*, *Changes*, *Files*, shells), over Claude and the workspace side by side,
    stacked, or with a shell drawer.
  - **Shells end with their session** (maintainer).
  - **Open in VS Code: VS Code only** (maintainer). `code` isn't on the maintainer's PATH; VS Code is installed.
    Electron's `getApplicationInfoForProtocol('vscode://')` returns its name and path without starting it, and
    throws for an unknown protocol.
  - **node-pty's `process`** reports the foreground process: `zsh` at the prompt, `sleep` while `sleep 3` runs, `zsh`
    after. P4's "is a command running" rests on it.
- 2026-12-05 — opened (planned 2026-12-05). Open questions settled by the maintainer: ⌘W closes a shell tab
  (P7), and a shell tab shows the program running in it (P3).
- 2026-12-05 — Shells in main (`src/main/shells.ts`), tested against the real `/bin/sh` and `ps`. A trial changed
  P4's busy check:
  - **node-pty's name isn't enough.** A login `/bin/sh` on macOS calls itself `bash`, and node-pty first reports
    the shell's full path. So "the foreground name isn't the shell" would call an idle `/bin/sh` busy.
  - **The process group is.** `ps -o tpgid=` gives the terminal's foreground group: the shell's own pid at its
    prompt, another while a command runs. A job started with `&` doesn't count. One `ps` call covers every shell.
  - **Names still come from node-pty,** for the tab label (`sleep`, `vim`).
  - **If `ps` can't be read,** every shell counts as busy, so closing one asks rather than ending a command unasked.
  - **A folder that's gone** is refused before spawning: node-pty doesn't throw, the shell just exits 1.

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

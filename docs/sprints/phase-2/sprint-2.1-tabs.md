---
sprint: "2.1"
phase: 2
title: A workspace for each session — tabs, shells, usage, Open in VS Code
status: closed          # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-05
opened: 2026-12-05
closed: 2026-12-05
branch: sprint-2.1-tabs
base: main
depends_on: ["1.5"]
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - docs/adr/
  - CLAUDE.md
  - README.md
  - CONTRIBUTING.md
issues: []
---

# Sprint 2.1 — A workspace for each session: tabs, shells, usage, Open in VS Code

- **Phase:** 2 — Workspace
- **Artifact:** the selected session's pane has a tab strip: *Claude* first, then any number of shell tabs, each a
  shell in the session's folder, and a *+* to open another. 2.2 adds *Changes* and 2.3 adds *Files* to the same
  strip. An *Open in VS Code* button in the pane's header opens the session's folder in VS Code. Each session shows
  its context use and cost, and the bottom of the sidebar shows the plan's 5-hour and weekly limits (amended
  2026-12-05).
- **Goal:** the shell work and the "let me look in VS Code" moments of a session happen from Canopy's window, one
  click from Claude's terminal.
- **Seed:** brief decision 6 (Claude's terminal plus extra shell terminals, Open in VS Code); roadmap Phase 2;
  maintainer's choices at planning, 2026-12-05 (Log).

## Plan

- [x] **P1 Tabs per session.**
  - **The strip:** a selected session's pane shows a tab strip under its header: *Claude* first, then its shells,
    then *+*. *Claude* can't be closed.
  - **Lights on the strip:** the *Claude* tab carries the session's light, so *needs you* shows while another tab
    is open.
  - **Remembered:** each session remembers its open tab. Switching sessions and back returns to it. A new or
    reopened session opens on *Claude*.
  - **Closed rows:** a closed row (from an earlier run, not reopened) shows only *Claude*, with the reopen note as
    today.
- [x] **P2 Nothing is lost on a switch.** Every terminal (Claude's and each shell) stays mounted while hidden, as
  Claude's does since 1.2.
  - Output that arrives while a tab or a session is hidden is there when it's shown.
  - Scrollback is kept (10,000 lines each).
  - A hidden terminal keeps fitting the window.
- [x] **P3 Shells.** *+* opens *Shell 1*, *Shell 2*, … (numbers aren't reused within a session). Each is the user's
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
- [x] **P4 Closing a shell.**
  - **The ×:** the tab's × ends the shell (a hang-up, as closing a terminal does).
  - **Busy shell:** if a command is running in it, Canopy asks first: "`<command>` is running in Shell 2. Close
    it?". A command is running when the terminal's foreground process group isn't the shell's own (`ps`'s
    `tpgid`; trials 2026-12-05).
  - **`exit`:** a shell that exits on its own closes its tab, and the strip shows the tab to its left.
- [x] **P5 Shells end with their session** (maintainer, 2026-12-05).
  - **Stop:** Stop's question names the session's open shells ("…and its 2 shells") and ends them with it.
  - **Removing a row** ends its shells.
  - **Quitting** ends every shell. The quit question (1.2) also counts shells that are running a command.
  - **Not reopened:** shells aren't saved or reopened after a restart.
- [x] **P6 Open in VS Code.** A header button opens the session's folder (the worktree, for a worktree session) in
  VS Code.
  - **macOS:** the app is found with Electron's `getApplicationInfoForProtocol('vscode://')` and opened with
    `open -a <app> <folder>`. No `code` CLI is needed: it isn't on every Mac's PATH (trial 2026-12-05).
  - **Linux:** `code <folder>`, found on the PATH.
  - **No VS Code:** when it isn't found, the button is disabled, with a tooltip saying so.
  - **Arguments:** main takes a session id, never a path from the window, and uses that session's folder. Arguments
    go to `execFile`, never through a shell.
  - **No IDE link:** opening VS Code doesn't link the Claude session to it (sprint 1.5 fix).
- [x] **P7 Keyboard.** A *Session* menu in the app menu, which keeps the standard *Edit* menu, so copy and paste
  still work in the terminals:
  - *New Shell* ⌘T;
  - *Claude* ⌘1, and the next tabs ⌘2…⌘9;
  - *Next Tab* and *Previous Tab* ⌃Tab and ⌃⇧Tab;
  - *Close Tab* ⌘W closes the current shell tab, asking first as P4 does. On *Claude* it does nothing, so it never
    quits Canopy; quitting stays ⌘Q (maintainer, 2026-12-05).

  On Linux, Ctrl+Shift+T and Ctrl+Shift+W, and Alt+1…9: Ctrl+W and Ctrl+T belong to the shell there (Log).
- [x] **P8 Docs.** README status line and feature list; CONTRIBUTING's code map names the shells' module.

*Amended 2026-12-05 (maintainer): usage, added to this sprint. Trial in the Log.*

- [x] **P9 Usage from a status line** (ADR 0011).
  - **Where it comes from:** each session's `--settings` file adds a `statusLine` command beside the hooks. Claude
    Code runs it after each reply with a JSON object that holds the session's context use and cost and, for
    subscribers, the plan's limits (`rate_limits.five_hour`, `rate_limits.seven_day`).
  - **Forwarding:** the command sends that JSON to Canopy's hook socket, wrapped so it can't be taken for a hook
    (`{"canopy_status": …}`). It's tested against the real `nc` and `sh`, as the hook forwarder is.
  - **Your status line stays** (maintainer, 2026-12-05). A `statusLine` passed with `--settings` replaces the user's
    own (trial). So Canopy reads the user's `statusLine` setting read-only, from Claude Code's user, project and
    local settings files in Claude Code's order, when the session starts. Its command then runs with the same
    input, and its output is what the terminal shows. Its `padding` and `refreshInterval` are kept. With no status
    line of the user's, nothing is printed.
  - **Agent-neutral:** the adapter turns the JSON into Canopy's own usage: context %, estimated cost, and each plan
    window's % used and reset time (ADR 0004). An adapter that can't tell reports nothing.
  - **Product rules:** settings are still never modified. Reading the `statusLine` key is added to CLAUDE.md's list
    of what Canopy reads.
- [x] **P10 A usage line per session.** Once a session's first reply arrives, its row has a third line, and its
  header shows the same: "context 10% · $0.16".
  - **Context** is Claude Code's own `used_percentage` (of the auto-compact limit), as its status line shows.
  - **Bars** (maintainer, 2026-12-05, after the first build): the context % and each plan window are shown as a bar
    with the % beside it: blue under 75%, yellow up to 90%, red above. The row reads "ctx ▬ 10% · $0.16".
  - **Cost:** the tooltip says it's an estimate at list price, and not what a subscription bills.
  - **Ended and closed rows:** an exited session keeps its last values. A closed row from an earlier run shows none.
- [x] **P11 The plan's limits** at the bottom of the sidebar: "5-hour 65% · resets 15:30 · week 9% · resets Tue".
  - **Source:** each window's freshest report from any session: the later reset time, then the higher % (the latest
    can be stale; trial in the Log).
  - **Expired windows:** a window whose reset time has passed is dropped, as Claude Code drops it.
  - **No line** until a session reports limits. API-key users never get them.
  - **Shape:** each window has "5-hour · resets 15:30" and its % on one line, and a full-width bar below.

*Amended 2026-12-05 (maintainer): a session that switches conversation, found while testing usage. Trial in the Log.*

- [x] **P13 Following `/resume` and `/clear`.** Inside a session, both switch Claude Code to another conversation id
  (trial). Canopy must keep following the session: its light, its usage, and what Reopen resumes.
  - **Canopy's own key on every report:** each `claude` gets `CANOPY_SESSION=<Canopy's session id>`. The hook
    forwarder and the status line wrap what they send as `{"canopy_session": …, "hook": …}` and
    `{"canopy_session": …, "canopy_status": …}`. Main routes by that key, not by Claude's id (ADR 0006 amended).
  - **The adapter follows the id:** a `SessionStart` with a new id makes it the session's conversation. The registry
    is then read for that id, and reports from the old one are ignored.
  - **The light carries on:** a `SessionEnd` whose `reason` is `resume` or `clear` doesn't end the session (the state
    rule; E1 re-scored).
  - **Reopen resumes the latest conversation:** a saved session records the conversation it switched to, at once for
    `/resume`, and at the first prompt after `/clear` (until then the new id has nothing to resume). Its row and
    Canopy's id stay the same (ADR 0003 and 0010 amended).
  - **Usage** follows: after `/resume`, the resumed conversation's; after `/clear`, none until the next reply.
- [x] **P12 Docs.** ADR 0011 and the ADR index, CLAUDE.md's product rules, README.

## Testing

### Automated tests
- [x] `pnpm ci:local` passes before the PR is marked ready, and CI passes on the sprint PR
- [x] Unit tests:
  - the tab model: per-session tabs, the remembered tab, shell numbering, a closed tab's neighbour shown;
  - the shell environment (VS Code and Claude Code variables dropped);
  - the shell manager, against a real `/bin/sh`: start, write, foreground process while `sleep` runs, end on
    session stop;
  - the VS Code command built for each platform.
- [x] Unit tests for usage:
  - the status line command, against the real `nc` and `sh`: the wrapped JSON reaches the socket, and the user's
    command's output is printed;
  - finding the user's `statusLine` across settings files;
  - turning the JSON into usage;
  - the usage lines in the model, expired windows included.
- [x] Unit tests for P13: the forwarder and status line wrap with Canopy's key (real `nc` and `sh`); the adapter
  follows a new id, its registry reads and its reports; the state rule ignores a switch's `SessionEnd`; the store
  saves the conversation to resume; Reopen resumes it
- [x] e2e for P13: the fake `claude` replays the measured `/clear` and `/resume` sequences; the light and the usage
  follow, and Reopen after a restart resumes the switched-to conversation
- [x] e2e for usage: the fake `claude` runs the status line command after each reply, with JSON shaped like the
  trial's; the session line and the limits line show it
- [x] e2e, with the fake `claude` and `SHELL=/bin/sh`:
  - open a shell and see `echo` output;
  - switch to *Claude* and back: the shell's output is still there;
  - close a shell running `sleep` (the stubbed question appears) and an idle one (no question);
  - Stop the session (its question names the shells) and see the shells end;
  - *Open in VS Code* is present. The e2e doesn't click it: it would open VS Code on the maintainer's screen.

### Manual verification
- [x] The maintainer opens two shells in a worktree session, runs commands, switches sessions and back: each tab is
  as left
- [x] Closing a shell that runs a long command asks first; closing an idle one doesn't
- [x] Stop on a session with shells names them and ends them
- [x] *Open in VS Code* on a worktree session opens that worktree's folder in VS Code, and the session's header
  doesn't show an IDE link
- [x] ⌘T, ⌘1–⌘9 and ⌃Tab work while a terminal has focus
- [x] After a reply, the session's usage line updates; the sidebar's limits match `/usage`
- [x] A user status line still shows at the bottom of Claude's terminal in Canopy
- [x] The usage bars read well: colours at each level, and the row's bar beside the Stop button
- [x] `/resume` to another conversation, then a prompt: the light and the usage line follow; after a restart, Reopen
  opens that conversation
- [x] `/clear`, then a prompt: the light goes on working, and the usage line starts again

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

- 2026-12-05 — Steps 2–7 built: the API and preload; the tab model (`model.ts`) and strip; `ShellPane`; Stop,
  remove and quit with shells; *Open in VS Code* (`src/main/editor.ts`); the *Session* menu (`src/main/menu.ts`);
  an e2e test of shells. Choices made while building:
  - **"Seen" needs the Claude tab.** A finished turn turns *idle* only once *Claude* is shown, not while a shell tab
    of the selected session is open: the *Claude* tab keeps its *finished* light until looked at.
  - **Linux shortcuts:** P7 said Ctrl stands in for ⌘, but Ctrl+W and Ctrl+T delete a word and swap two letters in a
    shell. Linux gets Ctrl+Shift+T and Ctrl+Shift+W, and Alt+1…9, as Linux terminals do. No File menu and no window
    *close* item, so nothing else takes ⌘W (Ctrl+W).
  - **Main keeps each session's folder for the run**, until its row is removed, so an exited session still gets
    shells and *Open in VS Code*.
  - **The quit question** names busy sessions, shells running a command, or both (`src/main/quit.ts`).
  - **Menu shortcuts in e2e** are clicked as menu items: synthesized keys reach the page, not the app menu. The keys
    themselves are a manual check.
  - **A flaky run:** one `pnpm ci:local` run failed in the first e2e test (a `toHaveAttribute` about 6 s in); its
    report was overwritten before it was read. The next nine runs (three `pnpm e2e`, five of that test alone, two
    `pnpm ci:local`) passed. To watch on CI.
- 2026-12-05 — The maintainer tested P1–P7 by hand: all fine. Then asked for usage (amended into this sprint):
  - **Choices:**
    - each session shows its context use and cost, and one account-wide line shows the plan's 5-hour and weekly
      limits;
    - that line goes at the bottom of the sidebar;
    - usage goes in this sprint, before 2.2;
    - the user's own status line is kept.
  - **Reference** ([status line docs](https://code.claude.com/docs/en/statusline)):
    - the command gets `context_window`, `cost` and `rate_limits` (`five_hour`, `seven_day`: `used_percentage`,
      `resets_at`);
    - `rate_limits` comes only for Pro, Max and Ultra subscribers, after the first reply;
    - it runs at start and after each reply, debounced 300 ms; `refreshInterval` is optional.
  - **Trial** on 2.1.337, one prompt in a throwaway folder whose project settings had their own `statusLine`:
    - **Replaces the other:** the `--settings` status line ran three times; the folder's never ran.
    - **Before the reply:** cost 0, `used_percentage` null, no `rate_limits`.
    - **After it:** context 10% (39,147 tokens of 1,000,000; the % is of the auto-compact limit), cost $0.16,
      `rate_limits` 5-hour 65% and 7-day 9% with reset times.
  - **ADR numbers:** usage takes ADR 0011; 2.2's planned ADRs move to 0012 (Monaco) and 0013 (what the window may
    read).
- 2026-12-05 — P9–P12 built (ADR 0011, accepted by the maintainer the same day):
  - **Trial of the script itself** on 2.1.337, before wiring it in, with a user status line passed as Canopy will
    pass it: three reports reached the socket, all wrapped; the third, after the reply, had `rate_limits` and
    context 10%. The user's line printed each time.
  - **One settings file per session** (`claude-<id>.json` in the run folder), since the user's `padding` and
    `refreshInterval` depend on the folder. It's removed when the session ends. The script is written once at
    startup.
  - **The script forwards first, in the background**, then runs the user's command, so a slow user line never delays
    Canopy's usage, and a missing socket never fails the status line.
  - **An inherited `CANOPY_USER_STATUSLINE`** (Canopy started from a Canopy shell) is dropped, as `CLAUDE_CODE_*`
    is: only the line found for the session's folder is passed.
  - **The session line waits for context:** before the first reply Claude Code reports cost 0 and no context, so
    nothing shows until then.
  - **The fake `claude`** runs the `statusLine` from its `--settings` file at start and after `done`, with JSON
    shaped like the trial's, and prints its output as `status: …`. The e2e test gives the repo its own status line
    and checks it still shows.
- 2026-12-05 — The maintainer checked usage in `pnpm dev`: the limits match `/usage`, and their own status line
  shows. They asked for coloured bars instead of bare percentages: blue under 75%, yellow up to 90%, red above, on
  both the plan's windows and each session's context. Built:
  - the % stays beside each bar, so the colour is never the only sign; the bars are `meter`s with their value;
  - the bar colours are softer than the lights' blue and red, so a bar isn't read as a status light;
  - screenshots in the built app at 10%, 65%, 82%, 93% and 96% show each colour.
- 2026-12-05 — The maintainer accepted ADR 0011; usage committed. Then, testing it: after `/resume` inside Session 1,
  no usage line appeared, and the light stayed on *starting* through a reply. Cause: Canopy routes reports by Claude's
  session id, and `/resume` changes it. The gap dates from sprint 1.2; usage made it visible. The maintainer added
  the fix to this sprint (P13).
  - **Trials** on 2.1.337, Canopy-like hooks and status line, in a throwaway folder:
    - **`/resume <id>`:** `SessionEnd` for the old id with `reason: "resume"`, then `SessionStart` with
      `source: "resume"` and the resumed id. The registry entry's `sessionId` changes to it. Every later hook and
      status report carries it. The status line at once reports that conversation's context and cost, and the plan's
      limits.
    - **`/clear`:** the same, with `reason: "clear"`, `source: "clear"` and a brand-new id. The status line reports
      context null and cost 0, with the plan's limits.
    - **A real exit** after either: `SessionEnd` with the new id and `reason: "other"`.
  - **E1 baseline** before changing the state rule: the latest complete run re-scored, saved for comparison.
- 2026-12-05 — P13 built (ADRs 0003, 0006, 0010 and 0011 amended):
  - **E1:** re-scoring the same run with the changed state rule gives a report identical to the baseline.
  - **A switch leaves the light idle,** even from *finished*: the user typed the command, so the turn was seen.
  - **Reports can lead the switch:** hooks are async, so the status line's report for the new conversation may arrive
    before its `SessionStart` (seen at startup in the trials). The adapter keeps the latest such report and applies
    it when the switch comes.
  - **The fake `claude` now sends its hooks through the hook command in its `--settings` file**, as Claude Code does,
    so every e2e test goes through Canopy's real forwarder and its wrapping. New commands `clear` and `resume <id>`
    replay the measured sequences.
  - **Saved file:** `conversationId` is optional, so `sessions.json` stays version 1.
- 2026-12-05 — The maintainer checked P13 by hand (both switches); committed. They asked how often the plan's bars
  update. Claude Code reports the limits after each reply (and at a switch), so the bars are as fresh as the latest
  reply in any session. Whether a `refreshInterval` brings fresher ones while idle was unknown, so a trial:
  - **Trial** on 2.1.337, two sessions in throwaway folders, `refreshInterval: 5`. A replied once (5-hour 22%,
    week 13%), then sat idle. B replied once with ~300 words: 23%. Meanwhile A's status line ran every 5 s, 14 times,
    and reported 22% every time, with its same context and cost. Both reported the same reset time.
  - **Finding:** a refresh repeats a session's last reply's numbers; only replies bring new ones. Canopy took the
    latest report from any session, so an idle session's refresh (or its `/clear`) would pull a bar back to its old %.
  - **Fix** (maintainer): each window keeps the freshest report, the later reset time and then the higher %, as
    usage only grows within a window. ADR 0011 amended.

## Close

- **Outcome:** each session's pane has tabs: *Claude* with its light, then shells in the session's folder that end
  with it, asking before ending a running command. *Open in VS Code* opens the session's folder; a *Session* menu
  gives the shortcuts. Each session shows its context as a coloured bar and its estimated cost; the bottom of the
  sidebar shows the plan's 5-hour and weekly limits, each window its freshest report. The user's own status line
  keeps working. A session is followed through `/resume` and `/clear`: its light, its usage, and what Reopen resumes.
  `src/main/shells.ts`, `editor.ts`, `menu.ts`, `quit.ts`, `agents/claude/statusline.ts`;
  `src/renderer/src/ShellPane.tsx`, `UsageBar.tsx`; `e2e/`. PR: see the branch's PR.
- **Tests:** `pnpm ci:local` passes: 245 unit tests and 8 e2e tests (shells, usage, switching conversation among
  them). E1 re-scored after the state rule changed: the same report. CI passed on
  [#7](https://github.com/eyalalon171/canopy/pull/7), macOS and Linux
  ([run](https://github.com/eyalalon171/canopy/actions/runs/47547160542)); the flaky first e2e run in the Log didn't
  recur.
- **Manual verification:** confirmed by the maintainer — shells in a worktree session across switches, closing a busy
  and an idle shell, Stop with shells, *Open in VS Code* on a worktree, the shortcuts, usage against `/usage`, their
  own status line, the bars, `/resume` and `/clear` with Reopen after a restart.
- **ADRs written:** 0011 (usage from Claude Code's status line); 0003, 0006, 0010 and 0011 amended (a session can
  switch conversation; the freshest limits).
- **Retro:**
  - **Surprises:** two amendments grew the sprint — usage, then P13, a gap from 1.2 that usage made visible. A
    `--settings` status line replaces the user's. `refreshInterval` repeats a reply's numbers. `/bin/sh` calls itself
    `bash`.
  - **Do differently:** trial the in-session commands when a feature depends on a session's identity; check which
    report wins when several sessions report one thing.
  - **Durable:** CLAUDE.md's one-session-trial rule now includes `/resume`, `/clear` and `/compact`; T1-7 reshaped;
    T2-1 added; the brief amended (decision 6, and the hooks default).
- **Deferred:** the `/compact` trial → T2-1. Nothing else.
- **Deviations:**
  ```yaml
  - action: reshape
    target: Phase 2 (Phase overview)
    change: also ships session and plan usage
    rationale: added to 2.1 by the maintainer (amendment, 2026-12-05)
  - action: reshape
    target: T1-7
    change: also covers /resume and /clear inside a session, and the status line's JSON
    rationale: Canopy now depends on both (ADRs 0003, 0010, 0011); re-check after Claude Code upgrades
  - action: add
    target: T2-1
    change: trial /compact inside a session with Canopy's hooks
    rationale: assumed to keep the session id; untested (it spends tokens)
  ```
- **Next hint:** 2.2 as planned; its ADRs are 0012 (Monaco) and 0013 (what the window may read).

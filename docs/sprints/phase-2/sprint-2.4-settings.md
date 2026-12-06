---
sprint: "2.4"
phase: 2
title: Settings, found worktrees, and three fixes
status: closed          # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-06
opened: 2026-12-06
closed: 2026-12-06
branch: sprint-2.4-settings
base: main
depends_on: []
touches:
  - src/main/
  - src/main/agents/claude/state.ts
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - e2e/fake-agent/
  - docs/adr/
  - README.md
issues: [12]
---

# Sprint 2.4 — Settings, found worktrees, and three fixes

- **Phase:** 2 — Workspace
- **Artifact:** a *Settings* view in the main window, opened with ⌘, or a gear at the bottom of the sidebar. Its
  pages are *General* (worktree defaults, the *Open in…* editor), *Terminal* (fonts and scrollback), *Claude* (which
  `claude`, extra arguments) and one page per repo (its worktree choice, which leaves the sidebar). Settings are
  kept in Canopy's own `settings.json` (ADR 0015). Nothing is written to Claude Code's settings. The sidebar also
  shows worktrees Canopy finds in a repo's git, greyed until the user adds them. Three fixes come along: a light
  that turns red again after a question is answered (T1-8), Shift+Enter in Claude's tab (T2-8), and keys typed
  before a session has started (T2-7, #12).
- **Goal:** the options that are fixed in the code today can be changed, a worktree made outside Canopy is one
  click from a session, and the three fixes land.
- **Seed:** brief decision 6, amended 2026-12-06 (Settings); roadmap 2026-12-06. The maintainer chose the scope and
  layout while planning, and folded in found worktrees and the three fixes at the opening (Log).

## Plan

- [x] **P1 The Settings view.**
  - **Opening:** ⌘, (Ctrl+, on Linux) from the app menu's *Settings…*, or the gear button at the bottom of the
    sidebar, above the usage bars.
  - **Where:** it takes the right-hand pane. The sidebar and its lights stay visible, and sessions keep running.
  - **Pages:** a list down the left side: *General*, *Terminal*, *Claude*, then one page per repo, named after it.
  - **Closing:** ✕, Esc, ⌘, again, or clicking a session in the sidebar. The session that was showing comes back as
    it was: its tab, open diff or file, and terminal scroll (sprint 2.2 retro: check this by switching away and
    back).
  - **Saving:** each change is saved as it's made, with no Save button, as in macOS settings. A refused value
    shows its reason next to the field and isn't saved.
- [x] **P2 Where settings are kept** (ADR 0015).
  - **File:** `settings.json` in Canopy's app data. It follows ADR 0008: a `version`, atomic writes, a corrupt file
    set aside, a newer version's file left alone.
  - **Missing settings** take today's values, so a first run behaves as Canopy does now.
  - **Claude's settings** are kept under the adapter's name (`agents.claude`), so another agent's settings can sit
    beside them (ADR 0004).
  - **The window can't bypass checks:** it reads and changes settings only through `CanopyApi` (`getSettings`,
    `setSetting` for one value at a time, and an event when they change). Main checks every value before saving or using it (ADR 0007).
  - **Repos stay in `repos.json`:** each repo's worktree choice stays where it is. Only the place you change it
    moves.
- [x] **P3 Repo pages.** Each page shows the repo's folder and its worktree choice (ask, always or never). The
  sidebar's *Second session* dropdown is gone. A choice changed here is what the next *New session* on that repo
  uses.
- [x] **P4 Worktree defaults** (*General*).
  - **Default for new repos:** the choice a newly added repo starts with. Today that's *ask*.
  - **Base for new worktrees:** the repo's default branch (today's rule in ADR 0009), or the branch checked out in
    the repo's folder. The New session dialog names the base as it does today.
  - ADR 0009 gets an amendment for the second option.
- [x] **P5 Open in…** (*General*).
  - **Editors:** VS Code, Cursor, Zed, or a custom command. An editor that isn't installed is shown as not found
    and can't be picked.
  - **Labels follow the choice:** the header button reads *Open in <name>*.
  - **Custom command:** a program and its arguments, run without a shell, with the session's folder as the last
    argument. Main checks that the program exists.
  - The default is VS Code when it's found, as today.
- [x] **P6 Text** (*Terminal*).
  - **Terminals:** font family, font size and scrollback lines, shared by Claude's terminal and the shells.
  - **Monaco:** font size, for the editor and the diff.
  - **Applies at once:** open panes change without a restart, and keep their scrollback.
  - **Ranges:** values outside a sensible range are refused (e.g. size 8–32, scrollback 1,000–100,000).
- [x] **P7 Claude** (*Claude*).
  - **Which `claude`:** found on the login shell's PATH as today, and shown. Another path can be set; one that isn't
    an executable file is refused.
  - **Extra arguments:** added to every session Canopy starts or reopens, e.g. `--model sonnet`. They are split
    with quotes and run without a shell.
  - **Clashing flags are refused:** flags that break what Canopy relies on, with a message naming the flag:
    - its own flags: `--settings`, `--session-id`, `-r`/`--resume`, `-c`/`--continue`;
    - flags that change the session's id: `--fork-session`, `--from-pr`, `--teleport`;
    - flags that leave the terminal or run without one: `-p`/`--print`, `--bg`, `--desktop`, `--cloud`, `--tmux`,
      `-w`/`--worktree`;
    - flags that break reopening: `--no-session-persistence`;
    - flags that skip Canopy's hooks, and with them the lights: `--bare`, `--safe-mode` (trial, Log 2026-12-06).
      `--restricted` and `--setting-sources` keep them and are allowed.
  - **The page says** that these settings apply to sessions started from now on, and that Canopy never changes
    `~/.claude/settings.json`.
- [x] **P8 Found worktrees in the sidebar.**
  - **Finding them:** main lists each repo's worktrees (`git worktree list --porcelain`) when the window gains focus,
    every 10 s while it has focus, and after Canopy creates one. Nothing is fetched or changed.
  - **A new one** (on disk, not yet added or dismissed) shows under its repo as a greyed row with its branch, and
    *Add* and *Dismiss*.
  - **Added** worktrees are remembered (`repos.json`) and show as normal rows, each with its own *New session*,
    which starts a session there with no dialog. Worktrees Canopy creates are added at once.
  - **Dismissed** ones are remembered and not shown again. A repo page in Settings lists them, with *Add* to change
    your mind.
  - **A per-repo setting** (repo page): new worktrees are shown greyed (the default), added at once, or not shown.
  - **A worktree removed by hand** leaves its row as "folder gone", as sessions do (1.5). Canopy still removes
    nothing (ADR 0009; Phase 3 on hold).
  - **Sessions sit under their folder** (maintainer, from the prototype): the repo's own sessions under the repo
    row, each worktree's sessions indented under its worktree row. Worktree rows are labelled with their branch,
    with the folder in a tooltip.
- [x] **P9 The light after an answer** (T1-8).
  - **The bug:** after the maintainer answered what looked like a question, the light stayed *needs you* while
    Claude went on, until the turn ended.
  - **Cause, from the trial** (Log): approving a permission prompt fires no hook until the approved tool finishes.
    For a slow command the light stays red the whole time. An `AskUserQuestion` answered by picking an option
    wasn't affected: `PostToolUse` comes within 0.1 s. The suspected late `permission_prompt` notification never
    came.
  - **Fix** (ADR 0003, amended): the registry's change from `waiting` to `busy`, 0.15 s after the answer, turns
    *needs you* into *working*. Only that exact change counts.
  - **Done when:** after an approval the light goes to *working* within 2 s and stays there until the turn ends.
    `pnpm e1 analyze` on a saved run shows the same verdict, and the fake `claude` gains the measured sequence.
- [x] **P10 Shift+Enter in Claude's tab** (T2-8). Shift+Enter puts a new line in Claude's prompt instead of
  submitting it. Canopy sends `ESC CR`, which Claude Code reads as a new line (trial, Log 2026-12-06), as Option+Enter
  does. Shell tabs keep a plain Enter.
- [x] **P11 Keys typed before a session has started** (T2-7, #12) are held and sent once it has, as early output
  already is. They're no longer dropped.
- [x] **P13 Collapsing the sidebar** (maintainer, added 2026-12-06).
  - **What collapses:** each repo, and each group under it: the repo's own sessions, and each worktree's sessions.
    A collapsed row keeps its name and its buttons.
  - **A light isn't hidden:** a collapsed group shows the most urgent light of its sessions (*needs you* first), so
    collapsing never hides a session waiting on you.
  - **Remembered across restarts** in `repos.json` (version 3, new in this sprint, so no further format change).
  - **A new session is never started out of sight:** starting or reopening a session expands its group.
- [x] **P12 Docs.** The README describes Settings and found worktrees. ADR 0015 is written, ADRs 0003 (if P9
  changes the rule), 0008 and 0009 are noted.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:local` before the PR is marked ready
- [x] The settings file: missing, corrupt (set aside), newer version (left alone), and each value's check (P2)
- [x] Splitting Claude's extra arguments, and refusing each clashing flag (P7)
- [x] The launch command for each editor, and for a custom command with spaces and quotes (P5)
- [x] The worktree base rule, with a git repo in a temporary folder (P4)
- [x] e2e (window hidden): open Settings with ⌘, and with the gear; switch to a session and back, and its view is
  kept (P1)
- [x] e2e: a repo set to *always* in Settings gives the next *New session* a worktree (P3)
- [x] e2e: a terminal font size change reaches an open terminal (P6)
- [x] e2e: extra arguments reach the fake `claude`, which records the arguments it was started with (P7)
- [x] e2e: collapsing a repo and a worktree hides their sessions and shows the most urgent light, and both stay
  collapsed after a restart (P13)
- [x] e2e: a worktree made with `git worktree add` shows greyed; *Add* makes it a row whose *New session* starts
  there; *Dismiss* hides it (P8)
- [x] Unit: the state rule with the measured sequence of an approval (P9); `pnpm e1 analyze` on a saved run
- [x] e2e: an approval in the fake `claude` (`ask`, then registry `busy`) turns the light *working* (P9)
- [x] e2e: Shift+Enter in Claude's tab reaches the fake `claude` as `ESC CR`, Enter as `CR` (P10)
- [x] e2e: keys typed straight after *Start* reach the fake `claude` (P11). The test delays starts by 1 s
  (`CANOPY_START_DELAY_MS`, ignored when packaged) and fails without the fix

### Manual verification
- [x] The maintainer opens Settings, looks at each page, and checks the sidebar no longer has the worktree dropdown
- [ ] ⏭ Deferred to T2-9. The maintainer picks another installed editor, and *Open in…* opens the session's folder
  in it. Not checked: no Cursor or Zed on the machine, and the maintainer chose not to (2026-12-06). Finding them is
  unit-tested only
- [x] The maintainer changes the terminal font and size with a real Claude session open, and its scrollback stays
  (checked by Claude, below)
- [x] The maintainer adds `--model <a model>` and starts a real session, which runs on that model. A reopened
  session also gets it (a new session checked by Claude, below; a reopened one by unit test only)
- [x] The maintainer makes a worktree in a terminal, sees it greyed under its repo, adds it, and starts a session in
  it with one click
- [x] The maintainer approves a real permission prompt for a slow command (e.g. tests), and the light turns
  *working* within a moment and stays there until the turn ends
- [x] The maintainer types a two-line prompt with Shift+Enter in a real session
- [x] The maintainer collapses a repo and a worktree group with real sessions, restarts Canopy, and both are still
  collapsed; a session asking a question shows its red light on the collapsed row
- [x] The maintainer dismisses a found worktree and adds it back from the repo's page, and deletes an added one's
  folder by hand: its row says "folder gone" and hides with its × (the found-worktrees e2e test, real git)
- [x] The maintainer types straight after *New session* in a real session, and no key is lost (P11, #12; checked by
  Claude, below)

## Open questions

- **A branch per repo:** some repos branch from `develop`. A per-repo base that overrides *General*'s rule can come
  later if needed. Not in 2.4.
- **Where worktrees go** stays fixed in 2.4: a sibling folder `<repo>-<name>` (ADR 0009). Phase 3's removal relies
  on it.

## Log

- 2026-12-06 — planned; seed: brief decision 6 amendment (2026-12-06). The maintainer chose the scope: worktree
  defaults, *Open in…*, terminal and editor text, Claude's path and arguments, and the per-repo worktree choice.
  Not in 2.4: the smaller settings offered (on launch, usage bars, the whitespace default, the shell program) and
  the per-repo setup command, which stays in Phase 3. Settings is a view in the main window, not a separate window
  or a dialog.
- 2026-12-06 — opened (planned 2026-12-06).
- 2026-12-06 — trial, Claude Code 2.1.337: one launch per flag with a `SessionStart` hook passed in `--settings`, and
  no prompt (no tokens spent). The hook fired with no extra flag, with `--restricted`, and with `--setting-sources
  user` or `user,project,local`. It didn't fire with `--bare` or `--safe-mode`, as their help says (both skip
  hooks). So P7 refuses those two and allows the other two.
- 2026-12-06 — trial, Claude Code 2.1.337, no tokens: typed into a real prompt, sent a sequence, typed again, read
  the screen, quit without submitting. `ESC CR` and `CSI 13;2u` both start a new line; xterm.js sends a plain `CR` for
  Shift+Enter, which submits. P10 sends `ESC CR`.
- 2026-12-06 — folded in at the maintainer's request: found worktrees in the sidebar (P8, instead of picking a
  worktree in New session), and three fixes, T1-8 (P9), T2-8 (P10) and T2-7 (P11). The maintainer's question was an
  `AskUserQuestion`, answered by picking an option. Title widened; the branch keeps its name.
- 2026-12-06 — prototype (scratchpad, not merged): a static mock in Canopy's stylesheet of the General, repo and
  Claude pages, with two sidebars. The maintainer chose sessions nested under their worktree row (P8) over sessions
  kept under the repo with worktree rows below them. Pages and layout kept as planned.
- 2026-12-06 — P9 trial, Claude Code 2.1.337, Haiku, one session with timestamped hooks and registry reads:
  - **`AskUserQuestion`, answered 0.8 s after it showed:** `PreToolUse` and `PermissionRequest`, registry `waiting`,
    the answer, `PostToolUse` 0.06 s later, registry `busy`. Then a 4.6 s text-only reply and `Stop`. No
    `Notification` came at all, so the suspected late `permission_prompt` was wrong for this case.
  - **A permission prompt for `sleep 10 && touch …`** (`--permission-mode default`, since auto mode skips the
    prompt), approved 0.8 s after it showed: `PermissionRequest`, registry `waiting`, the approval, registry `busy`
    0.15 s later, `PostToolUse` 10.1 s after the approval, `Stop`. A hooks-only light stays red for those 10 s. That
    matches what the maintainer saw.
  - The maintainer agreed to amend ADR 0003: the registry's `waiting` → `busy` ends *needs you*.
- 2026-12-06 — P9 checked with E1: `pnpm e1 run --rounds 2 --sessions 2` with the new rule, every `command+registry`
  criterion PASS. Re-scored the same run with the old rule from `HEAD`: C1–C4 identical. The measured P3a improves,
  permission prompts clearing at worst 195 ms instead of 381 ms.

- 2026-12-06 — P1–P7 built. Main keeps `settings.json` (`SettingsStore`, version 1) and checks every value twice:
  its type and range, then what only the machine can say (the editor found, the program and `claude` path
  executable, Claude's arguments split and none refused by the adapter). A value already saved that fails the
  machine check at startup falls back to its default, and the window says why. Settings also opens with ⌘, from an
  explicit *Canopy* app menu on macOS, and from the end of the Edit menu on Linux. Checked in the built app, window
  hidden: each page, a refused flag, and the session's tab and scrollback kept across Settings. Only VS Code is
  installed here, so finding Cursor and Zed is covered by unit tests but not seen on a real machine (a manual
  check).

- 2026-12-06 — P8 built as planned, with four details settled while building:
  - **A worktree a session runs in has a row**, whatever its mark, so no session is left without a place. Starting a
    session in a worktree adds it, which also covers sessions saved before 2.4.
  - **A worktree row's *New session* is a `+`** (named "Start a session in <branch>"), so the repo's *New session*
    stays the only button of that name.
  - **An added worktree can be hidden again** with a × on hover, when it has no sessions. A gone one is hidden the
    same way.
  - **The window asks for the list**, on focus, every 10 s while focused, and after an add, a dismiss or a session
    start. Main reads git each time. `repos.json` is at version 3, read from versions 1 and 2.

  Checked in the built app, window hidden: found rows greyed, an added row with its session nested, a gone row, the
  repo page's list, and a switch between sessions.
- 2026-12-06 — P12: ADR 0015 written and accepted by the maintainer, ADR 0009 amended (the second base,
  found worktrees), ADR 0008 noted (`settings.json`, `repos.json` version 3), README updated.

- 2026-12-06 — the maintainer's comments after P1–P12, placed with them: collapsing the sidebar → P13, remembered
  across restarts; the branch's push status and a history graph in *Changes* → a new sprint 2.5; softer buttons and
  a shade per repo → a new sprint 2.6, prototype first.

- 2026-12-06 — P13 built. When a repo has worktree rows, its own sessions sit under a row of their own, labelled by
  the branch they report, so each group has something to collapse. A repo with no worktrees keeps its sessions
  straight under it, as before. Groups with no sessions have no ▾. Collapsed state is in `repos.json` version 3, as
  optional fields, and main remembers only a folder the sidebar can show. Collapsing was cutting the repo's name
  short, because the hidden *Remove* still took its space, so *Remove* now leaves the layout until hover. On hover it
  still squeezes a long name: left for 2.6 look. Checked in the built app, window hidden.

- 2026-12-06 — manual checks, maintainer: Settings' pages, found worktrees (add, then a session in one click), the
  light after a real approval, Shift+Enter and collapsing all pass. Not yet checked: another editor, the terminal
  font with a real session, `--model`, dismissing and a gone worktree, early keys. The maintainer's history-graph
  comment is 2.5's, already queued.

- 2026-12-06 — the checks the maintainer left, run by Claude in the hidden built app with the real `claude` 2.1.337
  in this repo's folder, nothing submitted (no tokens):
  - **`--model haiku`** in Settings: the process Canopy started ran `claude --settings … --session-id … --model
    haiku`, and Claude's header said Haiku.
  - **Font size 16** with the session open: the terminal changed at once and kept its screen.
  - **Keys typed straight after *New session*** reached Claude's prompt. But the terminal also echoed them over
    Claude's logo: they were sent before Claude had the screen. Fixed: early keys now wait for the session's first
    output (or 3 s). Re-run: the prompt has them and nothing else does.
  - Not checked: another editor (none installed besides VS Code, which would open on the maintainer's screen).
- 2026-12-06 — the collapsing e2e test hung once in three runs: it quit while two reopened sessions were starting.
  `stopAll` ends only sessions that have started, so one starting during the quit could outlive the window. Main now
  ends a session that finishes starting after the quit began, and the test waits for both sessions before quitting,
  as the others do (T2-3). Five runs of the restart tests after: 25 passes.

## Close

- **Outcome:** Canopy has a *Settings* view over the session pane (⌘, or the gear): *General* (worktree defaults,
  the *Open in…* editor), *Terminal* (fonts, scrollback, Monaco's size), *Claude* (which `claude`, extra arguments,
  clashing flags refused) and a page per repo. Settings are kept in `settings.json` (ADR 0015) and checked in main.
  Worktrees made outside Canopy show greyed under their repo until added or dismissed. Sessions sit under their
  worktree's row, and repos and groups collapse, remembered across restarts (`repos.json` version 3). Three fixes:
  the light after an approved prompt (T1-8), Shift+Enter in Claude's tab (T2-8), keys typed before a session has
  started (T2-7, #12). Branch `sprint-2.4-settings`; the main files are `src/main/settings-store.ts`,
  `src/main/agents/claude/args.ts`, `src/main/repos.ts`, `src/renderer/src/SettingsView.tsx` and
  `src/renderer/src/worktree-rows.ts`.
- **Tests:** `pnpm ci:local` passes: 326 unit tests, 13 e2e tests (four new or extended: lights, settings, found
  worktrees, collapsing). `pnpm e1 analyze` on a saved run with the P9 rule: same verdict, every criterion PASS. CI on
  [PR #13](https://github.com/eyalalon171/canopy/pull/13) passed on macOS and Ubuntu
  ([run 47633865076](https://github.com/eyalalon171/canopy/actions/runs/47633865076)).
- **Manual verification:** confirmed by the maintainer: Settings' pages, found worktrees, the light after a real
  approval, Shift+Enter, collapsing. Checked by Claude with the real `claude` in the hidden window, nothing
  submitted: `--model`, the terminal font, early keys (which found the echo, fixed). Dismissing and a gone worktree:
  the e2e test, real git. Deferred: another editor (T2-9).
- **ADRs written:** 0015 (settings). Amended: 0003 (the registry ends an answered wait), 0009 (the second base, found
  worktrees). Noted: 0008 (`settings.json`, `repos.json` version 3).
- **Retro:**
  - **Surprises:**
    - The checks the maintainer left found two bugs the fake `claude` couldn't show, once they were run with the
      real one: early keys echoed over Claude's first screen, and a quit racing a reopen. The fake models hooks and
      prompts, not the terminal's echo or Claude's start-up time.
    - P9's cause wasn't the guess. The suspected late `permission_prompt` notification never came; the trial showed
      an approved slow tool fires no hook until it ends. Trialling before coding (sprint 1.5 retro) paid off again.
    - A hover-only button still takes layout space. *Remove* squeezed repo names once the ▾ arrived; it now leaves
      the layout until hover, and a long name still shrinks on hover (2.6 look).
  - **Durable** (all applied in this close):
    - `CLAUDE.md`: a change to how keys reach a session gets a check with the real `claude` in the hidden window,
      typed but never submitted;
    - `CLAUDE.md`, product rules: Settings run only what ADR 0015 names, never through a shell;
    - `/commit-message`: commit with `git commit -F <file>`, after a quoting slip ran three bodies into their titles
      (fixed before the push).
- **Deferred:** checking *Open in…* with Cursor, Zed or a custom command → T2-9. The maintainer's later comments
  went to new sprints while 2.4 ran: the push status and history graph → 2.5 git history; softer buttons and repo
  shading → 2.6 look. Open questions left as they were: a per-repo base branch, and where worktrees go.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.4 settings
    change: 🟢, with found worktrees, collapsing, and T1-8, T2-7, T2-8 done
    rationale: the plan's thirteen items are done; collapsing was added by the maintainer mid-sprint
  - action: add
    target: Phase 2 Tasks
    change: T2-9 check Open in… with Cursor, Zed and a custom command where they're installed
    rationale: neither editor was installed for 2.4's manual checks; finding them is unit-tested only
  ```
- **Next hint:** plan 2.5 git history from `main` after the merge, starting from how VS Code's *Graph* lays out the
  history; 2.6 look starts with a prototype.

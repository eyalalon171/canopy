---
sprint: "2.4"
phase: 2
title: Settings — app-wide and per-repo options in one place
status: planned              # planned (by /sprint-plan) · in-progress · closed
planned: 2026-12-06
opened:
closed:
branch: sprint-2.4-settings
base:
depends_on: []
touches:
  - src/main/
  - src/preload/
  - src/shared/
  - src/renderer/
  - e2e/
  - docs/adr/
  - README.md
issues: []
---

# Sprint 2.4 — Settings: app-wide and per-repo options in one place

- **Phase:** 2 — Workspace
- **Artifact:** a *Settings* view in the main window, opened with ⌘, or a gear at the bottom of the sidebar. Its
  pages are *General* (worktree defaults, the *Open in…* editor), *Terminal* (fonts and scrollback), *Claude* (which
  `claude`, extra arguments) and one page per repo (its worktree choice, which leaves the sidebar). Settings are
  kept in Canopy's own `settings.json` (ADR 0015). Nothing is written to Claude Code's settings.
- **Goal:** the options that are fixed in the code today can be changed, and the sidebar holds only repos and
  sessions.
- **Seed:** brief decision 6, amended 2026-12-06 (Settings); roadmap 2026-12-06. The maintainer chose the scope and
  layout while planning (Log).

## Plan

- [ ] **P1 The Settings view.**
  - **Opening:** ⌘, (Ctrl+, on Linux) from the app menu's *Settings…*, or the gear button at the bottom of the
    sidebar, above the usage bars.
  - **Where:** it takes the right-hand pane. The sidebar and its lights stay visible, and sessions keep running.
  - **Pages:** a list down the left side: *General*, *Terminal*, *Claude*, then one page per repo, named after it.
  - **Closing:** ✕, Esc, ⌘, again, or clicking a session in the sidebar. The session that was showing comes back as
    it was: its tab, open diff or file, and terminal scroll (sprint 2.2 retro: check this by switching away and
    back).
  - **Saving:** each change is saved as it's made, with no Save button, as in macOS settings. A refused value
    shows its reason next to the field and isn't saved.
- [ ] **P2 Where settings are kept** (ADR 0015).
  - **File:** `settings.json` in Canopy's app data. It follows ADR 0008: a `version`, atomic writes, a corrupt file
    set aside, a newer version's file left alone.
  - **Missing settings** take today's values, so a first run behaves as Canopy does now.
  - **Claude's settings** are kept under the adapter's name (`agents.claude`), so another agent's settings can sit
    beside them (ADR 0004).
  - **The window can't bypass checks:** it reads and changes settings only through `CanopyApi` (`getSettings`,
    `setSettings`, and an event when they change). Main checks every value before saving or using it (ADR 0007).
  - **Repos stay in `repos.json`:** each repo's worktree choice stays where it is. Only the place you change it
    moves.
- [ ] **P3 Repo pages.** Each page shows the repo's folder and its worktree choice (ask, always or never). The
  sidebar's *Second session* dropdown is gone. A choice changed here is what the next *New session* on that repo
  uses.
- [ ] **P4 Worktree defaults** (*General*).
  - **Default for new repos:** the choice a newly added repo starts with. Today that's *ask*.
  - **Base for new worktrees:** the repo's default branch (today's rule in ADR 0009), or the branch checked out in
    the repo's folder. The New session dialog names the base as it does today.
  - ADR 0009 gets an amendment for the second option.
- [ ] **P5 Open in…** (*General*).
  - **Editors:** VS Code, Cursor, Zed, or a custom command. An editor that isn't installed is shown as not found
    and can't be picked.
  - **Labels follow the choice:** the button and the Session menu item read *Open in <name>*.
  - **Custom command:** a program and its arguments, run without a shell, with the session's folder as the last
    argument. Main checks that the program exists.
  - The default is VS Code when it's found, as today.
- [ ] **P6 Text** (*Terminal*).
  - **Terminals:** font family, font size and scrollback lines, shared by Claude's terminal and the shells.
  - **Monaco:** font size, for the editor and the diff.
  - **Applies at once:** open panes change without a restart, and keep their scrollback.
  - **Ranges:** values outside a sensible range are refused (e.g. size 8–32, scrollback 1,000–100,000).
- [ ] **P7 Claude** (*Claude*).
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
    - flags that may skip Canopy's hooks (`--bare`, `--safe-mode`, `--setting-sources`, `--restricted`) are
      refused or allowed after the trial at the sprint's start (Open questions).
  - **The page says** that these settings apply to sessions started from now on, and that Canopy never changes
    `~/.claude/settings.json`.
- [ ] **P8 Docs.** The README describes Settings. ADR 0015 is written, and ADRs 0008 and 0009 are noted.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:local` before the PR is marked ready
- [ ] The settings file: missing, corrupt (set aside), newer version (left alone), and each value's check (P2)
- [ ] Splitting Claude's extra arguments, and refusing each clashing flag (P7)
- [ ] The launch command for each editor, and for a custom command with spaces and quotes (P5)
- [ ] The worktree base rule, with a git repo in a temporary folder (P4)
- [ ] e2e (window hidden): open Settings with ⌘, and with the gear; switch to a session and back, and its view is
  kept (P1)
- [ ] e2e: a repo set to *always* in Settings gives the next *New session* a worktree (P3)
- [ ] e2e: a terminal font size change reaches an open terminal (P6)
- [ ] e2e: extra arguments reach the fake `claude`, which records the arguments it was started with (P7)

### Manual verification
- [ ] The maintainer opens Settings, looks at each page, and checks the sidebar now holds only repos and sessions
- [ ] The maintainer picks another installed editor, and *Open in…* opens the session's folder in it
- [ ] The maintainer changes the terminal font and size with a real Claude session open, and its scrollback stays
- [ ] The maintainer adds `--model <a model>` and starts a real session, which runs on that model. A reopened
  session also gets it

## Open questions

- **Do `--bare`, `--safe-mode`, `--setting-sources` and `--restricted` skip hooks passed with `--settings`?** A
  short trial at the sprint's start, one launch each with the e2e hook listener or a real session, decides whether
  P7 refuses them.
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

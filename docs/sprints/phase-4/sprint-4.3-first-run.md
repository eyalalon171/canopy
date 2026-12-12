---
sprint: "4.3"
phase: 4
title: First run — a newcomer's first run walked and smoothed, and first-run checks of claude, git and gh
status: done
planned: 2026-12-12
opened: 2026-12-12
closed: 2026-12-12
branch: sprint-4.3-first-run
base: origin/main
depends_on: []
touches:
  - src/main/first-run.ts
  - src/main/first-run.test.ts
  - src/main/agents/claude/
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/FirstRunChecks.tsx
  - src/renderer/src/styles.css
  - e2e/startup.spec.ts
  - e2e/fake-agent/
  - README.md
  - docs/guide.md
  - docs/adr/0015-settings.md
  - CLAUDE.md
issues: []
---

# Sprint 4.3 — First run — a newcomer's first run walked and smoothed, and first-run checks of claude, git and gh

- **Phase:** 4 — Public release
- **Artifact:** a first run of the built app, with an empty data folder, that a stranger gets through without
  reading this repo's history: the rough edges found on the way fixed or written down as rows. With no repos added,
  the window shows whether `claude` is installed and signed in and whether `git` and `gh` are there, and says how to
  fix what's missing.
- **Goal:** someone who installs v0.5.0 and has never seen Canopy gets from the first window to a session working in
  their repo, and knows why when they can't.
- **Seed:** the fourth batch of 2026-12-12 (maintainer), the last before v0.5.0 (T4-16). The checks are the part of
  [8.2](../phase-8/sprint-8.2-create.md)'s P1 and P2 that doesn't need *Create a project*, built early. 8.2's welcome
  then builds on them.

## Plan

- [x] **P1 Trials, at the opening** (`CLAUDE.md`: trial while planning; a CLI Canopy runs makes no call of its own).
  Each result goes in the Log:
  - (a) `claude auth status --json` on the installed Claude Code, run with Canopy's scrubbed environment and watched
    for network connections (8.2's P1 (a)). Canopy reads only its `loggedIn` field. If the command makes a network
    call, the check falls back to `claude --version` alone, and the sign-in steps are shown as a hint.
  - (b) On macOS, what `xcode-select -p` returns with the developer tools, and from Apple's documentation (not by
    removing the tools) that it fails without them and never opens the installer (8.2's P1 (c)). Running
    `/usr/bin/git` does open the installer, so no check runs it.
  - (c) `gh`: whether finding it on the login shell's PATH is enough, or `gh --version` is needed, with
    `GH_NO_UPDATE_NOTIFIER` and `GH_TELEMETRY` set as ADR 0020 does.
- [x] **P2 The walk.** Build the app and launch it hidden with an empty data folder (`CANOPY_HIDE_WINDOW=1`,
  `CANOPY_USER_DATA_DIR` a new temporary folder, no `ELECTRON_RENDERER_URL`), driven from `.look/` with screenshots.
  Use a throwaway repo under `canopy-e1/` that has no roadmap. Walk it as a stranger: add the repo, start the first
  session (the fake `claude`, and once with the real one in the hidden window without submitting, to see the
  folder-trust prompt), open an empty *Plans*, and turn on *Workflow plugin*. Log each rough edge with its
  screenshot. A small one (a word, a hint, an empty state, a missing link to the guide) is fixed here. A bigger one
  goes to the lead as a row.
- [x] **P3 The checks, in main** (`src/main/first-run.ts`). Agent-specific parts live in the Claude adapter
  (ADR 0004):
  - **`claude` installed:** the executable sessions would run (the chosen one, else `findExecutable` on the
    adapter's command), with `claude --version`.
  - **`claude` signed in:** as P1 (a) found.
  - **git:** on macOS, `xcode-select -p`, or a `git` on the login shell's PATH that isn't `/usr/bin/git`. On Linux,
    `git --version`.
  - **`gh`:** as P1 (c) found. It's optional: without it, *Issues* and a removal's merged-PR check don't work, and
    nothing else is affected.

  Each check is a fixed command with fixed arguments, never run through a shell, in the scrubbed environment. The
  window gets the results from one named, read-only `CanopyApi` call, `firstRunChecks`. Canopy never installs
  anything, and never runs a check on its own when repos are already listed.
- [x] **P4 Where they show.** With no repos added, the empty pane lists the checks, each with what to do when it
  fails: the install command and sign-in steps for `claude`, the developer tools or package manager line for git,
  and a link to `gh`'s install page. Each is text with a copy button, plus *Check again*. When `claude` is missing,
  *Start* says so instead of opening a terminal that fails. 8.2's welcome later replaces this pane.
- [x] **P5 Docs and rules.** The README's quick start and `docs/guide.md` name the checks and what each fix is.
  **ADR 0015** is amended with the commands the checks run, and **`CLAUDE.md`**'s *Settings run only what ADR 0015
  names* gains them. Add a dated note to 8.2 saying its P2 starts from `first-run.ts`.

## Testing

### Automated tests
- [x] `pnpm check` passes. In the batch, the train's `pnpm ci:report --train` is the gate.
- [x] Unit tests of each check, run against fake executables: found and passing, missing, signed out, and a
  `claude auth status` reply that isn't JSON.
- [x] `e2e/startup.spec.ts`: an empty data folder shows the checks passing with the fake `claude`. A PATH without
  the fake shows *`claude` not found* with its fix, and *Check again* clears it once the fake is back.
- [x] Each fix of P2 that changes what the window shows is covered by an e2e assertion, or the Log says why not.

### Manual verification
- [ ] Goes in the batch's manual-check row, walked once the batch is on `main` in one build of it. The maintainer
  launches that build with an empty data folder and sees every check pass. With `gh` hidden from the PATH, they see
  its note. They then add a repo and start a first session.

## Parallel work

Runs in the fourth batch of 2026-12-12, beside T4-20 (dependency updates), T4-19 (security review, no code), T5-56
(the cleanup ask, `src/main/asks/remove-worktree*`, its UI, ADR 0005, `CLAUDE.md`'s network line), T5-57 and T5-55
(`src/main/batch/`, `src/main/agents/claude/typing.ts`, `src/main/sessions.ts`), T4-17 and T4-18 (tests) and T4-13
(`scripts/ci-report.ts`).

- **Merges last of the workers**: `merge_after` T4-20, T5-56, T5-57, T4-17 and T4-13, declared to Canopy at the
  opening. Where the train finds a conflict with T5-56 in `App.tsx`, `CLAUDE.md` or `docs/guide.md`, this branch
  keeps both sides.
- **Stays out of** `src/main/asks/`, `src/main/batch/`, and `sessions.ts`'s send path.
- **Its close runs** `pnpm check`, then `pnpm e2e e2e/startup.spec.ts`, `e2e/canopy.spec.ts`,
  `e2e/workflow-plugin.spec.ts` and any spec it adds. It runs no full `pnpm e2e`: the train's gate runs the whole
  suite once.
- **No roadmap rows.** Its rows and Changelog line go to the lead in its end message.

## Log

- 2026-12-12 — opened (planned 2026-12-12), in the fourth batch of 2026-12-12; seed: the batch's plan (#107).
- 2026-12-12 — **P1 trials**, on Claude Code 2.1.346, `gh` 2.106.1, macOS 27.2.1. Each command ran with Claude
  Code's and Canopy's own variables removed, and its open internet sockets polled with `lsof` while it ran; then again
  under `sandbox-exec` with outbound network denied, reading the sandbox's denials from the system log.
  - (a) **`claude auth status --json` makes no network call**: no socket in 0.36 s, the same answer with the network
    denied, and no denial logged. Signed in: exit 0, `"loggedIn": true` (a claude.ai login, and also an
    `ANTHROPIC_API_KEY` with `"authMethod": "api_key"`). Signed out (an empty `CLAUDE_CONFIG_DIR`): exit 1,
    `"loggedIn": false`. Its JSON also carries the account's email and organisation, which Canopy never reads or
    keeps: only `loggedIn`. Run in a config folder `claude` has never used, it writes Claude Code's first-start
    `.claude.json` there, as any first `claude` run does; with an existing one, `~/.claude.json`'s keys were the same
    before and after. `claude --version` writes nothing. So the check runs it, and no hint fallback is needed.
  - (b) **`xcode-select -p`** prints `/Library/Developer/CommandLineTools` and exits 0 here, with no socket. Its man
    page (Apple's) says only `--install` "opens a user interface dialog"; `-p` only prints the selected folder. A
    printed folder can be stale (`DEVELOPER_DIR`, a moved Xcode), so the check also wants `<folder>/usr/bin/git` to be
    an executable file. `/usr/bin/git` is the shim that opens the installer, so nothing runs it.
  - (c) **`gh`**: found on the login shell's PATH is enough to say it's installed; `gh --version` adds its version
    line, with no socket and no denial with `GH_NO_UPDATE_NOTIFIER=1`, `GH_TELEMETRY=false` and
    `GH_PROMPT_DISABLED=1` (`gh help environment`: `GH_TELEMETRY` `false` turns telemetry off). The check runs it for
    the version, as Settings does for `claude`. Whether `gh` is signed in isn't checked: `gh auth status` asks GitHub.
  - Found on the way: `gh` 2.106.1 has telemetry, on by default, and ADR 0020's `cliEnv` (*Issues*, the merged-PR
    check) doesn't set `GH_TELEMETRY`. `GH_TELEMETRY=log gh --version` logs no payload, so local commands send
    nothing; an API command wasn't tried. Outside this sprint's boundary: sent to the lead, who gave it to T5-56.
- 2026-12-12 — **P2 the walk**, the built app hidden with an empty data folder, driven from `.look/`, with a
  throwaway repo `canopy-e1/first-run` (one commit, no roadmap): add it, start a session with the fake `claude` and
  once with the real one (not answered), open *Plans*, turn on *Workflow plugin*. Rough edges:
  - **Fixed:** the empty pane's one line sat against the pane's top edge, not centred: `.empty` has `margin: auto`,
    but the stack of terminals below it takes the pane's height. The empty pane is now an overlay of the pane.
  - **Fixed:** with a repo added and no session, it still said *Add a repository, then start a Claude session in it*.
    It now says *Click + beside a repository to start a Claude session in it* (e2e).
  - **Fixed:** nothing in the window pointed to the user guide. The first-run pane has a *User guide* link.
  - **Fine as it is:** *Plans* with no plan offers *Start a plan*, and with *Workflow plugin* off asks to turn it on
    first (sprint 5.9). *Start* with no `claude` opens no terminal: the sidebar says *Couldn't find `claude` on your
    PATH. Is Claude Code installed?* and the card goes. Its backticks show as typed, a word-level edge left alone:
    the text is in `sessions.ts`, which T5-57 and T5-55 change in this batch.
  - **To the lead as a row:** the real `claude`'s folder-trust prompt shows while the card's light says *Idle*. A
    newcomer isn't told Claude waits on them; the README's quick start names the prompt, but the light doesn't.
    Showing it as *Needs you* changes what a light means, which needs a trial (the registry has no entry until the
    prompt is answered, sprint 5.2 Log) and an `e1` check: bigger than this sprint.
- 2026-12-12 — **P3, P4** built: `src/main/first-run.ts` with the adapter's `firstRun` (`agents/claude/first-run.ts`),
  the window's `firstRunChecks` and `copyFirstRunFix`, and `FirstRunPane` in the empty pane while no repo is listed
  (only once the saved repos are read, so a launch with repos runs no check). The window's own
  `navigator.clipboard.writeText` is refused (*Write permission denied*: main denies every web permission, ADR
  0007), so *Copy* goes through main, by the check's id. Electron 45's `clipboard.writeText` returns a promise. The
  first e2e run found the terminal stack, later in the DOM, taking the overlay's clicks: it's above them now
  (`z-index: 1`), below *Settings*, *Plans* and *Usage* (5).
- 2026-12-12 — **P5**: the README's quick start and *Install*, and the guide's new *Before the first repo* (a table
  of the checks and their fixes) with its troubleshooting entry, name the checks. ADR 0015 is amended with the
  commands they run, and `CLAUDE.md`'s *Settings run only what ADR 0015 names* gains them. 8.2's Log has a dated note
  that its P2 starts from `first-run.ts`.
- 2026-12-12 — the machine logged out under load and Canopy restarted mid-turn; the work was on disk. From then on,
  each heavy command runs under the batch's lock (`lockf -k /tmp/canopy-batch-4.lock`), the lead's rule.

## Close

- **Outcome:** done. With no repo listed, the empty pane checks that Claude Code is installed and signed in, that git
  is there and, optionally, `gh`, and gives each failed one its command to copy, a page and *Check again*. The walk's
  small rough edges are fixed (the empty pane's line centred, a hint that says *Click +* once a repo is listed, a link
  to the user guide); one bigger edge goes to the lead as a row (the folder-trust prompt under an *Idle* light).
- **Tests:** `pnpm check` (under the batch's lock), exit 0: 103 test files, 1,220 tests, new ones in
  `src/main/first-run.test.ts` (each check against fake programs: passing, missing, signed out, a reply that isn't
  JSON, macOS's git shim never run, `xcode-select` with and without the developer tools, `gh`'s environment; the IPC
  copying only a failed check's own command) and `src/main/agents/claude/first-run.test.ts`. `pnpm e2e
  e2e/startup.spec.ts e2e/canopy.spec.ts e2e/workflow-plugin.spec.ts`, started once T4-20 showed ready: 19 passed
  (1.2 min), two of them new in `startup.spec.ts` (the checks passing with the fake `claude`, giving way to *Click +*
  once a repo is added; no `claude` on the PATH, its fix copied, and *Check again* clearing it). The pane's centring
  has no assertion: it was checked on screenshots, and the overlay's clicks are exercised by the second test, which
  first failed on them. No `ci:report`: the train's gate is the lead's.
- **Manual verification:** deferred to the batch's manual-check row, once the batch is on `main`: in one build of
  it, launched with an empty data folder (`CANOPY_USER_DATA_DIR` a new folder), every check passes. Then, to see
  `gh`'s note, quit and launch the same build from a terminal with a PATH that has `claude` and git but not `gh`, and
  a `SHELL` that finds nothing more: Homebrew's folder is in `/etc/paths.d`, so any login shell finds `gh` (`env
  PATH=<claude's folder>:/usr/bin:/bin:/usr/sbin:/sbin SHELL=/usr/bin/false CANOPY_USER_DATA_DIR=<new folder>
  <the build's executable>`). The `gh` row shows a yellow mark, *(optional)*, *Not found on your PATH* and `brew
  install gh`. Then add a repo and start a first session: Claude's folder-trust prompt shows; answer it.
- **Decisions recorded:** ADR 0015 amended (first-run checks: when they run, what each runs, what a fix offers, and
  that Canopy never installs). `CLAUDE.md`'s *Settings run only what ADR 0015 names* names them.
- **Retro:**
  - The P1 trials settled every check's command before any code: `claude auth status --json` runs with no network
    call, so no fallback to a hint was needed.
  - The first e2e run caught the pane's overlay under the terminal stack, which no screenshot showed: a screenshot
    shows what's drawn, not what takes a click.
  - The window's `navigator.clipboard` is refused under ADR 0007's deny-all permissions. A copy button goes through
    main, by a name main knows, which keeps the window from putting any text on the clipboard.
  - `pnpm check` lints `.look/` though git ignores it: the walk's scripts failed the first run. Delete them before
    the check, not after.
- **Deferred:** the folder-trust prompt under an *Idle* light (a row for the lead). `gh`'s telemetry in ADR 0020's
  `cliEnv`, which the lead gave to T5-56. The backticks in *Start*'s *Couldn't find `claude`* message, left for a
  later change to `sessions.ts`.
- **Deviations:**
  ```yaml
  - action: added
    target: src/main/first-run.ts (registerFirstRun, copyFirstRunFix)
    change: a second window call, copyFirstRunFix(id), beside the planned firstRunChecks
    rationale: the window's own clipboard write is denied (ADR 0007); main copies the check's own command by its id
  - action: changed
    target: src/main/agents/adapter.ts
    change: an optional firstRun on AgentAdapter, outside the touches list's src/main/agents/claude/
    rationale: ADR 0004 keeps the agent's commands in its adapter; the interface carries them
  - action: changed
    target: e2e/fake-agent/gh, docs/sprints/phase-8/sprint-8.2-create.md
    change: gh --version in the fake; 8.2's dated note
    rationale: the checks run gh --version; P5 asked for the note
  ```
- **Next hint:** 8.2's P2 builds on `first-run.ts`; its P1 (b) is the only trial left.

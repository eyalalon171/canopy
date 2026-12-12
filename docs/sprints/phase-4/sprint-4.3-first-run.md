---
sprint: "4.3"
phase: 4
title: First run — a newcomer's first run walked and smoothed, and first-run checks of claude, git and gh
status: in-progress
planned: 2026-12-12
opened: 2026-12-12
closed:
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

- [ ] **P1 Trials, at the opening** (`CLAUDE.md`: trial while planning; a CLI Canopy runs makes no call of its own).
  Each result goes in the Log:
  - (a) `claude auth status --json` on the installed Claude Code, run with Canopy's scrubbed environment and watched
    for network connections (8.2's P1 (a)). Canopy reads only its `loggedIn` field. If the command makes a network
    call, the check falls back to `claude --version` alone, and the sign-in steps are shown as a hint.
  - (b) On macOS, what `xcode-select -p` returns with the developer tools, and from Apple's documentation (not by
    removing the tools) that it fails without them and never opens the installer (8.2's P1 (c)). Running
    `/usr/bin/git` does open the installer, so no check runs it.
  - (c) `gh`: whether finding it on the login shell's PATH is enough, or `gh --version` is needed, with
    `GH_NO_UPDATE_NOTIFIER` and `GH_TELEMETRY` set as ADR 0020 does.
- [ ] **P2 The walk.** Build the app and launch it hidden with an empty data folder (`CANOPY_HIDE_WINDOW=1`,
  `CANOPY_USER_DATA_DIR` a new temporary folder, no `ELECTRON_RENDERER_URL`), driven from `.look/` with screenshots.
  Use a throwaway repo under `canopy-e1/` that has no roadmap. Walk it as a stranger: add the repo, start the first
  session (the fake `claude`, and once with the real one in the hidden window without submitting, to see the
  folder-trust prompt), open an empty *Plans*, and turn on *Workflow plugin*. Log each rough edge with its
  screenshot. A small one (a word, a hint, an empty state, a missing link to the guide) is fixed here. A bigger one
  goes to the lead as a row.
- [ ] **P3 The checks, in main** (`src/main/first-run.ts`). Agent-specific parts live in the Claude adapter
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
- [ ] **P4 Where they show.** With no repos added, the empty pane lists the checks, each with what to do when it
  fails: the install command and sign-in steps for `claude`, the developer tools or package manager line for git,
  and a link to `gh`'s install page. Each is text with a copy button, plus *Check again*. When `claude` is missing,
  *Start* says so instead of opening a terminal that fails. 8.2's welcome later replaces this pane.
- [ ] **P5 Docs and rules.** The README's quick start and `docs/guide.md` name the checks and what each fix is.
  **ADR 0015** is amended with the commands the checks run, and **`CLAUDE.md`**'s *Settings run only what ADR 0015
  names* gains them. Add a dated note to 8.2 saying its P2 starts from `first-run.ts`.

## Testing

### Automated tests
- [ ] `pnpm check` passes. In the batch, the train's `pnpm ci:report --train` is the gate.
- [ ] Unit tests of each check, run against fake executables: found and passing, missing, signed out, and a
  `claude auth status` reply that isn't JSON.
- [ ] `e2e/startup.spec.ts`: an empty data folder shows the checks passing with the fake `claude`. A PATH without
  the fake shows *`claude` not found* with its fix, and *Check again* clears it once the fake is back.
- [ ] Each fix of P2 that changes what the window shows is covered by an e2e assertion, or the Log says why not.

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

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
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

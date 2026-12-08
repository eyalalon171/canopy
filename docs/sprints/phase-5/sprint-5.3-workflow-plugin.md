---
sprint: "5.3"
phase: 5
title: The workflow as a plugin
status: planned
planned: 2026-12-08
opened:
closed:
branch: sprint-5.3-workflow-plugin
base:
depends_on: []
touches:
  - plugin/
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/settings-store.ts
  - src/main/repo-store.ts
  - src/renderer/src/SettingsView.tsx
  - src/shared/api.ts
  - src/preload/
  - electron-builder.yml
  - package.json
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/scenarios.ts
  - e2e/
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0015-settings.md
  - docs/plan-format.md
  - docs/guide.md
  - README.md
issues: []
---

# Sprint 5.3 — The workflow as a plugin

- **Phase:** 5 — Plans
- **Artifact:** a Claude Code plugin shipped inside Canopy with the plan-keeping workflow (`/task`, `/sprint-plan`,
  `/sprint-start`, `/sprint-resume`, `/sprint-close`, `/interview`, `/commit-message`, `/worktree`), written for any
  repo that keeps a plan in Canopy's format; a per-repo setting that starts that repo's sessions with
  `--plugin-dir`, changing no file in the repo or the user's Claude Code settings.
- **Goal:** any repo Canopy runs gets the workflow that keeps its plan readable in the *Plans* view, with no per-repo
  setup.
- **Seed:** the [plans brief](../../research/briefs/plans-design-brief.md), step 3 (decision 10; its Touchpoints:
  splitting the generic workflow from this repo's house rules is the main work).

## Plan

- [ ] **P1** **Trial at the opening** (the brief's criteria for step 3, real `claude`, a throwaway plugin with one
  skill and one command), recorded in the Log:
  - `--plugin-dir` in an interactive session: does the plugin load with no trust prompt, and do the user's own
    plugins still load?
  - after `/clear`, `/compact`, `/resume` and `--resume`: still loaded?
  - how a plugin command is invoked (`/<plugin>:<command>`, or bare when nothing clashes), and what happens when the
    repo has its own command of the same name (this repo does)?
  - commands or skills: which form the workflow takes, from what each does in the trial.
- [ ] **P2** The plugin lives in `plugin/` in this repo (its manifest, the eight commands or skills, a README), is
  copied into the packaged app, and is found there by main. Its version follows Canopy's.
- [ ] **P3** **Generic, not this repo's:** the commands keep the workflow (plan format, sprint files, branches,
  worktrees, Changelog, the commit format named by the repo) and drop Canopy's own rules: ADRs, `pnpm e1`, `pnpm
  check`, CI rules, this `CLAUDE.md`'s dated maintainer rules. Where a command needs a repo's rule (how to test, the
  commit prefixes), it reads the repo's own `CLAUDE.md` or `CONTRIBUTING.md` and asks when it isn't there. A
  checklist in the Log maps each of this repo's commands to the generic one, line by line: kept, generalised or left
  to the repo.
- [ ] **P4** A per-repo setting, *Workflow plugin* (off by default; ADR 0015 amended), on the repo's page under
  *Plan*. When on, the repo's new and reopened sessions start with `--plugin-dir <Canopy's plugin>`, added by the
  Claude adapter beside `--settings` (ADR 0003 amended, ADR 0004). Turning it on or off says it applies to sessions
  started after.
- [ ] **P5** This repo keeps its own `.claude/commands/` (maintainer): the plugin isn't turned on for it in 5.3, and
  a clash between the two (P1) is documented. Moving this repo over is a task after the plugin has been lived with in
  another repo.
- [ ] **P6** `pnpm e1 checks` gains the trial's checks (sprint 2.7 retro): `plugin-loads` (a plugin command is
  available, no trust prompt, the user's own plugins still listed) and `plugin-survives` (still available after
  `/clear`, `/compact`, `/resume` and `--resume`).
- [ ] **P7** `docs/guide.md` and the README describe the plugin and the setting; `docs/plan-format.md` links to the
  plugin as the way to keep a plan in the format.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [ ] Unit: the adapter's arguments with the setting on and off (new and reopened sessions); the plugin's path in a
  packaged and an unpackaged app; the setting saved and read per repo
- [ ] A test that the plugin's files hold none of this repo's own rules (no `pnpm e1`, no ADR numbers, no paths into
  this repo) and that its manifest parses
- [ ] The packaged build contains `plugin/` (`pnpm dist`, then `pnpm e2e:packaged`), as 2.5's license notice is
  checked in `out/`
- [ ] **Brief criteria (step 3):** `pnpm e1 checks --only plugin-loads,plugin-survives` passes with the real
  `claude`: no trust prompt, the user's own plugins and MCP servers still load, the plugin still loaded after
  `/clear`, `/compact`, `/resume` and `--resume`

### Manual verification
- [ ] In a throwaway repo with a plan in the format and the setting on: `/task add …` adds a row the *Plans* view
  shows within 2 s; `/sprint-plan` writes a sprint file the view reads with no "couldn't read" rows
- [ ] The same repo with the setting off: a new session has no plugin commands
- [ ] A session in this repo (setting off) still runs its own commands

## Parallel work

Runs beside 2.11 session-cards, 2.13 chrome-spike, 5.2 start-from-plan, T1-10 and T2-18, each in its own worktree.

- **With 2.11 and T1-10:** all three touch the Claude adapter (`index.ts`) and the e1 harness's checks. 5.3 adds
  arguments and two check scenarios in blocks of their own; it merges after both.
- **With 5.2:** both add settings (`SettingsView.tsx`, `settings-store.ts`, ADR 0015); 5.2 merges first.
- **Files no one else touches:** `plugin/`, the packaging config.

## Open questions

- **Commands or skills:** the brief notes skills keep working after a compaction, where appended prompts don't. P1's
  trial and what each command does decide the form; a mix is possible.
- **The plugin's name**, which namespaces its commands (`/canopy:sprint-start`?) and which 5.2's typed prompt must
  use in repos that have it on.
- **Updating a repo's plan format** when the plugin's commands change it: the plugin follows `docs/plan-format.md`,
  so a format change bumps ADR 0018 first.

## Log

- 2026-12-08 — planned; seed: the plans brief, step 3. Chosen in planning (maintainer): all eight commands go into
  the plugin; this repo keeps its own commands in 5.3. `claude --help` on 2.1.339 lists `--plugin-dir`, repeatable.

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

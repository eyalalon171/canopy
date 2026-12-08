---
sprint: "5.3"
phase: 5
title: The workflow as a plugin
status: closed
planned: 2026-12-08
opened: 2026-12-08
closed: 2026-12-08
branch: sprint-5.3-workflow-plugin
base: main
depends_on: []
touches:
  - plugin/
  - src/main/agents/claude/args.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/settings-store.ts
  - src/main/repo-store.ts
  - src/main/index.ts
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

- [x] **P1** **Trial at the opening** (the brief's criteria for step 3, real `claude`, a throwaway plugin with one
  skill and one command), recorded in the Log:
  - `--plugin-dir` in an interactive session: does the plugin load with no trust prompt, and do the user's own
    plugins still load?
  - after `/clear`, `/compact`, `/resume` and `--resume`: still loaded?
  - how a plugin command is invoked (`/<plugin>:<command>`, or bare when nothing clashes), and what happens when the
    repo has its own command of the same name (this repo does)?
  - commands or skills: which form the workflow takes, from what each does in the trial.

  *Done 2026-12-08 (Log):* loads with no prompt of its own, the user's plugins and MCP servers still load, survives
  all four; skills (maintainer), named `/canopy:<name>`. A bare name with arguments reaches a plugin's skill only
  when the repo has nothing of that name (corrected by `plugin-loads`, Log), so 5.2 types the prefixed form.
- [x] **P2** The plugin, named `canopy` (maintainer), lives in `plugin/` in this repo: its manifest, the eight
  workflow steps as skills (`skills/<name>/SKILL.md`, maintainer), a README. It is copied into the packaged app
  outside the asar archive, since `claude` reads it as plain files, and found there by main; an unpackaged run uses
  the repo's `plugin/`. Its version follows Canopy's.
- [x] **P3** **Generic, not this repo's:** the commands keep the workflow (plan format, sprint files, branches,
  worktrees, Changelog, the commit format named by the repo) and drop Canopy's own rules: ADRs, `pnpm e1`, `pnpm
  check`, CI rules, this `CLAUDE.md`'s dated maintainer rules. Where a command needs a repo's rule (how to test, the
  commit prefixes), it reads the repo's own `CLAUDE.md` or `CONTRIBUTING.md` and asks when it isn't there. A
  checklist in the Log maps each of this repo's commands to the generic one, line by line: kept, generalised or left
  to the repo.
- [x] **P4** A per-repo setting, *Workflow plugin* (off by default; ADR 0015 amended), on the repo's page under
  *Plan*. When on, the repo's new and reopened sessions start with `--plugin-dir <Canopy's plugin>`, added by the
  Claude adapter beside `--settings` (ADR 0003 amended, ADR 0004). Turning it on or off says it applies to sessions
  started after.
- [x] **P5** This repo keeps its own `.claude/commands/` (maintainer): the plugin isn't turned on for it in 5.3, and
  the clash measured in P1 is documented in the plugin's README and `docs/guide.md`: a bare `/sprint-start` runs the
  repo's own command, `/canopy:sprint-start` the plugin's. Moving this repo over is a task after the plugin has been lived with in
  another repo.
- [x] **P6** `pnpm e1 checks` gains the trial's checks (sprint 2.7 retro): `plugin-loads` (a plugin command is
  available, no trust prompt, the user's own plugins still listed; a prefixed command with arguments runs the
  plugin's, a bare one the repo's own when it has one, since 5.2 types the prefixed form) and `plugin-survives` (still available after
  `/clear`, `/compact`, `/resume` and `--resume`).
- [x] **P7** `docs/guide.md` and the README describe the plugin and the setting; `docs/plan-format.md` links to the
  plugin as the way to keep a plan in the format.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [x] Unit: the adapter's arguments with the setting on and off (new and reopened sessions); the plugin's path in a
  packaged and an unpackaged app; the setting saved and read per repo
- [x] A test that the plugin's files hold none of this repo's own rules (no `pnpm e1`, no ADR numbers, no paths into
  this repo) and that its manifest parses
- [x] The packaged build contains `plugin/` (`pnpm dist`, then `pnpm e2e:packaged`), as 2.5's license notice is
  checked in `out/`
- [x] **Brief criteria (step 3):** `pnpm e1 checks --only plugin-loads,plugin-survives` passes with the real
  `claude`: no trust prompt, the user's own plugins and MCP servers still load, the plugin still loaded after
  `/clear`, `/compact`, `/resume` and `--resume`

### Manual verification

Deferred until 5.3 is on `main` (maintainer, 2026-12-08): [T5-2](../../roadmap.md#5--plans).

- [ ] In a throwaway repo with a plan in the format and the setting on: `/task add …` adds a row the *Plans* view
  shows within 2 s; `/sprint-plan` writes a sprint file the view reads with no "couldn't read" rows
- [ ] The same repo with the setting off: a new session has no plugin commands
- [ ] A session in this repo (setting off) still runs its own commands

## Parallel work

Runs beside T1-10, T2-18, 2.11 session-cards, 2.13 chrome-spike and 5.2 start-from-plan, each in its own worktree,
all cut from `main` at `85fe6e0`.

- **Merge order** (maintainer, 2026-12-08): T1-10, T2-18, 2.11, 5.2, then **5.3 last**; 2.13 at any time. Before
  `/sprint-close` marks the PR ready, T1-10, T2-18, 2.11 and 5.2 have merged (`gh pr list --state merged --head
  <branch>`); otherwise the sprint closes with its PR left a draft, naming what it waits on. `main` is brought in
  with a merge after each one lands, then `pnpm ci:local`.
- **Files this sprint owns:** `plugin/` (new); the packaging config (`electron-builder.yml`, `package.json`'s build
  bits); the Claude adapter's `args.ts` and `hooks.ts` (`--plugin-dir`); `docs/plan-format.md`'s link to the plugin.
- **Shared files, each change in a block of its own:**
  - Settings (`SettingsView.tsx`, `settings-store.ts`, ADR 0015): 5.2 adds *start in* first; *Workflow plugin* goes
    after it.
  - The adapter's `index.ts`: 2.11 owns it (status line, `PreCompact`); 5.3 adds only what `--plugin-dir` needs.
  - ADR 0003: T1-10 amends it first; 5.3's note comes after.
  - The e1 harness's `checks.ts`, `scenarios.ts`, `checks-run.ts`: `plugin-loads` and `plugin-survives` after
    T1-10's, T2-18's and 2.11's checks.
  - `src/shared/api.ts`, `src/preload/`, `src/main/index.ts`: 5.3's calls in a block at the end.
  - `docs/guide.md` and the README: a section of 5.3's own.
- **This repo's `.claude/commands/` stay as they are** (maintainer).
- **Other sprints' tests that drive what 5.3 reshapes:** none moved. *Workflow plugin* is added under *Plan* on the
  repo's page, below 5.1's *Plan source* and 5.2's fields; 5.1's and 5.2's e2e tests of those fields keep their
  selectors. Any e2e test that reads a session's `claude` arguments (the fake `claude`'s log) sees no change while the
  setting is off, its default.
- **5.2 types the plugin's form:** 5.2 builds the typed prompt in main (`startPrompt(item, { commandPrefix })` in
  `src/main/plans/start.ts`), bare by default; 5.3 passes `canopy:` when the repo's *Workflow plugin* is on, in the
  merge (agreed with 5.2, 2026-12-08).
- **`repos.json` with 5.2:** both add optional per-repo fields at version 4, with no version change: 5.2
  `setupScript` and `startIn`, 5.3 `workflow` (agreed with 5.2). 5.2 also adds a `ready` block to the adapter
  (`adapter.ts`, `index.ts`) and a `ready-after-trust` check; 5.3 keeps both beside its own blocks.

## Open questions

- **Updating a repo's plan format** when the plugin's commands change it: the plugin follows `docs/plan-format.md`,
  so a format change bumps ADR 0018 first.

## Log

- 2026-12-08 — planned; seed: the plans brief, step 3. Chosen in planning (maintainer): all eight commands go into
  the plugin; this repo keeps its own commands in 5.3. `claude --help` on 2.1.339 lists `--plugin-dir`, repeatable.
- 2026-12-08 — opened (planned 2026-12-08), in worktree mode, beside T1-10, T2-18, 2.11, 2.13 and 5.2.
- 2026-12-08 — **P1 trial**, real `claude` 2.1.339 (Haiku), a throwaway plugin named `canopy` with two commands
  (`trial-hello`, and a `sprint-start` that clashes with a trial repo's own) and one skill, loaded with
  `--plugin-dir`. About a dozen short turns and one `/compact`.
  - **Loads with no prompt of its own:** the only prompt was the new folder's usual trust prompt. The user's own
    plugins still load (a built-in plugin's skill in the `/` list; a plugin's MCP server in `/mcp`), and so do their
    MCP servers (`/mcp`: claude.ai connectors and local servers, all listed).
  - **Names:** every plugin command and skill is listed as `/canopy:<name>`. Typed with arguments and sent, a bare
    `/sprint-start 9.9 some-slug` is "Unknown command" in a repo with no command of that name, and runs the
    **repo's own** command in a repo that has one; `/canopy:sprint-start 9.8` runs the plugin's in both, with `9.8` as
    its arguments. A bare name *without* arguments only seemed to work: the `/` list highlighted `/canopy:…` and Enter
    took it. So the plugin's form is `/canopy:<command>`, and 5.2's typed prompt uses it (told 2026-12-08).
  - **Survives** `/clear`, `/compact`, `/resume <id>` and a relaunch with `--resume <id>` (with `--plugin-dir`, as
    Canopy passes it): after each, the `/` list still had all three and a plugin command ran. After `/compact`
    Claude Code printed "Skills restored (canopy:trial-hello)": it keeps a command as a skill too.
  - **Commands or skills:** both looked and ran the same. Settled (maintainer): **skills**, Claude Code's current
    form, which can carry supporting files and be kept from running unasked. **The name** (maintainer): `canopy`.
- 2026-12-08 — a second look (no tokens): `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_SKILL_DIR}` are filled in inside a
  skill's text, so the eight skills share one `reference/conventions.md`. With Canopy's plugin loaded, `/skills`
  lists 8 more (`canopy:<name>`; the four with `disable-model-invocation` as "user-only") and `/mcp` the same servers.
- 2026-12-08 — told 5.2 the prefixed form; 5.2 builds its prompt in main with a `commandPrefix` 5.3 fills in, and
  both keep `repos.json` at version 4 with optional fields (*Parallel work*). T1-10 merged into `main` (#28): to be
  brought in once this branch has commits (nothing is committed yet).
- 2026-12-08 — **correction, from `pnpm e1 checks`' first `plugin-loads` run:** a bare **skill** name with arguments
  reaches the plugin's skill when the repo has nothing of that name (`/solo 9.9` ran it; Claude Code rewrote
  `/trial-skill 2.2` to `/canopy:trial-skill 2.2`). Only a plugin's old-style `commands/` file was "Unknown command",
  which is what the opening trial had tested. A repo's own command still wins over a bare name, and the prefixed form
  always reaches the plugin, so 5.2's prefixed prompt stands (5.2 told). The check records the bare skill as a WARN
  if it changes, since nothing relies on it. The run: both checks PASS, 14 skills without the plugins and 24 with
  (10 added), 30 MCP servers either way.
- 2026-12-08 — **P3 checklist**, each of this repo's commands against the plugin's skill. Every skill first reads
  `reference/conventions.md`: the repo's own `CLAUDE.md`, `AGENTS.md` and `CONTRIBUTING.md` win; the rules a skill
  needs (default branch, the check, CI, commit format, who pushes and merges, merge style, decision records, briefs
  folder, public or not) are looked up there, else proposed from the repo, asked once, and offered for its
  `CLAUDE.md`. New with no counterpart here: that file, a summary of the plan format, and a sprint template for repos
  without one.
  - `task` — **kept:** which branch, `add` routing, ids never reused, `update`, `done`, `close` (pre-flight, bring the
    default branch in, evidence, draft PR, the row's own commit, merge only when asked), `list` across branches.
    **Generalised:** `main` → the default branch; `pnpm ci:local` → the repo's check; `pnpm install` → the package
    manager's; "CI once" → mark ready when the repo's CI runs on ready PRs; `--merge` → the repo's merge style; the
    `Source` and `Due` columns → the repo's other columns; a phase with no tasks table gets one. **Left to the repo:**
    the Markdown-only push rule, looking at a UI change in the built app, the dated rules.
  - `sprint-plan` — **kept:** all nine steps, Testing carrying a brief's criteria, a trial before asking about an
    external tool. **Generalised:** ADRs → decision records when the repo keeps them; `pnpm check` → the repo's
    check; the template → the repo's, else the plugin's. **Left:** the dated attributions.
  - `sprint-start` — **kept:** all steps (2a renumbered 3), planned-sprint start, worktree mode, Parallel work naming
    the tests another branch drives. **Generalised:** Node, pnpm and `claude --version` → the versions and CLIs the
    repo pins; spikes → a throwaway prototype outside the repo. **Left:** the UI spike as static HTML with
    Playwright, "an item that moves something between two parts of the window".
  - `sprint-resume` — **kept:** all six steps. **Generalised:** `main` → the default branch; ADRs → decision records.
  - `sprint-close` — **kept:** all fourteen steps, the mergeable check before CI, nothing silently dropped.
    **Generalised:** `pnpm ci:local` → the repo's check; CI once on ready → when the repo's CI runs so; ADRs →
    decision records; the public-content scan → a content scan, the more so when public; "ADRs written" → "Decisions
    recorded". **Left:** licence notices in `out/`, ticking the CI box in its own commit, the Markdown-only push rule.
  - `interview` — **kept:** all eight steps. **Generalised:** the design brief → any product brief; ADRs → decision
    records; `docs/research/briefs/` → the repo's briefs folder, that by default.
  - `commit-message` — **kept:** the process, the scan's lists, `git commit -F <file>`. **Generalised:** the prefixes
    in `CONTRIBUTING.md` → the repo's list, else conventional prefixes and the plan's; the Co-Authored-By line → any
    trailer the repo or harness asks for.
  - `worktree` — **kept:** ids, branches and folders, `list`, setup steps 1–8, working a task in its worktree,
    `remove`. **Generalised:** `pnpm install --frozen-lockfile` → the repo's install, frozen; the shared-files rows for
    `src/shared/api.ts` and the preload → "files every branch adds to"; the Electron app's single instance → ports
    and app data folders; `../canopy-2.9` → `../app-2.9`. **Left:** `pnpm e2e`'s hidden window and data folder.
- 2026-12-08 — a smoke run of a real skill ahead of the manual check: a throwaway repo with a small roadmap in the
  format and a `CLAUDE.md` naming its check, then `claude -p "/canopy:task add a --name flag …" --plugin-dir plugin`
  (Haiku). It added `T1-2` (⚪, a concrete next step) to phase 1's tasks, read the id from every branch, committed
  nothing, and said what it took the request to mean. Canopy's parser reads the result with no problems.
- 2026-12-08 — `pnpm dist`, then `pnpm e2e:packaged`: `Resources/plugin/` holds the manifest, README, reference and the
  eight skills, and all 22 end-to-end tests pass against the packaged app, `workflow-plugin.spec.ts` among them
  (its fake `claude` names the plugin from the copied manifest). `pnpm ci:local` passes: 539 unit tests, 22
  end-to-end.
- 2026-12-08 — the manual checks are deferred until 5.3 is on `main`, as T5-2 (maintainer). Committed, pushed, and a
  draft PR opened; it waits for T1-10, T2-18, 2.11 and 5.2 to merge, then brings `main` in.
- 2026-12-08 — the built app, hidden, with the fake `claude`: *Workflow plugin* under *Plan* on the repo's page, the
  note after a change, and the box still on after switching to the session and back (screenshots, not kept).
- 2026-12-08 — T1-10 (#28), T2-18 (#27) and 2.13 (#31) merged; `main` brought in with a merge (conflicts in ADR 0003,
  the e1 harness's `checks.ts` and the roadmap, each side kept). `pnpm ci:local` passed: 547 unit tests, 22 end-to-end.
  CI on demand ([run](https://github.com/eyalalon171/canopy/actions/runs/48082499585)) passed on Ubuntu and macOS,
  the macOS job after a re-run: its first attempt sat queued with no cause found.
- 2026-12-08 — **merge order changed** (maintainer): 5.3 closes and merges ahead of 2.11 and 5.2, which bring `main` in
  and resolve their overlaps with it at their own merges; 5.2 passes `canopy:` to `startPrompt` itself when the repo's
  *Workflow plugin* is on (both told).
- 2026-12-08 — the ready PR's Release dry run failed on Linux in `terminal-links.spec.ts:164` (a shell path's hover
  tip empty), a test 5.3 doesn't touch: the flake [T2-22](../../roadmap.md#2--workspace) already records from v0.2.0's
  Release run. The failure went unseen while the watch followed CI alone, until its slowest job ended. The maintainer
  asked for a lasting fix, so `/sprint-close` and `/task close` (and the plugin's `sprint-close` and `task`) now watch
  every run on the head commit job by job, reporting each job as it ends. Re-run (attempt 2), the Linux build passed;
  T2-22 notes the second occurrence.
- 2026-12-08 — 2.11 was marked ready too and merged first (#29, maintainer's call), so `main` came in again: conflicts
  in the README, `src/shared/api.ts`, the preload, `src/main/index.ts`, the e1 harness's `checks.ts`, `checks-run.ts`
  and fixture, and the roadmap's Changelog, each resolved by keeping both sides (2.11's blocks first, then 5.3's).

## Close

- **Outcome:** Canopy ships a Claude Code plugin named `canopy` ([`plugin/`](../../../plugin/)): the eight
  plan-keeping steps as generic skills (`/canopy:task`, `/canopy:sprint-plan`, `/canopy:sprint-start`,
  `/canopy:sprint-resume`, `/canopy:sprint-close`, `/canopy:interview`, `/canopy:commit-message`, `/canopy:worktree`),
  sharing one `reference/conventions.md` that reads the repo's own rules first. A per-repo *Workflow plugin* setting
  (off by default, under *Plan* on the repo's page) starts that repo's new and reopened sessions with
  `--plugin-dir <Canopy's plugin>`, added by the Claude adapter beside `--settings`; nothing is written to the repo or
  the user's Claude Code settings. The packaged app carries `plugin/` outside the asar. `pnpm e1 checks` gains
  `plugin-loads` and `plugin-survives`. This repo keeps its own `.claude/commands/`. PR
  [#30](https://github.com/eyalalon171/canopy/pull/30).
- **Tests:** `pnpm ci:local` passes at the close: 547 unit tests, 22 end-to-end (among them
  `e2e/workflow-plugin.spec.ts`); after 2.11 came in, 567 and 23. `pnpm dist` + `pnpm e2e:packaged`: 22 pass,
  `Resources/plugin/` complete. `pnpm e1 checks --only plugin-loads,plugin-survives` PASS with the real `claude`
  2.1.339 (the bare skill name a WARN-if-changed). CI on PR [#30](https://github.com/eyalalon171/canopy/pull/30):
  [run](https://github.com/eyalalon171/canopy/actions/runs/48088269076) passed on Ubuntu and macOS when it was marked
  ready, and on demand after 2.11 came in, [run](https://github.com/eyalalon171/canopy/actions/runs/48096912427), on
  both again. The Release dry run ([run](https://github.com/eyalalon171/canopy/actions/runs/48088269080)): Linux passed
  on its re-run (T2-22's flake the first time); macOS passed on attempt 3, after GitHub cancelled attempt 2 with no macOS runner free.
- **Manual verification:** deferred until 5.3 is on `main` (maintainer), as
  [T5-2](../../roadmap.md#5--plans). Looked at in the built app, hidden, with the fake `claude` (Log).
- **ADRs written:** none new. Amended: 0003 (`--plugin-dir` beside `--settings`), 0015 (the per-repo `workflow`
  field), 0016 (`plugin/` in `extraResources`). The plans brief's decision 10 gains a dated note: the name, skills,
  and the `/canopy:<name>` form decision 9 types when the setting is on.
- **Retro:**
  - *Surprised us:* the opening trial tested a plugin's old-style `commands/` and concluded a bare name never reaches
    a plugin; skills do when the repo has nothing of that name. The e1 check, written in the same sprint, caught it,
    and 5.2's prefixed prompt stood. Optional new `Repo` fields with no `repos.json` version bump kept the parallel
    branches' fixtures from breaking.
  - *Durable (maintainer):* `CLAUDE.md` → *Working together*: a trial uses the exact form being shipped, not a
    stand-in. `CLAUDE.md` → *Where things go*: a change to `.claude/commands/` is weighed for `plugin/`'s skills,
    and the reverse. Both applied in this close.
- **Deferred:** the manual checks → T5-2 (added at the opening). Moving this repo from `.claude/commands/` onto the
  plugin → the Deferred table, triggered once the plugin has been lived with in another repo (P5).
- **Deviations:**
  ```yaml
  - action: reorder
    target: 5.3 workflow-plugin, 5.2 start-from-plan
    change: 5.3 merges after 2.11 and before 5.2 instead of last; 5.2 brings main in, resolves its overlaps with 5.3, and passes `canopy:` to its typed prompt when Workflow plugin is on
    rationale: 5.3 was finished and green while 5.2 was still open; 2.11 was ready at the same time and merged first (maintainer, 2026-12-08)
  - action: reshape
    target: Deferred — "Extracting the workflow commands into a shared plugin"
    change: done in 5.3; the row becomes "Moving this repo's own commands onto the canopy plugin", triggered once the plugin has been lived with in another repo
    rationale: P5 kept this repo on its own commands for now (maintainer)
  ```
- **Next hint:** 5.2 brings `main` in and wires `commandPrefix: 'canopy:'` from `repos.workflow(repoPath)`; then T5-2.

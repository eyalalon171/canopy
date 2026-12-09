---
sprint: "5.8"
phase: 5
title: Issues in Plans
status: planned
planned: 2026-12-09
opened:
closed:
branch: sprint-5.8-issues
base:
depends_on: []
touches:
  - src/main/issues/
  - src/main/plans/
  - src/main/settings-store.ts
  - src/main/repo-store.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/PlansView.tsx
  - src/renderer/src/plans-view.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/styles.css
  - e2e/plans.spec.ts
  - e2e/fake-agent/
  - .claude/commands/task.md
  - plugin/skills/task/
  - docs/plan-format.md
  - docs/adr/
  - CLAUDE.md
  - README.md
issues: []
---

# Sprint 5.8 — Issues in Plans

- **Phase:** 5 — Plans
- **Artifact:** an *Issues* section in each repo's *Plans* view, read through the user's own `gh` or `glab` once the
  repo's *Issues* setting is on, linked both ways with the plan's rows, with *Add to plan* on each issue
- **Goal:** the maintainer triages a repo's open issues from *Plans* and schedules one into the plan without leaving
  Canopy.
- **Seed:** [the issues brief](../../research/briefs/issues-design-brief.md) (2026-12-09)

## Plan

- [ ] **P1 Trial at the opening** (`CLAUDE.md`: trial while planning, the exact form shipped): the real `gh` and
  `glab` on a GitHub repo and a GitLab repo: the arguments and JSON fields for open issues (number, title, labels,
  assignees, created time, URL); what each prints when missing, logged out, or offline; how `origin` names the host
  for a self-hosted GitLab. Recorded in the Log; the e2e fakes replay what it measured
- [ ] **P2 Reading issues in main** (`src/main/issues/`): the host from `origin`; `gh` or `glab` run with fixed
  arguments, never through a shell, never a token read; open issues as a list; *missing*, *logged out* and
  *offline* as states, not errors; the last good list kept with its time
- [ ] **P3 The *Issues* setting**, per repo, off by default, beside *Plan source* (ADR 0015 amended); *Plans* suggests
  it for a repo whose `origin` is on GitHub or GitLab. Nothing runs for a repo with it off
- [ ] **P4 Freshness:** read when *Plans* opens, when the window regains focus and every 5 minutes while *Plans*
  shows; a refresh button
- [ ] **P5 The section in *Plans*:** every open issue, one line each (number, title, labels, assignee, age), as plain
  text; a filter box; a click opens the issue's URL through ADR 0019's rule; the state line (*missing*, *logged
  out* with the command that fixes it, *as of <time>* when offline)
- [ ] **P6 Links both ways:** an issue the plan names shows "→ <id>"; a task row whose *Source* names `#<n>`, and a
  sprint whose `issues:` lists it, show its state and link. `docs/plan-format.md` and ADR 0018 say a row names an
  issue only there
- [ ] **P7 *Add to plan*** on each issue: a session in the repo's folder with `/canopy:task add #<n>` typed (plugin
  on), `/task add #<n>` (the repo's own `task`), else the issue's title and URL; typed, never sent (5.5's rule)
- [ ] **P8 `/task add #<n>` reads the issue** through `gh` or `glab` and fills the row, its *Source* `#<n>`: in this
  repo's `.claude/commands/task.md` and the plugin's `task` skill (`CLAUDE.md`: a command change is weighed for its
  skill)
- [ ] **P9 A new ADR** for reading issues (the CLIs, the host, no token, what's kept, the schedule); `CLAUDE.md`'s
  product rules gain the issues read and `gh`/`glab` among what runs; the README says how to turn it on

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] Unit tests in `src/main/issues/`: the host from `origin` (GitHub, gitlab.com, a self-hosted GitLab, other); the
  CLI's JSON parsed; *missing*, *logged out* and *offline* from the CLI's measured output; no process started for a
  repo with *Issues* off
- [ ] `plans` tests: a row names an issue only in *Source*, a sprint only in `issues:`; a `#<n>` in *Next step* names
  nothing
- [ ] e2e (`plans.spec.ts`, a fake `gh` on `PATH` replaying P1's output): the section lists the issues; an issue the
  plan names shows "→ <id>"; a title with HTML and Markdown shows as the literal text; *Add to plan* types
  `/canopy:task add #<n>` with the plugin on, not sent
- [ ] **Brief criteria:**
  - a GitHub repo with *Issues* on (trial, real `gh`): every open issue listed within 3 s of opening *Plans*,
    matching `gh issue list --state open`;
  - a GitLab repo with *Issues* on (trial, real `glab`): the same, matching `glab issue list`;
  - a repo with *Issues* off: no `gh` or `glab` process started for it (a test);
  - the CLI missing or logged out: the section says so with the fixing command, no error dialog (a test);
  - offline after one good read: the last list stays, marked with its time (a test);
  - a task row naming an open issue, then the issue closed: the row shows it closed within one refresh (manual);
  - an issue title with HTML and Markdown: the literal text (e2e);
  - *Add to plan* with the plugin on: `/canopy:task add #<n>` typed, not sent (e2e)

### Manual verification
- [ ] This repo with *Issues* on: the list matches GitHub's; a closed issue a row names shows closed after a refresh
- [ ] A GitLab repo with *Issues* on: the list matches GitLab's
- [ ] *Add to plan* on an issue, then Enter: `/task add` fills a row from the issue, its *Source* `#<n>`, and the issue
  then shows "→ <id>"
- [ ] `gh auth logout` (or a repo whose host isn't logged in): the section shows the command, no dialog

## Parallel work

Queued before 5.4 and can run beside it: it shares nothing with the session API. Overlaps **5.9 plan-init** in
`PlansView.tsx`, `plans-view.ts`, `src/shared/api.ts` and `e2e/plans.spec.ts`; if they run at once, 5.8 merges first
and each adds its `CanopyApi` calls in a block of its own.

## Log

- 2026-12-09 — planned; seed: docs/research/briefs/issues-design-brief.md.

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

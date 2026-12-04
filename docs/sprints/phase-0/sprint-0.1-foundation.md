---
sprint: "0.1"
phase: 0
title: Foundation
status: closed               # planned (by /sprint-plan) · in-progress · closed
planned:
opened: 2026-12-04
closed: 2026-12-04
branch: sprint-0.1-foundation
base: main
depends_on: []
touches: ["/ (root files)", ".claude/commands/", ".github/", "docs/", "package.json + toolchain config"]
---

# Sprint 0.1 — Foundation

- **Phase:** 0 — Foundation
- **Artifact:** a public repo a stranger can read and contribute to, a maintainer workflow that runs (commands,
  roadmap, sprints, ADRs), and a TypeScript toolchain with green CI — no app code yet.
- **Goal:** everything Phases 1–4 build on is in place, and sprint 0.2 (the E1 status-detection spike) is planned.
- **Seed:** [`docs/research/briefs/canopy-design-brief.md`](../../research/briefs/canopy-design-brief.md) (D10–D13,
  Touchpoints, Roadmap implications).

## Plan

### Public-facing
- [x] **P1** `LICENSE` — MIT, copyright holder as decided (see Open questions).
- [x] **P2** `README.md` — what Canopy is, the problem, planned features, status (pre-alpha: nothing to install
  yet), links to the brief, roadmap and CONTRIBUTING, license.
- [x] **P3** `CONTRIBUTING.md` — how to propose work (issue first for anything non-trivial), dev setup, `pnpm check`,
  commit prefixes, PR flow, where the roadmap and ADRs live; `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1);
  `SECURITY.md` (report privately via GitHub's private vulnerability reporting).
- [x] **P4** `.github/`: issue templates (bug, feature) and a PR template that asks for the linked issue and how it
  was tested.

### Maintainer workflow
- [x] **P5** `CLAUDE.md` — repo map, where things go, branches and worktrees, commit rules (brief D12), carried
  lessons, working together.
- [x] **P6** `docs/roadmap.md` — phases 0–4 from the brief, Execution queue, per-phase Sprints and Tasks tables,
  Changelog; this sprint 🟡.
- [x] **P7** `docs/sprints/_template.md` — the code-project shape (Plan, Testing with automated + manual, Log, Close).
- [x] **P8** `.claude/commands/` — `interview`, `sprint-plan`, `sprint-start`, `sprint-resume`, `sprint-close`,
  `sprint-worktree`, `commit-message`, `task`, adapted to a code project:
  - "the maintainer", not a name; Claude commits only when asked (any branch, `main` included);
  - sprints merge through squash-merged PRs, so "unmerged" means a `sprint-*` branch whose PR isn't merged
    (`gh pr list --state merged --head <branch>`), not `git branch --no-merged`;
  - ADRs are read in step "read context" and written when a sprint makes an architectural decision;
  - `sprint-start` keeps the work repo's *spike before deciding* and *environment readiness* steps;
  - none of the rules specific to the project they came from (its sources, message privacy, entity pages).
- [x] **P9** `docs/adr/` — `README.md` (index + when to write one), `template.md`, and:
  0001 record architecture decisions · 0002 Electron + TypeScript (D7) · 0003 per-session hook injection
  (*proposed*, until E1) · 0004 agent adapter boundary (D9) · 0005 worktree removal safety (D5).

### Toolchain
- [x] **P10** pnpm + TypeScript (strict) + ESLint + Prettier + Vitest at the root; Node version pinned
  (`.nvmrc`, `engines`); one placeholder module with a test; `pnpm check` runs typecheck, lint, format check and
  tests, and passes.
- [x] **P11** GitHub Actions CI: on PRs and pushes to `main`, runs `pnpm check` on Ubuntu (macOS added when
  Electron lands in Phase 1). Green on this sprint's PR.

### Next
- [x] **P12** Sprint 0.2 (E1 status-detection spike) planned with `/sprint-plan` — the first real run of the new
  commands; its file carries the E1 criteria from the brief verbatim.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR. *(local and [CI on #1](https://github.com/eyalalon171/canopy/pull/1), 2026-12-04)*

### Manual verification
- [x] The maintainer reads README and CONTRIBUTING as a stranger would: clear what Canopy is and how to help.
- [x] In a fresh Claude session on this branch: `/task list` reads the roadmap, and `/sprint-resume 0.1` finds this
  sprint.

## Open questions

- **Copyright holder in `LICENSE`:** "Eyal Alon" (recommended; your name is on every commit anyway) or "The Canopy
  authors".
- **Code of Conduct:** Contributor Covenant (recommended; GitHub's community checklist expects one) or none for now.

## Log

- 2026-12-04 — opened; seed: canopy design brief. Commands written by hand from the maintainer's existing set, since
  Canopy has none until P8.
- 2026-12-04 — open questions settled: copyright "Eyal Alon"; Code of Conduct yes (Contributor Covenant 2.1, contact
  through the maintainer's GitHub profile).
- 2026-12-04 — P1–P10 written. Toolchain versions, and why not the newest:
  - **pnpm 11.29.0**, not 12: pnpm 12 ships native binaries and fails to start under Corepack ("Cannot find module
    …/bin/pnpm.cjs").
  - **TypeScript 6.0**, not 7: typescript-eslint 8.74 supports TypeScript `<6.1`.
  - ESLint 10 (flat config with `defineConfig`, `strictTypeChecked`), Prettier 3 (Markdown excluded: tables are
    wrapped by hand), Vitest 5, Node 24 LTS in `.nvmrc`.
- 2026-12-04 — P11 workflow written (`.github/workflows/ci.yml`, Ubuntu, `pnpm check`); green-on-PR pending the push.
- 2026-12-04 — PR #1 opened; CI green on its first run (24 s).
- 2026-12-04 — P12: sprint 0.2 planned following `sprint-plan.md` by hand (the new commands load in the next
  session); roadmap rows link it.

## Close

- **Outcome:** the repo is ready for contributors to read: license, README, CONTRIBUTING, Code of Conduct, SECURITY,
  templates; `CLAUDE.md`, roadmap, sprint template and eight commands; ADRs 0001–0005; TypeScript toolchain and CI.
  [PR #1](https://github.com/eyalalon171/canopy/pull/1). Repo settings applied at close: private vulnerability
  reporting, Dependabot alerts and security fixes, a *Protect main* ruleset (no force-push, no deletion), description
  and topics, Wiki and Projects off, rebase merging off, PR title as the merge commit title. Secret scanning and push
  protection were already on.
- **Tests:** `pnpm check` passes locally; CI green on PR #1.
- **Manual verification:** both confirmed by the maintainer (README and CONTRIBUTING read as a stranger; `/task list`
  and `/sprint-resume 0.1` work in a fresh session).
- **ADRs written:** 0001, 0002, 0003 (Proposed until E1), 0004, 0005.
- **Retro:** nothing to change in how the sprint ran. Two decisions made at close:
  - **Merge style:** sprint PRs get a merge commit (keeping their per-area commits), contributor PRs are squashed;
    applied to `CLAUDE.md`, CONTRIBUTING, `sprint-start`, `sprint-close`, `sprint-worktree`, `commit-message`.
  - **Public-content scan at close:** keep scanning before publishing — for anything sensitive, not only private
    names (a scan during this sprint caught a private project name in this file). Added to `/sprint-close` step 7.
- **Deferred:** none.
- **Deviations:**
  ```yaml
  - action: none
    target:
    change:
    rationale: Phase 0 continues with 0.2 as planned; the merge-style change is process, recorded in CLAUDE.md.
  ```
- **Next hint:** start 0.2 with `/sprint-start 0.2`; settle its two open questions (model cost, light-state
  meanings) first.

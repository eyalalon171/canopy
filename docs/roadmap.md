# Roadmap

The single source of truth for the plan. Where things go is in [`CLAUDE.md`](../CLAUDE.md#where-things-go); the
design behind it is the [design brief](research/briefs/canopy-design-brief.md).

Status: ⚪ planned · 🟡 in progress · 🟢 done · ⏸ on hold · ✖ dropped.
Task ids: `T<phase>-<n>`, never reused. Sources: `#<issue>`, `brief <section>`, `sprint <id>`, `maintainer` (told in
a session).

## Phase overview

| # | Phase | Ships | Done when | Status |
|---|---|---|---|---|
| 0 | Foundation | Public-repo files, maintainer workflow, toolchain and CI; the status-detection spike (E1) | E1 has a verdict; a stranger can read the repo and contribute | 🟡 |
| 1 | Radar | Electron shell; repos; start sessions in the repo folder or a new worktree; session list with status lights; per-session Claude terminal; notifications, Dock badge, mute; reopen with `--resume` after restart | The maintainer stops opening VS Code windows to run sessions | ⚪ |
| 2 | Workspace | File tree, editor (Monaco), git panel, extra terminals, Open in VS Code | The maintainer stops opening them to look at the work | ⚪ |
| 3 | Worktree lifecycle | Per-repo setup script, squash-aware merge detection, safe removal with carry-over (ADR 0005) | Worktrees are created and removed without leaving Canopy | ⚪ |
| 4 | Public release | Builds, docs, screenshots, name check | A stranger can install Canopy and start a session from the README | ⚪ |

## Execution queue

The order sprints are worked in. Parallel sprints are fine; this is priority, not a lock.

| # | Sprint | Status | Notes |
|---|---|---|---|
| 1 | [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | Repo files, commands, roadmap, ADRs 0001–0005, toolchain, CI |
| 2 | [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟡 | E1: can hooks injected per session report every state within 2 s? Criteria in the brief; depends on 0.1 |
| 3 | Phase 1 sprints | ⚪ | Split when 0.2 closes |

## Phases

### 0 — Foundation

| Sprint | Status | Focus |
|---|---|---|
| [0.1 foundation](sprints/phase-0/sprint-0.1-foundation.md) | 🟢 | LICENSE, README, CONTRIBUTING, Code of Conduct, SECURITY, GitHub templates; `CLAUDE.md`, roadmap, sprint template, adapted commands; ADRs 0001–0005; pnpm + TypeScript + ESLint + Prettier + Vitest; CI |
| [0.2 status-spike](sprints/phase-0/sprint-0.2-status-spike.md) | 🟡 | Pre-registered experiment E1 (brief): hook signals per state, the `AskUserQuestion` gap, `--settings` merge behaviour, stuck lights; verdict decides ADR 0003 |

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 1 — Radar

Sprints are split from the phase focus when 0.2 closes.

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 2 — Workspace

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 3 — Worktree lifecycle

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|

### 4 — Public release

**Tasks**

| Id | Task | Status | Source | Next step | Due |
|---|---|---|---|---|---|
| T4-1 | Check the name "Canopy" for clashes on GitHub, npm and Homebrew | ⚪ | brief, accepted defaults | Search before the first public build | |

## Deferred

Items the brief deferred, each with the trigger that brings it back. When a trigger fires, the item becomes a task or
a sprint here.

| Item | Trigger |
|---|---|
| Watching sessions started outside Canopy (read-only) | The maintainer still starts sessions elsewhere after Phase 1, or a contributor asks |
| Sessions surviving a Canopy restart (daemon or tmux) | A lost in-progress turn actually costs the maintainer work |
| Embedding real VS Code (openvscode-server) | The light workspace forces the maintainer back to VS Code for more than heavy edits, more than occasionally |
| Adapters for other agents | A contributor offers one |
| Windows support | A contributor takes it on |
| Signed and notarized macOS builds | Outside users ask for them |
| PR creation, rebase and conflict resolution in the git panel | Needed weekly in practice |
| Extracting the workflow commands into a shared plugin | The first time a command fix has to be applied by hand in two repos |

## Changelog

### 2026-12-04 — sprint 0.2 open
- no downstream changes; light-state meanings settled (see the sprint Log)

### 2026-12-04 — sprint 0.1 close
- no downstream changes

### 2026-12-04 — sprint 0.1 open
- add: roadmap created from the design brief; phases 0–4, sprints 0.1 (🟡) and 0.2 (⚪), task T4-1, deferred list

---
sprint: "<phase>.<n>"
phase: <phase>
title: <Title>
status: in-progress          # planned (by /sprint-plan) · in-progress · closed
planned:                     # YYYY-MM-DD, when /sprint-plan wrote it
opened: YYYY-MM-DD
closed:
branch: sprint-<phase>.<n>-<slug>
base: main                   # the branch it was cut from: main, or a sprint it depends on that hasn't merged yet
depends_on: []               # sprint ids whose work this one needs, e.g. ["0.2"]
touches: []                  # files or folders it expects to change, e.g. ["src/status/", ".claude/commands/"]
issues: []                   # GitHub issues this sprint closes, e.g. [12, 15]
---

# Sprint <phase>.<n> — <Title>

- **Phase:** <phase> — <phase name>
- **Artifact:** <the concrete thing that exists when this is done>
- **Goal:** <one sentence>
- **Seed:** <brief, ADR, roadmap task or issue that started this — optional>

## Plan

<!-- Each item independently checkable: "the session list shows a red light within 2 s of a permission prompt" —
     not "add status lights". If an item can't be made checkable, the scope is unclear: ask. -->

- [ ] **P1** <checkable item>

## Testing

<!-- Delete for doc-only sprints. -->

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] <specific tests that prove the Plan items>

### Manual verification
- [ ] <the maintainer does X, sees Y>

## Parallel work

<!-- Only when another sprint is open at the same time (always in worktree mode); otherwise delete this section.
     Which sprints this runs beside, what it stays out of, shared ports or local state. -->

## Open questions

<!-- Questions that can wait until they block a Plan item. Delete when empty. -->

## Log

<!-- Dated entries: what happened, decisions, findings, problems. -->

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

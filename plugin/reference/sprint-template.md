---
sprint: "<id>"                # <phase>.<n>, or deeper (2.4.1) when given
phase: <phase>
title: <Title>
status: in-progress          # planned · in-progress · closed
planned:                     # YYYY-MM-DD, when it was planned without starting
opened: YYYY-MM-DD
closed:
branch: sprint-<id>-<slug>
base: main                   # the branch it was cut from: the default branch, or a sprint it depends on
depends_on: []               # sprint ids whose work this one needs, e.g. ["0.2"]
touches: []                  # files or folders it expects to change, e.g. ["src/api/", "docs/guide.md"]
issues: []                   # issues this sprint closes, e.g. [12, 15]
---

# Sprint <id> — <Title>

- **Phase:** <phase> — <phase name>
- **Artifact:** <the concrete thing that exists when this is done>
- **Goal:** <one sentence>
- **Seed:** <brief, decision record, roadmap task or issue that started this — optional>

## Plan

<!-- Each item independently checkable: "the export finishes within 2 s for 10,000 rows" — not "make export fast".
     If an item can't be made checkable, the scope is unclear: ask. -->

- [ ] **P1** <checkable item>

## Testing

<!-- Delete for doc-only sprints. -->

### Automated tests
- [ ] <the repo's check> passes locally and in CI on the sprint PR
- [ ] <specific tests that prove the Plan items>

### Manual verification
- [ ] <the user does X, sees Y>

## Parallel work

<!-- Only when another sprint or task is open at the same time; otherwise delete this section.
     Which work this runs beside, what it stays out of, which shared files it owns, the merge order. -->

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

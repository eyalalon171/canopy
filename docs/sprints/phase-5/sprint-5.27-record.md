---
sprint: "5.27"
phase: 5
title: Record — one way to write what happened, bug classes with guards, and the plan kept small
status: closed
planned: 2026-12-18
opened: 2026-12-18
closed: 2026-12-18
branch: sprint-5.27-record
base: main
depends_on: []
touches:
  - plugin/reference/conventions.md
  - plugin/skills/record/SKILL.md
  - plugin/skills/task/SKILL.md
  - plugin/skills/sprint-close/SKILL.md
  - plugin/skills/batch/SKILL.md
  - plugin/skills/plan-batch/SKILL.md
  - plugin/skills/sprint-start/SKILL.md
  - plugin/README.md
  - src/main/workflow-plugin.test.ts
  - src/main/plans/canopy-format.test.ts
  - docs/plan-format.md
  - docs/adr/0018-plan-format.md
  - docs/guide.md
  - CLAUDE.md
issues: [224]
---

# Sprint 5.27 — Record — one way to write what happened, bug classes with guards, and the plan kept small

- **Phase:** 5 — Plans
- **Artifact:**
  - Recording rules in `plugin/reference/conventions.md` that every skill writing a row or a Changelog line follows:
    a row holds current state in about 300 characters, an event writes one Changelog line, a follow-up gives its
    evidence and class and is marked `⚪ unconfirmed` on one sighting, a closed follow-up starts with its outcome
    word, and a row that only waits on a condition goes to Deferred with its trigger.
  - A `/canopy:record` skill that applies those rules to an event outside a skill, and in a lead's batch sends the
    row change and the line to the lead instead.
  - A `## Problems` section in the plan format, one row per bug class with its guard, and the rule that a class's
    second follow-up is written with a guard row beside it.
  - The `batch` skill's close rotating the Changelog to its newest 25 entries and its retro counting follow-ups;
    `plan-batch` showing the trend, the classes and the ageing follow-ups.
- **Goal:** a bug class gets a guard the second time it shows up, each event is written once, and the plan a session
  reads holds current state, not history.
- **Seed:** the [follow-ups brief](../../research/briefs/followups-design-brief.md) (2026-12-18), decisions 1 to 10;
  [#224](https://github.com/eyalalon171/canopy/issues/224).

## Plan

- [x] **P1 The recording rules** in `conventions.md`, a section of their own that every skill points to (brief,
  decisions 1 to 5): a state cell replaced, never appended to, about 300 characters; one Changelog line per event
  under the day's entry of its plan; a follow-up's evidence (a test, a walk's step, a run), its class or "no class",
  and `⚪ unconfirmed` while it rests on one sighting; an outcome word first at close (`fixed`, `no change`,
  `not reproduced`, `duplicate of <id>`); a row that only waits on a condition written to `## Deferred` with its
  trigger. Each rule worded for any repo, with no name of this one.
- [x] **P2 `## Problems`** (decisions 6 and 7): `conventions.md` and `docs/plan-format.md` describe the section, a
  table of `Class` (a kebab-case slug), `Cause` (a sentence), `Guard` (its row's id, or none) and `Status`, and a
  follow-up naming its class in its `Source` cell as `class <slug>`. The rule: a follow-up that is its class's second
  is written with a guard row beside it (a test, a lint or one shared helper that would have caught the case), and
  `plan-batch` puts an open guard ahead of more fixes in its class. ADR 0018 is amended: two optional parts Canopy
  doesn't read, the section and the Changelog archive file (P5); plan format v1 is unchanged.
- [x] **P3 *Plans* reads a roadmap with `## Problems` as it did**: a unit test in `canopy-format.test.ts` gives the
  parser a roadmap with the section between `## Deferred` and `## Changelog` and checks the phases, tasks, Deferred
  and the first five Changelog entries read the same as without it, and no problem row reads as a task.
- [x] **P4 `/canopy:record`** (`plugin/skills/record/SKILL.md`, decision 1), invocable by a session and by other
  skills and commands, not only as a first command: given an event in a sentence with its ids, it finds the plan and
  the row (a keyed plan's too), replaces the row's state cells, writes one Changelog line, adds a row through
  `/canopy:task` for what is now owed, names a class or asks for one when the event is a fault, and in a lead's batch,
  run by a worker, sends the row change and the line to the lead and writes nothing. `workflow-plugin.test.ts`'s
  list of skills gains `record`, and `plugin/README.md` and `docs/guide.md` list it.
- [x] **P5 The skills follow the rules**: `task` (`add`, `done`, `close`) and `sprint-close` write rows and lines by
  P1, a closed follow-up with its outcome word; a worker's end message (`task` and `sprint-close`'s batch sections)
  gives each follow-up's evidence, class and whether it is unconfirmed; `batch`'s step 4 close moves Changelog entries
  past the newest 25 to an archive file beside the roadmap (`changelog-archive.md`, unless the repo's rules name
  another), newest first, in the lead's same commit.
- [x] **P6 The retro counts** (`batch`'s step 8, decision 10): follow-ups added in the batch by source (worker, gate,
  walk, retro) and by class, the repeats, the guards added, and the outcomes of the follow-ups closed in it, with
  `no change`, `not reproduced` and `duplicate` counted as false positives; and once for each follow-up passed over in
  3 batches, the user's choice to schedule, defer or drop it (decision 8).
- [x] **P7 `plan-batch` shows them**: open follow-ups over the last five batches (from the retros' counts where the
  repo keeps retros, else from the Changelog and its archive), `## Problems` with each open guard, and the ageing
  follow-ups, on the page and in the reply.
- [x] **P8 The seed for the lead**: the end message gives the lead the eight classes of the brief's *Terrain* as
  `## Problems` rows, each with its slug, cause and open rows, for the lead's plan branch (the roadmap is the lead's
  in a batch), and `CLAUDE.md` → *Where things go* names where a bug class and an archived Changelog entry go.

## Testing

### Automated tests

- [ ] The batch's train gate passes with this branch in it (`docs/workflow.md` → *batch*); the worker runs the
  typecheck, lint, a format check and `vitest related` on every changed file.
- [x] `canopy-format.test.ts`: a roadmap with `## Problems` reads as one without it (P3), run once with the parser's
  section list changed to read `Problems` as tasks, and failing.
- [x] `workflow-plugin.test.ts`: `record` listed, and `/canopy:recor` offered `record` as the nearest name (P4).

### Manual verification

- [x] Before the merge, in a session started with `claude --plugin-dir <worktree>/plugin` in a throwaway repo under
  `canopy-e1/` with a plan: `/canopy:record "a reply came to T1-2's question; a fix for the export is now owed"`
  replaces T1-2's state cells, writes one Changelog line under today's entry, and adds one ⚪ row for the fix with its
  evidence, and nothing else changes (`git diff`) — #224's *done when*.
- [x] In the same repo, `/canopy:task close` on a follow-up writes its outcome word first, and `/canopy:task add` of
  a second follow-up in a class already in `## Problems` adds a guard row beside it.
- [ ] In the batch's walk, after the merge: a worker running `/canopy:record` in a semi-auto batch sends the lead its
  row change and line, and the roadmap on its branch is unchanged.
- [ ] After the close, the brief's *Recording* criteria are read at each of the next three batches' retros: every new
  follow-up with evidence and a class or "no class", no event written twice, no class at a third row without a guard,
  open follow-ups flat or falling, false positives reported. These don't hold the sprint's close.

## Parallel work

In Session 1's batch of 2026-12-18 (semi-auto), approved by the user at the batch's start; this sprint is 10th in the
train, its lead's `plan-2026-12-18` last. The boundary, as the start prompt gave it:

- **Scope:** the Plan above, P1 to P8, and `touches`; the `CLAUDE.md` addition P8 plans (*Where things go*) is in it.
- **The roadmap is the lead's:** this branch writes no `## Problems` row and moves no Changelog entry. The end message
  gives the lead P8's seed (the eight classes as `## Problems` rows, each with slug, cause and open rows), which the
  lead puts on its plan branch with T5-144's migration, and this sprint's row text, one Changelog line, the manual
  check and the follow-ups as rows with no ids, each with what was seen and where.
- **A chain with 5.28 skills-any-repo**, which edits `conventions.md`, the `task`, `sprint-close`, `batch` and
  `plan-batch` skills and `CLAUDE.md` after this one, and merges this branch's pushed head before its *ready*. This
  branch tells 5.28's session with `message` each time its head is pushed, and at its *ready*. 5.28 declares its own
  `merge_after`; this branch merges after nothing.
- **Other branches in the batch** (T4-63, T4-64, T7-52, T7-53, T7-51, T5-142, T5-140, T5-143, T4-68) touch none of
  this sprint's files as of the opening; T5-140's `worktree` skill is outside `touches`.
- **The manual check before the merge** runs in a session started with `claude --plugin-dir <this worktree>/plugin`
  in a throwaway repo under the e1 harness's `canopy-e1/`, its name starting with a letter no other walk repo uses;
  the worker check that needs the batch's walk waits for it (T4-69).
- **E2e:** `e2e/workflow-plugin.spec.ts`.
- **Close:** every heavy run (typecheck, lint, vitest, e2e, build, an app launch) goes through
  `lockf -k /tmp/canopy-batch-8.lock <command>`, one at a time; `pnpm typecheck`, `pnpm lint`,
  `pnpm exec prettier --check` and `pnpm exec vitest related --run` on every changed file (Markdown, fixtures and JSON
  included), then the e2e spec above; never `pnpm check`, `ci:report` or `ci:local`. Then commit, push, the draft PR
  and `gate` with `kind: check` on the pushed head. A test that fails in these runs is this branch's until it fails
  without the change.

## Open questions

- ~~`/canopy:record`'s arguments~~ — settled at the opening (2026-12-18): a free sentence with its ids, as the brief's
  accepted default says (`/canopy:record` takes a sentence and ids, and asks only when the row or plan can't be
  found). Its `argument-hint` is `"<what happened, in a sentence, with its ids (T1-2, 2.4, ops-T1-3)>"`, which reads
  like the other skills' hints in the session API's list.

## Log

- 2026-12-18 — planned; seed: the [follow-ups brief](../../research/briefs/followups-design-brief.md), decisions 1
  to 10.
- 2026-12-18 — opened (planned 2026-12-18), in Session 1's batch, 10th, a chain with 5.28; the argument
  question settled: a sentence with its ids.
- 2026-12-18 — P1 to P8 written: the recording rules, `## Problems` and the archive in `conventions.md`
  (*Recording what happened*); `/canopy:record`; `task`, `sprint-close`, `batch` and `plan-batch` following them;
  `docs/plan-format.md` and ADR 0018 noted (two parts Canopy doesn't read, v1 unchanged); `CLAUDE.md` → *Where
  things go*. P3's test, run with the parser changed so an unknown second-level heading keeps the section before it
  (`## Problems` then read as Deferred, the realistic regression), fails both its cases; a parser reading the section
  as a phase's tasks would read nothing, since no `### <n> — <name>` heading is in it, so that change can't fail it.
- 2026-12-18 — `## Problems` and *Plans*' own *problems* (rows it couldn't read) share a word; `docs/plan-format.md`
  says they differ, and the brief's name is kept.
- 2026-12-18 — the manual checks before the merge, in a throwaway repo `q527-record` under `canopy-e1/` (a plan of
  four tasks, one class in `## Problems`), each a `claude -p` session with `--plugin-dir <this worktree>/plugin`,
  Sonnet, `CANOPY_*` unset, `~/.claude.json`'s keys the same before and after. `/canopy:record` (#224's example):
  T1-2's state cells replaced, one line under a new day's entry, one ⚪ row for the fix with its source and `no
  class`, nothing else in `git diff` — pass. `/canopy:task add` of a second `csv-quoting` follow-up: written `⚪
  unconfirmed` with its evidence, a guard row beside it, the class row naming the guard — pass. `/canopy:task done`
  on the class's first row: `not reproduced` first — pass; `close` wasn't run, as the repo has no remote, and its
  step 6 says the same as `done`. The add showed the rule "a new entry when the day has none for this work" made a
  second entry for one day: the rule is now one entry a day (the top one when it is today's), and the done after
  it wrote under that entry.
- 2026-12-18 — the fresh read (`claude -p`, Haiku, read-only) answered its 11 checks from the right lines and found
  four conflicts: `sprint-start`, `sprint-close` and `batch` each opened an entry of their own against "one entry a
  day" (fixed: each writes under the day's entry, its title only when it is the day's first; `sprint-start` added to
  `touches`); `record`'s `<ids>` heading against `<title>` (fixed); `task add` making `## Problems` with no ask where
  `record` asks (fixed in `conventions.md`, both point there); and the five-line cap on a message between sessions
  against the workers' end messages, which predates this sprint (a follow-up).

## Close

- **Outcome:** the workflow plugin records each event once. `plugin/reference/conventions.md` → *Recording what
  happened* holds the rules (a state cell replaced, about 300 characters; one Changelog line per event under the
  day's entry; a follow-up's evidence, class and `⚪ unconfirmed`; an outcome word at close; a waiting row in
  Deferred), `## Problems` with the guard rule, and the Changelog archive past the newest 25. `/canopy:record`
  (`plugin/skills/record/SKILL.md`) writes an event outside a skill, or in a lead's batch sends it to the lead.
  `task`, `sprint-close`, `sprint-start`, `batch` and `plan-batch` follow the rules; `batch`'s close rotates the
  Changelog and its retro counts follow-ups and asks once about each ageing one; `plan-batch` shows the trend, the
  classes and the ageing. `docs/plan-format.md` and ADR 0018 name the two parts Canopy doesn't read; `CLAUDE.md` →
  *Where things go* names where a class and an archived entry go. P8's seed went to the lead in the end message.
- **Tests:** on the worker's side, each through the batch's lock: `pnpm typecheck` 0, `pnpm lint` 0,
  `pnpm exec prettier --check` on the 15 changed files 0, `pnpm exec vitest related --run` on them 0 (3 files, 75
  tests), `pnpm e2e e2e/workflow-plugin.spec.ts` 1 passed (4.8 s). P3's test fails both its cases with the parser
  changed (Log). The train's gate is the lead's.
- **Manual verification:** the two checks before the merge passed in `q527-record` (Log). The third, a worker's
  `/canopy:record` in a semi-auto batch, goes to the batch's manual-check row, walked after the merge (T4-69). The
  brief's *Recording* criteria are read at the next three batches' retros and don't hold this close.
- **Decisions recorded:** ADR 0018, noted 2026-12-18 (two optional parts Canopy doesn't read; format v1 unchanged).
- **Retro:** the plan's mutation for P3 ("read `Problems` as tasks") can't fail: a table under `## Problems` has no
  phase heading above it, so a parser reading it as a phase's tasks reads nothing. The run used the regression that
  can happen (an unknown heading keeping the section before it). The trials found what reading missed: "a new entry
  when the day has none for this work" gave one day two entries, which with a 25-entry archive would cut the
  Changelog to about a day and a half at this repo's pace. The fresh read found four conflicts, three fixed here.
  Durable candidates go to the lead's batch retro in the end message.
- **Deferred:** two follow-ups, sent to the lead as rows with no ids: whether a class and its guard stand once a
  row in it closes as a false positive; and the five-line cap on a message between sessions against the workers'
  end messages.
- **Deviations:**
  ```yaml
  - action: reshape
    target: sprint 5.27
    change: 🟢, its PR
    rationale: P1 to P8 done; the lead writes the row on its plan branch
  - action: add
    target: "## Problems"
    change: the eight classes of the brief's Terrain, with their guard rows (P8's seed, in the end message)
    rationale: the roadmap is the lead's in a batch
  - action: add
    target: phase 5 tasks
    change: two follow-ups (Deferred above), numbered by the lead
    rationale: found by the manual check and the fresh read
  ```
- **Next hint:** 5.28 merges this branch's pushed head before its *ready*, and moves the generic rules into the
  skills on top of these.

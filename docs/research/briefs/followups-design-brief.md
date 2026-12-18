# Follow-ups: how they are found, recorded and kept — design brief

- **Produced by:** `/canopy:interview`, 2026-12-17 to 2026-12-18, 4 rounds.
- **Subject:** how a batch's follow-ups are found (a worker's close, the train's gate, the walk, the retro), recorded
  (one write path; a row holds current state and the Changelog the history:
  [#224](https://github.com/eyalalon171/canopy/issues/224)) and kept (bug classes, ageing, counts, and the workflow
  rules that hold for any repo moved into the skills:
  [#164](https://github.com/eyalalon171/canopy/issues/164)).
- **Seed:** the maintainer's question after the second batch of 2026-12-17: how many follow-ups the batches have made,
  in what subjects, and which are related, identical or conflicting. A review of the plan at `ad3ab78` answered it, and
  the plan's cleanup of 2026-12-17 (T4-46, T5-139, T5-101, T7-37, T7-5) came first.
- **Goal, in one line:** fewer repeat bugs. A smaller plan and skills that work in any repo follow from it (round 1).

## Terrain (what is physically here)

**The follow-ups, as of `ad3ab78`** (2026-12-17): 19 batches since 2026-12-11 made 194 follow-up task rows, 46 of
them open (44 after the cleanup). About 8 a batch in the first ten batches, about 16 in the last five; 27 of the 46
open came from the last two. 11 sprints grew out of follow-ups (5.18 to 5.26, 1.7, 7.8), and batches added 10
Deferred items. By subject: batch, train and lead mechanics 37; *Fly* 33; tests and CI 29; worktrees and cleanup 19;
starting sessions and the session API 17; sidebar and window 15; workflow skills 13; *Activity* 12; security and
setup trust 11; e1 checks 4; walks and their tools 4.

**Eight bug classes came back one row at a time**, none with a guard:

| Class | Rows, in order | Open |
|---|---|---|
| The old lead isn't told when the lead changes | T5-59, 93, 100, 102, 106, 108, 109, 114, 125 | T5-102 |
| *Activity* misses a user action | T5-103, 104, 105, 119, T7-20, T5-127, T7-44, T7-46 | T7-46 |
| A path compared unresolved, through a linked folder | T5-85, 92, 94, T7-43, T7-45 | T7-45 |
| A message's sender named differently in each place | T7-8, 12, T5-110, 111, T7-27, T5-130, T7-31 | T7-31 |
| e2e tests over the 8 s budget | T4-35, 38, 48, 49, 51, 54, 56, 57, 60, 66 | T4-38, 51, 56, 57, 60, 66 |
| `vitest related` misses a test | T4-37, 43, 53 | none |
| Gaps found on each fresh read of the skills | T5-44, 70, 123, 128, 132, 135 | T5-135 |
| A first command typed rather than passed | T5-41, 50, 55, 67, 68 | T5-67 |

**Rows that contradicted or doubled** (resolved in the cleanup, or by this brief): link or copy a worktree's local
files (T5-45, 54, 58, 138, 140); T5-139's premise, shown wrong by T4-61's walk; T7-37 against T7-35's rule that only
the user's keys change *Fly*'s view; T7-47 and T7-48 against `CLAUDE.md`'s rule that a dialog is answered only with
the user's choice (ADR 0026); T4-46 open though folded into a done row; one Deferred item written twice.

**What is recorded today, and how:**

- The `batch` skill's step 4: the lead numbers the workers' follow-ups (sent with no ids) and writes them with one
  Changelog entry for the batch; step 8's retro has a *Findings* table (finding, where it goes). Nothing counts
  follow-ups, classes or outcomes. `task` and `sprint-close` offer follow-ups as rows; a worker sends them to the lead.
- No row says whether its premise was seen once or reproduced, and no closed row says what came of it (fixed, no
  change, not reproduced). Only 4 of the 194 were dropped (✖), so false positives can't be counted.
- Rows that only wait on a condition ("if missed", "when a repo meets them", "at the next upgrade") sit among the
  tasks: about 10 of the 44 open.

**The plan's size:** `docs/roadmap.md` is 390 KB. Done and dropped rows are 225 KB of it, the Changelog 106 KB in 240
entries (about 18 a day), the open work the rest. Every skill reads the whole file, so a session pays about 100k
tokens to see about 50 open rows. 17 cells are over 1,000 characters, the walks' rows 2,500 to 3,700. *Plans* shows
the Changelog's first five entries.

**The rules:** `docs/workflow.md` (188 lines) holds this repo's rules for each skill, and `CLAUDE.md` (438 lines)
holds many dated retro lessons about the workflow beside its product rules. Some read as lessons any repo running a
batch needs (#164 lists eight).

**Physically load-bearing:**

- **Plan format v1** (ADR 0018, `docs/plan-format.md`): extra columns and unknown sections are free; ids are never
  reused, the next counted from the roadmap, the sprint files and branch names. Moving done rows to another file
  would make every skill and Canopy read it to count ids, which is why they stay (decision 9).
- ***Plans*' done toggle** (T5-7) reads done and dropped rows from the roadmap.
- **The lead alone edits the roadmap in a batch** (`CLAUDE.md` → *Branches*): a whole-file rewrite is the lead's.
- **Canopy reads the plugin's skills from their `SKILL.md` files** (`src/main/workflow-plugin.ts`, T5-134), so a new
  skill needs no app code to be listed; `src/main/workflow-plugin.test.ts` pins the list of names, which a new skill
  changes.

## Decisions

### Recording

1. **One set of recording rules, in `plugin/reference/conventions.md`, and a `/canopy:record` skill** (round 2). Every
   skill that writes a row or a Changelog line follows the rules; `/canopy:record` applies them to an event outside a
   skill (a reply arrived, a decision was made, something is now owed), such as a repo's own triage commands, as #224
   asks. In a lead's batch, a worker running it sends the row change and the line to the lead and writes nothing.
2. **A row holds current state; the Changelog holds history** (#224). A state cell is replaced, never appended to: a
   sentence or two, **about 300 characters** (round 3). An event writes **one** Changelog line, under the day's entry
   of its plan. A done row is **one line**: its outcome and its PR.
3. **A follow-up says what was seen and where** (a test, a walk's step, a run), its class if it has one, and is marked
   **`⚪ unconfirmed`** while it rests on one sighting (round 2). A row whose fix is "a row only if it reproduces" is
   written unconfirmed instead.
4. **A follow-up closes with an outcome word first**: `fixed`, `no change`, `not reproduced` or `duplicate of <id>`,
   then its PR (round 2). `no change`, `not reproduced` and `duplicate` are the false positives the retro counts.
5. **A row that only waits on a condition goes to `## Deferred`** with its named trigger, not into the tasks (round
   3); `plan-batch` already reports a fired trigger. The record rules send it there when it's added. The ten or so
   open ones move in the migration (decision 11).

### Classes

6. **A `## Problems` section in the roadmap** (round 2): one table, a row per class with its slug, the cause in a
   sentence, its guard row and its status. A follow-up names its class in its `Source` cell as `class <slug>`. Plan
   format v1 leaves an unknown section free, so Canopy is unchanged; the skills read it.
7. **The second row in a class is written with a guard row beside it** (round 2): a test, a lint or one shared helper
   that would have caught the case, not only the case's fix. `plan-batch` puts an open guard in the batch ahead of
   more fixes in its class.

### Keeping

8. **Ageing** (round 3): a follow-up passed over in **3 batches** is listed as ageing by `plan-batch`, and the batch's
   retro asks the user once for each: schedule it, defer it with a trigger, or drop it (✖ with why).
9. **History leaves the roadmap without moving rows** (round 1): done rows stay, so ids and *Plans*' done toggle are
   unchanged, but shrink to one line (decision 2); the Changelog keeps its **newest 25 entries** (round 3) and the
   older ones move to an archive file beside the roadmap (`docs/changelog-archive.md` here), at each batch's close by
   the lead.
10. **Counts each batch** (round 3): the retro counts follow-ups added, by source (worker, gate, walk, retro) and by
    class, the repeats, the guards added, and the outcomes of the follow-ups closed in the batch, false positives
    apart. `plan-batch` shows open follow-ups over the last five batches.
11. **The migration, in three steps, by the lead** (round 4, with the maintainer's addition):
    - **A review first, read-only:** every Changelog entry past the newest 25 and every done row's long cells are read
      for what would be lost: a line that reads as still open ("waits on", "not yet", "owed") with no row behind it,
      which becomes a row; a decision recorded only there, which goes to its home (an ADR, a brief, `CLAUDE.md` or
      `docs/workflow.md`); a measured fact found nowhere else (a sprint file, a PR, an e1 run), which goes to its
      sprint file. Each finding is listed with where it went, or *nothing to keep*.
    - **Then a one-off script**, kept out of the repo: each done row cut to its first sentence and "Done <date>, #PR"
      with its outcome word where the row says it, and the Changelog past its newest 25 moved to the archive. It
      runs only once the review's list is resolved.
    - **Then the lead reviews the diff** and commits it on its plan branch, which merges last; the conditional rows
      move to Deferred in the same commit.

### The skills in any repo (#164)

12. **The review covers `docs/workflow.md` and `CLAUDE.md`'s workflow rules** (round 1), rule by rule: generic, into
    the skill or `conventions.md`, worded without this repo's names, tools or dates; this repo's, kept shorter; stale
    or already in a skill, removed. `CLAUDE.md`'s product rules stay as they are.
13. **The proof is a throwaway Python repo** (round 4): under `canopy-e1/`, with pytest, a short `CLAUDE.md` of its
    own, a plan of three small tasks in Canopy's format, no `docs/workflow.md`, *Workflow plugin* on, and a private
    throwaway GitHub origin. Its transcripts stay out of this repo.

### Sequencing

14. **One batch for it, its two flakes first** (round 4): T4-63 with T7-38, and T4-64, lead the train, as they can
    fail its gate. Then **sprint A, record** (decisions 1 to 10; #224), then **sprint C, skills in any repo**
    (decisions 12 and 13; #164), **a chain**, as both edit `plugin/skills/` and `conventions.md`: C merges A's pushed
    head before its *ready*. **One guard task per class with an open row** (the old lead, *Activity*'s rows, linked
    paths, the sender's name, the e2e budget, the typed prompt), each folding its class's open rows. **The migration
    is the lead's** (decision 11), on its plan branch, last. **T5-140's fold** (with T5-138, the `worktree` skill's
    local files) rides in the same batch, or alone before it if the interview's batch is far off.

## Accepted defaults (stated with veto; not vetoed)

- The class slugs are short kebab-case names chosen when the class is written (`linked-paths`, `lead-change`); the
  section's rows are seeded with the eight classes above.
- `Source` names the class (`class linked-paths`) rather than a new column, so no table changes shape.
- The archive file is plain Markdown with the same `### <date> — <title>` entries, newest first; nothing reads it but
  a person or a session looking something up.
- `/canopy:record` takes a sentence and ids; it asks only when the event's row or plan can't be found.
- Sprint A seeds `## Problems`, and the retro of the batch that ships it is the first with the counts.
- The guard tasks are sized and boundaried by `/canopy:batch`, not here.

## Pre-registered criteria

Written 2026-12-18, before any evidence. A failed criterion means diagnosis and discussion, not automatic undoing.

- **Trial (#164), pass when all hold:** in the Python repo, `/canopy:task` starts and closes a task, and
  `/canopy:batch` runs a batch of two tasks to merge, with the skills finding pytest as the check and GitHub as the
  host themselves, and no `pnpm`, `ci:report` or `e2e/` in any step their transcripts show; and a grep of `plugin/`
  for `pnpm`, `ci:report`, `e2e/` and this repo's paths finds them only in examples marked as such.
- **Recording, over the three batches after sprint A lands:** every new follow-up has its evidence and a class or
  "no class"; no event is written twice (a check of each batch's Changelog lines against its rows); no class reaches
  a third row without a guard row; open follow-ups are flat or falling across the three; false positives are
  reported each batch (a baseline, no target yet).
- **Size:** `docs/roadmap.md` at or under 120 KB after the migration.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| *Plans* warning on a long state cell or a Changelog line that reads open with no row (#224's optional part) | A retro finds either by hand in two batches after the migration |
| Done rows moved to an archive file too, read for ids and *Plans*' done list (a format amendment and app code) | The roadmap passes 120 KB again after the migration |
| Changelog fragments, one file per event (#224's alternative) | Changelog conflicts cost a merge in two batches |
| Classes kept as labelled issues instead of a section | A repo using the skills asks for it |
| A trial of the skills in one of the maintainer's real repos | The throwaway trial passes and the maintainer wants a look |
| A review of `CLAUDE.md`'s product rules against their ADRs | `CLAUDE.md` passes 500 lines, or a product rule is found to contradict its ADR |
| A target for false positives | Three batches' baselines are in |

## Touchpoints (what the build must change on purpose, not drift from)

- `plugin/reference/conventions.md`: the recording rules (decisions 1 to 5), the `## Problems` section and the
  recurrence rule (6, 7), the archive (9); and, from sprint C, the generic rules from `docs/workflow.md` and
  `CLAUDE.md`.
- `plugin/skills/`: a new `record`; `task`, `sprint-close` and `batch` follow the rules (a worker's end message with
  evidence, class and outcome; the lead's close rotating the Changelog); `batch`'s retro counts; `plan-batch`'s trend,
  *Problems* and ageing; `worktree` for T5-138.
- `docs/plan-format.md` and **ADR 0018, amended**: two optional parts Canopy doesn't read, a `## Problems` section and
  a Changelog archive file; v1 stays as it is.
- `src/main/workflow-plugin.test.ts`: its pinned list of skill names gains `record`.
- `docs/workflow.md` and `CLAUDE.md`: shorter, by sprint C; `CLAUDE.md` → *Where things go* gains where a bug class
  and an archived entry go.
- The roadmap: `## Problems` seeded, done rows trimmed, the Changelog rotated, the conditional rows in Deferred.

## Roadmap implications

- **Sprint 5.27 record** (A) and **sprint 5.28 skills-any-repo** (C), planned with `/canopy:sprint-plan` from this
  brief, 5.28 `depends_on` 5.27.
- **Six guard tasks**, one per class with an open row, each folding that class's open rows (T5-102; T7-46; T7-45;
  T7-31; T4-38, 51, 56, 57, 60, 66; T5-67).
- **The migration** as the lead's own step in the batch, with its review first.
- #224 and #164 are linked from 5.27 and 5.28; each closes with its sprint.
- The next batch is this one; 8.1 words comes after it, alone.

## Success measures

The pre-registered criteria above, plus, read at the third batch's retro after 5.27:

- Open follow-ups, against 46 on 2026-12-17.
- Follow-ups added per batch, against about 16 in the last five batches.
- Repeats in a class with a guard: none expected.
- The roadmap a session reads, against 390 KB.

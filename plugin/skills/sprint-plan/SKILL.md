---
name: sprint-plan
description: Plan a sprint without starting it — the sprint file (goal, checkable plan, dependencies, files it touches) and a ⚪ roadmap row in Canopy's plan format, no branch. `/canopy:sprint-start <id>` picks it up later. Use when the user asks to plan a sprint or a piece of work bigger than a task.
argument-hint: "[<id>] [slug] | [free-text description]"
---

Write a sprint's plan now and start it later, or never. Same file as `/canopy:sprint-start` writes, with
`status: planned` and **no branch**. Starting it is `/canopy:sprint-start <id>`, which re-checks the plan and cuts the
branch.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it.

## Steps

1. **Is this a sprint?** One or two steps → say so and offer `/canopy:task`. Stop unless the user still wants a
   sprint.

2. **Read context:** the repo's own rules, any design brief for the product, the roadmap as the default branch has
   it (`git show <default>:<roadmap>`), related decision records if the repo keeps them, any brief for this work,
   linked issues, and every open or planned sprint on every branch (the sprint files on each unmerged `sprint-*`
   branch and each planning branch, such as a lead's `plan-<date>`, where planned sprints wait to merge; plus the
   sprint folder on the current branch). Echo what you read.

3. **Which plan, id, slug, phase.** In a repo with several plans, ask which one the sprint belongs to unless a keyed
   id (`ops-1.2`) or the request says (conventions, *A repo with several plans*); the steps below read and write that
   plan's roadmap and sprint files. Id = the one the user gave, a deeper one (`2.4.1`) included, once it's checked free
   (conventions, *A deeper sprint id*); otherwise `<phase>.<n>`, `n` one more than the highest sprint number ever used
   in that phase of that plan: count sprint files on the default branch, the phase's sprints table, **planned sprint
   files on every branch and `sprint-<phase>.*` branches** (a keyed plan's `sprint-<key>-<phase>.*`; never reuse a
   number). Slug: short, lowercase, hyphenated. Phase from the content; ask when it's ambiguous.

4. **Dependencies and overlap.**
   - `depends_on`: sprints whose work this one needs (code, a decision, a spike's verdict). Ask when it isn't
     obvious.
   - `touches`: files or folders it expects to change. Compare with every open or planned sprint's `touches` and name
     any overlap: overlapping sprints should be ordered, or one should depend on the other.

5. **Open questions.** If the work is decision-dense (several real forks, touches or supersedes recorded decisions,
   hard to undo) and no brief covers it, recommend `/canopy:interview` first. Otherwise, for each non-obvious choice
   that shapes the Plan, give 2–3 options with pros, cons and a recommendation, and wait. Questions that can wait until
   the sprint starts go in the file under `## Open questions`. **A choice that rests on how an external tool behaves**
   (a CLI flag, a file it writes) gets a small trial first, before the user is asked.

6. **Write the sprint file** at `docs/sprints/phase-<phase>/sprint-<id>-<slug>.md` (or where the repo keeps
   them), from the repo's template or `${CLAUDE_PLUGIN_ROOT}/reference/sprint-template.md`, on the **current branch**:
   - Front matter: `status: planned`, `planned: <today>`, `opened:` and `closed:` blank, `branch:` the name it will
     get, `base:` blank, `depends_on`, `touches`, `issues`.
   - Header: Phase, Artifact (what concretely exists when done), Goal (one sentence), Seed.
   - **Plan:** each item independently checkable — "the export finishes within 2 s for 10,000 rows", not "make export
     fast". If an item can't be made checkable, the scope is unclear: ask. **An item that moves something between
     two parts of a screen** (a drag, a click that opens another view) **checks that both show together.**
   - **Testing:** the automated tests that prove the Plan (the repo's check always), and manual checks ("the user
     does X, sees Y"). **Carry each criterion a brief set for this work** into it, as a test or a manual check.
     Delete it for a doc-only sprint.
   - Log: one line, `<today> — planned; seed: <pointer>`.

7. **Ask the user to review the file on disk** (don't paste it). List what to sanity-check: guesses, judgment calls.
   Iterate until approved.

8. **Roadmap, on the current branch:** a ⚪ row in the phase's sprints table linking the file, and an Execution queue
   row placed where the user wants it. A source task → status `⚪ → sprint <id> (planned)`, the mark first. Re-read the rows you added:
   they must stay readable in Canopy's format.

9. **Echo:** file path, the branch it was written on, `depends_on` / `touches` and any overlap, what's left open.
   Say it's uncommitted unless the user asks to commit (by default the prefix `sprint <id> plan:`). It reaches the
   default branch with this branch; or commit it on the default branch if other branches should see it now.

Do NOT create a branch.

Arguments: $ARGUMENTS

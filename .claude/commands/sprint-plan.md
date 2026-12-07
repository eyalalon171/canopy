---
description: Plan a sprint without starting it — the sprint file (goal, checkable plan, dependencies, files it touches) and a ⚪ roadmap row, no branch. `/sprint-start <id>` picks it up later. Commits only if asked.
argument-hint: "[<phase>.<n>] [slug] | [free-text description]"
---

Write a sprint's plan now and start it later, or never. Same file as `/sprint-start` writes, with `status: planned`
and **no branch**. Starting it is `/sprint-start <id>`, which re-checks the plan and cuts the branch.

Questions with a small set of answers go through `AskUserQuestion` (recommended option first).

## Steps

1. **Is this a sprint?** As `/sprint-start` step 1: one or two steps → offer `/task`. Stop unless the maintainer still
   wants a sprint.

2. **Read context** as `/sprint-start` step 3: `CLAUDE.md`, the design brief, the roadmap as `main` has it
   (`git show main:docs/roadmap.md`), related ADRs, any brief for this work, linked GitHub issues, and every open or
   planned sprint on every branch (open sprint branches as defined in `CLAUDE.md` → *Branches, worktrees and
   commits*, plus `docs/sprints/` on the current branch). Echo what you read.

3. **Id, slug, phase** as `/sprint-start` step 4. Count planned sprint files on every branch too — never reuse a
   number.

4. **Dependencies and overlap.**
   - `depends_on`: sprints whose work this one needs (code, a decision, a spike's verdict). Ask when it isn't
     obvious.
   - `touches`: files or folders it expects to change. Compare with every open or planned sprint's `touches` and name
     any overlap: overlapping sprints should be ordered, or one should depend on the other.

5. **Open questions** as `/sprint-start` step 5 — recommend `/interview` for decision-dense work with no brief;
   otherwise options with a recommendation for each choice that shapes the Plan. Questions that can wait until the
   sprint starts go in the file under `## Open questions`. A choice that rests on how an external tool behaves (a CLI
   flag, a file it writes) gets a small trial first, before the maintainer is asked (`CLAUDE.md`, sprint 1.5 retro).

6. **Write the sprint file** at `docs/sprints/phase-<phase>/sprint-<phase>.<n>-<slug>.md` from
   `docs/sprints/_template.md`, on the **current branch**:
   - Frontmatter: `status: planned`, `planned: <today>`, `opened:` and `closed:` blank, `branch:` the name it will
     get, `base:` blank, `depends_on`, `touches`, `issues`.
   - Header, Plan (each item checkable), Testing — as `/sprint-start` step 7. **Testing carries each of the
     brief's pre-registered criteria for this step** (maintainer, 2026-12-07, sprint 5.1 retro), as a test or a
     manual check: 5.1's "a commit on a branch with no folder shows within 10 s" wasn't in its Testing, and was
     first tested at the close.
   - Log: one line, `<today> — planned; seed: <pointer>`.

7. **Ask the maintainer to review the file on disk** (don't paste it). Iterate until approved.

8. **Roadmap, on the current branch:** a ⚪ row in the phase's Sprints table linking the file, and an Execution queue
   row placed where the maintainer wants it. A source task → status `→ sprint <id> (planned)`.

9. **Echo:** file path, the branch it was written on, `depends_on` / `touches` and any overlap, what's left open.
   Say it's uncommitted unless the maintainer asks to commit (prefix `sprint <id> plan:`); it reaches `main` with
   this branch, or commit it on `main` if other branches should see it now.

Do NOT create a branch.

Arguments: $ARGUMENTS

---
description: Open a sprint — or start one planned with /sprint-plan. Reads the brief, roadmap and ADRs, surfaces design questions (spike if reacting beats reasoning), checks dependencies, overlap and the environment, drafts the sprint file for review, cuts the branch, marks it 🟡. Commits only if asked.
argument-hint: "[<phase>.<n>] [slug] | [free-text description]"
---

Open a new sprint. **Each sprint runs on its own branch** `sprint-<phase>.<n>-<slug>`, cut from `main` (or stacked on
a dependency's branch) and merged into `main` through a PR with a merge commit (`CLAUDE.md` → *Branches, worktrees and
commits*).

To continue an open sprint use `/sprint-resume`; for a one-off task `/task`; to plan without starting `/sprint-plan`;
to run a sprint in a second Claude session at the same time, `/worktree` first and run this command inside the
new worktree.

Questions with a small set of answers go through `AskUserQuestion` (recommended option first).

**Starting a planned sprint** (`/sprint-start <id>` where a file with `status: planned` exists on any branch): skip
steps 1, 4 and the drafting in 7. Read the planned file and re-check it with the maintainer (is the Plan still right?
anything in `## Open questions` to settle now?), then continue from step 2. In step 7 update the file instead:
`status: in-progress`, `opened: <today>`, `base`, and a Log line `<today> — opened (planned <date>)`. If the planned
file isn't on `main` yet, bring it onto the new branch with `git checkout <branch it's on> -- <path>` after step 9.

## Steps

1. **Is this a sprint?** One or two steps → say so and offer `/task`. Stop unless the maintainer still wants a sprint.

2. **Pre-flight.**
   - **Worktree mode** when this folder is a linked worktree (`git rev-parse --git-dir` ≠
     `git rev-parse --git-common-dir`), set up by `/worktree`: the branch already exists and is checked out.
     Require that it matches `sprint-<phase>.<n>-<slug>` and has no sprint file yet; take id and slug from the branch
     name; skip the branch checks below and step 9's branch creation.
   - `main` has at least one commit. `git fetch` if a remote exists; if `main` is behind `origin/main`, say so and
     ask before updating it.
   - **Working tree clean** (`git status --porcelain` empty). If not, stop: "Uncommitted changes — commit them or tell
     me what to do with them." Never stash or discard on your own.
   - **Any branch is fine:** the new branch is cut from `main` (or its stacking base) in step 9. Say which branch
     you're on, and read the roadmap as `main` has it when you're not on `main`.
   - The id isn't taken: no local or remote branch matches `sprint-<phase>.<n>-*`.

2a. **Dependencies and overlap** (`depends_on`, `touches` — ask for them if the file has none).
   - **Each dependency:** merged into `main` → fine. Still open on its branch → ask: **wait** until it merges (stop
     here), or **stack**: cut this sprint from that branch (`base: <that branch>`); that sprint must merge first.
   - **Overlap:** compare `touches` with every open and planned sprint on every branch (`git show <branch>:<file>`).
     Name each shared path and suggest an order or a dependency.

3. **Read context — architecture first.**
   - `CLAUDE.md`, the design brief, `docs/roadmap.md` (Phase overview, the phase's section, Execution queue, Deferred).
   - `docs/adr/README.md`, then every ADR the sprint's scope touches.
   - Any `/interview` brief covering this work — if present it is the main seed and pre-resolves most of step 5.
   - The previous closed sprint's Close → **Next hint**: a delta against the roadmap. If it conflicts with the
     roadmap and `$ARGUMENTS` doesn't decide, surface the conflict. **Read it against the briefs' dated notes**
     (maintainer, 2026-12-09, sprint 5.9 retro): a hint is one line, a brief's note is the decision. When they seem
     to disagree, the brief wins, and the question goes to the maintainer before the Plan is written. 5.9 read 5.8's
     hint as putting *Issues* under a tab with no plan, against the issues brief's own note from 5.8.
   - Linked GitHub issues (`gh issue view <n>`), and the code the sprint will change.
   - **Echo the list of what you read**, so the maintainer can flag an omission.

4. **Pick id, slug and phase.** Id = `<phase>.<n>`, `n` one more than the highest sprint number ever used in that
   phase — count sprint files on `main`, the phase's Sprints table **and `sprint-<phase>.*` branches** (never reuse a
   number). Slug: short, lowercase, hyphenated.

5. **Design questions.** If the work is decision-dense (several real forks, touches or supersedes ADRs, hard to undo)
   and no brief covers it, recommend `/interview` first. Otherwise, for each non-obvious choice that shapes the Plan,
   give 2–3 options with pros, cons and a recommendation, and wait. Skip when there are none.

   **Spike before deciding** (optional) — when a question is easier to *react to* than to articulate (UI layout, a
   signal's real behaviour, a library's ergonomics), offer a throwaway prototype first: in the scratchpad or
   untracked, never merged, single variant unless asked. Once the question is answered it's dead.

6. **Drift and environment checks.**
   - **Roadmap drift:** if the scope diverges from the phase's focus, either the roadmap changes in this sprint's
     opening (its own rows only) or the scope is questioned. The sprint file and the roadmap must not disagree.
   - **Environment readiness:** check what the scope needs — Node and pnpm versions (`.nvmrc`, `packageManager`),
     `claude --version` for anything that drives Claude Code, `gh auth status` for anything touching PRs, platform
     (macOS/Linux) for native code. Surface gaps now, not mid-sprint.

7. **Write the sprint file** (untracked; it follows onto the branch in step 9) at
   `docs/sprints/phase-<phase>/sprint-<phase>.<n>-<slug>.md` from `docs/sprints/_template.md`:
   - Frontmatter: `sprint`, `phase`, `title`, `status: in-progress`, `opened: <today>`, `closed:` blank,
     `branch`, `base` (step 2a), `depends_on`, `touches`, `issues`.
   - Header: Phase, Artifact (what concretely exists when done), Goal (one sentence), Seed.
   - **Plan:** each item independently checkable — "the light turns red within 2 s of a permission prompt", not "add
     status lights". If an item can't be made checkable, the scope is unclear: ask. **An item that moves something
     between two parts of the window** (a drag, a click that opens another view) **checks that both are on screen
     together** (maintainer, 2026-12-07, sprint 2.9 retro): 2.9's drag from *Files* onto a terminal was planned while
     a session showed one tab at a time.
   - **Testing:** automated tests that prove the Plan (`pnpm check` always), and manual verification ("the maintainer
     does X, sees Y"). Delete for doc-only sprints.
   - **Parallel work:** fill it when another sprint is open at the same time (always in worktree mode); otherwise
     delete it. **Name the other sprints' tests that drive what this one reshapes** (maintainer, 2026-12-07, sprint
     2.10 retro): an e2e test of theirs that clicks a tab, a button or a row this sprint moves is rewritten in the
     merge, so say which sprint rewrites it. 2.10 moved the shells into a panel and found 2.9's link test driving the
     old shell tabs only when it brought 2.9 in.
     **In Canopy, each branch the merge order puts first is declared** with Canopy's `merge_after` tool
     (`mcp__canopy__merge_after`: `after` the item or branch, `reason` the shared file or overlap), once this session
     is on the sprint's branch (worktree mode, or after step 9), so Canopy keeps the order (ADR 0023, sprint 5.7). A
     `depends_on` needs none: Canopy reads it from the file. Without the tool, the section says the order, as before.
   - Log: one line, `<today> — opened; seed: <pointer>`. Leave Close as scaffolding.

8. **Ask the maintainer to review the file on disk. Do not paste it.** List what to sanity-check (guesses, judgment
   calls). On amendments, edit the file and say briefly what changed. Iterate until approved.

9. **Cut the branch from its base:** `git switch -c sprint-<phase>.<n>-<slug> <base>`. The untracked sprint file comes
   along (stop if the base already has a different file at that path). Worktree mode: already on it — skip.

10. **Update `docs/roadmap.md` on the branch** — only this sprint's rows: its row 🟡 in the phase's Sprints table and
    in the Execution queue (or turn a planned sprint's ⚪ rows 🟡), the phase 🟡 if it wasn't, and a source task →
    `→ sprint <id>`. A Changelog entry `### <today> — sprint <id> open`. **Re-read each row you touched in its table**
    (maintainer, 2026-12-09, sprint 5.6 retro): the queue row numbered, the sprint's row in its phase's Sprints table.
    5.6's Phase 5 row went into the Execution queue, unseen until a merge.

11. **Echo:** file path, branch, what was read in step 3, anything still waiting on the maintainer. Say the changes
    are uncommitted unless the maintainer asks to commit; the first commit on the branch is the sprint file + roadmap
    rows (prefix `sprint <id> open:`).

Arguments: $ARGUMENTS

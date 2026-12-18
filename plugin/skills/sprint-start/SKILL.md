---
name: sprint-start
description: Open a sprint — or start one planned with /canopy:sprint-plan. Reads the plan and the repo's context, surfaces design questions, checks dependencies, overlap and the environment, drafts the sprint file for review, cuts the sprint branch and marks it 🟡 in the roadmap (Canopy's plan format). Commits only if asked.
argument-hint: "[<id>] [slug] | [free-text description]"
disable-model-invocation: true
---

Open a new sprint. **Each sprint runs on its own branch** `sprint-<id>-<slug>`, cut from the default branch
(or stacked on a dependency's branch) and merged into the default branch through a PR.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it.

To continue an open sprint use `/canopy:sprint-resume`; for a one-off task `/canopy:task`; to plan without starting
`/canopy:sprint-plan`; to run a sprint in a second Claude session at the same time, `/canopy:worktree` first and run
this skill inside the new worktree.

**Starting a planned sprint** (`/canopy:sprint-start <id>` where a file with `status: planned` exists on any
branch): skip steps 1, 5 and the drafting in 8. Read the planned file and re-check it with the user (is the Plan
still right? anything in `## Open questions` to settle now?), then continue from step 2. In step 8 update the file
instead: `status: in-progress`, `opened: <today>`, `base`, and a Log line `<today> — opened (planned <date>)`. If the
planned file isn't on the default branch yet, bring it onto the new branch with
`git checkout <branch it's on> -- <path>` after step 10.

**A sprint in a lead's batch** (`/canopy:batch`: the start prompt says so and carries the batch's approval) starts the
same, with these differences:

- The user approved its scope and boundary at the batch's start: **no re-check of the Plan with the user** and no
  scope question unless the sprint turns out bigger than its row, or a design question in step 6 is the user's to
  settle. Step 9's review of the sprint file still happens when the file is new or its Plan changed.
- **Step 11 is the lead's**: no roadmap row and no Changelog on this branch. The sprint file is its own.
- **Step 12 commits and pushes with no ask**: the opened sprint file, as `sprint <id> open:`, pushed with `-u`. The
  *Confirm* at the batch's start covers a worker's commits, the pushes of its own branch and its draft PR; merging,
  deleting a branch and removing a worktree still wait for the user. **The draft PR opens at the close**, with the
  work (`/canopy:sprint-close`, its step 14 in a batch), not here: a PR with only the sprint file reads as work
  to review.
- The worktree and its branch are Canopy's (worktree mode), and its boundary is in the start prompt: copy it into
  *Parallel work*.

## Steps

1. **Is this a sprint?** One or two steps → say so and offer `/canopy:task`. Stop unless the user still wants a
   sprint.

2. **Pre-flight.**
   - **Worktree mode** when this folder is a linked worktree (`git rev-parse --git-dir` ≠
     `git rev-parse --git-common-dir`), set up by `/canopy:worktree`: the branch already exists and is checked out.
     Require that it matches `sprint-<id>-<slug>`, the id at any depth (`sprint-2.4.1-<slug>`), or a keyed plan's
     `sprint-<key>-<id>-<slug>`; take
     the id (keyed, `ops-1.2`, for a keyed plan), its plan and the slug from the branch name; skip the branch
     checks below and step 10's branch creation.
   - The default branch has at least one commit. `git fetch` if a remote exists; if the default branch is behind its
     remote, say so and ask before updating it. **From here on the default branch is the remote's**
     (`origin/<default>`; the local `<default>` only when there is no remote): in a worktree the local one is checked
     out in the main folder, may not have pulled, and can't be updated from here, so compared with it, merged work
     reads as open. When the local `<default>` is **ahead** (`git log --oneline origin/<default>..<default>`: commits
     not yet pushed, a planned sprint's file among them, say), use `<default>` in its place and name those commits:
     the new branch carries them into its PR until they're pushed. Diverged (each has commits the other lacks) → say
     so and ask.
   - **Working tree clean** (`git status --porcelain` empty). If not, stop: "Uncommitted changes — commit them or
     tell me what to do with them." Never stash or discard on your own.
   - **Any branch is fine:** the new branch is cut from the default branch (or its stacking base) in step 10. Say
     which branch you're on, and read the roadmap as the default branch has it when you're not on it
     (`git show origin/<default>:<roadmap>`).
   - The id isn't taken: no local or remote branch matches `sprint-<id>-*` (a keyed plan's
     `sprint-<key>-<id>-*`).
   - **Which plan:** a keyed id (`ops-1.2`) names its plan; a bare one the first. In a repo with several plans, a new
     sprint with no id asks which plan (conventions, *A repo with several plans*); everything below reads and edits
     that plan's roadmap and sprint files.

3. **Dependencies and overlap** (`depends_on`, `touches` — ask for them if the file has none).
   - **Each dependency:** merged into the default branch (its PR merged, or its branch's head in `origin/<default>`)
     → fine. Still open on its branch → ask: **wait** until it merges (stop here), or **stack**: cut this sprint from
     that branch (`base: <that branch>`); that sprint must merge first.
   - **Overlap:** compare `touches` with every open and planned sprint on every branch (`git show <branch>:<file>`).
     Name each shared path and suggest an order or a dependency.

4. **Read context — architecture first.**
   - The repo's own rules, any design brief for the product, the roadmap (Phase overview, the phase's section,
     Execution queue, Deferred).
   - The repo's decision records the sprint's scope touches, if it keeps them (their index first).
   - Any brief covering this work: if there is one, it is the main seed and settles most of step 6.
   - The previous closed sprint's Close → **Next hint**: a change against the roadmap. If it conflicts with the
     roadmap and the request doesn't decide, surface the conflict. Read it against any brief's dated notes: a hint
     is one line, a brief's note is the decision. When they seem to disagree, the brief wins, and the question goes
     to the user before the Plan is written.
   - Linked issues (`gh issue view <n>`), and the code the sprint will change.
   - **Echo the list of what you read**, so the user can flag an omission.

5. **Pick id, slug and phase.** Id = the one the user gave, a deeper one (`2.4.1`) included, once it's checked free
   (conventions, *A deeper sprint id*); otherwise `<phase>.<n>`, `n` one more than the highest sprint number ever used
   in that phase of its plan — count sprint files on the default branch, the phase's sprints table, **planned sprint
   files on every branch** (a planning branch's included) **and `sprint-<phase>.*` branches** (a keyed plan's
   `sprint-<key>-<phase>.*`), never reusing a number. Slug: short, lowercase, hyphenated.

6. **Design questions.** If the work is decision-dense (several real forks, touches or supersedes recorded decisions,
   hard to undo) and no brief covers it, recommend `/canopy:interview` first. Otherwise, for each non-obvious choice
   that shapes the Plan, give 2–3 options with pros, cons and a recommendation, and wait. Skip when there are none.

   **Spike before deciding** (optional) — when a question is easier to *react to* than to describe (a layout, a
   tool's real behaviour, a library's ergonomics), offer a throwaway prototype first: outside the repo or untracked,
   never merged. **A look question offers three or four variants from the start**: two invite a second round. A UI
   spike is a static page with a switcher for each choice, and when the session can publish a private page (an
   artifact), it goes to the user that way, with its screenshots looked at first.

   **When a choice rests on how an external tool behaves, read its reference, then trial it now**, before asking
   the user to choose. A trial is the smallest version first, uses the exact form being shipped (the same flag, the
   skill and not a command standing in for it), reads any saved runs that may already answer it, and never writes
   what every session reads: check first whether it saves to the user's settings or the tool's global config, and pin
   the one session instead (a flag, an environment variable).

7. **Drift and environment checks.**
   - **Roadmap drift:** if the scope diverges from the phase's focus, either the roadmap changes in this sprint's
     opening (its own rows only) or the scope is questioned. The sprint file and the roadmap must not disagree.
   - **Environment readiness:** check what the scope needs — the language and package manager versions the repo pins,
     the CLIs it drives (`<tool> --version`; `claude --version` for anything that drives Claude Code), `gh auth
     status` for anything touching PRs, the platform for native code. Surface gaps now, not mid-sprint.

8. **Write the sprint file** (untracked; it follows onto the branch in step 10) at
   `docs/sprints/phase-<phase>/sprint-<id>-<slug>.md` (or where the repo keeps them), from the repo's template
   or `${CLAUDE_PLUGIN_ROOT}/reference/sprint-template.md`:
   - Front matter: `sprint`, `phase`, `title`, `status: in-progress`, `opened: <today>`, `closed:` blank, `branch`,
     `base` (step 3), `depends_on`, `touches`, `issues`.
   - Header: Phase, Artifact (what concretely exists when done), Goal (one sentence), Seed.
   - **Plan:** each item independently checkable — "the export finishes within 2 s for 10,000 rows", not "make export
     fast". If an item can't be made checkable, the scope is unclear: ask. **An item that moves something between
     two parts of a screen** (a drag, a click that opens another view) **checks that both show together**: a drag
     planned while only one of them could be on screen at a time can't be done.
   - **Testing:** the automated tests that prove the Plan (the repo's check always), and manual checks ("the user does
     X, sees Y"). Delete it for a doc-only sprint.
   - **Parallel work:** fill it when other work is open at the same time (always in worktree mode); otherwise delete
     it. Name what it runs beside, what it stays out of, which shared files it owns, the merge order, and **the other
     work's tests that drive what this one reshapes**: whoever merges second rewrites them. **A sprint that drives a
     browser names the sites it acts on**: two items on one site take turns, both boundaries saying which goes
     first: the second waits for the first one's `message` before acting there, and the first sends it once it's done
     there; a read-only call to
     the same system's API, outside the browser, is no overlap. **In a chain** (branches that each add to the end of
     one shared file), name the branch before this one and the one after: this one merges in the pushed head of the one
     before it, keeping both sides, before its own *ready*. **In Canopy, each branch
     the merge order puts first is declared** with Canopy's `merge_after` tool (`mcp__canopy__merge_after`: `after`
     the item or branch, `reason` the shared file or overlap), once this session is on the sprint's branch, so Canopy
     keeps the order. A `depends_on` needs none: Canopy reads it from the file. Without the tool, the section says the
     order.
   - Log: one line, `<today> — opened; seed: <pointer>`. Leave Close as scaffolding.

9. **Ask the user to review the file on disk. Do not paste it.** List what to sanity-check (guesses, judgment
   calls). On amendments, edit the file and say briefly what changed. Iterate until approved.

10. **Cut the branch from its base:** `git switch -c sprint-<id>-<slug> <base>` (a keyed plan's
    `sprint-<key>-<id>-<slug>`), the base `origin/<default>` unless it stacks. The untracked sprint file comes along
    (stop if the base already has a different file at that path). Worktree mode: already on it — skip.

11. **Update the roadmap on the branch** — only this sprint's rows: its row 🟡 in the phase's sprints table and in the
    Execution queue (or turn a planned sprint's ⚪ rows 🟡), the phase 🟡 if it wasn't, and a source task →
    `🟡 → sprint <id>` (the mark first: a status with no mark doesn't read). A Changelog line `sprint <id> open` under the day's entry (the top one when it is today's, else a new
    `### <today> — sprint <id> open`; conventions, *Recording what happened*). Re-read the rows you touched: each in its own
    table (the queue row numbered, the sprint's row in its phase's table), and readable in Canopy's format.

12. **Echo:** file path, branch, what was read in step 4, anything still waiting on the user. Say the changes are
    uncommitted unless the user asks to commit; the first commit on the branch is the sprint file plus its roadmap
    rows (by default the prefix `sprint <id> open:`).

Arguments: $ARGUMENTS

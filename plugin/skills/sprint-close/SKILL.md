---
name: sprint-close
description: Close a sprint — bring the default branch in, check the Plan against commits, run the repo's check and CI, walk manual checks, decision-record and drift checks, a short retro, fill Close, apply Deviations to the roadmap and its Changelog (Canopy's plan format). Merges only when asked.
argument-hint: "[<id> | name]"
disable-model-invocation: true
---

Close a sprint. First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it. Resolve the sprint the way
`/canopy:sprint-resume` does (id or name, across open branches; nothing given → list and ask; a keyed id such as
`ops-1.2` is a sprint of that plan, and every roadmap step below edits that plan's roadmap) and get onto its branch
the same way (clean tree; if it's checked out in another worktree, close it there). If Close is already filled, ask
whether to overwrite or stop.

**Every question goes through `AskUserQuestion`**: up to 4 per call, 2–4 options each, recommended option first,
`multiSelect` where several answers can be true. Offer your own candidates (surprises, durable lessons) as options.

**A sprint in a lead's batch** (`/canopy:batch`; its start prompt said so, or Canopy's `batch` tool shows its branch
`batched`) closes the same, with these differences, as `/canopy:task` → *In a lead's batch* says for a task:

- **Step 2 is skipped**: the default branch comes in only when Canopy tells the session to (a conflict in the train).
- **Step 4 runs the repo's check and the end-to-end tests its Testing names**, never the whole suite: the train's gate
  runs that, once, for the whole batch.
- **The sprint file is still its own**, Close included (steps 3 and 5 to 9, 12 and 13). **Steps 10 and 11 are the
  lead's**: no roadmap row and no Changelog on this branch.
- **Step 14 becomes:** commit, push, open the draft PR, then report it ready with Canopy's `gate` tool (`kind:
  check`, `result: passed`, `commit` the pushed head), and send the lead one message: a Changelog line, the rows it
  should add or change (the sprint's 🟢, its Deviations, follow-ups) and the manual check, if one waits until the
  batch has merged. The lead gates the train and asks the user for the merge.

## Steps

1. **Stacked sprints first.** If `base` is another sprint's branch: has that sprint merged? If not, stop — it merges
   first. Once it has, treat the default branch as the base (`base: <default>` in the Close).

2. **Bring the default branch in if it moved.** `git fetch`; if `git log --oneline HEAD..origin/<default>` is
   non-empty, ask: **merge it in (Recommended — no history rewrite)** or **rebase onto it** (only if the branch isn't
   shared; a pushed branch then needs a force-push, which the user approves). Do it before the steps below.
   Conflicts are expected in the roadmap (Changelog, shared tables) and the repo's instruction files: keep both sides
   and show each resolution. A conflict in a lockfile is resolved by running the install again. A conflict in code
   means two pieces of work crossed a boundary — stop and surface it.

3. **Plan vs commits.** `git log <default>..HEAD --oneline`. Checked items with no commit; commits that map to no
   item (propose adding them). For each unchecked item ask: done but not ticked, deferred, or dropped? A deferred
   item becomes a roadmap task in its phase, a new sprint seed, or an issue — **nothing is silently dropped.**
   **A ticked Testing item names a test for each of its clauses:** read it clause by clause and find each one's
   test; a clause with none gets one now, or is asked about.

4. **Automated tests.** Run the repo's check and anything specific the sprint's Testing section lists; report per
   item. If the PR exists and CI has run, check it (`gh pr checks <branch>`). Any failure → ask: fix now, defer
   (documented), or known-broken.

5. **Manual verification:** prepare, walk, then verify each item. First set up what it needs (a throwaway folder or
   repo, its data, the build to run). Then give the user numbered steps, each saying what to do and what should
   happen. Once they've run them, check each step against what it left behind (files, git state, logs) and report
   pass or fail per step, before asking for their notes. Don't close on a "no" or "skipped" unless they explicitly
   defer it.

6. **Log check.** Every problem raised in the Log is resolved or explicitly deferred. Flag silent drops.

7. **Drift checks.**
   - **Decision records** (when the repo keeps them): did the sprint make a hard-to-reverse decision without one, or
     change something one describes? List each; write or amend it now if the user agrees, following the repo's own
     process.
   - **Docs:** the README, contributing guide and the repo's instruction files still describe reality? List the
     sections the diff touches conceptually and fix what's stale.
   - **Brief:** did the sprint change a decision in a brief? Amend the brief with a dated note rather than let it
     drift.
   - **Content scan:** scan everything this sprint adds — `git diff <default>...HEAD` plus uncommitted changes — for
     secrets and personal data (the full list is in the `commit-message` skill → *Rules*), and for code copied from
     projects whose licence forbids it. A per-commit scan misses what was committed without it; this one doesn't.
     Report each hit with file and line, and fix it before the close is committed. Scrubbing something already
     pushed means rewriting history: say so, and the user decides.

8. **Retro — one batched question:** what surprised us vs the plan; what to do differently; any judgment call that
   should become durable (a decision record, a line in the repo's instructions, a change to how it works). Each
   durable item names its destination; the user decides whether to apply it now.

9. **Fill Close:**
   - **Outcome:** what exists now, with a pointer (PR, files).
   - **Tests:** pass/fail summary, CI link. **Manual verification:** confirmed or deferred items.
   - **Decisions recorded:** the records written or amended, or "none".
   - **Retro:** step 8. **Deferred:** each item and where it went (step 3).
   - **Deviations:** a YAML list of roadmap changes this close drives — `action` (`add` · `reshape` · `split` ·
     `drop` · `reorder` · `none`) / `target` / `change` / `rationale`. Nothing to change → a single `action: none`.
   - **Next hint:** optional one line, a change against the roadmap.

10. **Apply to the roadmap:** this sprint's rows → 🟢 (sprints table and Execution queue); each Deviation; the step-3
    rows; any task that pointed here (`🟡 → sprint <id>`) → 🟢; the phase → 🟢 if all its sprints are. Re-read the rows
    you touched: they must stay readable in Canopy's format.

11. **Changelog**, at the top of `## Changelog`:
    ```markdown
    ### <today> — sprint <id> close
    - <action>: <one-line summary>
    ```
    One bullet per Deviation; `action: none` renders as `- no downstream changes`.

12. **Front matter:** `status: closed`, `closed: <today>`.

13. **Show the diff** (sprint file, roadmap, any decision record or doc edits) with the Deviations and Changelog side
    by side. Commit only if the user asks (by default the prefix `sprint <id> close:`).

14. **CI, then merge only when asked.** Offer to push and open (or update) the PR (`gh pr create`, as a draft if the
    repo's CI runs when a PR is marked ready; title in the repo's commit format, body linking the sprint file and
    closing its `issues`). Before waiting on CI, check that it merges cleanly (`gh pr view <n> --json mergeable`): a PR
    with a conflict may start no CI, and nothing says so. If the repo gates part of CI on a local run that posts a
    status to the pushed head (its instructions name the script), run it before marking the PR ready; green then
    includes that status. **Watch every run, job by job:** marking it ready may start several workflows on its head
    commit (tests, a build, a release dry run). Poll `gh run list --commit <sha>` and each run's jobs every ~45 s,
    report each job the moment it ends, success or failure, and stop once every run has completed. Report a failure at
    once, with its log (`gh api repos/<owner>/<repo>/actions/jobs/<id>/logs`; `gh run view --log-failed` waits for the
    whole run). Green means every job of every run on that commit. A job still queued after ~10 min is reported, not
    waited on in silence. Once CI is green, record the run in **Tests**, then commit and push that record **before**
    the merge, so it reaches the default branch with the sprint. **In Canopy, report the gate's result with its
    `gate` tool** (`mcp__canopy__gate`, loaded with `ToolSearch` if it's deferred: `result` passed or failed, `commit`
    the head the repo's gate ran on); nothing else reports it. A later push that the repo lets through on its check
    alone (Markdown only, say) is reported with `kind: check` on the new head. **Before asking for the merge, read
    Canopy's `batch`** (in Canopy): say the branch is clear, or what it waits on. The user merges it, or asks Claude to,
    in the repo's merge style (by default a merge commit for a sprint PR). Name any open sprint stacked on this one:
    after the merge it should bring the default branch in. **Straight after the merge** (or once the user says they
    merged), `git fetch origin`: Canopy sees the merge from the fetched `origin` and tells the other branches. After
    the merge, if the sprint has a worktree, offer
    `/canopy:worktree remove <id>`; deleting the branch is asked, not assumed.

Never merge without the user asking.

Arguments: $ARGUMENTS

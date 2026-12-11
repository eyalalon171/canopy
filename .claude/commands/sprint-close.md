---
description: Close a sprint — bring main in, check the Plan against commits, run tests and CI, walk manual checks, ADR and drift checks, a short retro, fill Close, apply Deviations to the roadmap and its Changelog. Merges only when asked.
argument-hint: "[<phase>.<n> | name]"
---

Close a sprint. Resolve it the way `/sprint-resume` does (id or name, across open branches; nothing given → list and
ask) and get onto its branch the same way (clean tree; if it's checked out in another worktree, close it there). If
Close is already filled, ask whether to overwrite or stop.

**Every question goes through `AskUserQuestion`**: up to 4 per call, 2–4 options each, recommended option first,
`multiSelect` where several answers can be true. Offer your own candidates (surprises, durable lessons) as options.

## Steps

1. **Stacked sprints first.** If `base` is another sprint's branch: has that sprint merged? If not, stop — it merges
   first. Once it has, treat `main` as the base (`base: main` in the Close).

2. **Bring `main` in if it moved.** `git fetch`; if `git log --oneline HEAD..origin/main` is non-empty, ask: **merge
   `main` in (Recommended — no history rewrite)** or **rebase onto `main`** (only if the branch isn't shared; a
   pushed branch then needs a force-push, which the maintainer approves). Do it before the steps below. Conflicts are
   expected in `docs/roadmap.md` (Changelog, shared tables) and `CLAUDE.md`: keep both sides and show each
   resolution. A conflict in code means two sprints crossed a boundary — stop and surface it.

3. **Plan vs commits.** `git log main..HEAD --oneline`. Checked items with no commit; commits that map to no item
   (propose adding them). For each unchecked item ask: done but not ticked, deferred, or dropped? A deferred item
   becomes a roadmap Task in its phase, a new sprint seed, or a GitHub issue — **nothing is silently dropped.**
   **A ticked Testing item names a test for each of its clauses** (maintainer, 2026-12-11, sprint 5.17 retro): read
   it clause by clause and find each one's test; a clause with none gets one now, or is asked about. 5.17 ticked P2's
   line with "a batch counts as one of the five asks" untested, and P4a's with the lead's routing untested.

4. **Automated tests.** Run `pnpm ci:local` and anything specific the sprint's Testing section lists; report per
   item. A sprint that changed packaging (`electron-builder.yml`, `electron.vite.config.ts`, `build/`, `scripts/`,
   or a dependency) also runs `pnpm dist` and `pnpm e2e:packaged` (`CLAUDE.md` → *Toolchain*). A sprint PR stays a
   draft until the close is committed, so CI hasn't run yet: it runs once, in step 14. If the PR is already ready,
   check its CI (`gh pr checks <branch>`). Any failure → ask: fix now, defer (documented), or
   known-broken.

5. **Manual verification:** prepare, walk, then verify each item, as `CLAUDE.md` says (*A manual check is prepared,
   walked, then verified*): set up what it needs first, give numbered steps with what each should show, then check
   each step against what it left behind and report pass or fail per step before asking for the maintainer's notes.
   Don't close on a "no" or "skipped" unless they explicitly defer it.

6. **Log check.** Every problem raised in the Log is resolved or explicitly deferred. Flag silent drops.

7. **Drift checks.**
   - **ADRs:** did the sprint make a hard-to-reverse decision without one, or change something an ADR describes? List
     each; write or amend the ADR now if the maintainer agrees (`docs/adr/README.md` has the process).
   - **Docs:** README, CONTRIBUTING and `CLAUDE.md` still describe reality? List the sections the diff touches
     conceptually and fix what's stale.
   - **Brief:** did the sprint change a brief decision? Amend the brief with a dated note rather than let it drift.
   - **Public-content scan** (the repo is public; maintainer, 2026-12-04, sprint 0.1 retro): scan everything this
     sprint adds — `git diff main...HEAD` plus uncommitted changes — for anything sensitive, using the full list in
     `/commit-message` → *Rules*: secrets and tokens, personal data (emails, phone numbers, home-directory paths),
     names of the maintainer's private projects, and code copied from projects whose license forbids it. A per-commit
     scan misses what was committed without `/commit-message`; this one doesn't. Report each hit with file and line,
     and fix it before the close is committed. Scrubbing something already pushed means rewriting history: say so,
     and the maintainer decides.
   - **Licence notices in the build** (maintainer, 2026-12-06, sprint 2.5 retro): for each piece of third-party code
     the sprint adds, build (`pnpm exec electron-vite build`) and check `out/` still contains its notice
     (`CLAUDE.md` → *Third-party code*).

8. **Retro — one batched question:** what surprised us vs the plan; what to do differently; any judgment call that
   should become durable (an ADR, a `CLAUDE.md` line, a command edit). Each durable item names its destination; the
   maintainer decides whether to apply it now.

9. **Fill Close:**
   - **Outcome:** what exists now, with a pointer (PR, files).
   - **Tests:** pass/fail summary, CI link. **Manual verification:** confirmed or deferred items.
   - **ADRs written:** numbers, or "none".
   - **Retro:** step 8. **Deferred:** each item and where it went (step 3).
   - **Deviations:** YAML list of roadmap changes this close drives — `action` (`add` · `reshape` · `split` · `drop`
     · `reorder` · `none`) / `target` / `change` / `rationale`. Nothing to change → a single `action: none`.
   - **Next hint:** optional one line, a delta against the roadmap.

10. **Apply to `docs/roadmap.md`:** this sprint's rows → 🟢 (Sprints table and Execution queue); each Deviation;
    the step-3 rows; any task that pointed here (`→ sprint <id>`) → 🟢; the phase → 🟢 if all its sprints are.

11. **Changelog**, at the top of `## Changelog`:
    ```markdown
    ### <today> — sprint <id> close
    - <action>: <one-line summary>
    ```
    One bullet per Deviation; `action: none` renders as `- no downstream changes`.

12. **Frontmatter:** `status: closed`, `closed: <today>`.

13. **Show the diff** (sprint file, roadmap, any ADR or doc edits) with the Deviations and Changelog side by side.
    Commit only if the maintainer asks (prefix `sprint <id> close:`).

14. **CI once, then merge only when asked.** Offer to push and open (or update) the PR as a draft
    (`gh pr create --draft`; title in the commit format, body linking the sprint file and closing its `issues`). Once
    the close is committed and pushed, run **`pnpm ci:report`** on the pushed head, with a clean tree (maintainer,
    2026-12-09, T4-8): it runs `pnpm ci:local` on this Mac and `pnpm check` in a Linux container, and posts each exit
    code to the commit as the `ci:local (macOS)` and `ci:local (Linux)` statuses, the PR's gate. Report each result with
    the end of its output; a failure → fix, push, run it again. Once both pass, mark the PR ready (`gh pr ready`; sprint
    1.5 retro). **In Canopy, report the result with its `gate` tool** (`mcp__canopy__gate`, loaded with `ToolSearch`
    if it's deferred: `result` passed or failed, `commit` the head it ran on); nothing else reports it (ADR 0023,
    sprint 5.7). A PR from a branch of this repo starts no GitHub job (`CLAUDE.md` → *Toolchain*): `gh pr checks <n>`
    shows the two statuses, and green means both on the head commit. If a run on demand was asked for
    (`gh workflow run CI`), watch it job by job (maintainer, 2026-12-08, sprint 5.3 close): a Monitor that polls
    `gh run list --commit <sha>` and each run's jobs every ~45 s, prints each job the moment it ends, and stops once
    every run has completed; a failure is reported at once, with its log
    (`gh api repos/<owner>/<repo>/actions/jobs/<id>/logs`), and a job still queued after ~10 min is reported, not waited
    on in silence. Once green, tick the sprint file's CI box and record the two statuses in **Tests**, commit
    (`sprint <id> close: CI passed on the PR`) and push, **before** the merge (maintainer, 2026-12-05, sprint 2.2
    close). That push is only Markdown, so it needs no second run. Any other commit pushed after that needs
    `pnpm ci:report` again before the merge, unless it too is only Markdown (`*.md`) and `pnpm check` passes; in
    Canopy, report that `pnpm check` with `gate` and `kind: check` on the new head. **Before asking for the merge, read
    Canopy's `batch`** (in Canopy): say the branch is clear, or what it waits on. The
    maintainer merges it, or asks Claude to (`gh pr merge --merge` once both statuses are green on the last commit) —
    always a **merge commit** for a sprint PR (`CLAUDE.md` → *Branches, worktrees and commits*). Name any open sprint
    stacked on this one: after the merge it should bring `main` in. **Straight after the merge** (or once the
    maintainer says they merged), `git fetch origin`: Canopy sees the merge from the fetched `origin` and tells the
    other branches. After the merge, if the sprint has a worktree,
    `/worktree remove <id>`; deleting the branch is asked, not assumed.

Never merge without the maintainer asking.

Arguments: $ARGUMENTS

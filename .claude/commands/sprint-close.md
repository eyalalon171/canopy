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

4. **Automated tests.** Run `pnpm ci:local` and anything specific the sprint's Testing section lists; report per
   item. A sprint that changed packaging (`electron-builder.yml`, `electron.vite.config.ts`, `build/`, `scripts/`,
   or a dependency) also runs `pnpm dist` and `pnpm e2e:packaged` (`CLAUDE.md` → *Toolchain*). A sprint PR stays a
   draft until the close is committed, so CI hasn't run yet: it runs once, in step 14. If the PR is already ready,
   check its CI (`gh pr checks <branch>`). Any failure → ask: fix now, defer (documented), or
   known-broken.

5. **Manual verification:** walk each item with the maintainer. Don't close on a "no" or "skipped" unless they
   explicitly defer it.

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

14. **CI once, then merge only when asked.** Offer to push and open (or update) the PR as a draft (`gh pr create
    --draft`; title in the commit format, body linking the sprint file and closing its `issues`). Once the close is
    committed and pushed, run **`pnpm ci:report`** on the pushed head, with a clean tree (maintainer, 2026-12-09,
    T4-8): it runs `pnpm ci:local` and posts its exit code to the commit as the `ci:local (macOS)` status, the PR's
    macOS gate. Report its result with the end of its output; a failure → fix, push, run it again. Once it passes,
    mark the PR ready (`gh pr ready`): CI's Ubuntu job runs once, on the finished branch (maintainer, 2026-12-05,
    sprint 1.5 retro). **Watch every run, job by job** (maintainer, 2026-12-08, sprint 5.3 close): marking it ready
    starts every workflow the PR matches on its head commit. Watch them with a Monitor that polls `gh run list
    --commit <sha>` and each run's jobs every ~45 s, prints each job the moment it ends, success or failure, and stops
    once every run has completed. Report a failure at once, with its log (`gh api
    repos/<owner>/<repo>/actions/jobs/<id>/logs`; `gh run view --log-failed` waits for the whole run). Green means the
    `ci:local (macOS)` status and every job of every run on that commit. A job still queued after ~10 min is reported,
    not waited on in silence. Once CI is green, tick the sprint file's CI box and record the run (PR and run links, and
    the `ci:local (macOS)` status) in **Tests**, commit (`sprint <id> close: CI passed on the PR`) and push, **before**
    the merge (maintainer, 2026-12-05, sprint 2.2 close). That push is only Markdown, so it needs no second run. No
    push runs CI (`CLAUDE.md` → *Toolchain*): any other commit pushed after that needs `pnpm ci:report` and `gh
    workflow run CI --ref <branch> -f e2e=none` before the merge, unless it too is only Markdown (`*.md`) and `pnpm
    check` passes. The maintainer merges it, or asks Claude to (`gh pr merge --merge` once CI is green on the last
    commit) — always a **merge commit** for a sprint PR (`CLAUDE.md` → *Branches,
    worktrees and commits*). Name any open sprint stacked on this one: after the merge it should bring `main` in.
    After the merge, if the sprint has a worktree, `/worktree remove <id>`; deleting the branch is asked, not assumed.

Never merge without the maintainer asking.

Arguments: $ARGUMENTS

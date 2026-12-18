# This repo's workflow rules

This repo's rules for each of the `canopy` plugin's workflow skills (`plugin/skills/`), read with the skill. The skill
holds the steps every repo shares; a section here holds only what the skill can't know about this repo, and wins
where the two differ. A skill with no section here follows `CLAUDE.md` and the skill alone.

A lesson from a retro goes in the skill when it holds for any repo, and here when it rests on this repo's tools
(`CLAUDE.md` → *Where things go*).

## Every skill

- **Sprint ids are `<phase>.<n>`** (maintainer, 2026-12-11, sprint 5.15): this repo numbers no follow-ups, so it
  uses none of the skills' deeper ids (`2.4.1`). A follow-up is the next sprint in its phase, on a branch
  `sprint-<phase>.<n>-<slug>`, and a task promoted to a sprint renames its branch to that, after asking.
- **Every boundary names these files' owners** (moved here from *worktree* on 2026-12-12, sprint 5.23, so `task`,
  `sprint-start` and `batch` reach them outside a worktree too):
  - **Files every branch adds to** (maintainer, 2026-12-07, sprint 5.1 retro): `src/shared/api.ts`,
    `src/preload/index.ts` and `src/main/index.ts`. Each branch adds its calls in a block of its own, commented with
    its sprint or task, at the end of `CanopyApi`, of `CHANNELS` and of the preload's object, and its imports in one
    place in `main/index.ts`; the second to merge keeps both blocks. 5.1's merge with 1.6 and 2.9 conflicted only
    there.
  - **`src/renderer/src/styles.css` too** (the second batch of 2026-12-17's retro): a branch puts its rules beside the
    rules of the component it changes, and its `:root` variables beside their kin, never at the file's end; a boundary
    names any two branches that style one component, as a chain. In that batch T7-41, T7-42, T5-120 and 7.4 each
    appended a block at the end, and two of them needed a keep-both fix the chain hadn't named.
  - **Shared files to give an owner** in the boundary: `e2e/` and its helpers (`e2e/app.ts`), and `src/shared/api.ts`
    (maintainer, 2026-12-06, sprint 4.2 retro: 4.1 and 4.2 both edited the e2e launch code, which neither split
    named, and the merge had a code conflict). **The e2e fake `claude` too** (`e2e/fake-agent/`; maintainer,
    2026-12-14, the batch of 2026-12-14's retro): 5.19 and T7-3 each added a command after `api` there, and T7-3
    redid its close to keep both.
  - **The e1 harness's check lists** (maintainer, 2026-12-14, the second batch of 2026-12-14's retro):
    `tools/e1-harness/src/checks.ts`, `checks-run.ts`, `checks.test.ts` and `checks.fixture.json` get one owner in a
    batch, or an order the boundaries name. T5-96, 7.5 and 7.1 each appended a check at the end of all four, "a block
    of its own", and the same place still conflicted twice.
- **A UI change is looked at in the built app** before it is called done or handed over (`CLAUDE.md` → *Working
  together*), by a task's `close` and a sprint's alike (moved here from *worktree*, sprint 5.23).
- **Canopy is dark only, so a plan asks for dark screenshots only** (maintainer, 2026-12-13, T2-35): 5.25's plan asked
  for a look "in light and dark", and only dark could be taken. A light theme is in the roadmap's Deferred.
- **Decision records are the ADRs** in `docs/adr/`, `README.md` its index; a sprint file's Close lists them under
  *Decisions recorded*, which older sprint files call *ADRs written* (sprint 5.23).

## batch

- **The gate of a batch is the train's: `pnpm ci:report --train`** (sprint 5.18), run by the lead once Canopy has built
  the train. It runs on the train's commit as the plain `ci:report` runs on a branch's head, and posts both statuses
  to every train branch's pushed head, naming the train; the lead reports it with `gate` on the train's commit. It
  refuses when a branch's head on `origin` moved since the build. One run at a time, behind the same lock.
- **A worker never runs `pnpm ci:report` or `pnpm ci:local`**: its close is `pnpm typecheck`, `pnpm lint`,
  `pnpm exec prettier --check` on the files it changed and `pnpm exec vitest related --run` on them (maintainer,
  2026-12-14, the batch of 2026-12-14's retro), **every file it changed, stylesheets, fixtures and JSON
  included, never a list cut to `.ts` and `.tsx`** (the batch of 2026-12-17, T4-53: T7-22's and T7-23's closes passed
  `related` only their `.ts`/`.tsx` files, so `styles.test.ts` never ran and the train's first gate failed on it), and a change to
  `vitest.config.ts` runs the whole unit suite that way, as Vitest counts its config as every test's (T4-53), then the e2e specs its boundary names (`pnpm e2e e2e/<name>.spec.ts`,
  no `--`: `CLAUDE.md` → *Toolchain*), a push, and `gate` with `kind: check` on the pushed head. The whole
  `pnpm check` runs once, in the train's gate. In that batch six workers ran it about a dozen times between them,
  1.5 to 3 min each, and four at once queued about 14 min for the lock.
- **A worker whose change may behave differently on Linux runs the Linux check before *ready*** (maintainer,
  2026-12-15, the batch of 2026-12-15's retro): a shell script, the hook transport, a socket's close, a CLI's output
  read: `lockf -k /tmp/canopy-batch-<n>.lock pnpm ci:report --only linux --no-post`, which posts nothing. Its boundary
  says so. In that batch 7.2's answering hook got no reply on Linux (dash's stdin for a background job, OpenBSD `nc`
  after a half-close), and only the train's gate ran its tests there.
- **A test that fails in a worker's full run is the branch's until it fails without it** (maintainer, 2026-12-15, the
  batch of 2026-12-15's retro): passing alone is no evidence of a flake. The worker runs it in the full suite with its
  change taken out before calling it one. In that batch 7.2 reported `canopy-session.spec.ts:157` as a flake, as it
  passed alone 3 of 3; it failed in both full runs with 7.2 and in none without, a race 7.2's fake had made.
- **A Markdown-only commit after a worker's passed check** (its sprint file's close, an ADR's status) **runs
  `pnpm exec prettier --check` on the changed files alone** before its `gate` kind check (maintainer, 2026-12-14,
  the third batch of 2026-12-14's retro): 5.19's ADR close ran a second whole `pnpm check` for it.
- **The lead decides in each boundary whether a worker runs the full `pnpm e2e`** (maintainer, 2026-12-12, the third
  batch): only for a change on a path every session takes (how a session starts, what a light means, found
  worktrees), and then one worker at a time, which the boundary says; otherwise the named specs alone, as the train's
  gate runs the whole suite once. In that batch 5.21 and 5.22 each ran it unasked, at the same time, on a machine
  where another worker's unit test had just failed on timing under load.
- **One heavy run at a time on the machine, and no CPU burners** (maintainer, 2026-12-12, the fourth batch): a batch's
  workers and its lead share one machine, so each runs every `pnpm check`, `test`, `typecheck`, `lint`, `e2e`,
  `build` or `dist`, every `vitest` run and the built app's launch through the one lock the lead names in each
  start prompt (`lockf -k /tmp/canopy-batch-<n>.lock <command>`), and the others wait their turn. A loop takes the lock for one run at a time. A
  timing failure is reproduced with a driven clock, a stubbed delay or a forced order, never by loading the machine.
  In that batch T4-17's 28 busy loops beside six workers' own checks took the load average past 100: 29 unit tests in
  the lead's `pnpm check` failed on timeouts, and the laptop logged out, ending every session's turn.
- **The lead's own runs go through the batch's lock too** (the fourth batch's retro, 2026-12-13): its checks of the
  plan branch and the train's gate (`lockf -k /tmp/canopy-batch-<n>.lock pnpm ci:report --train`); under the lock
  that batch's load average stayed near 10.
- **A sprint file's `touches` in a batch names files, not folders** (the fourth batch's retro): Canopy warns a worker
  on each file another branch touches, and 4.3's `src/main/agents/claude/` warned T4-17 about a test 4.3 never
  changed.
- **A boundary names the files the lead found in the code, not the ones a row names** (the fifth batch's retro,
  2026-12-13): T5-90's row and boundary named `SettingsView.tsx` and a case today's window can't reach, though the
  lead's own grep found no setup state there; its worker found the real file, `RepoStartFields.tsx`. The fourth
  batch's T5-89 was the same kind.
- **A branch whose spec or code a later branch needs messages that branch's session itself** (the fifth batch's
  retro): its boundary says so, and the lead relays nothing. In that batch the lead passed T5-90's spec name and
  readiness to 4.4, as 4.4's boundary had promised.
- **A check and what follows it are chained with `&&`, never `;`** (the fourth batch's retro; `CLAUDE.md` → *read a
  check's exit code*): the lead's `pnpm check …; git commit … && git push` pushed a commit whose check had failed.
- **When Canopy looks wrong in a batch, the lead reads the transcripts of the sessions involved** (maintainer,
  2026-12-13, T4-21; `CLAUDE.md` → *A manual check*), beside git, `gh` and Canopy's log: what each worker was sent,
  what it answered, and what it is waiting on, before asking it or the maintainer.
- **The lead's batch branch is `plan-<date>`** (`CLAUDE.md` → *Branches*), in a worktree of its own: the main checkout
  is what the maintainer's `pnpm dev` serves, and Claude switches its branch only after asking. The lead stays in the
  main checkout on `main` and names the branch to Canopy with `train` `own` (sprint 5.22, 2026-12-12), so it rides
  last in the train and gets no session of its own; its check is reported with `gate` and `branch`.
- **The merge** is `gh pr merge --merge` for each PR in the train's order, the lead's `plan-<date>` PR last, with `git
  fetch origin` after each. A Linux half that fails only on Vitest timeouts in real-git tests the batch didn't change
  is run again alone (`pnpm ci:report --train --only linux`) once the machine is less loaded (T4-14), once: every
  real-git test file has 30 s since T4-14, and the first train with it passed its Linux half on the first run (3 min,
  2026-12-12; T4-18), so a second timeout is a failure, reported with a task row.
- **A branch that merged another train branch in is checked for GitHub's `mergeable` once the branches before it
  merged** (the hardening batch's retro, 2026-12-13): it can have two merge bases with `main` by then, which `git
  merge-tree` resolves and GitHub's merge refuses (#122). Its worker then merges `origin/main` in, and the merge goes
  ahead only when that commit's tree is the train's for that car (`git log --first-parent <train>`), with no regate.
- **A batch's mode is the maintainer's tick at its start** (sprint 7.6, 2026-12-13): this repo's batches start with
  *Semi-auto* ticked (maintainer, 2026-12-13, the fourth batch's retro; the repo's own mode in Canopy's *Settings*), and
  the lead never asks for either mode nor treats an unticked start as a question. In a semi-auto batch the
  lead's cleanup (`remove_worktrees` with the merged branches) runs with no *Confirm*, so step 7's check of the files
  only a worktree has comes first all the same; the merge still waits for the maintainer's yes.
- **The batch's manual checks are one row**, written by the lead at the start, walked once the whole batch is on
  `main`, in one build of it (`CLAUDE.md` → *Working together*).
- **A sprint in a batch that changes skills checks before its merge only what needs the sprint open and the branch's
  skills** (maintainer, 2026-12-12, T5-49, sprint 5.23): `/canopy:sprint-resume` on its own branch, and a read of each
  changed skill in a session started with `claude --plugin-dir <its worktree>/plugin`. A check that needs the built app
  (a skill driving Canopy's session API, Canopy's view of the plan) goes in the batch's manual-check row, walked after
  the merge. In the second batch of 2026-12-12 the lead read `CLAUDE.md`'s two rules (checks on the branch's copy;
  in a batch, checks wait) the other way.
- **The retro** (maintainer, 2026-12-12) is measured against the
  [batch-flow brief](research/briefs/batch-flow-design-brief.md)'s *Success measures*: time from the last *ready* to
  the last merge, full gate runs, messages per task, asks, false notices. It goes in `docs/batches/<date>.md`, one
  file per batch, written as public (no personal data, no local paths), and its follow-up rows are added by the lead
  on `main`.

## sprint-close

- **The check before the close is `pnpm check`** (`CLAUDE.md` → *Toolchain*), and anything the sprint's Testing
  lists; `pnpm ci:local` runs once, inside the gate (maintainer, 2026-12-12, T5-27). A sprint that changed packaging
  (`electron-builder.yml`, `electron.vite.config.ts`, `build/`, `scripts/`, or a dependency) also runs `pnpm dist`
  and `pnpm e2e:packaged`.
- **In a lead's batch** (sprint 5.18): no `pnpm ci:report` and no roadmap rows; the close is `pnpm check`, the e2e
  specs its Testing names, the sprint file's Close, a push, `gate` with `kind: check`, and one message to the lead
  (*batch* above).
- **A skills sprint's fresh read** (maintainer, 2026-12-12, sprint 5.23 retro) is `claude -p` from the worktree with
  `--plugin-dir <worktree>/plugin`, `--model claude-haiku-5-5`, `--allowedTools Read,Grep,Glob` and `< /dev/null`,
  under `env -u` for each `CANOPY_*` variable (the session's socket and secret are not the child's), with
  `~/.claude.json`'s keys listed before and after. 5.23's, ten checks and a hunt for contradictions, found three gaps
  between skills that the audit it restored had missed.
- **Licence notices in the build** (maintainer, 2026-12-06, sprint 2.5 retro): for each piece of third-party code
  the sprint adds, build (`pnpm exec electron-vite build`) and check that `out/` still contains its notice
  (`CLAUDE.md` → *Third-party code*).
- **The PR's gate is `pnpm ci:report`** (maintainer, 2026-12-09, T4-8), **run once, on the work, before the close**
  (maintainer, 2026-12-12, T5-27). Push the work to the draft PR, report `gate` `running`, and run `pnpm ci:report` on
  the pushed head with a clean tree: it runs `pnpm check` then `pnpm e2e` on this Mac and `pnpm check` in a Linux container, and
  posts each exit code to the commit as the `ci:local (macOS)` and `ci:local (Linux)` statuses. Report each result
  with the end of its output, and with Canopy's `gate`; a failure → fix, push, run it again. Once both pass, write the
  close with the run in **Tests** (both statuses, with their times), commit and push it, and run `pnpm ci:report` on
  it again: it is Markdown only, so the script runs `pnpm check` alone and posts both statuses naming the close's tree
  (the exception below), which the merge's push to `main` finds. Then `gh pr ready` (sprint 1.5 retro). The PR stays a draft until then. Before T5-27 the gate ran after the close, `pnpm ci:local`
  before both, and a third commit recorded the green run.
- **A PR from a branch of this repo starts no GitHub job** (`CLAUDE.md` → *Toolchain*): `gh pr checks <n>` shows the
  two statuses, and green means both on the head commit. A run on demand (`gh workflow run CI`, `pnpm check` only since
  sprint 4.4) is watched as the skill says.
- **The CI box and Tests are filled in the close itself**, since the gate passed before it (maintainer, 2026-12-12,
  T5-27); no separate `sprint <id> close: CI passed on the PR` commit (sprint 2.2 close) is needed.
- **The Markdown-only exception** (maintainer, 2026-12-05, sprint 2.2 close; in the script since sprint 4.4): a push
  after the green run gets `pnpm ci:report` again before the merge. When everything pushed since is Markdown outside
  the folders of test data (`CLAUDE.md` → *Toolchain*), the script sees it and runs `pnpm check` alone, about a minute,
  posting both statuses and saying why; report it with `gate` as any gate. The close above is such a push.

## task

- **Before `close`'s PR:** `pnpm check` passes, with its output; a packaging change also passes `pnpm dist` and
  `pnpm e2e:packaged`, as for a sprint (*sprint-close* above).
- **In a lead's batch** (sprint 5.18), `close` runs no `pnpm ci:report` and marks no row: `pnpm check`, the e2e specs
  its boundary names, a push, `gate` with `kind: check`, and one message to the lead (*batch* above).
- **The gate** is the same as a sprint's, and comes before the done row (maintainer, 2026-12-12, T5-27): the work
  committed and pushed to the draft PR, `pnpm ci:report` on that head, and only once both statuses pass, the 🟢 row
  and its Changelog line committed and pushed on `pnpm check` alone (`gate` with `kind: check`), then `gh pr ready`.
  So the row never says *Done* before the gate passed.

## worktree

- **Install** with `pnpm install --frozen-lockfile` in each new worktree; pnpm's store is shared, so it's fast.
  **In Canopy, `.canopy/setup.sh` is that install** (maintainer, 2026-12-12, T5-32): worktrees started through
  `start_sessions` get it from the repo's setup script. **Canopy copies the main folder's `.env*` itself**
  (maintainer, 2026-12-12, T5-45; copies since T5-54; ADR 0009 amended): every worktree it makes gets a copy of each
  top-level `.env*` that git ignores there, before the setup script runs, so the script makes none. **And no
  `.claude/settings.local.json`** (maintainer, 2026-12-18, T5-140): Claude Code reads the main folder's from a
  worktree and saves its rules there (`pnpm e1 checks`' `worktree-rules`). A worktree made by hand gets the same from
  `/canopy:worktree`.
- **Side by side:** `pnpm e2e` and a launch by hand use a temporary data folder and a hidden window (`CLAUDE.md` →
  *Never touch the maintainer's own Canopy*), so several worktrees run them at once. Never `pnpm dev`.
- **A task in its worktree** runs `pnpm check` before calling it done, and is gated as *task* above.

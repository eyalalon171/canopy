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

## sprint-close

- **The check before the close is `pnpm ci:local`** (`CLAUDE.md` → *Toolchain*), and anything the sprint's Testing
  lists. A sprint that changed packaging (`electron-builder.yml`, `electron.vite.config.ts`, `build/`, `scripts/`, or
  a dependency) also runs `pnpm dist` and `pnpm e2e:packaged`.
- **Licence notices in the build** (maintainer, 2026-12-06, sprint 2.5 retro): for each piece of third-party code
  the sprint adds, build (`pnpm exec electron-vite build`) and check that `out/` still contains its notice
  (`CLAUDE.md` → *Third-party code*).
- **The PR's gate is `pnpm ci:report`** (maintainer, 2026-12-09, T4-8). The PR stays a draft until the close is
  committed, so CI runs once. Once the close is pushed, run `pnpm ci:report` on the pushed head with a clean tree: it
  runs `pnpm ci:local` on this Mac and `pnpm check` in a Linux container, and posts each exit code to the commit as
  the `ci:local (macOS)` and `ci:local (Linux)` statuses. Report each result with the end of its output; a failure →
  fix, push, run it again. Once both pass, `gh pr ready` (sprint 1.5 retro), and report the result with Canopy's
  `gate`.
- **A PR from a branch of this repo starts no GitHub job** (`CLAUDE.md` → *Toolchain*): `gh pr checks <n>` shows the
  two statuses, and green means both on the head commit. A run on demand (`gh workflow run CI`) is watched as the
  skill says.
- **Once green,** tick the sprint file's CI box, record the two statuses in **Tests**, and commit it as
  `sprint <id> close: CI passed on the PR` (maintainer, 2026-12-05, sprint 2.2 close).
- **The Markdown-only exception** (maintainer, 2026-12-05, sprint 2.2 close): a push after the green run needs
  `pnpm ci:report` again before the merge, unless everything pushed since is Markdown (`*.md`) and `pnpm check`
  passes; report that `pnpm check` with `gate` and `kind: check` on the new head. The CI-passed commit above is such a
  push.

## task

- **Before `close`'s PR:** `pnpm ci:local` passes, with its output; a packaging change also passes `pnpm dist` and
  `pnpm e2e:packaged`, as for a sprint (*sprint-close* above).
- **The gate** is the same as a sprint's: `pnpm ci:report` on the pushed head once the done row is pushed, `gh pr
  ready` once both statuses pass, and the Markdown-only exception after it (*sprint-close* above).

## worktree

- **Install** with `pnpm install --frozen-lockfile` in each new worktree; pnpm's store is shared, so it's fast.
  **In Canopy, `.canopy/setup.sh` is that install** (maintainer, 2026-12-12, T5-32): worktrees started through
  `start_sessions` get it from the repo's setup script, and no links to the main folder's local files, which the
  script doesn't make.
- **Side by side:** `pnpm e2e` and a launch by hand use a temporary data folder and a hidden window (`CLAUDE.md` →
  *Never touch the maintainer's own Canopy*), so several worktrees run them at once. Never `pnpm dev`.
- **Files every branch adds to** (maintainer, 2026-12-07, sprint 5.1 retro): `src/shared/api.ts`,
  `src/preload/index.ts` and `src/main/index.ts`. Each branch adds its calls in a block of its own, commented with its
  sprint or task, at the end of `CanopyApi`, of `CHANNELS` and of the preload's object, and its imports in one place in
  `main/index.ts`; the second to merge keeps both blocks. 5.1's merge with 1.6 and 2.9 conflicted only there.
- **Shared files to give an owner** in the boundary: `e2e/` and its helpers (`e2e/app.ts`), and `src/shared/api.ts`
  (maintainer, 2026-12-06, sprint 4.2 retro: 4.1 and 4.2 both edited the e2e launch code, which neither split named,
  and the merge had a code conflict).
- **A task in its worktree** runs `pnpm check` before calling it done, and is gated as *task* above. A UI change is
  looked at in the built app first (`CLAUDE.md` → *Working together*).

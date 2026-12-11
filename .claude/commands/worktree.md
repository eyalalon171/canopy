---
description: Set up git worktrees so sprints and tasks can run in parallel Claude sessions, one per worktree (reserve each id, cut its branch, link local files, install dependencies, draft who owns which files); list open work and worktrees; or remove a worktree after its merge. Doesn't open a sprint or start a task.
argument-hint: "<id> [slug] [<id> [slug] …] | list | remove <id>   (id: a sprint like 2.9, or a task like T2-16)"
---

Run several sprints and tasks at the same time, each in its own Claude Code session, one per git worktree. **Only
needed when two sessions work at once**: a single session just switches branches (`/sprint-resume`). This command
does the setup; the work itself starts **inside the new worktree**: `/sprint-start` for a sprint (it detects
worktree mode), `/task start <id>` for a task.

Why: two sessions in one folder commit each other's files and fight over the checked-out branch.

Questions with a small set of answers go through `AskUserQuestion` (recommended option first).

## Ids, branches and folders

| Kind | Id | Branch | Folder (a sibling of the main folder) |
|---|---|---|---|
| Sprint | `<phase>.<n>`, e.g. `2.9` | `sprint-<phase>.<n>-<slug>` | `<main>-<phase>.<n>`, e.g. `../canopy-2.9` |
| Task | `T<phase>-<n>`, e.g. `T2-16` | `task-t<phase>-<n>-<slug>` | `<main>-t<phase>-<n>`, e.g. `../canopy-t2-16` |

A task's id must be a ⚪ or 🟡 row in `main`'s roadmap, not already `→ sprint`. A sprint's id is a planned sprint
(a file with `status: planned` on any branch) or the next free number in its phase (`/sprint-start` step 4's rule).
The slug comes from `$ARGUMENTS`, else from the planned sprint's branch name or a few words of the task; confirm it.

## What is shared between worktrees

| Thing | Shared? | Consequence |
|---|---|---|
| Git branches, `main` | yes | Creating the branch **reserves the id** everywhere. A branch can be checked out in only one worktree. |
| `node_modules/` | no | Installed fresh with `pnpm install` (fast: pnpm's store is shared). |
| `.claude/settings.local.json`, `.env*` | linked, if they exist | Symlinked to the main folder's copies: one source of truth. Never copied or printed. |
| Dev servers and the Electron app | port / single instance | `pnpm e2e` and hand launches use a temporary data folder and a hidden window (`CLAUDE.md`), so several can run at once; never `pnpm dev`. |
| `pnpm-lock.yaml` | merge | Two branches that change dependencies conflict here; the second to merge runs `pnpm install` again rather than hand-merging it. |
| `src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts` | merge | Each branch adds its calls in a block of its own, commented with its sprint or task, at the end of `CanopyApi`, of `CHANNELS` and of the preload's object, and its imports in one place in `main/index.ts`. The second to merge keeps both blocks (maintainer, 2026-12-07, sprint 5.1 retro: 5.1's merge with 1.6 and 2.9 conflicted only there). |
| `docs/roadmap.md`, `CLAUDE.md` | merge | Every branch edits them; each edits only its own roadmap rows (a sprint its sprint's, a task its task's); conflicts stay in the Changelog. |

## `list`

Read-only. One table: each worktree (`git worktree list --porcelain`) with its path and branch; every open sprint and
task branch (`CLAUDE.md` → *Branches, worktrees and commits*: merged means its PR merged) with its sprint file's
title and status (`git show <branch>:<sprint file>`) or its task row (`git show <branch>:docs/roadmap.md`), PR state,
and whether it has a worktree.

## Setup (default) — one id or several

1. **Pre-flight.**
   - Find the main folder: `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`. Run every step from
     there with `git -C`, whatever folder this session is in. Never switch the branch of an existing worktree.
   - `git fetch`; if `main` is behind `origin/main`, say so and ask before updating it. If `main` is **ahead** of
     `origin/main`, say so too: branches cut now carry those commits into their PRs until `main` is pushed.
   - **What the worktrees need must be on `main`**: a planned sprint's file, the roadmap rows of the tasks. If any is
     only uncommitted in the main folder or on another branch, stop and say what to commit first.
   - Run `list` and show it.

2. **Resolve each id** from `$ARGUMENTS` (several may be given; with none, propose the next unstarted sprint in
   `main`'s Execution queue and the open tasks no branch claims). Refuse an id a branch already claims
   (`sprint-<id>-*` or `task-<id>-*`, local or remote). Show the resolved list (id, kind, branch, folder) and confirm
   it once.

3. **Overlap check, across everything open.** For each new id and each open branch, what it touches: a sprint's
   `touches`, a task's likely files (from its row and the code), `git diff --stat main...<branch>`, and uncommitted
   work in its worktree. Where two plainly need the same module, recommend an order (one waits, or one merges first)
   instead of running them at once; separate roadmap rows are not an overlap. **Tests count as an overlap too**
   (maintainer, 2026-12-07, sprint 2.10 retro): when one reshapes a part of the window that another's e2e test
   drives, the one that merges second rewrites that test, and its file says so.
   **In Canopy the merge order is Canopy's** (ADR 0023, sprint 5.7), when its `batch` tool answers
   (`mcp__canopy__batch`; load it with `ToolSearch` if it's deferred): it works the order out as the branches go,
   within each branch's constraints. An order recommended here is such a constraint, and the later branch's own session
   declares it with `merge_after` at `/sprint-start` or `/task start` (a session declares only for its own branch), so
   step 8 names it. Outside Canopy it stays a recommendation, as before.

4. **For each id, create the worktree and branch** (reserves the id):
   ```bash
   git -C <main> worktree add <folder> -b <branch> main
   ```
   If the folder exists, skip that id and say so.

5. **Local files and dependencies**, for each new worktree:
   ```bash
   [ -f <main>/.claude/settings.local.json ] && mkdir -p <wt>/.claude && ln -s <main>/.claude/settings.local.json <wt>/.claude/settings.local.json
   for f in <main>/.env*; do [ -f "$f" ] && ln -s "$f" <wt>/; done
   (cd <wt> && pnpm install --frozen-lockfile)
   ```

6. **Verify** each (show the output): `git -C <wt> status --porcelain` is empty (the links are ignored);
   `git -C <wt> branch --show-current` is the new branch. No `pnpm check` here (maintainer, 2026-12-10, T5-16): `main`
   is gated, and each worktree's session runs it before its work is done. Seven worktrees' checks took 4m09s of a
   batch whose `git worktree add`, links and installs took 30 s.

7. **Draft each one's boundary**: which open work it runs beside, what it stays out of (step 3), and **which shared
   files it owns** — tests and their helpers (`e2e/`), shared config, `src/shared/api.ts` — giving each shared file
   one owner, or an order (maintainer, 2026-12-06, sprint 4.2 retro: 4.1 and 4.2 both edited
   `e2e/canopy.spec.ts`'s launch code, which neither split named, and the merge had a code conflict). A sprint's
   boundary goes into its file's *Parallel work* section at `/sprint-start`; a task's goes into its PR description.
   **The split is what each sprint's `touches:` and *Parallel work* say** (sprint 5.12): a shared file one sprint
   owns is in its `touches` only, or in both with an order in *Parallel work*. In Canopy, a session that edits a
   file another open sprint's `touches` lists, when its own doesn't, is told which branch has it, so keep `touches`
   to what the sprint changes, and add a file to it once the sprint starts changing it.

8. **Echo**, one block per worktree: the path and branch; the launch line; the boundary draft, with each branch it
   merges after (step 3) for its session to declare. Then a reminder that the branches are local until pushed. Launch
   lines:
   - a sprint: `cd <wt> && claude`, then `/sprint-start <id> <slug>`;
   - a task: `cd <wt> && claude`, then `/task start <id>`, the task itself, and `/task close <id>`.

   In Canopy, a new worktree shows greyed under its repo (ADR 0009, amended), or is added at once when the repo is
   set to. Once it's added, with the repo's *Start a session in a new worktree* on (the default; sprint 5.14), Canopy
   starts its session within 10 s, named after the item (`canopy-<id>`), with the launch line's command typed and not
   sent when the repo's plan is on: the echo says to look for it in the sidebar and press Enter there, not to launch
   another. With the setting off, *Add* it, then start its session there.

Don't open a sprint, write a sprint file, edit the roadmap or commit: the session in each worktree does that.

## Working a task in its worktree

No sprint file and no ceremony: the task's row is its record.

- The branch edits **only its own row**: 🟡 with a next step when work starts (`/task start <id>` marks it, after
  reading the row and the other open work), 🟢 with "Done <date>, #<PR>" in the commit that finishes it, and a
  Changelog line. `/task close <id>` finishes it: `main` brought in, `pnpm ci:local`, a draft PR, the 🟢 row, then
  `pnpm ci:report` on the pushed head and the PR marked ready.
- `pnpm check` before calling it done; `pnpm ci:local` before its PR, and `pnpm ci:report` on the PR's head as its
  gate. A UI change is looked at in the built
  app first (`CLAUDE.md` → *Working together*).
- It reaches `main` through a PR the maintainer merges, **with a merge commit**, as a sprint does (`CLAUDE.md` →
  *Branches, worktrees and commits*). The PR title follows the commit format in `CONTRIBUTING.md`, naming the task (e.g.
  `feat: wrap long lines in Files (T2-16)`).
- A task that grows past ~2 steps or needs a log is promoted: `/sprint-plan` seeded with it, and its branch renamed
  only after asking.

## `remove <id>`

Run after the branch's PR is merged.

1. Find the worktree for `sprint-<id>-*` or `task-<id>-*` in `git worktree list`. Confirm the PR is merged
   (`gh pr list --state merged --head <branch>`). Not merged → stop and say so.
2. `git -C <wt> status --porcelain` shows anything → stop and show it.
3. **Files only this worktree has:** list untracked and ignored files (`git -C <wt> status --porcelain --ignored`)
   that aren't rebuildable (`node_modules/`, build output, caches) or links to the main folder. For each, ask whether
   to copy it to the main folder first; if it exists there with different content, show the diff and ask. Never
   overwrite silently.
4. `git worktree remove <wt>`. Never `--force` without the maintainer's explicit yes. Never `rm -rf` a worktree.
5. Leave the branch (it records the work); ask before `git branch -d` (`-D` only for a squash-merged branch, which
   git doesn't see as merged).

Arguments: $ARGUMENTS

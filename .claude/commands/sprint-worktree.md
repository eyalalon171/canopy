---
description: Set up a git worktree so a sprint can run in a second Claude session at the same time (reserve the id, cut the branch, link local files, install dependencies, draft the Parallel work boundary), list open sprints and worktrees, or remove a worktree after its merge. Doesn't open the sprint.
argument-hint: "[<phase>.<n>] [slug] | list | remove <phase>.<n>"
---

Run two sprints at the same time, each in its own Claude Code session, one per git worktree. **Only needed when two
sessions work at once** — a single session just switches branches (`/sprint-resume`). This command does the setup;
the sprint itself is opened by `/sprint-start` **inside the new worktree**, which detects worktree mode.

Why: two sessions in one folder commit each other's files and fight over the checked-out branch.

Questions with a small set of answers go through `AskUserQuestion` (recommended option first).

## What is shared between worktrees

| Thing | Shared? | Consequence |
|---|---|---|
| Git branches, `main` | yes | Creating the branch **reserves the sprint id** everywhere. A branch can be checked out in only one worktree. |
| `node_modules/` | no | Installed fresh with `pnpm install` (fast: pnpm's store is shared). |
| `.claude/settings.local.json`, `.env*` | linked, if they exist | Symlinked to the main folder's copies: one source of truth. Never copied or printed. |
| Dev servers and the Electron app | port / single instance | Only one session runs the app at a time unless the sprint says otherwise; say which port each uses in the boundary. |
| `docs/roadmap.md`, `CLAUDE.md` | merge | Both branches edit them; each sprint edits only its own roadmap rows; `/sprint-close` brings `main` in first. |

## `list`

Read-only. One table: each worktree (`git worktree list --porcelain`) with its path and branch; every open sprint
branch (`CLAUDE.md` → *Branches, worktrees and commits*: merged means its PR merged) with its sprint file's title and
status (`git show <branch>:<sprint file>`), PR state, and whether it has a worktree.

## Setup (default)

1. **Pre-flight.**
   - Find the main folder: `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`. Run every step from
     there with `git -C`, whatever folder this session is in. Never switch the branch of an existing worktree.
   - `git fetch`; if `main` is behind `origin/main`, say so and ask before updating it.
   - Run `list` and show it.

2. **Pick the id and slug** from `$ARGUMENTS`, or propose the next unstarted sprint in `main`'s roadmap (Execution
   queue, then phase tables) that no branch claims (`sprint-<id>-*`, local or remote). Confirm.
   **Overlap check:** for each open sprint, what it touches (`git diff --stat main...<branch>`, its `touches`, and
   uncommitted work in its worktree). If both plainly need the same module or file, recommend sequencing instead;
   separate roadmap rows are not an overlap.

3. **Create the worktree and branch** (reserves the id):
   ```bash
   git -C <main> worktree add <main>-<phase>.<n> -b sprint-<phase>.<n>-<slug> main
   ```
   A sibling folder, e.g. `../canopy-1.2`. If it exists, stop and ask.

4. **Local files and dependencies:**
   ```bash
   [ -f <main>/.claude/settings.local.json ] && mkdir -p <wt>/.claude && ln -s <main>/.claude/settings.local.json <wt>/.claude/settings.local.json
   for f in <main>/.env*; do [ -f "$f" ] && ln -s "$f" <wt>/; done
   (cd <wt> && pnpm install --frozen-lockfile)
   ```

5. **Verify** (show the output): `git -C <wt> status --porcelain` is empty (the links are ignored);
   `git -C <wt> branch --show-current` is the new branch; `(cd <wt> && pnpm check)` passes.

6. **Draft the Parallel work boundary** for the new sprint's file: which open sprints it runs beside, what it stays
   out of (step 2), and which ports or app instance it uses. **Name the shared code both may need — tests and their
   helpers (`e2e/`), shared config — and give each file one owner** (maintainer, 2026-12-06, sprint 4.2 retro): 4.1
   and 4.2 both edited `e2e/canopy.spec.ts`'s launch code, which neither split named, and the merge had a code
   conflict. Show it; `/sprint-start` in the new session writes it in.

7. **Echo:** the worktree path and branch; the launch line — `cd <wt> && claude`, then
   `/sprint-start <phase>.<n> <slug>`; the boundary draft; a reminder that the branch is local until pushed.

Don't open the sprint, write a sprint file, edit the roadmap or commit — that's `/sprint-start` in the new session.

## `remove <phase>.<n>`

Run after the sprint's PR is merged.

1. Find the worktree for `sprint-<phase>.<n>-*` in `git worktree list`. Confirm the PR is merged
   (`gh pr list --state merged --head <branch>`). Not merged → stop and say so.
2. `git -C <wt> status --porcelain` shows anything → stop and show it.
3. **Files only this worktree has:** list untracked and ignored files (`git -C <wt> status --porcelain --ignored`)
   that aren't rebuildable (`node_modules/`, build output, caches) or links to the main folder. For each, ask whether
   to copy it to the main folder first; if it exists there with different content, show the diff and ask. Never
   overwrite silently.
4. `git worktree remove <wt>`. Never `--force` without the maintainer's explicit yes. Never `rm -rf` a worktree.
5. Leave the branch (it records the sprint); ask before `git branch -d` (`-D` only for a squash-merged branch,
   which git doesn't see as merged).

Arguments: $ARGUMENTS

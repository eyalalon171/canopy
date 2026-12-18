---
name: worktree
description: Set up git worktrees so sprints and tasks run in parallel Claude sessions, one per worktree (reserve each id, cut its branch, copy local files, install dependencies, draft who owns which files); list open work and worktrees; or remove a worktree after its merge. Doesn't open a sprint or start a task.
argument-hint: "<id> [slug] [<id> [slug] …] | list | remove <id>   (id: a sprint like 2.9, or a task like T2-16)"
disable-model-invocation: true
---

Run several sprints and tasks at the same time, each in its own Claude Code session, one per git worktree. **Only
needed when two sessions work at once**: a single session just switches branches (`/canopy:sprint-resume`). This
skill does the setup; the work itself starts **inside the new worktree**: `/canopy:sprint-start` for a sprint (it
detects worktree mode), `/canopy:task start <id>` for a task.

**Inside Canopy, use `/canopy:batch` instead**, for one item as for several. When Canopy's `start_sessions` tool answers
(`mcp__canopy__start_sessions`; load it with `ToolSearch` if it's deferred), a batch of work is planned, started with
one ask, and merged as a train by the `batch` skill, and Canopy makes each worktree itself. Say so and stop, unless
the user only wants `list` or `remove`. This skill is for outside Canopy.

Why: two sessions in one folder commit each other's files and fight over the checked-out branch.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it.

## Ids, branches and folders

| Kind | Id | Branch | Folder (a sibling of the main folder) |
|---|---|---|---|
| Sprint | `<phase>.<n>`, e.g. `2.9`, or deeper, `2.9.1` | `sprint-<id>-<slug>` | `<main>-<id>`, e.g. `../app-2.9`, `../app-2.9.1` |
| Task | `T<phase>-<n>`, e.g. `T2-16` | `task-t<phase>-<n>-<slug>` | `<main>-t<phase>-<n>`, e.g. `../app-t2-16` |

In a repo with several plans, an item of a keyed plan has a keyed id, and its branch and folder carry the key:
`ops-1.2` → `sprint-ops-1.2-<slug>` in `<main>-ops-1.2`, `ops-T1-3` → `task-ops-t1-3-<slug>` in `<main>-ops-t1-3`
(conventions, *A repo with several plans*). A bare id is the first plan's.

A task's id must be a ⚪ or 🟡 row in the default branch's roadmap (its own plan's), not already sent to a sprint (a status such as `🟡 → sprint <id>`). A sprint's id is a planned
sprint (a file with `status: planned` on any branch) or the next free number in its phase (never reused). The slug
comes from `$ARGUMENTS`, else from the planned sprint's branch name or a few words of the task; confirm it.

## What is shared between worktrees

| Thing | Shared? | Consequence |
|---|---|---|
| Git branches, the default branch | yes | Creating the branch **reserves the id** everywhere. A branch can be checked out in only one worktree. |
| Installed dependencies (`node_modules/`, a virtualenv, …) | no | Installed fresh in each worktree with the repo's install command. |
| Claude Code's local settings (`.claude/settings.local.json`) | yes, without a copy | Claude Code reads the main folder's file from a linked worktree, beside any of the worktree's own, and saves a *don't ask again* rule there: a rule allowed in one worktree holds in every one. So nothing is copied or linked; a copy would only go stale. |
| Local, untracked environment (`.env*`) | copied, if they exist | Each worktree gets its own copy, with its mode kept, so a change there leaves the main folder's as it is. Never printed. |
| Dev servers, ports, app data folders | maybe | Two worktrees running the same server on one port, or one app's data folder, collide. Say which of the repo's commands do, and how the repo runs them side by side if it says. |
| Lockfiles | merge | Two branches that change dependencies conflict here; the second to merge runs the install again rather than hand-merging it. |
| Files every branch adds to (a registry of routes, an API list, the roadmap) | merge | Each branch adds its entries in a block of its own, commented with its sprint or task; the second to merge keeps both blocks. Each edits only its own roadmap rows, so conflicts stay in the Changelog. |

## `list`

Read-only. One table: each worktree (`git worktree list --porcelain`) with its path and branch; every open sprint and
task branch (merged means its PR merged) with its sprint file's title and status (`git show <branch>:<sprint file>`)
or its task row (`git show <branch>:<roadmap>`), PR state, and whether it has a worktree.

## Setup (default) — one id or several

1. **Pre-flight.**
   - Find the main folder: `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`. Run every step from
     there with `git -C`, whatever folder this session is in. Never switch the branch of an existing worktree.
   - `git fetch`. **From here on the default branch is the remote's** (`origin/<default>`), written `<base>` below:
     the main folder's local default branch may not have pulled, and compared with it, merged work reads as open and
     new branches lack it. When the local default branch is **ahead** (`git log --oneline origin/<default>..<default>`),
     `<base>` is the local one: name those commits, which every branch cut now carries into its PR until they're
     pushed. With no remote, `<base>` is the local default branch. Diverged (each has commits the other lacks): say
     so and ask.
   - **What the worktrees need must be in `<base>`**: a planned sprint's file, the roadmap rows of the tasks. If any
     is only uncommitted in the main folder or on another branch, stop and say what to commit first.
   - Run `list` and show it.

2. **Resolve each id** from `$ARGUMENTS` (several may be given; with none, propose the next unstarted sprint in the
   Execution queue and the open tasks no branch claims). Refuse an id a branch already claims (`sprint-<id>-*` or
   `task-<id>-*`, local or remote). Show the resolved list (id, kind, branch, folder) and confirm it once.

3. **Overlap check, across everything open.** For each new id and each open branch, what it touches: a sprint's
   `touches`, a task's likely files (from its row and the code), `git diff --stat <base>...<branch>`, and
   uncommitted work in its worktree. Where two plainly need the same module, recommend an order (one waits, or one
   merges first) instead of running them at once; separate roadmap rows are not an overlap. **Tests count as an
   overlap too:** when one reshapes something another's test drives, the one that merges second rewrites that test,
   and its sprint file says so. An order recommended here is written into each one's boundary (step 7).

4. **For each id, create the worktree and branch** (reserves the id):
   ```bash
   git -C <main> worktree add <folder> -b <branch> <base>
   ```
   If the folder exists, skip that id and say so.

5. **Local files and dependencies**, for each new worktree:
   ```bash
   for f in <main>/.env*; do [ -f "$f" ] && [ ! -L "$f" ] && git -C <wt> check-ignore -q "$(basename "$f")" && cp -np "$f" <wt>/; done
   ```
   Each regular `.env*` file is copied only where git ignores it in the worktree (a tracked `.env.example` stays the
   branch's), never over a file already there, with its mode kept. `.claude/settings.local.json` is left alone: Claude Code reads the
   main folder's from the worktree.
   Then the repo's install command in `<wt>`, with its lockfile frozen where the package manager allows it (for
   example `pnpm install --frozen-lockfile`, `npm ci`, `uv sync --frozen`). Ask when the repo doesn't say.

6. **Verify** each (show the output): `git -C <wt> status --porcelain` is empty (the copies must be ignored by git:
   if they show, say so); `git -C <wt> branch --show-current` is the new branch. The repo's check isn't run here:
   each worktree's session runs it before its work is done, and running it in every new worktree costs most of the
   setup's time.

7. **Draft each one's boundary**: which open work it runs beside, what it stays out of (step 3), and **which shared
   files it owns** — tests and their helpers, shared config, files every branch adds to — giving each shared file one
   owner, or an order. A sprint's boundary goes into its file's *Parallel work* section at `/canopy:sprint-start`; a
   task's goes into its PR description. **The split is what each sprint's `touches:` and *Parallel work* say**: a
   shared file one sprint owns is in its `touches` only, or in both with an order in *Parallel work*. In Canopy, a
   session that edits a file another open sprint's `touches` lists, when its own doesn't, is told which branch has
   it, so keep `touches` to what the sprint changes, and add a file to it once the sprint starts changing it.

8. **Echo**, one block per worktree: the path and branch; the launch line; the boundary draft, with each branch it
   merges after (step 3) for its session to declare. Then a reminder that the branches are local until pushed. Launch
   lines:
   - a sprint: `cd <wt> && claude`, then `/canopy:sprint-start <id> <slug>`;
   - a task: `cd <wt> && claude`, then `/canopy:task start <id>`, the task itself, and `/canopy:task close <id>`.


Don't open a sprint, write a sprint file, edit the roadmap or commit: the session in each worktree does that.

## Working a task in its worktree

No sprint file and no ceremony: the task's row is its record.

- The branch edits **only its own row**: 🟡 with a next step when work starts (`/canopy:task start <id>` marks it,
  after reading the row and the other open work), 🟢 with "Done <date>, #<PR>" in the commit that finishes it, and a
  Changelog line. `/canopy:task close <id>` finishes it: the default branch brought in, the repo's check, a draft PR,
  the 🟢 row, then CI.
- The repo's check passes before calling it done.
- It reaches the default branch through a PR the user merges, in the repo's merge style (by default a merge commit,
  as for a sprint). The PR title follows the repo's commit format, naming the task (e.g.
  `feat: wrap long lines (T2-16)`).
- A task that grows past ~2 steps or needs a log is promoted: `/canopy:sprint-plan` seeded with it, and its branch
  renamed only after asking.

## `remove <id>`

Run after the branch's PR is merged.

1. Find the worktree for `sprint-<id>-*` or `task-<id>-*` in `git worktree list`. Confirm the PR is merged
   (`gh pr list --state merged --head <branch>`). Not merged → stop and say so.
2. `git -C <wt> status --porcelain` shows anything → stop and show it.
3. **Files only this worktree has:** list untracked and ignored files (`git -C <wt> status --porcelain --ignored`)
   that aren't rebuildable (installed dependencies, build output, caches), links to the main folder, or copies the
   main folder holds with the same content (the `.env*` copied at setup). For each, ask whether to copy it to the main
   folder first; if it exists there with different content, show the diff and ask (for a `.env*`, say that it differs,
   never its content). Never overwrite silently.
4. `git worktree remove <wt>`. Never `--force` without the user's explicit yes. Never `rm -rf` a worktree.
5. Leave the branch (it records the work); ask before `git branch -d` (`-D` only for a squash-merged branch, which
   git doesn't see as merged).

Arguments: $ARGUMENTS

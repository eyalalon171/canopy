---
name: worktree
description: Set up git worktrees so sprints and tasks run in parallel Claude sessions, one per worktree (reserve each id, cut its branch, link local files, install dependencies, draft who owns which files); list open work and worktrees; or remove a worktree after its merge. Doesn't open a sprint or start a task.
argument-hint: "<id> [slug] [<id> [slug] …] | list | remove <id>   (id: a sprint like 2.9, or a task like T2-16)"
disable-model-invocation: true
---

Run several sprints and tasks at the same time, each in its own Claude Code session, one per git worktree. **Only
needed when two sessions work at once**: a single session just switches branches (`/canopy:sprint-resume`). This
skill does the setup; the work itself starts **inside the new worktree**: `/canopy:sprint-start` for a sprint (it
detects worktree mode), `/canopy:task start <id>` for a task.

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

A task's id must be a ⚪ or 🟡 row in the default branch's roadmap (its own plan's), not already `→ sprint`. A sprint's id is a planned
sprint (a file with `status: planned` on any branch) or the next free number in its phase (never reused). The slug
comes from `$ARGUMENTS`, else from the planned sprint's branch name or a few words of the task; confirm it.

## What is shared between worktrees

| Thing | Shared? | Consequence |
|---|---|---|
| Git branches, the default branch | yes | Creating the branch **reserves the id** everywhere. A branch can be checked out in only one worktree. |
| Installed dependencies (`node_modules/`, a virtualenv, …) | no | Installed fresh in each worktree with the repo's install command. |
| Local, untracked config (`.claude/settings.local.json`, `.env*`) | linked, if they exist | Symlinked to the main folder's copies: one source of truth. Never copied or printed. |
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
   - `git fetch`; if the default branch is behind its remote, say so and ask before updating it. If it is **ahead**,
     say so too: branches cut now carry those commits into their PRs until it's pushed.
   - **What the worktrees need must be on the default branch**: a planned sprint's file, the roadmap rows of the
     tasks. If any is only uncommitted in the main folder or on another branch, stop and say what to commit first.
     **In Canopy** (*Starting them in Canopy* below) it must be **pushed** too: Canopy cuts each branch from the
     default branch as git last heard it from the remote, and fetches nothing, so a commit that is only local isn't
     in the new worktrees. Ask to push it first, or say which items will be missing it.
   - Run `list` and show it.

2. **Resolve each id** from `$ARGUMENTS` (several may be given; with none, propose the next unstarted sprint in the
   Execution queue and the open tasks no branch claims). Refuse an id a branch already claims (`sprint-<id>-*` or
   `task-<id>-*`, local or remote). Show the resolved list (id, kind, branch, folder) and confirm it once.

3. **Overlap check, across everything open.** For each new id and each open branch, what it touches: a sprint's
   `touches`, a task's likely files (from its row and the code), `git diff --stat <default>...<branch>`, and
   uncommitted work in its worktree. Where two plainly need the same module, recommend an order (one waits, or one
   merges first) instead of running them at once; separate roadmap rows are not an overlap. **Tests count as an
   overlap too:** when one reshapes something another's test drives, the one that merges second rewrites that test,
   and its sprint file says so. **In Canopy the merge order is Canopy's**, when its `batch` tool answers
   (`mcp__canopy__batch`; load it with `ToolSearch` if it's deferred): it works the order out as the branches go,
   within each branch's constraints. An order recommended here is such a constraint, and the later branch's own
   session declares it with `merge_after` at `/canopy:sprint-start` or `/canopy:task start` (a session declares only
   for its own branch), so step 8 names it. Outside Canopy it stays a recommendation.

**Starting them in Canopy.** When Canopy's `start_sessions` tool answers (`mcp__canopy__start_sessions`; load it with
`ToolSearch` if it's deferred), steps 4 to 6 are one call to it instead, and step 8 changes as it says. Canopy makes
each worktree, runs the repo's setup script and starts each session with its first command sent, after the user's
one *Confirm*. Don't make the worktrees with `git worktree add` and then ask for sessions in them: Canopy starts a
session of its own in a worktree that appears while it runs, so a second ask puts two sessions in one folder.

- **One entry per id:** `item` the id (keyed in a repo with several plans), which Canopy finds in the plan and names
  the branch and folder of as the table above, its slug from the item's title; and `prompt` the launch line's command
  (step 8) followed by that worktree's boundary (step 7) and each branch it merges after, on one line: a prompt is
  typed, so it has no newlines. The boundary rides in the first command, so no message needs to follow it. Where
  Canopy's tool takes no `item`, give `where: new_worktree` and `branch` the format's name instead.
- **A branch that already exists** can't be a new worktree's, so step 2's refusal still comes first. Its worktree, if
  it has one, is in the sidebar with its session: send that session a `message`, never another `start_sessions` entry.
- **Local files and dependencies come only from the repo's setup script**, which Canopy runs in each worktree it
  makes when the repo has one turned on. Without one, say so before asking: the sessions start with no links and no
  install, and each worktree's session installs before its check.
- **The ask answers at once**; the user confirms or unticks rows in Canopy's window, and the outcome, each started
  session's name and id, comes later as a notice. A refused batch names each entry's problem and makes nothing: fix
  them and ask again.

4. **For each id, create the worktree and branch** (reserves the id):
   ```bash
   git -C <main> worktree add <folder> -b <branch> <default>
   ```
   If the folder exists, skip that id and say so.

5. **Local files and dependencies**, for each new worktree:
   ```bash
   [ -f <main>/.claude/settings.local.json ] && mkdir -p <wt>/.claude && ln -s <main>/.claude/settings.local.json <wt>/.claude/settings.local.json
   for f in <main>/.env*; do [ -f "$f" ] && ln -s "$f" <wt>/; done
   ```
   Then the repo's install command in `<wt>`, with its lockfile frozen where the package manager allows it (for
   example `pnpm install --frozen-lockfile`, `npm ci`, `uv sync --frozen`). Ask when the repo doesn't say.

6. **Verify** each (show the output): `git -C <wt> status --porcelain` is empty (the links must be ignored by git:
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

   **Started through `start_sessions`**, the echo is each row's outcome from Canopy's notice (the session's name and
   id, or why it didn't start) with the branches it merges after, and a reminder that the branches are local until
   pushed. Nothing is to launch: each session already runs its command.

   **Made with `git worktree add` while Canopy runs**, a new worktree shows under its repo in the sidebar, or is added
   at once when the repo is set to. Once it's added, with the repo's *Start a session in a new worktree* on (the
   default), Canopy starts its session within 10 s, named after the item, with the launch line's command typed and
   not sent when the repo's plan is on: the echo says to look for it in the sidebar and press Enter there, not to
   launch another, and its boundary goes to that session as a `message`. With the setting off, add the worktree,
   then start its session in it.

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
   that aren't rebuildable (installed dependencies, build output, caches) or links to the main folder. For each, ask
   whether to copy it to the main folder first; if it exists there with different content, show the diff and ask.
   Never overwrite silently.
4. `git worktree remove <wt>`. Never `--force` without the user's explicit yes. Never `rm -rf` a worktree.
5. Leave the branch (it records the work); ask before `git branch -d` (`-D` only for a squash-merged branch, which
   git doesn't see as merged).

Arguments: $ARGUMENTS

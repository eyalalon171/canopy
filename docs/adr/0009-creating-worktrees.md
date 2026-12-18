# 0009 — Creating worktrees

- **Status:** Accepted (2026-12-04, maintainer)
- **Date:** 2026-12-04
- **Sprint / PR:** [1.4](../sprints/phase-1/sprint-1.4-worktree-start.md)

## Context

Two Claude sessions in one folder edit the same files. The brief (decision 4) gives a second session on a repo its
own git worktree: a sibling folder `<repo>-<slug>` on a new branch, while the first session keeps the repo's own
folder. A per-repo setting can force *always* or *never*.

Creating a worktree is the first thing Canopy does that changes the user's disk outside its own app data (ADR 0008):
it makes a folder beside the repo, a branch, and git's bookkeeping under the repo's `.git/worktrees/`. Where the
folder goes and how the branch is named are what the user will see in their file manager, their editor and `git
branch` for as long as the worktree lives, and what Phase 3's safe removal (ADR 0005) will have to work with. So it
must be predictable, must never overwrite anything, and must not reach the network on its own.

## Decision

- **Only when the user asks.** A worktree is created from the New session dialog (or, for a repo set to *always*, by
  New session itself when the repo's folder is taken). Canopy never creates one in the background.
- **Where:** a folder `<repo>-<name>` in the repo folder's parent, with each `/` in the name turned into `-`, so
  `feat/login` in repo `shop` makes `shop-feat-login`. One level, beside the repo, where `/sprint-worktree`-style
  tools and people already put them.
- **Name:** typed by the user, pre-filled with the first free `session-<n>` (from 2). The same name is the branch, so
  folder and branch match. It must pass `git check-ref-format --branch`, must not start with `-` or contain `@{`.
- **Base:** the repo's default branch as git last heard it from `origin` (`refs/remotes/origin/HEAD`, e.g.
  `origin/main`); else a local `main` or `master`; else whatever the repo's folder has checked out. **Nothing is
  fetched**: the dialog names the base, its short commit and the commit's age, so a stale `origin/main` is visible,
  and the user can fetch in a terminal first. The window passes back the full commit id it showed, and the branch
  starts exactly there.
- **No upstream:** `git worktree add --no-track -b <name> <folder> <commit>`. A new branch tracking `origin/main`
  would let a later bare `git push` or `git pull` act on `main`; the user sets an upstream when they first push.
- **Never overwrite:** an existing branch, or anything at the folder's path (file, folder or link), refuses with a
  message and changes nothing. git itself also refuses an existing branch or a non-empty folder, so a race between
  the check and the command can't overwrite either.
- **Nothing is removed** by Canopy in Phase 1: ending a session or removing a repo from the list leaves its worktrees
  and branches. Removal is Phase 3 and follows ADR 0005.
- **One repo, however it's added:** adding a folder that is a linked worktree adds the repo it belongs to, and saved
  worktree entries are folded into their repo on load. A worktree of a bare repo has no repo folder to add, so it
  stays a repo of its own.
- **git as a command**, run with `-C <folder>` and with variables that redirect git to another repo (`GIT_DIR`,
  `GIT_WORK_TREE`, `GIT_INDEX_FILE`, …) removed from its environment. The user's own git config and hooks apply, as
  they would in a terminal.

- *Amended 2026-12-06 (sprint 2.4, [ADR 0015](0015-settings.md)):*
  - **A second base**, chosen in *Settings* → *General*: the branch checked out in the repo's own folder, or its
    commit when detached. The default stays the repo's default branch as above. Either way nothing is fetched, the dialog
    names the base, and the branch starts at the commit it showed.
  - **Worktrees Canopy finds:** Canopy reads each listed repo's `git worktree list --porcelain -z` when the window
    gains focus, every 10 s while it has it, and after a session starts. That's a read: nothing is fetched or changed
    in the repo. A linked worktree the user hasn't added or dismissed shows greyed under its repo, with *Add* and
    *Dismiss*. Added and dismissed folders are kept in `repos.json` (ADR 0008, noted). A worktree Canopy creates, or
    that a session starts in, is added at once. Each repo can instead add found worktrees at once, or not show them.
  - **Only git's list counts:** the window can mark only a folder git lists as one of the repo's linked worktrees, or
    hide an added one that's gone, so it can't plant other paths.
  - **A worktree removed by hand** keeps its row as "folder gone" until the user hides it. Canopy still removes
    nothing: removal stays Phase 3's (ADR 0005), on hold.
- *Amended 2026-12-08 (sprint [5.2](../sprints/phase-5/sprint-5.2-start-from-plan.md), maintainer):* **worktrees
  started from the plan, and the setup script.**
  - **From *Plans*:** a sprint's or task's *Start*, or a place picked from its right-click menu, is the user asking.
    The name is the item's branch as the plan format gives it ([ADR 0018](0018-plan-format.md)): a sprint's `branch`,
    or for a task an existing local branch named `task-t<phase>-<n>-…`, else `task-t<phase>-<n>-<slug>` with the slug
    taken from the task's text. Main derives it from the repo's plan, never from the window. The menu shows it, and
    an edited name passes the dialog's checks. The folder and base follow the rules above.
  - **An existing branch is checked out, not refused:** when the item's branch exists and no folder has it checked
    out, the new worktree checks it out (`git worktree add <folder> <branch>`). No branch is made or moved, and its
    upstream is left as it was. When a folder already has the branch, Canopy offers that folder instead. Anything at
    the new folder's path still refuses. The *New session* dialog keeps refusing an existing branch.
  - **The setup script:** a repo can name a script of its own (*Settings* → the repo → *Setup script*, off by
    default; [ADR 0015](0015-settings.md), amended). The first session in a worktree Canopy has just made then opens a
    *Setup* tab that runs it there, whether the worktree came from *Plans*, the *New session* dialog or a repo set to
    *always*. A folder Canopy only found, or one the user added, never runs it. Canopy itself still links, copies and
    starts nothing in a worktree: `.env` files, dependencies and ports are the script's work, as the user wrote it.
- *Amended 2026-12-08 (sprint [5.5](../sprints/phase-5/sprint-5.5-task-start.md), maintainer):* **a worktree
  started from the plan is named from the item's id.** Its folder is `<repo>-<id in lower case>` beside the repo,
  `<repo>-t1-11` for a task and `<repo>-5.5` for a sprint, as the workflow's `/worktree` names them, whether its
  branch is new or checked out; the branch keeps the format's name. Main names the folder and sends its name with
  the places, and the menu shows it. A name typed over the branch's in the menu names both, `<repo>-<name>`, as the
  *New session* dialog does. Anything at the folder's path still refuses, with its name.
- *Amended 2026-12-11 (sprint [5.17](../sprints/phase-5/sprint-5.17-coordinated-start.md), maintainer):* **one
  folder rule for a new worktree.** A session's `start_session` or `start_sessions` on a plan item's branch
  (`sprint-<id>-…`, `task-t<id>-…`, with a keyed plan's key) names the folder `<repo>-<id in lower case>`, as
  *Start* does, from the same function; any other branch keeps `<repo>-<branch>`. **A setup script runs out of the
  way:** its tab is added without opening the panel or selecting it, closes itself on exit 0, and opens the panel on
  itself when the script fails or can't start; the session's card shows *setting up*, then *setup failed* until the
  tab is closed.
- *Amended 2026-12-12 (T5-45, maintainer):* **a new worktree gets links to the repo folder's local files, and is
  checked.** This replaces 5.2's "Canopy itself still links nothing" for these files, in every repo, however the
  worktree is made (*New session*, *Plans*' *Start*, a session's `start_session` or `start_sessions`), before its setup
  script or session starts.
  - **Linked:** the repo folder's `.claude/settings.local.json` (Claude Code's local settings) and each `.env*` at its
    top, so the worktree's session runs with them, from one source of truth, as the workflow's `/worktree` did. A
    link to the file's absolute path, made only when the repo's file is a regular file (not a link or a folder), git
    ignores the path in the new worktree, and nothing is at it: a tracked `.env.example` stays the branch's, and a link
    never dirties the tree or replaces anything. The files are never read, copied or printed; ADR 0005's removal
    already counts a link back into the repo's own folder as safe. Linked rather than copied for now (maintainer):
    copying waits on removal's check accepting a copy identical to the repo folder's (T5-46).
  - **Checked:** once linked, the worktree must be on the branch asked for, with nothing in `git status`. A repo's own
    `post-checkout` hook, say, can leave files that a session would then commit. When it isn't, the start is refused
    with what was found, and the worktree is left as git made it: nothing is removed, and it shows as found.
  - *Amended 2026-12-17 (T5-54, maintainer):* **copied, not linked.** The same files, by the same rules (a regular
    file in the repo's folder, a path git ignores in the new worktree, nothing at it), are copied by the system's copy
    call with nothing at the path allowed (`COPYFILE_EXCL`), keeping the file's mode, so a `.env` of `0600` stays
    private. A worktree's session can then change its own local settings (Claude Code writes a *don't ask again* rule
    there) without changing the main folder's, at the cost of drift, which removal names: [ADR
    0005](0005-worktree-removal-safety.md)'s check compares each copy with the main folder's byte for byte, and a copy
    that changed is named in the removal's ask, by path, for the user to decide. Canopy never shows, logs or sends a
    value from these files: the copy moves bytes Canopy never holds, and removal compares bytes it never shows.
    Worktrees made before keep their links, which removal still takes (T5-58).
  - *Amended 2026-12-18 (T5-140, maintainer):* **`.claude/settings.local.json` isn't copied; `.env*` still is.** T5-54
    rested on a worktree's session saving its rules in its own copy, and it doesn't: measured on Claude Code 2.1.352
    (T5-140's trial, now `pnpm e1 checks`' `worktree-rules`), a session in a linked worktree reads the local settings
    of both the worktree and the repo's own folder, and saves a *don't ask again* rule (a Bash command's) in the repo
    folder's file, making it when only the worktree had one; edits, a directory outside the folder and `/add-dir` are
    allowed for the session only, and saved nowhere. So the repo folder's rules reach every worktree with no copy, a
    copy never took a worktree's own rule, and it kept a rule the user later removed from the repo folder's file alive
    in the worktree. T4-61's walk met the first part: a commit rule saved in one worker let the other's commit run
    with no prompt. A worktree made by T5-54's builds keeps its copy, which [ADR
    0005](0005-worktree-removal-safety.md)'s removal compares as amended there.

ADR 0008's "nothing is written inside the user's repos" is about Canopy's own data and still holds: Canopy stores
nothing in a repo. The worktree folder, the branch and `.git/worktrees/` are git's, made at the user's request.

## Alternatives considered

- **Fetch before creating, to start from the newest `origin/main`** — a network call the user didn't ask for (brief:
  nothing leaves the machine except what the user asks), slow or failing offline, and it can prompt for credentials.
  Showing the base and its age gives the same safety without it.
- **Start from the repo folder's current HEAD** — predictable, but the repo's folder is often on a feature branch, and
  a second session usually wants a fresh start from the default branch (maintainer, 2026-12-04).
- **Track the base branch** (`--track`, git's default for a remote-tracking start point) — pushes and pulls would
  aim at `main`.
- **Automatic names only** (`<repo>-2`, branch `canopy/session-2`) — no typing, but the branches mean nothing in
  `git branch` and PRs. Pre-filling keeps it one keystroke for those who don't care.
- **A folder inside the repo** (e.g. `.canopy/worktrees/<name>` or `.worktrees/`) — needs an ignore entry in every
  repo, nests repos inside repos for tools that walk folders, and writes Canopy's layout into the user's repo.
- **A folder under Canopy's app data** — hidden from the user's file manager and editor, and lost from sight when
  Canopy is uninstalled while the branch lives on.

## Consequences

- Worktrees sit beside the repo and stay until the user removes them (by hand, or with Phase 3's removal). A repo
  used with many sessions gathers sibling folders; that is the cost of never deleting anything in Phase 1.
- A new worktree has no `node_modules`, `.env` or other ignored files: the per-repo setup script and the copied local
  files (T5-45, T5-54; `.env*` only since T5-140) came later (brief decision 4).
- Claude Code asks to trust each new folder; the user answers in the terminal (T1-1).
- Sprint 1.5 (resume) must save each session's folder, since a session may run in a worktree.
- Revisit if users want worktrees somewhere else (a per-repo folder setting), or ask Canopy to fetch first.

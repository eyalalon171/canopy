# 0013 — What the window may read of a session's folder

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [2.2](../sprints/phase-2/sprint-2.2-changes.md); amended in [2.5](../sprints/phase-2/sprint-2.5-git-history.md) and [5.1](../sprints/phase-5/sprint-5.1-plans-view.md); noted in [5.9](../sprints/phase-5/sprint-5.9-plan-init.md) and [5.13](../sprints/phase-5/sprint-5.13-plans-several.md)

## Context

Until 2.2 the window read nothing from the user's disk: it showed terminals, and every capability went through
`window.canopy`, checked in main (ADR 0007). The *Changes* tab (2.2) needs file contents, a session's changed files and
each side of their diff, and 2.3's file tree and editor will need more. The window shows output from programs Canopy
runs and text from the user's repos, so it is treated as untrusted: if a script ever ran in it, the API is all it could
use. A call like `readFile(path)` would hand it the whole disk.

## Decision

The window names **a session, never a folder or an absolute path**, and main decides what that allows.

- **The folder is the session's own:** the one it started or was reopened in during this run, or, for a closed row,
  the folder it was saved with (ADR 0008). An id main doesn't know reads nothing.
- **git runs there, read only:** `git status --porcelain=v2 -z --untracked-files=all` lists the changes; `git cat-file`
  reads `HEAD:<path>` and the index's `:0:<path>`. Commands run with git's redirecting variables dropped (`git.ts`) and
  with `GIT_OPTIONAL_LOCKS=0`, so a status never takes the index lock from Claude or the user. A path reaches git only
  inside a revision spec (`HEAD:<path>`), so it can never be read as an option.
- **A file is read only as a row of the last list:** main keeps each session's last list, and the window asks for a
  diff by that row's group and path. Anything else, including a path that was listed before but isn't now, gets
  "no longer changed".
- **The path is checked again before a read:** relative, `/` between names, no `.`, `..` or empty name, no NUL.
- **The working tree is read without leaving the repo's folder:** a link is read as its target's text, as git diffs
  it, never followed; any other file must resolve (`realpath`) inside the folder and is opened with `O_NOFOLLOW`.
- **Sizes are capped:** at most 1,000 rows, and 1 MB per side. A side over the cap or binary (a NUL in its first
  8,000 bytes, git's own test) comes back as a reason, not bytes.
- **2.3 applies the same rule** to the file tree and editing: a session id and a path inside its folder, checked in
  main, never a path the window made up. (2026-12-05: [ADR 0014](0014-what-canopy-may-write.md) sets it out for the
  *Files* tab, whose reads aren't limited to listed rows, and for writing.)

- *Amended 2026-12-06 (sprint [2.5](../sprints/phase-2/sprint-2.5-git-history.md)): the branch's push status and its
  history.* Accepted 2026-12-06 (maintainer).
  - **Main chooses the refs:** `HEAD`, its upstream, and the repo's default branch as ADR 0009 finds it. The window
    sends only a session, and for the *Graph* how many commits it wants, capped at 2,000. Refs reach git after
    `--end-of-options`, and only refs git itself named.
  - **Local refs only:** `rev-parse`, `for-each-ref`, `rev-list --count`, `merge-base` and `log`. Nothing fetches, so
    the counts are as of the last fetch. When the repo last fetched is read as the modification time of the
    `FETCH_HEAD` files in its git folder and its worktrees' folders: their time, never their content.
  - **A commit is read only as a row of the last history:** main keeps the commits it listed for each session. The
    window names one by its full hash; any other value, or a commit no longer listed, gets "stale". Its files come
    from `git diff-tree -r -M` against its first parent (a root commit's against nothing), capped at 1,000.
  - **A file's sides only as a row of that commit's last list:** `git cat-file` on `<first parent>:<old path>` and
    `<hash>:<path>`, with the path checked as above, and the same caps: 1 MB a side, binary files and submodules as
    a reason. The path reaches git only inside a revision spec, as before.
  - Tested against real git, with a local bare repo as the remote (`src/main/history.test.ts`).

- *Amended 2026-12-07 (sprint [5.1](../sprints/phase-5/sprint-5.1-plans-view.md)): a repo's plan
  ([ADR 0018](0018-plan-format.md)).* Accepted 2026-12-07 (maintainer).
  - **The window names a repo, never a folder, branch or path, and gets parsed plans, never a file's text.** Main reads
    only for a repo whose *Plan source* is on, and only the roadmap at its path and the sprint files the roadmap links.
    With the source off it reads one thing: the default path's headings, to offer turning it on.
    *Noted 2026-12-09 (sprint [5.9](../sprints/phase-5/sprint-5.9-plan-init.md), maintainer):* that one read (the
    source's path when it's on and its file is missing, else the default) tells the window one of three answers: a
    roadmap in the format, another file, or nothing, where *Plans* offers *Start a plan* (`noPlanState`). Still the
    headings only, under the rules below, and never the text. A tab with no plan asks every second while it shows.
    *Noted 2026-12-10 (sprint [5.13](../sprints/phase-5/sprint-5.13-plans-several.md), #53):* main also reads every
    roadmap in a repo's *Plan source*, the first and each keyed one, under the same rules. To offer more, it finds the
    tracked Markdown files on the default branch's commit with both needed headings, in one `git grep` on that commit
    (`--all-match`, `-I`), under the repo's *Look for plans in* folder or anywhere: the folder reaches git only inside
    a `:(glob)` pathspec, checked first to be a path inside the repo with no glob character. The working tree isn't
    read, the window gets at most 20 paths and never a line of text, and it asks only while a repo's page shows
    (`planFiles`). *Start* still names an item, now by its id and its plan's key, checked in main as a key and looked
    up only in that plan; never a plan's path.
  - **The folders are the ones Canopy knows:** the repo's own and the worktrees the user added, not only a session's.
    A plan file there is read live (Claude's uncommitted edits show), under this ADR's rules: a path checked as above
    and not under `.git`, a link never read, the file resolving inside the folder and opened with `O_NOFOLLOW`, at most
    1 MB, UTF-8 text only. Each file read is checked for changes every second (its size and time).
  - **Other branches are read from their commits:** local branches not merged into the default branch
    (`for-each-ref --no-merged`, at most 50, newest first), and each branch's merge base with the default branch. The
    folder's listing is read with `ls-tree <commit>:<folder>` (the path inside the revision spec) and a file only by
    its blob, when git lists it as a regular file of 1 MB or less: a link at a commit is refused too. They're read on
    focus and every 10 s while the window has it. Nothing is fetched.
  - Tested against real git and real links in temporary repos (`src/main/plans/read.test.ts`).

- *Noted 2026-12-14 (sprint [7.1](../sprints/phase-7/sprint-7.1-fly-watch.md)):* *Fly*'s cards and feed are text main
  sends from hook payloads it already gets ([ADR 0003](0003-per-session-hook-injection.md), amended) and from its own
  turn records, asks and messages: no file is read for them, nor any path the window names. The window names a card
  only by an id main gave it (`isFlyCardId`, checked again in main). A dialog's text is cut to 64 KB, a feed to 1,000
  lines, and every text is shown as text.

## Alternatives considered

- **A general `readFile(path)` checked against allowed roots** — simpler to call, but every check lives in one
  string comparison, and a missed case (a link, `..`, a case-insensitive disk) reads anything.
- **Send the whole diff as text** (`git diff` output) to the window — one call, but the window would have to parse
  patches, and Monaco wants both sides.
- **Read from the window through a custom protocol** — the same rule, with more surface (a protocol handler) and no
  gain.

## Consequences

- Each new kind of read (2.3's tree, the editor) is a named call in `CanopyApi` with its own check in main, not a path
  passed through.
- A file the window was never shown can't be read through *Changes*, even inside the folder.
- Because the last list is kept in main, a diff asked for between two reads may say "no longer changed"; the next
  read (every 3 s while the tab is shown) settles it.
- The checks are tested against real git and real links in temporary repos (`src/main/changes.test.ts`).

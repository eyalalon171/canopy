# 0013 — What the window may read of a session's folder

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [2.2](../sprints/phase-2/sprint-2.2-changes.md)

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

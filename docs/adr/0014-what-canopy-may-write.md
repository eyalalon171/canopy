# 0014 — What Canopy may write in a session's folder

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [2.3](../sprints/phase-2/sprint-2.3-files.md)

## Context

Until 2.3 Canopy never wrote to the user's files: the *Changes* tab (2.2) reads, under
[ADR 0013](0013-what-the-window-may-read.md). The *Files* tab browses a session's folder and edits files in it: it
saves, creates, renames, moves and deletes. Claude may be editing the same files at the same time, and the window is
treated as untrusted (ADR 0007): whatever the API lets it do, a script in it could do. A careless write loses work
that exists nowhere else, so this is the first place Canopy could break its own rule, "never destroy user work".

## Decision

Writing follows the shape of ADR 0013's reading: **the window names a session and a path relative to its folder, never
a folder or an absolute path**, through named `CanopyApi` calls (`listFolder`, `readFile`, `saveFile`, `changeFile`),
each checked in main (`src/main/files.ts`).

- **The path rule is ADR 0013's, plus `.git`:** relative, `/` between names, no `.`, `..` or empty name, no NUL, and
  no name `.git` anywhere in it. The tree doesn't list `.git`, and nothing reads or writes in it.
- **Everything stays inside the folder:** the folder an entry is in must resolve (`realpath`) inside the session's
  folder. A link is followed, to list, read or save through it, only when its target is inside too. Rename, move and
  delete act on the link itself, never its target. A file is read with `O_NOFOLLOW` once resolved.
- **Reading for the tree and editor isn't limited to listed rows,** as *Changes* is: any path that passes the rule,
  since the tree is the folder. Text files up to 1 MB that are valid UTF-8 open for editing. Binary files (a NUL in
  the first 8,000 bytes), other encodings and larger files open as a note, never as bytes. A byte-order mark and line
  endings are kept as they were.
- **Nothing is overwritten by accident:**
  - New file, new folder, rename and move refuse a name that exists. A new file is created with `wx`, in one step. A
    rename that only changes the case of a name, on a disk that ignores case, is allowed.
  - Saving sends the hash (SHA-256) of the bytes the editor started from. If the file on disk has a different hash,
    or is gone, main asks before writing: "changed on disk since you opened it. Replace it with your version?", or
    "was deleted on disk. Save it again?".
  - In the window, a file changed on disk with no unsaved edits reloads in place. With unsaved edits, a bar offers
    *Reload* or *Keep mine*.
  - Unsaved edits are never dropped silently. Opening another file, removing the session's row and quitting each ask
    first.
- **Delete is the system Trash, after main asks.** The question ("Move “name” to the Trash?") is a native dialog shown
  by main, not the window, so a script in the window can't skip it. The item goes to the Trash
  (`shell.trashItem`), from which the user can put it back. Canopy never deletes a file outright.
- **The window asks only one native question itself:** `askUnsaved` (Save, Don't Save, Cancel), whose answer only
  decides whether the window saves first. The hash check guards against stale saves, not against a script in the
  window, which could read a file and send its hash. What keeps such a script in bounds is the path rule above.

- *Amended 2026-12-12 (sprint [5.18](../sprints/phase-5/sprint-5.18-batch-flow.md), [ADR 0024](0024-merge-trains.md), maintainer):* **main writes one ref in a repo's `.git`**,
  `refs/canopy/train/<default>`: a lead's train commit, built from git objects with `merge-tree` and `commit-tree`,
  set with `update-ref` and deleted when the lead goes. No branch, tag, `HEAD`, index or file in a worktree changes.
  The window can't name it: no `CanopyApi` call writes it, and the path rule above still keeps `.git` out of the
  window's reach.
- *Amended 2026-12-13 (T5-62):* **`.git` is matched whatever its case, and by what a path resolves to.** The rule
  above checked only the names in a path, as written: on a disk that ignores case (macOS's default) `.GIT/hooks/…` is
  `.git/hooks/…`, and a link the repo commits (`g -> .git`) reaches it with no `.git` in the path; the link's
  `config` was listed and read. Now no name in the path may be `.git` in any case, and the folder an entry is in, or
  a link's resolved target, may not be `<root>/.git` or under it, matched by the folder's identity (device and inode)
  rather than its spelling, so no folding of case or Unicode gets around it. A link into `.git` is listed as one that
  isn't followed, as a link outside the folder is. The same checks hold where other code reads a path the same way:
  `show`'s file link (`src/main/asks/show.ts`) and a plan read from a folder (`src/main/plans/read.ts`); a plan's
  path and a setup script's path refuse a `.git` name in any case. The helpers are in `src/main/git-folder.ts`. A
  linked worktree's `.git` is a file naming its git folder in the main checkout, outside the worktree's folder, which
  the inside rule already refuses. The rule still takes the user's own saves, or a window a script took over, in the
  rest of the folder: what it keeps out is `.git`.
- *Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md)):* main writes `shadow.json` in Canopy's own data folder
  ([ADR 0008](0008-app-data-on-disk.md), amended) when the user answers a card a lead proposed on. Nothing in a
  repo's folder.

## Alternatives considered

- **A general `writeFile(path)` checked against allowed roots** — rejected in ADR 0013 for reading, and worse for
  writing: one missed case overwrites anything.
- **Save without checking the disk** (last writer wins, as many simple editors do) — Claude edits these files while
  Canopy shows them, so a stale save would silently undo Claude's work.
- **Delete outright, after a confirm** — the confirm is easy to click through; the Trash is recoverable.
- **Watch the folder with `fs.watch` instead of reading it again** — events are unreliable across platforms and
  links, and would cost a watcher per open folder. Reading on show, on a light change and every 3 s while shown, as
  *Changes* does, is enough for a tree.

## Consequences

- Anything new that writes (2.4's git panel, for example) gets its own named call and check, under this rule or an
  ADR that changes it.
- A save after the disk changed always costs the user a question; that is the point.
- A script in the window could still overwrite files in the session's folder. The checks keep it inside that folder
  and out of `.git`, and it can't delete anything without the user's yes in main's dialog.
- The rule is tested against a real filesystem, real links and real git in temporary repos
  (`src/main/files.test.ts`), and end to end with the Trash stubbed (`e2e/canopy.spec.ts`).

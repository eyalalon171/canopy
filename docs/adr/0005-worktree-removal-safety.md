# 0005 — Worktree removal safety

- **Status:** Accepted
- **Date:** 2026-12-04
- **Sprint / PR:** 0.1 foundation; brief decisions 4 and 5

## Context

Canopy creates a git worktree when a second session opens on a repo, and offers to remove it once its branch is
merged. A worktree can hold work that exists nowhere else: uncommitted changes, and untracked or git-ignored files
(local notes, a changed `.env`, generated data). Merges are often squash merges, which `git branch --merged` doesn't
recognise. Claude Code keeps each session's history under `~/.claude/projects/`, keyed by folder path.

## Decision

Removal runs these checks in order and stops at the first one that needs the user:

1. **Nothing uncommitted**, and the branch is **merged** — detected squash-aware (the PR's merged state, or the
   branch's changes already present on the target branch), not by `git branch --merged` alone.
2. **Files only this worktree has:** untracked and ignored files the main folder lacks or has with different
   content, excluding rebuildable paths (a per-repo list of throwaway globs, e.g. `node_modules/`, build output) and
   links back to the main folder.
3. **Carry-over, file by file**, chosen by the user. A file that exists in the main folder with different content
   shows a diff and asks; nothing is overwritten silently.
4. **History warning:** the worktree's Claude Code history stays under `~/.claude/projects/` and won't appear in
   `--resume` from the main folder.
5. `git worktree remove`. **Never `--force`** without the user's explicit yes; **never `rm -rf`**. The branch is kept
   unless the user asks to delete it.

*Note, 2026-12-10 (sprint [5.11](../sprints/phase-5/sprint-5.11-session-actions.md), [ADR
0021](0021-session-api.md), amended):* a session's `remove_worktree` runs only the safe case: steps 1 and 2 with no
file to carry over (merged meaning the head is in `origin/<default>`, or, for a repo with *Issues* on, a pull request
merged at its head, [ADR 0020](0020-reading-issues.md), amended), step 4 shown in the ask, and step 5 on the user's
*Confirm* in the window. Anything else is refused with its reason, for the user to handle; carry-over isn't offered.

*Note, 2026-12-12 (T5-46):* step 2 holds in that safe case too: an ignored entry the main folder holds with the same
content is no file only the worktree has, and is removed with it, named in the ask. Compared byte for byte, a folder
entry by entry (rebuildable ones aside) and a link by its target, never followed; anything else is refused.

*Note, 2026-12-12 (T5-58):* a link inside an ignored folder that resolves to the main folder's own entry at the same
path is the same too, as a top-level link back into the main folder already was: removing it loses nothing. A
worktree Canopy makes links `.claude/settings.local.json` that way (T5-45), and every one was refused until then.

*Note, 2026-12-12 (T5-56):* step 5's branch has a copy on `origin` too, which a session's removal deletes only on a
tick of its own, off by default. The tick is offered when the last fetch left `origin/<branch>` at a merged commit (the
checked head, or one in `origin/<default>`); on *Confirm* Canopy runs the user's own `git push --delete`, leased on
that commit (`--force-with-lease`), so a copy someone pushed to since is kept. A copy with commits that aren't merged
gets no tick, and the ask says it is kept. GitHub's *Automatically delete head branches* was the other way: a repo
setting the user turns on, which Canopy neither reads nor needs. The push is the user's ask, as `CLAUDE.md`'s rule on
network calls allows; nothing else in removal leaves the machine.
*Since sprint 5.24 (T5-71)* the same tick, off, is offered by a start: a new worktree's `start_session` or
`start_sessions` row whose branch `origin` already has, as last fetched and merged into `origin/<default>`, may delete
that copy with the same leased `git push --delete` before the worktree is made. Unticked, a copy that isn't merged, or
a delete git refuses, and the session starts on the next free name (`<branch>-2`, …) instead; nothing else in a start
leaves the machine.
*Note, 2026-12-13 (T5-88):* a host that deletes a merged branch itself (GitLab's *delete source branch*) leaves no copy
for the push, and its lease answers `! [rejected] (stale info)`, as it does for a copy someone pushed to. On that
answer only, the same `git push --delete` runs once more, leased on no copy (`--force-with-lease=<ref>:`), which git
lets through only while `origin` has no such branch: it deletes nothing that is there. Let through, the outcome says
the copy was gone already (and a start takes the branch's own name); refused, it is kept as before.

*Note, 2026-12-13 (T5-60, T5-61):* step 1's *nothing uncommitted* also covers the edits `git status` doesn't see: a
tracked file on disk marked `--skip-worktree` or `--assume-unchanged` (`git ls-files -v` tags it `S` or in lower
case) is refused, naming it, since `git worktree remove` deletes its edit without `--force`. A marked file a sparse
checkout left off the disk holds nothing, and passes. And a session's removal changes its order on *Confirm*: **the
sessions running in the worktree end first, then the checks run again**, then step 5. Checked before they ended, a
session or its background job could still write a file between the check and `git worktree remove`, which would
delete it unasked. A check that fails then refuses with its reason, and the sessions stay ended: the ask named them,
and the user confirmed ending them.

*Note, 2026-12-13 (sprint [7.6](../sprints/phase-7/sprint-7.6-modes.md), [ADR 0024](0024-merge-trains.md), amended):* in a semi-auto batch the lead's
`remove_worktree(s)` of its batch's branches runs the same safe case with no *Confirm*, every tick on: the merged
branch deleted, and its merged copy on `origin` too where the ask would offer it. The user's tick at the batch's start
is the explicit yes, named there as removing its merged worktrees and deleting their branches here and on `origin`.
Anything outside the safe case is refused as before.

*Note, 2026-12-13 (T5-87):* step 2's rebuildable paths are one list in the app, the same for every repo, not one per
repo: `node_modules`, `out`, `dist`, `build`, `coverage`, `.cache`, `.turbo`, `.next`, `target`, `test-results`,
`playwright-report`, `.DS_Store`, files ending `.tsbuildinfo` or `.pyc`, and Python's `__pycache__`, `.pytest_cache`,
`.venv`, `.ruff_cache`, `.mypy_cache` and `.import_linter_cache`. A path counts when any of its folders is on the list,
since a folder that ignores itself with a `.gitignore` of `*` (a virtualenv, and ruff's, mypy's and pytest's caches)
is listed by git with its own entries, `.venv/.gitignore` among them. Until then every cleanup in a Python repo was
refused.

*Note, 2026-12-17 (T5-54, maintainer):* a new worktree gets copies of the main folder's `.claude/settings.local.json`
and top-level `.env*` ([ADR 0009](0009-creating-worktrees.md), amended), which its session may change. Step 2 still
compares each with the main folder's byte for byte, and an unchanged copy is removed with the worktree as above. **A
copy that changed** (a regular file in both folders, other bytes) **isn't refused: the ask names it in view, by path,
as different from the main folder's, for the user to decide.** *Confirm* removes it with the worktree, the main
folder's staying as it is; *Decline* keeps everything. Such an ask waits for the user's *Confirm* even in a semi-auto
batch, alone or as a row of `remove_worktrees`, whose title names it: the batch's tick covers the safe case only. On
*Confirm* the checks run again, and a copy that changed since the ask, and wasn't named, refuses the removal. Nothing
from the files is shown, logged or sent. Any other local file the main folder lacks, or holds as another kind, and
anything else in an ignored `.claude/` that differs, is refused as before.

*Note, 2026-12-18 (T5-140, maintainer):* a new worktree no longer gets a copy of `.claude/settings.local.json` ([ADR
0009](0009-creating-worktrees.md), amended): Claude Code reads the main folder's from a linked worktree, and saves a
*don't ask again* rule there, never in the worktree's copy. So the copy held by a worktree that T5-54's builds made
mostly differs only because the main folder's file gained rules since, and every such removal waited for *Confirm*.
**A copy of `.claude/settings.local.json` the main folder's file only grew from is stale, not changed:** every line
of the copy, blank ones aside, is a line of the main folder's in the same order, compared without its indent and its
trailing comma (an entry added after a list's last gives that one a comma). It is removed with the worktree, with no
ask of its own, and named only in the ask's *Details*. The files are compared as lines, never parsed, and nothing from
them is shown. Any other difference (a rule only the copy has, one moved, the file written on one line) is named for
the user as above, and a `.env*` copy is compared byte for byte as before.

## Alternatives considered

- **`git worktree remove --force` after a merge check** — loses ignored and untracked files.
- **Never remove worktrees** — leaves clutter and stale `node_modules` copies; the brief asks for cleanup.

## Consequences

Removal takes a moment of the user's attention when there are unique files, by design. The throwaway-glob list per
repo needs sensible defaults. Phase 3 implements this; the maintainer's `/sprint-worktree remove` follows the same
rules by hand.

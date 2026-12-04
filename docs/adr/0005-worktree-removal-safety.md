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

## Alternatives considered

- **`git worktree remove --force` after a merge check** — loses ignored and untracked files.
- **Never remove worktrees** — leaves clutter and stale `node_modules` copies; the brief asks for cleanup.

## Consequences

Removal takes a moment of the user's attention when there are unique files, by design. The throwaway-glob list per
repo needs sensible defaults. Phase 3 implements this; the maintainer's `/sprint-worktree remove` follows the same
rules by hand.

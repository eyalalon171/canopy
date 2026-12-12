---
name: sprint-resume
description: Resume an open sprint — find it across branches, get onto its branch, check progress against commits and CI, summarize where it was left, propose the next step. Use when the user wants to pick up a sprint after a break or in a new session.
argument-hint: "[<id> | name]"
---

Pick up an open sprint after a break or in a new session. Several sprints can be open at once, each on its own
branch, so it takes an id or a name. In a repo with several plans an id may be keyed (`ops-1.2`, branch
`sprint-ops-1.2-*`), and the sprint's roadmap is that plan's; a bare id is the first plan's.

First read `${CLAUDE_PLUGIN_ROOT}/reference/conventions.md` and follow it.

## Steps

1. **Find the sprint — across branches.** Open sprints live on unmerged `sprint-*` branches, local and remote (merged
   means its PR is merged). Read each one's sprint file with `git show <branch>:<sprint file>`.
   - `$ARGUMENTS` is an id (`1.2`) or words from the title or slug → match.
   - Nothing given, or several matches → list every open sprint (id · title · branch · last Log date · PR and CI
     state · worktree path if `git worktree list` shows one) and ask which one.
   - Found only on the default branch with `status: closed` → it's closed; say so and stop.

2. **Get onto its branch.**
   - Already on it → continue.
   - Checked out in another worktree → don't switch here; say "sprint <id> is open in `<path>` — continue there
     (`cd <path> && claude`), or I can read it from here without editing." Stop unless read-only is wanted.
   - Otherwise: dirty tree → stop and say what's uncommitted (never stash or discard); clean → `git switch <branch>`.
   - `git fetch` if a remote exists. **The default branch is the remote's** from here on (`origin/<default>`; the
     local `<default>` only when there is no remote): a local one that hasn't pulled, the main folder's in a
     worktree, makes merged commits read as the sprint's own. When the local `<default>` is ahead
     (`git log --oneline origin/<default>..<default>`: commits not yet pushed), use it in place of `origin/<default>`
     and name those commits, which reach the sprint's PR until they're pushed.
   - If the default branch moved since the branch was cut (`git log --oneline HEAD..origin/<default>`), mention it;
     bringing it in is offered at close, or now if a conflict is likely.

3. **Read** the repo's own rules, the sprint file in full, the decision records its scope touches if the repo keeps
   them (their index first), and its roadmap rows. **Echo the list.**

4. **Inventory progress.**
   - Plan, Automated tests, Manual verification: checked vs unchecked.
   - `git log origin/<default>..HEAD --oneline` against the Plan: items checked with no commit behind them, and
     commits that map to no Plan item (scope creep — propose adding it, or a Plan item not ticked).
   - The PR, if one exists (`gh pr view <branch>`): CI state, review comments not yet addressed.
   - Log entries that raised a problem and never closed it.
   - Close should still be scaffolding; if it's filled, the sprint is closing — say so.

5. **Summarize:**
   - **Done:** checked items with commits.
   - **In progress:** items with commits but not ticked, or with Log activity.
   - **Not started.**
   - **Open problems:** from the Log, failing CI, unaddressed review comments.
   - **Drift:** has the work moved away from the phase's focus or the sprint's Goal?

6. **Ask:** "Continue with <next item>, or reprioritize?" The next item is the topmost unblocked unchecked Plan item;
   an open problem or red CI comes first.

Don't edit the sprint file or roadmap, and don't start implementing, without the user's OK.

Arguments: $ARGUMENTS

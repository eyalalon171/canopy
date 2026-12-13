# 0010 — Reopening sessions after a restart

- **Status:** Accepted (2026-12-05, maintainer)
- **Date:** 2026-12-05
- **Sprint / PR:** [1.5](../sprints/phase-1/sprint-1.5-resume.md)

## Context

Canopy owns its sessions' processes, so quitting or crashing Canopy ends them (brief decision 14): a turn in progress
is lost. The conversation itself is not lost, because Claude Code keeps it and can open it again with
`claude --resume <id>`. Until now Canopy forgot the session, its folder and its label, so the user had to find the
conversation again by hand. Since sprint 1.4 a session may also run in a worktree, so the folder matters.

The sprint 1.5 trial (real `claude` 2.1.337, Canopy's hooks; sprint Log) measured:

- `--resume <id>` keeps the id: `SessionStart` arrives with `source: "resume"`, and every later hook and the
  registry's `sessionId` carry the original id. A killed session resumes with its last finished turn.
- An id with no conversation (a session that never had a prompt) prints "No conversation found with session ID:
  <id>", sends only `SessionEnd`, and exits with code 1.
- Resuming by id works from any folder, with that folder as the working folder.
- A second `--resume <id>` while the first still runs starts without a warning; both report the same id in hooks and
  in their registry entries.

## Decision

- **What's saved:** `sessions.json` in Canopy's app data, version 1, under ADR 0008's rules. One entry per session
  that has had a prompt: Claude's id, the agent, the repo, the folder, the label (from the first prompt), the branch
  last read, when it started, when it last changed, and whether it is **open**. Nothing from the conversation itself.
- **When:**
  - A session is written at its first prompt, at each turn's end, and when it ends (then not open).
  - Quitting keeps the running sessions open, and the ends that quitting causes are ignored.
  - A crash leaves them open as of their last turn's end.
- **Sessions with no prompt aren't saved:** they have nothing to resume.
- **Ended sessions are kept** until the user removes their row. Removing a row, or its repo, forgets the entry;
  Claude Code's conversation is never touched.
- **Nothing reopens on its own.** After a restart saved sessions come back as *closed* rows. A bar offers to reopen
  the ones left open, with **Reopen all** or **Dismiss**, and any closed or ended row can be reopened by itself.
  Several `claude` processes starting at once, each perhaps asking to trust its folder, is the user's choice to
  make.
- **Reopening** runs the adapter's resume (`claude --settings <hooks> --resume <id>`) in the folder the session was
  saved with. Because the id survives, the row's light follows the reopened session with no other change. Main
  reopens only an id it saved, that isn't running, whose folder is the repo's own or still one of its worktrees
  (ADR 0007), and that no other process is running.
- **Not open elsewhere:** before reopening, the adapter looks in Claude Code's registry for a `<pid>.json` entry with
  that `sessionId` whose process is alive. If it finds one, the reopen is refused ("open in another terminal").
  Only `sessionId` is read, plus whether the pid is alive; the `.key` files are never read (ADR 0003, amended).
- **A folder that's gone** (a worktree removed by hand, or the repo's folder) shows "folder gone" and offers only
  Remove. Canopy doesn't resume it elsewhere, although `--resume` would allow it: the conversation is about that
  folder's files and branch, and picking it up in the repo's folder could land edits where another session works
  (maintainer, 2026-12-05).
- **No check that the conversation still exists:** that would mean reading Claude Code's transcripts under
  `~/.claude/projects/`. If it's gone, `claude`'s own message stays in the terminal and the row shows *exited*
  with code 1.

- *Amended 2026-12-05 (sprint 2.1, P13):* **a session can switch conversation** (`/resume` or `/clear` inside it;
  ADR 0003, amended). Its saved entry keeps Canopy's id and gains `conversationId`, the conversation to resume, when
  that differs. A `/resume` records the resumed conversation at once; a `/clear` records its new, empty conversation
  at its first prompt, since until then `--resume` would find nothing. Reopening runs `--resume <conversationId>`
  under the session's own id and row, and the check for another process looks for that conversation. The field is
  optional, so `sessions.json` stays version 1; an older Canopy resumes the session's first conversation instead.
- *Amended 2026-12-13 (sprint [7.3](../sprints/phase-7/sprint-7.3-leads.md)):* **Canopy's own session is the one
  session reopened with no click.** Canopy starts it at each launch in its own folder (ADR 0008, amended): with
  `--resume` of the conversation `canopy-session.json` keeps, once that conversation had a prompt, and otherwise as a
  new session. A resume that ends before its conversation starts (the conversation is gone) is not resumed again: the
  next start is a new session. It is never in `sessions.json`, so the reopen bar never offers it; once it ends, its
  card offers *Restart*, which resumes it the same way. One session in a folder of Canopy's own, which the user asked
  for by using Canopy, isn't the burst of trust prompts the rule above keeps the user's choice: it meets the
  folder-trust prompt once, on its first start (sprint 7.3, P1), and the user answers it in its card.

## Alternatives considered

- **Reopen everything automatically at launch.** Fastest, but it starts several agents, and spends their startup
  work, without the user asking. A one-click Reopen all costs little.
- **A dialog at launch with a checkbox per session.** It blocks the window before the user has seen the list, and
  unchecked sessions would be lost. Rows that wait cost nothing.
- **Keep only sessions still running at close.** Simpler, but a session the user stopped could then only be found
  with `claude --resume`'s picker. Keeping ended ones costs a row each, until the user removes it.
- **Save every session, prompt or not.** Reopening one that never had a prompt always fails ("No conversation
  found").
- **Resume a session whose worktree is gone in the repo's folder.** It works (trial), but see the decision above.
  Revisit if users ask for it, offering it only when the repo's folder is free.
- **Save to `--continue` instead of an id.** It picks the folder's most recent conversation, which is the wrong one
  once two sessions have shared a folder.

## Consequences

- `--resume` keeping the id is now a dependency, like `--session-id` (ADR 0003). If a Claude Code release changes
  it, a reopened session's hooks would no longer match its row. The fake `claude` in `e2e/` replays the measured
  behaviour; the trial is quick to repeat after an upgrade (sprint 1.5 Log). *Since sprint 2.7,* `pnpm e1 checks`
  repeats it (`resume-keeps-id`, `resume-twice`, `resume-unknown-id`), with `/resume` inside a session.
- `sessions.json` grows by one entry per session with a prompt until rows are removed. That's small; revisit if
  people keep hundreds.
- A turn in progress is still lost on quit or crash (brief decision 14). Keeping sessions alive across a restart
  (a daemon or tmux) stays deferred in the brief.
- Removing a worktree by hand leaves its session as "folder gone" until the user removes the row. Phase 3's removal
  (ADR 0005) can forget it at the same time.

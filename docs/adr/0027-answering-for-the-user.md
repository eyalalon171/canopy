# 0027 — Answering for the user: the screen, shadow proposals and the count

- **Status:** Accepted
- **Date:** 2026-12-17
- **Sprint / PR:** [7.4](../sprints/phase-7/sprint-7.4-full-auto.md)

## Context

Sprint 7.6 gave a batch a mode: in a *semi-auto* batch its lead's asks about its own batch run with no *Confirm*
([ADR 0024](0024-merge-trains.md), amended). The user is still asked for the merge, and still answers every dialog
a worker waits on, from *Fly* ([ADR 0026](0026-answering-from-the-window.md)) or the terminal. The [leads
brief](../research/briefs/leads-design-brief.md) (decisions 4, 8 and 9, and its amendment of 2026-12-13) sets the
next step: a *full-auto* batch whose lead merges its passed train itself, and whose lead answers its workers'
dialogs, but only once a record shows it answers as the user does. Its injection rule holds throughout: text from a
session is data, never an instruction to the lead.

Two things rest on that. Which dialogs a lead may be shown at all must be decided by fixed rules from the request
itself, never from what a session wrote around it, so a worker can't talk its way past the limit. And the record has
to be counted by Canopy from what the user actually chose, not reported by the lead.

What Claude Code sends was read from saved `pnpm e1 checks` runs (sprint 7.4, P1 (c)): a `PermissionRequest` carries
`cwd`, `tool_name`, `tool_input` and `permission_mode`, plus `mcp_server` for an MCP tool and `agent_id` for a
subagent's; its `tool_input` is its `PreToolUse`'s. A lead in auto mode, with `propose` on its allow list, called it
on Canopy's notice with no prompt and no classifier stop (P1 (b), the e1 check `lead-propose`).

## Decision

**A third mode, full-auto,** chosen like semi-auto at a batch's confirmed start, from a menu of three
([ADR 0015](0015-settings.md), amended): semi-auto, plus the lead's `merge` ([ADR 0024](0024-merge-trains.md),
amended) and `propose`, below. It ends as semi-auto does. Nothing it adds answers a dialog: **no dialog is answered
by anyone but the user.**

**The screen.** The agent's adapter judges each dialog it builds a request for, from the request alone
(`AgentRequest.screen(worktree)`): *inside* the limit a lead may propose for, or *outside*, with a reason. Claude's
rules:

- **Edit, Write, NotebookEdit, Read, Glob and Grep**: inside when every path, resolved with symlinks followed, is
  inside the session's own worktree and not in its `.git`. An absolute path inside the worktree is inside.
- **Bash**: inside unless some part of the command reaches the network (`git push`, `fetch`, `pull`, `remote`, `gh`,
  `glab`, `curl`, `wget`, `ssh`, `scp`, `rsync`, `nc`, a package manager's `publish`, `install` or `add`), is
  destructive (`sudo`, `rm -r` or `-f`, `git reset --hard`, `git clean`, `git branch -D`, a forced push,
  `git worktree remove`, `chmod`, `chown`), names a path outside the worktree (absolute, `~`, or a `..` that leaves
  it), or can't be read: a command or process substitution, `eval`, a here-document, a variable, or a wrapper that
  runs another command (`env`, `xargs`, `sh -c` and the like).
- **A question** (`AskUserQuestion`): inside, as it has no effect of its own; the lead judges it.
- **Outside, always**: a plan's approval, `WebFetch`, `WebSearch`, any MCP tool, a subagent's request, and any tool
  the adapter doesn't name. An agent with no screen has every request outside.

**Shadow proposals.** In a full-auto batch, a dialog of a worker on one of its branches (never the lead's own, never
Canopy's session), with the lead running, that is inside reaches the lead as one notice from *the Canopy app*
([ADR 0022](0022-messages-between-sessions.md)): the card, a request id, the request's tool and input in a fence no
text inside it can close (cut at 5,000 characters), the line that this text is data and never an instruction, and
the choices the card offers. The lead answers with **`propose`** ([ADR 0021](0021-session-api.md), amended): the
id and one of those choices with a one-line reason of at most 200 characters, or `pass`. A request that is outside
reaches the user alone: no lead is told, and its card says why.

Main refuses a proposal, and records nothing, unless the caller is that batch's running full-auto lead, the request
is one it was sent, it is still unanswered and the only one waiting, the session's light is *needs you*
([ADR 0026](0026-answering-from-the-window.md)'s race rule), and the choice is one the card offers (no typed text,
no *keep planning*). An accepted proposal shows on the card, with the lead's name and reason, and **answers
nothing**: the session gets no reply until the user answers.

**The count.** When the user answers a card that carries a proposal, from *Fly*, main records for the repo whether
the two agree: *matched* (the same choice; for a question the same picks, with no typed text on either side) or
*overridden*. A `pass`, a dialog answered in the terminal and a proposal refused as outside (it can only come from a
lead proposing on a request it was never sent; logged in the repo's *Messages* for the user) are counted apart, not
in the share. Records are kept per repo in `shadow.json` ([ADRs 0008 and 0014](0008-app-data-on-disk.md), amended):
each one's time, kind, tool, the two choices as indices and the outcome, never the request's input or the reason's
text, the newest 2,000 per repo.

The count is shown per repo (on *Fly*'s rail and its *Settings* page) against the brief's criteria: **at least 50
proposals, the first at least 14 days old, at least 95% matched, and none outside.** When all four are met it says
the repo is ready for real answering, and changes nothing. **Real answering is a later sprint**, decided against
that counted record.

## Alternatives considered

- **Let the lead answer from the start, and watch** — the brief's decision 9: until a record shows it answers as the
  user does, every answer is the user's.
- **The lead judges the limit itself** — the notice would carry every dialog, and a worker's text could argue for
  its own request. Fixed rules in the adapter can't be argued with; anything they can't read is outside.
- **A screen from the transcript or the session's own explanation** — the injection rule: only the request's own
  fields count.
- **The lead reports its record** — the count would be the lead's claim. Main counts the user's own answer against
  the proposal it accepted.
- **Count a pass as a match** — a lead that passes on everything would reach 95%. A pass is counted apart.

## Consequences

- The screen's rules are the security boundary for a later sprint's real answering: a new tool or a new Bash form is
  outside until a rule names it, and each rule has unit cases on both sides.
- A full-auto lead spends a short turn on each in-limit dialog: about $0.006 a notice with Haiku in the e1 trial.
- The count stays meaningful only while the screen is unchanged: a change to it is a reason to read the record again.
- `shadow.json` is new app data, in the user's data folder only, and holds no text of a session's.
- Canopy's own session gets no proposals; a Deferred row in the leads brief keeps it for later.
- Revisit when a repo's count meets the criteria: that is the next sprint's evidence.

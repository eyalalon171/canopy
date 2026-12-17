# 0022 — Messages between sessions, through Canopy

- **Status:** Accepted (2026-12-09, maintainer)
- **Date:** 2026-12-09
- **Sprint / PR:** [5.6](../sprints/phase-5/sprint-5.6-messages.md); the
  [sessions brief](../research/briefs/sessions-design-brief.md)'s decisions 3, 6, 7 and 11; amended in
  [5.10](../sprints/phase-5/sprint-5.10-message-names.md) and
  [5.12](../sprints/phase-5/sprint-5.12-batch-coordination.md)
- **Amends:** [0003](0003-per-session-hook-injection.md), [0004](0004-agent-adapter-boundary.md),
  [0008](0008-app-data-on-disk.md), [0021](0021-session-api.md)

## Context

Sessions working in parallel need to tell each other things: a changed interface, a test that now fails, a question.
Claude Code has its own way: `SendMessage`, which writes to another session's inbox, a socket named in each session's
environment (`CLAUDE_CODE_MESSAGING_SOCKET`). A session it reaches starts a turn. Nothing about it is documented, and
it lets any session wake any other, in any repo, with no record and nothing the user sees.

The sessions brief settled that every message goes through Canopy instead (decision 3), under a trust rule
(decision 6), in a log per repo (decision 7), and queued for a session that isn't running (decision 11). Sprint 5.4
already gives each session Canopy's MCP server ([ADR 0021](0021-session-api.md)) and learns each session's inbox at
`SessionStart`, posting nothing to it.

The sprint's opening trial (P1, real `claude` 2.1.340) measured the inbox by relaying Claude Code's own
`SendMessage` between two throwaway sessions:

- A post is one line of JSON, written and the socket closed: `msgV` 1, a fresh `msg_id`, `type` `user`, a `message`
  with the text as its content, `priority` `next`, and a `from` name. **No token is needed**, and nothing is replied.
- The content reaches the receiver as written. Claude Code's own posts wrap it in
  `<cross-session-message from=… from-name=…>`; a post without a wrapper gets Claude Code's own framing. The screen
  shows *Message from @<from-name>:* and the start of the content.
- An idle session starts a turn within about 0.1 s. A busy one reads it after its current tool call, as a mid-turn
  `UserPromptSubmit`. **While a permission prompt or a question waits, Claude Code holds the message** and hands it
  over after the answer.
- The turn it starts fires `UserPromptSubmit` with the content as its prompt.

## Decision

- **The session API gains a `message` tool** (`to`, `text`). `to` names a session by its name or label, as `sessions`
  lists it; `sessions` also lists the saved sessions that aren't running, as `closed`. The text is at most 8 KiB.
  The answer says what became of the message: delivered, held for the user, queued, or refused and why (no such
  session, more than one, itself).
- **The tool runs with no prompt.** It is in each session's allow rules beside the read tools. The user's OK, where
  the trust rule asks for it, is given in Canopy's window, not in Claude Code's prompt, which auto and bypass modes
  never show ([ADR 0021](0021-session-api.md), amended below).
- **The trust rule** (sessions brief, decision 6), applied in main (`src/main/messages/`):
  - **One repo:** delivered at once.
  - **Another repo:** **held**. The window shows its sender, receiver and full text in a bar at the top of the
    sidebar and on its row in the log, with *Deliver* and *Decline*. Nothing is posted before *Deliver*.
  - **A closed session:** **queued**. Reopening it asks which of the waiting messages to deliver, each with a
    checkbox; the rest are declined. A closed card shows how many wait.
  - **A prompt waiting:** Canopy keeps no hold of its own. Claude Code's measured hold delivers it after the answer,
    and `pnpm e1 checks`' `inbox-post` re-measures that hold after every upgrade.
  - A session whose inbox isn't known yet, or whose post fails, keeps its message **pending**, with the reason; it is
    tried again when the session reports its inbox, and queued if the session ends first.
- **The post.** The Claude adapter writes the measured line, `from` `canopy`, with the content in Claude Code's own
  wrapper: `<cross-session-message from="canopy" from-name="<sender>" from-mode="prompting">`, the text, and a line
  naming the sender's session, repo and branch and how to answer. Values in the wrapper are reduced to plain
  characters, and a `<cross-session-message` or its closing tag inside the text is broken up, so a message can't
  forge another sender. The adapter's `inbox.ts` uses Node's own modules only, so the e1 harness posts with the code
  that ships.
- **A message is not the user.** The wrapper tells the receiver a session sent it. A message's `UserPromptSubmit`
  never labels the session, and the state rule is unchanged: a turn a message starts is a turn like any other.
- **Claude Code's own `SendMessage` and `ListAgents` are denied** in every session that has the API, by
  `permissions.deny` in its own `--settings`. The user's other Claude Code sessions are untouched.
- **The log.** `messages.json` in the app data folder ([ADR 0008](0008-app-data-on-disk.md)), version 1: each
  message's id, time, sender and receiver (session id, name, repo path, branch), text, status (`delivered`, `held`,
  `pending`, `queued`, `declined`) and an optional note. Delivered and declined messages older than 30 days are
  dropped when Canopy starts; held, pending and queued ones are kept until settled. The window gets the log once and
  then each entry as it changes; it shows one log per repo, reached from a button on the repo's row and from each
  session's *Messages* tab.
- **Canopy posts to an inbox; it never reads from one**, and it never reads the messaging token beside it.
- *Amended 2026-12-09 (sprint [5.10](../sprints/phase-5/sprint-5.10-message-names.md), T5-13, maintainer):*
  **a session is named one way everywhere**: its Canopy name, else its label, else *Session N*, as the sidebar
  numbers it per repo (`shownName()` in `src/shared/label.ts`). The window sends that number with the session's
  start, checked in main; the log, `sessions` (its `label`), `to` and the wrapper's `from-name` all use the name.
  **`to` takes that name**, and a name sessions of several repos share goes to the one in the sender's repo when it
  is the only one there. **The reply line gives the sender's session id**, not its name: the `from-name` is reduced
  to plain characters, and a label so reduced matched no session. **A session's *Messages* tab shows only its own
  messages**, sent and received, as a chat; the repo row's button keeps the repo's whole log.
- *Amended 2026-12-10 (sprint [5.7](../sprints/phase-5/sprint-5.7-merge-order.md), [ADR 0023](0023-merge-order.md)):* **Canopy itself sends notices through
  the same log and delivery**: *clear*, *merged* and *ended*, for a batch's merge order. Their sender's id is `canopy`,
  which no session has, so `to` can't name it; their last line says they come from Canopy, with no one to answer. One
  goes at once to a running session and is queued for a closed one, as a message from the same repo is.
- *Amended 2026-12-11 (sprint [5.12](../sprints/phase-5/sprint-5.12-batch-coordination.md); the sessions brief's
  decisions 2 and 10, maintainer):*
  - **An ownership notice.** When a running session is about to edit a file, Canopy checks it against each other open
    sprint branch's `touches:` in its sprint file ([ADR 0018](0018-plan-format.md), noted 2026-12-11). When one covers
    it and the session's own sprint's doesn't (an overlap nobody planned), Canopy sends the session a notice naming the
    file, the branch and its sessions, once per session, file and branch, kept in memory. The edit is never held: the
    Claude adapter reads the path from the `PreToolUse` hook of `Edit`, `Write` and `NotebookEdit`, which stays
    async ([ADR 0006](0006-hook-transport.md)), so the notice reaches a busy session after that tool call, as a
    message does. `pnpm e1 checks`' `edit-paths` re-measures the three tools' paths after an upgrade. An edit through
    `Bash` names no file and isn't seen.
  - **A coordinator.** The user may make one running session a repo's coordinator, from its card's right-click menu.
    While it runs, the repo's notices from Canopy (5.7's and *`main` moved*) go to it alone, each naming the
    sessions it concerns and their ids, and it gets a copy of each ownership notice. When it ends or the user clears
    it, they go to each session concerned again, and a line from Canopy to the user on the repo's log says so. The
    choice is kept in memory only: a coordinator is a session, and a restart ends every session.
  - **`main` moved.** When `origin/<default>` moves between two checks with no branch of the batch merged, each open
    branch it moved under is told once, as *merged* tells it ([ADR 0023](0023-merge-order.md)).
- *Amended 2026-12-12 (sprint [5.18](../sprints/phase-5/sprint-5.18-batch-flow.md), [ADR 0024](0024-merge-trains.md), the batch-flow brief's decision 6, maintainer):* **a notice goes
  to the session that acts on it**, superseding 5.12's coordinator:
  - A branch in a lead's batch hears only its own train conflict, its drop from the train, and *ended* for a branch
    it waits on.
  - The repo's lead (5.12's coordinator, renamed) hears the batch's own events, and no copy of an ownership notice
    or of another branch's notice.
  - Each notice from Canopy is one line of at most 200 characters, naming a branch by its item and a session by its
    name, never its id.
  - The lead is kept in `batch.json`, so it survives a restart while its session is saved.
- *Amended 2026-12-11 (T5-23, maintainer):* **a session with no Canopy name is *Session N* for good**, superseding
  5.10's "else its label": its label from the first prompt no longer replaces its number. In T5-22's check a lead was
  *Session 4* in the log's line when it took the repo's notices, and its label in the notices after its first prompt,
  so one session went by two names. Its card, the log, Canopy's notices, `from-name` and the `sessions` tool (its
  `name`, now given for every session, with `label` beside it once it has one) all say *Session N*; the card's
  tooltip carries the label. **`to` still takes the label** as well as the name or id. **The number is kept in
  `sessions.json`** (an optional field, so the file stays version 1), so a closed session and one reopened after a
  restart keep it: before, main named a saved session by its label, having no number for it. A session an older
  Canopy saved is numbered at the load, after its repo's highest.
- *Amended 2026-12-13 (sprint [5.25](../sprints/phase-5/sprint-5.25-docked-asks.md), maintainer):* **what waits on
  the user docks under the session it's for**, as a session's ask does ([ADR 0021](0021-session-api.md), amended).
  A held message docks under its receiver's Claude tab, superseding the bar at the top of the sidebar; for a receiver
  that isn't running it docks in that session's view, and *Deliver* there queues it for the reopen, as before. The
  messages queued for a reopened session dock under it, a tick each, superseding 5.6's dialog: nothing reaches Claude
  before the answer, and the answer is the same call. The repo row's held count and the log's *Deliver* stay. The
  card's *asks you*, the tab's dot and the sidebar's one pointer line count these as they count asks.
- *Amended 2026-12-13 (sprint [7.3](../sprints/phase-7/sprint-7.3-leads.md)):*
  - **Canopy's own session's messages go both ways with no *Deliver*:** from it to a running session of any repo,
    and to it from any session. The user is talking to it, and it asks for nothing without a *Confirm* ([ADR
    0021](0021-session-api.md), amended). Its message ends with its reply address, as any session's does, and says it
    comes from *Canopy*, the user's session for every project, which belongs to no repo.
  - **The app's notices are signed *the Canopy app***, superseding 5.7's *Canopy*, so they can't be taken for
    Canopy's session: in the session (`Message from @the-Canopy-app`) and on the log, with the line that they're
    information, not the user, and that no one can answer them.
  - **The loop guard.** Once two sessions have woken each other 3 times, each turn started by the other's message,
    with no turn of the user's in either, the next message between them is held for *Deliver*, saying why: "held by
    the loop guard: A and B woke each other 3 times without you". A turn of the user's in either (a
    `UserPromptSubmit` whose prompt isn't a message, a notice or an agent's report, sprint 7.3's P1) starts the count
    again, as does the user's *Deliver*. The app's notices don't count. It applies to every session, leads and
    Canopy's own included. The count is kept in memory: a restart starts it again.
- *Amended 2026-12-17 (T5-131, maintainer):* **a repo's lead and a worker of its own batch are held by the loop guard
  only after 10 wakes**, either way, superseding 7.3's 3 for that pair alone. Trading a conflict's fix is the batch's
  work, not a loop: in the second batch of 2026-12-16 a lead and a worker woke each other 3 times that way, and 3 of
  the lead's 10 messages waited for *Deliver*, twice while the train waited on them. Every other pair keeps 3: two
  workers of one batch, a lead and a session outside its batch, and Canopy's own session. A worker is a session on a
  branch of the lead's batch, as Canopy's batch check last read it; one that leaves the batch is counted against 3
  from then on, its count kept. A turn of the user's and *Deliver* start the count again, as for any pair.

## Alternatives considered

- **Leave Claude Code's `SendMessage` on** — no work, but no trust rule, no log and no queue, and any session may
  wake any other in any repo (sessions brief, decision 3).
- **A confirm in the window for every message** — the plans brief's rule for actions. A message between sessions of
  one repo is information, not an action (decision 6); confirming each would make the user the relay.
- **Claude Code's prompt as the confirm** (leave `message` out of the allow rules) — auto and bypass modes never
  show it, and it would ask the sender's side, not the user about the receiver.
- **Canopy's own hold while a prompt waits** — measured as unneeded: Claude Code already holds. A second hold would
  need Canopy to know of every prompt in time, which the light only learns ~6 s late for a permission prompt.
- **A post with no wrapper** — Claude Code's framing then names no sender Canopy chose, and the preview shows only
  its own text.

## Consequences

- **A new dependency on Claude Code's undocumented inbox**: the line's shape, no token, the wrapper reaching the
  receiver, and the hold during prompts. `pnpm e1 checks --only inbox-post` re-measures all four after an upgrade;
  a FAIL there means messages may not arrive, or arrive during a prompt.
- **A process running as the user can post to an inbox directly**, as it can type into the user's terminals. The
  boundary is the user's account, as in [ADR 0021](0021-session-api.md).
- **`messages.json` grows with use**, and holds message text the sessions wrote. It is kept 30 days and never leaves
  the machine.
- **Revisit** if Claude Code documents its inbox or asks for its token, if its hold during prompts goes away (Canopy
  then needs its own), or when 5.7's notices and merge order post through the same path.

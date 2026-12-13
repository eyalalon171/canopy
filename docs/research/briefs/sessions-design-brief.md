# Sessions working together — design brief

- **Produced by:** `/interview`, 2026-12-09, 4 rounds.
- **Subject:** Claude sessions running in parallel, in several worktrees of one repo or in several repos, keep each
  other informed and wait on each other through Canopy: what they share, how it reaches them, what's kept, what the
  user sees, and what Canopy exposes to them. It reshapes the plans brief's step 4, the session API, before it's
  planned.
- **Seed:** the maintainer's note: interview "how multiple sessions of Claude running in multiple worktrees of the
  same repo should communicate between them and about what (unexpected findings that might affect other sessions'
  work, queuing for another to finish or respond, testing findings), and how Canopy should be used by the Claude
  sessions". Evidence: the parallel batch of 2026-12-08 (2.11, 2.13, 5.2, 5.3, T1-10, T2-18, then T5-5 and 5.5), in
  which a coordinating Claude session relayed every fact between worktrees by hand.
- **Amends:** the [plans brief](plans-design-brief.md), decisions 11 and 12 and its step 4 (*Roadmap implications*).
- **Next step:** `/sprint-plan 5.4 session-api` with this brief as seed.

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - Per-session hooks passed with `--settings` (ADR 0003), reporting one way to a Unix socket (ADR 0006): Canopy
    never replies on it.
  - Canopy starts every session it runs, in a PTY, through the Claude adapter (ADR 0004), and knows each one's repo,
    folder, branch, plan item (sprint 5.2) and light.
  - The `canopy` workflow plugin, passed per session with `--plugin-dir` (sprint 5.3).
  - Each sprint file's *Parallel work* section records what it runs beside, the shared files it owns and its place
    in the merge order (`/worktree` step 7); *Plans* reads every open branch's plan (ADR 0018).
- **Not built:** the plans brief's session API (decisions 11 and 12): an MCP server in the plugin over a local socket
  that reads plans and state, asks to start a session or type into one, each action confirmed in the window.
- **Claude Code** (its reference, read 2026-12-09; each point to be confirmed by a trial, see *Pre-registered
  criteria*):
  - **Cross-session messaging** is documented and on by default: `SendMessage` and `ListAgents`. A message to an
    idle session starts a turn; a busy one reads it between tool calls. The receiver is told it came from another
    session, can't approve a prompt with it, and doesn't run slash commands in it. Receiving is set per **receiving**
    session with `crossSessionInbound` (`accept`, `hold`, `refuse`), which `--settings` can pass; sending is turned
    off with a deny rule on `SendMessage`. It can't tell senders apart by repo.
  - **Each session's inbox** is a socket named in its environment, `CLAUDE_CODE_MESSAGING_SOCKET`, with a token in
    `CLAUDE_CODE_MESSAGING_TOKEN`; hooks and Bash see both. The docs say scripts and hooks may post into it. The
    message's format beyond its first, authentication line isn't documented, and carries no stability promise.
  - **A session's name** is set at launch with `-n` / `--name`. Names aren't unique.
  - **Channels** (an MCP server pushing events into a session) are a research preview; a server not on Anthropic's
    allowlist needs `--dangerously-load-development-channels`. **Agent teams** are experimental and only for
    teammates a lead spawns, not sessions started separately.
  - **Hooks** add context to a session's next model request with `additionalContext` (`SessionStart`,
    `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop` and others). A hook can't wake an idle session.
- **The batch of 2026-12-08, relayed by hand:** start commands with the merge order; a merge order changed; a
  shared file's ownership split (`PlanStartMenu.tsx`); merge notes (which test rows and error strings the next
  branch must keep); "X merged, bring `main` in"; progress checks. Each was a fact one session had and another
  needed; none needed the maintainer's judgment to pass on.

## Decisions

1. **Four kinds of traffic,** all in scope:
   - **merges and `main` moving** ("T5-5 merged into `main`: bring it in before you close");
   - **boundaries and ownership** (who owns which shared files, and changes to that);
   - **findings that affect others** (a changed message another branch's test asserts, a bug in shared code, a flaky
     test, a changed behaviour);
   - **waiting and handoffs** (its turn in the merge order; a question to another session and its answer).
2. **Canopy is the hub.** It sends the facts it sees itself (a branch merged, `main` moved, a session ended or
   exited), and sessions message each other through it. **A coordinator session is an option, not a need:** a
   per-repo setting, *Canopy's notices go to*, is *each session concerned* (default) or *a coordinator session*,
   which then gets every notice for its repo and can message every session in it.
   *Note, 2026-12-11 ([leads brief](leads-design-brief.md), maintainer):* the coordinator becomes each project's
   **lead**, a dedicated session in its main folder started when first needed, and the default receiver of the
   project's notices once sprint 7.3 ships. *Canopy*, a session of Canopy's own, always on, sits above the leads.
   *Note, 2026-12-11 (built in sprint [5.12](../../sprints/phase-5/sprint-5.12-batch-coordination.md),
   [ADR 0022](../../adr/0022-messages-between-sessions.md) amended):* not a setting in *Settings* (ADR 0015): the
   coordinator is picked from a running session's card, *Canopy's notices go here*, one per repo, and kept in memory
   only; *Settings* shows it with *Clear*. Each notice to it names the sessions it concerns and their ids; when it ends,
   notices go to each session concerned again. A *`main` moved* notice was added for a direct commit to `main`.
3. **Every message goes through Canopy** (the plans brief's session API, decision 11, gains a message tool). Canopy
   applies the trust rule (decision 6), logs it (decision 7), names its sender and delivers it to the receiver's
   inbox, which wakes it. **Claude Code's own `SendMessage` is turned off in the sessions Canopy starts**, by a deny
   rule in their own `--settings`; the user's other Claude Code sessions are untouched. The cost, accepted: more to
   build, and delivery depends on the inbox's undocumented format, guarded by an `e1` check after every upgrade.
4. **A session may act on a message within its own branch:** bring `main` in, update a test, run its checks.
   Anything outside its branch, and anything outward (a push, a PR, a merge), still waits for the user, as the
   workflow already says.
5. **Canopy's notices always wake** the session they're for. A notice is a turn; Claude Code's loop throttling and
   the chatter criterion below are the guard.
6. **Trust:**
   - messages between sessions **of one repo** are delivered;
   - a message from a session **in another repo** is held for the user's OK in Canopy's window, showing its sender,
     target and full text;
   - **a message never answers a prompt:** one for a session waiting on a permission prompt or a question is
     delivered after the user answers it;
   - **messages are information; actions are confirmed:** the plans brief's decision 12 stays for every action a
     session asks of Canopy (start a session, change the plan), confirmed in the window. A receiver knows a message
     came from another session, not the user.
7. **A log per repo** in Canopy's window: every message and notice, its sender, receiver and time, and whether it
   was delivered, held or queued. A session's card shows a mark when it got a message.
8. **What lasts lives in two places:** Canopy's log keeps every message (Canopy's own data, ADR 0008); **decisions
   are also written into the plan** by the session that owns them: its owned files and place in the merge order
   under its sprint file's *Parallel work*, its findings in its *Log*. *Plans* shows each open branch's *Parallel
   work*.
9. **The merge order of a batch is set by the user in the window** (ordering the batch's sessions in the repo's log
   view). Canopy tells each session its place, tells the next one when a branch merges, and sessions check it before
   marking a PR ready.
   *Note, 2026-12-10 (maintainer, at 5.7's planning; built in sprint
   [5.7](../../sprints/phase-5/sprint-5.7-merge-order.md), [ADR 0023](../../adr/0023-merge-order.md)):* amended:
   **the order is dynamic, not set by the user.** Canopy works it out as the work goes, within each branch's
   constraints: its gate passed on its head (reported with the `gate` tool), its `depends_on` sprints and the branches
   it declared it merges after (`merge_after`) merged, and `origin/<default>` in it. One branch is clear at a time.
   The user holds a branch or puts one ahead from its worktree's title row, which shows a chip with its place and
   state. Canopy tells the clear branch, and tells the others when one merges (seen after the close step's fetch); a
   session ending unmerged is told to those waiting on it. The notices go through decision 3's log, from Canopy.
   Decision 12's marks are built the same way. The step was split in three: 5.7 (this), 5.11 session-actions
   (starting and ending sessions from a session, confirmed in the window) and 5.12 batch-coordination (decision 10's
   ownership warnings and the coordinator setting).
10. **Ownership is warned, not blocked:** when a session edits a file another open branch's *Parallel work* owns,
    Canopy's hook tells it at once which branch owns it, so it can message the owner.
    *Note, 2026-12-11 (built in sprint [5.12](../../sprints/phase-5/sprint-5.12-batch-coordination.md)):* what a
    branch owns is its sprint file's `touches:` (already in every sprint's front matter), not *Parallel work*'s prose;
    a task branch owns nothing. A file the editor's own `touches` lists too is a planned overlap and isn't warned
    (maintainer). The warning is a notice from Canopy after the edit's `PreToolUse`, so it reaches a busy session after
    that tool call; edits through `Bash` aren't seen.
11. **A message for a session that isn't running is queued.** When the user reopens that session, Canopy shows what
    waits for it and asks which to deliver: all, some or none. A closed session's card shows how many wait.
12. **A session waiting on another shows it on its card:** its light stays as it is, and a line says what it waits
    on ("waits on T5-5 to merge", "waits on 5.5's answer"), cleared when the wait ends.
13. **Canopy names the sessions it starts** with `claude -n`, after the item's id when started from the plan (e.g.
    `canopy-5.5`), and keeps the name a user gives a session.
    *Note, 2026-12-09 (sprint 5.4, [ADR 0021](../../adr/0021-session-api.md)):* built as `<repo>-<id>` for a
    session from the plan, kept in `sessions.json` and passed again on a reopen; other sessions keep Claude Code's
    own name. The session API is in every session Canopy starts, read-only for now (sessions, repos, plans). The
    inbox is learned at `SessionStart` and kept in memory, with nothing posted to it until 5.6. The P1 trial confirmed
    the step's criteria on 2.1.340, and `pnpm e1 checks` (`session-api`, `session-name`) re-checks them.
    *Note, 2026-12-10 (sprint [5.11](../../sprints/phase-5/sprint-5.11-session-actions.md), ADR 0021 amended,
    maintainer):* a session names itself with `rename_session`, kept in `sessions.json` and passed with `-n` on its
    next reopen. A card shows a session's name first, its label in the tooltip, as messages already did.
    *Note, 2026-12-10 (sprint [5.14](../../sprints/phase-5/sprint-5.14-session-names.md), ADR 0021 amended,
    maintainer):* a session in a linked worktree is named after its work too: `<repo>-<id>` on a sprint's or task's
    branch, else `<repo>-<branch>`; only a session in the repo's own folder keeps Claude Code's own name. Its label
    comes only from the user's own prompt, never from a subagent's report (`<agent-message>`, in auto mode). A
    worktree added to the sidebar gets a session of its own, with its item's command typed, a per-repo setting on by
    default ([ADR 0015](../../adr/0015-settings.md), amended).

*Note, 2026-12-09 (sprint [5.6](../../sprints/phase-5/sprint-5.6-messages.md),
[ADR 0022](../../adr/0022-messages-between-sessions.md)):* decisions 3, 6, 7 and 11 are built. The inbox takes one
line of JSON with no token, and Claude Code itself holds a message while a prompt or question waits, so Canopy keeps
no hold of its own for decision 6's third point. Canopy's posts use Claude Code's own `<cross-session-message>`
wrapper, signed with the sender's name, and a receiver answers by that name, its label when it has none.
`SendMessage` and `ListAgents` are both denied. Decision 7's log is reached from the repo's row and from each
session's *Messages* tab; the card's mark is *✉ N new* on its second line; a held message shows in a bar at the top
of the sidebar and on its log row. `pnpm e1 checks`' `inbox-post` re-checks the inbox after each upgrade.
*Note, 2026-12-13 (sprint [5.25](../../sprints/phase-5/sprint-5.25-docked-asks.md),
[ADR 0022](../../adr/0022-messages-between-sessions.md) amended, maintainer):* the held-message bar gives way to a dock
under the receiver's Claude tab, in Canopy's own frame, with an *asks you* pill on its card and one pointer line at the
sidebar's top; decision 11's ask on reopening docks the same way under the reopened session, in place of a dialog.

*Note, 2026-12-09 (sprint [5.10](../../sprints/phase-5/sprint-5.10-message-names.md), T5-13, maintainer):* a
receiver answers by the sender's session id, which the message's last line gives, since the wrapper's cleaned name
didn't always match one. A session with no name or label is *Session N* in the log, the sessions tool and the
`from-name`, as in the sidebar. Decision 7's log stays per repo from the repo's row; a session's *Messages* tab now
shows only that session's messages, as a chat.

## Accepted defaults (stated with veto; not vetoed)

- This is a brief of its own, amending the plans brief's decisions 11 and 12 by reference.
- A message from another repo is held in Canopy's window, not in the receiving terminal.
- Starting a session from a session moves to 5.7, with batch coordination. **Typing into another session is
  replaced by messages**, which don't pose as the user.
- Phase 5 finishes (5.4, 5.6, 5.7) before Phase 6, the phone, whose watch and act steps can later show the same log
  and waiting marks. GitHub issues in *Plans* gets its own short interview right after this brief.

## Pre-registered criteria

| Step | Criterion | Pass |
|---|---|---|
| 5.4 | A name given with `-n` (trial, real `claude`) | Shown in `ListAgents` and in `/status`, and a message to it arrives |
| 5.4 | `SendMessage` denied in one session's `--settings` | That session can't send; another session started without it still can |
| 5.4 | Canopy learns a session's inbox (its `SessionStart` hook reports `CLAUDE_CODE_MESSAGING_SOCKET`) | Known within 2 s of the session's first hook, for every session Canopy starts |
| 5.6 | A message posted by Canopy to an idle session's inbox | Starts a turn within 5 s; the session treats it as from another session, not the user |
| 5.6 | The same to a busy session | Read before its turn ends |
| 5.6 | The same while the session waits on a permission prompt | The prompt isn't answered; the message is delivered after the user answers it |
| 5.6 | After a Claude Code upgrade, an `e1` check posts to an inbox | PASS, or a FAIL that names the changed format before any user meets it |
| 5.7 | A branch merges into `main` | The next session in the merge order gets the notice within 60 s |
| 5.7 | An edit to a file another open branch owns | The editing session is told which branch owns it, within its next tool call |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment. If the inbox
can't be posted to as the docs say, the fallback to weigh is Claude Code's own `SendMessage` between sessions, with
Canopy's notices sent at each session's next turn through its hooks.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| Channels in place of posting to the inbox | Channels leave research preview and load a local plugin's server without a "dangerously" flag |
| Agent teams for a batch | Teams leave experimental and take sessions started separately, each in its own worktree |
| Blocking edits to an owned file until the user confirms | A merge conflict lands on an owned file after a warning was given |
| Sessions proposing the merge order themselves | The maintainer sets a batch's order by hand more than a few times a week |
| Messages between Macs | Phase 6 (the phone) connects several Macs |
| Notices that don't wake (at the next turn only) | Wakes cost more than the maintainer wants, or the chatter measure fails |

## Touchpoints (what the build must change on purpose, not drift from)

- **Plans brief:** decisions 11 and 12 and step 4 amended: the API gains messages and loses typing into a session;
  starting a session moves to 5.7.
- **A new ADR for the session API** (5.4, as the plans brief planned): the socket and its request/response protocol,
  apart from ADR 0006's one-way hook socket; how a caller is identified; the confirm rule.
- **A new ADR for messages** (5.6): posting to Claude Code's inbox (an outside, partly undocumented interface), the
  trust rule, the queue, and what's kept in Canopy's data (ADR 0008).
- **ADR 0003:** each session's `--settings` gains the `SendMessage` deny rule, and its `SessionStart` hook reports the
  inbox; **ADR 0004:** naming, the inbox and the deny rule live in the Claude adapter.
- **ADR 0015:** the per-repo *Canopy's notices go to* setting (5.7).
- **`CLAUDE.md`:**
  - the product rule on Claude Code's files gains the inbox: Canopy posts only Canopy's notices and the messages the
    trust rule let through, and reads nothing from it;
  - a product rule: "a session's message reaches a session in another repo only after the user confirms it in the
    window";
  - `/worktree`'s coordination steps (start commands, merge order, notices) move from a coordinating session to
    Canopy as 5.7 lands.
- **The workflow** (`.claude/commands/` and `plugin/skills/`): `/sprint-close` and `/task close` check the merge order
  through the API; `/worktree` records the order Canopy holds.
- **The session cards** (sprint 2.11): a message mark, the queued count and the waiting line.

## Roadmap implications

Phase 5 grows from four steps to six:

| Sprint | Ships |
|---|---|
| 5.4 session-api | The local socket and the MCP server in the plugin; reading plans and state (sessions, folders, branches, items, lights); sessions named at start; the inbox learned at `SessionStart`; `SendMessage` denied per session; its ADR; trials for names, the deny rule and the inbox |
| 5.6 messages | The message tool; delivery to the inbox (wakes); the same-repo / other-repo rule; the per-repo log view and the card's mark; the queue and its question on reopen; its ADR; the inbox trials and their `e1` check |
| 5.7 batch-coordination | The merge order set in the window; Canopy's notices (merged, `main` moved, ended); waiting marks; ownership warnings from *Parallel work*; the coordinator setting; starting a session from a session, confirmed in the window |

**Done when:** the maintainer runs a parallel batch without relaying anything between sessions by hand.

## Success measures (after two weeks of use, pre-registered)

- The maintainer relays nothing between sessions by hand.
- Every "X merged" reaches the next session in the merge order within 60 s.
- No merge conflict lands on a file the branches' *Parallel work* didn't name as shared.
- No loop of sessions waking each other more than 3 times without a turn from the user.

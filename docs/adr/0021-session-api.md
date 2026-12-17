# 0021 — The session API: what sessions may ask Canopy

- **Status:** Accepted (2026-12-09, maintainer)
- **Date:** 2026-12-09
- **Sprint / PR:** [5.4](../sprints/phase-5/sprint-5.4-session-api.md); the
  [plans brief](../research/briefs/plans-design-brief.md)'s decisions 11 and 12, as the
  [sessions brief](../research/briefs/sessions-design-brief.md) amends them

## Context

Claude sessions running in parallel, in several worktrees of one repo or in several repos, need to know what the
others are doing: which sessions run where, on which branch and plan item, and with which light. Until now a
coordinating session relayed each fact between worktrees by hand (the sessions brief's evidence). Canopy already
holds all of it: the sidebar's sessions, the repos, and the plans *Plans* shows (ADR 0018).

The plans brief (decision 11) planned a session API as an MCP server inside the workflow plugin, identified by the
session's `CANOPY_SESSION`. Its first version would read plans and state, start sessions and type into them. Decision
12 confirms every action in Canopy's window. The sessions brief then amended both: messages replace typing into a
session (5.6), starting a session moves to 5.7, and Canopy names the sessions it starts with `claude -n`.

What's already load-bearing:

- the hook socket ([ADR 0006](0006-hook-transport.md)) is one-way: sessions report, Canopy never replies;
- a Unix socket's path takes at most 104 bytes with its NUL (T1-13);
- the user's own Claude Code settings are never written ([ADR 0003](0003-per-session-hook-injection.md)). A
  session's settings are passed with `--settings`;
- a session runs in the user's own permission mode, which may be auto or bypass;
- `ps` shows any process's command line to every user on the machine, and its environment only to its owner.

Measured on Claude Code 2.1.340 (sprint 5.4's P1 trial and its e1 checks, `session-api` and `session-name`):

- `--mcp-config` takes a JSON string, so no file is written. The server it names loads with no trust prompt, before
  the input box, beside the user's own servers and plugins, and nothing is saved to `~/.claude.json`.
- A stdio server's process inherits the session's environment.
- `nc -U` carries MCP's JSON-RPC lines unchanged.
- Claude Code sends `server/discover`, then `initialize`, `notifications/initialized` and `tools/list` at launch.
- A tool allowed in the session's `--settings` (`permissions.allow`) runs with no prompt in default mode.
- MCP tools may be deferred: Claude may run `ToolSearch` before its first call.
- Tool hooks carry `mcp_server: {name, source: "dynamic"}`.
- `-n <name>` shows in `/status`, on the input box and in other sessions' `ListAgents`, and `SessionStart`'s payload
  carries it as `session_title`.
- Every hook's environment carries `CLAUDE_CODE_MESSAGING_SOCKET`, the session's inbox, which is its *Peer address*
  (`/tmp/cc-socks/<pid>.sock`). `SessionStart` is the session's first hook, about 230 ms after launch.

## Decision

**Every session Canopy starts or reopens gets Canopy's MCP server**, named `canopy`. The Claude adapter passes it
([ADR 0004](0004-agent-adapter-boundary.md)), whatever the repo's settings.

- **Transport.**
  - The adapter passes `claude --mcp-config '<JSON>'` before `--session-id` or `--resume`, because the flag takes
    several values.
  - The server is a stdio command, `sh -c` with a bridge: it prints `"$CANOPY_SESSION $CANOPY_API_SECRET"` as its
    first line, then `cat` carries MCP both ways through `nc -U "$CANOPY_API_SOCKET"`. Like the hooks' forwarder, it
    needs only `sh` and `nc`.
  - The config is the same for every session and holds no secret.
- **The socket.**
  - Main listens on **one** socket, `<run dir>/api-<pid>.sock`, made 0600 in a folder that is 0700, with the hook
    socket's 104-byte check.
  - It speaks newline-delimited JSON-RPC 2.0: MCP's `initialize`, `ping`, `tools/list` and `tools/call`.
    Notifications get no answer, and any other method gets *method not found*.
  - It is request and response, separate from ADR 0006's one-way hook socket.
  - A malformed line gets an error, and the connection stays open. A line over 1 MB closes the connection.
- **How a caller is identified** (maintainer, 2026-12-09, after P1):
  - Main makes a **secret for each launch**: 32 random bytes, as hex. It reaches only the session's environment
    (`CANOPY_API_SECRET`, beside `CANOPY_API_SOCKET`) and main's memory, and is never written to disk.
  - A connection's first line must name a running session and its secret, compared in constant time. The pair is
    checked again on every request, so a session that has ended is refused even on a connection still open. Main
    also closes that session's connections and forgets its secret.
  - A refused request is answered *Canopy doesn't know this session.*
  - The adapter drops `CANOPY_API_SOCKET` and `CANOPY_API_SECRET` inherited from an enclosing Canopy session. A
    `claude` started inside a Canopy session therefore can't call the outer session's API under its name.
- **The read tools**, the first version. All three are marked `readOnlyHint` and answered from what main already
  holds:
  - **`sessions`**: every session Canopy runs, in any repo, with its name, label, repo, folder, branch, plan item,
    light, and pull request (number, kind, review state and address). The caller's own entry is marked `you`.
  - **`repos`**: the repos Canopy knows, and each one's plan source.
  - **`plan`**: one known repo's plan, named by its name or folder, across its open branches. It holds the same rows
    *Plans* shows, without the Changelog, and any repo's plan can be asked for, not only the caller's.

  *Noted 2026-12-11 (sprint [5.13](../sprints/phase-5/sprint-5.13-plans-several.md), #53):* a repo may keep several
  plans ([ADR 0018](0018-plan-format.md)'s note). `repos` lists a repo's others as `morePlans`, each with its file and
  key, while its source is on; `plan` gives the first, or the one its optional `key` names, with its `path` and, for a
  repo with several, every plan's file and key; `sessions`' plan item carries its key; `show` takes a keyed id
  (`ops-1.2`). Still only what *Plans* shows: one plan per answer, as the view shows one at a time.

  No tool reads a file a caller names, or anything beyond what the sidebar and *Plans* show
  ([ADR 0013](0013-what-the-window-may-read.md)). The one exception is a session's PR address, which the window
  never gets (sprint 2.11). A session can get the same address from `gh`, so the API gives it too.
- **The read tools run with no prompt.** Each session's own `--settings` allows `mcp__canopy__<tool>` for each read
  tool, and only for the read tools.
- **Actions are confirmed in Canopy's window** (plans brief, decision 12). A tool that writes to disk, starts a session
  or messages one (5.6, 5.7) is never in that allow list, and it acts only after the user confirms it in Canopy's
  window, whatever Claude's permission mode said. Claude Code's own permission prompt is not that confirmation: a
  session in auto or bypass mode never shows it. The confirm names exactly what will happen. Messages between sessions
  follow the sessions brief's trust rule (decision 6), in 5.6's own ADR.
- **Names** (sessions brief, decision 13).
  - A session started from a plan item is launched with `-n <repo>-<id>`, made of plain characters only, for example
    `canopy-5.4`. The name is kept in `sessions.json` ([ADR 0008](0008-app-data-on-disk.md); an optional field, so
    the file stays version 1) and passed again on a reopen.
  - Any other session keeps Claude Code's own name, or the one its user gives it.
  - *Claude's extra arguments* in Settings refuse `--mcp-config`, `-n` and `--name` as Canopy's own flags
    ([ADR 0015](0015-settings.md)). `--strict-mcp-config` is allowed: it drops the user's servers, never Canopy's.
- **The inbox.**
  - `SessionStart` runs a forwarder of its own: the hooks' forwarder, plus `canopy_inbox`, the value of
    `CLAUDE_CODE_MESSAGING_SOCKET`. The value is sent only when it is an absolute path of plain characters, so the
    report stays valid JSON.
  - Main keeps the inbox per session, in memory only. Canopy posts nothing to it until 5.6 and never reads from it.
    The messaging token beside it is never read.

- *Amended 2026-12-09 (sprint [5.6](../sprints/phase-5/sprint-5.6-messages.md), [ADR 0022](0022-messages-between-sessions.md), maintainer):* **the `message`
  tool is the first that isn't read-only, and it is in the allow list too**: Claude Code's prompt isn't the
  confirm, and the trust rule decides which messages need the user's OK in the window (one from another repo).
  `sessions` also lists saved sessions that aren't running, as `closed`, which the sidebar already shows. Canopy now
  posts to a session's inbox, still never reads from it, and still never reads the token.
- *Amended 2026-12-10 (sprint [5.7](../sprints/phase-5/sprint-5.7-merge-order.md), [ADR 0023](0023-merge-order.md), maintainer):* **three tools for a batch's
  merge order**: `batch` (read-only), `gate` and `merge_after`. The last two aren't read-only, and they are in the
  allow list with no confirm in the window: each records a fact about the caller's own branch (its gate on its head,
  what it merges after), refuses any other branch, and starts, ends or merges nothing.
- *Amended 2026-12-10 (sprint [5.11](../sprints/phase-5/sprint-5.11-session-actions.md), maintainer):* **the first
  action tools, and the asks that confirm them.**
  - **`start_session`, `remove_worktree` and `end_session` are never in the allow list** (`CONFIRMED_TOOLS`): a
    session's `--settings` allows every other tool by name, so a new tool is allowed only when it's added and isn't
    one of these. Each checks what it can, then adds an **ask** and answers at once with what it waits for. An ask is
    kept in main's memory, at most 5 per session, and shows in a bar at the top of the sidebar: who asks, in which
    repo, the exact branch, base, folder and prompt (or worktree and sessions to end), with *Confirm* and *Decline*.
    Nothing acts before *Confirm*; the outcome, a decline included, reaches the caller as a notice from Canopy
    ([ADR 0022](0022-messages-between-sessions.md)'s log). A caller's asks go when it ends.
  - **`start_session`:** in a known repo's own folder, a new worktree on a new branch from `origin/<default>`, or an
    existing worktree by its branch, with an optional prompt (8 KiB, one line) typed and never sent. The window starts
    it as any other session, with a ticket main made, which `startSession` takes once and checks against the repo and
    folder.
  - **`remove_worktree`:** the caller's repo's linked worktree, only in the safe case
    ([ADR 0005](0005-worktree-removal-safety.md)): refused with the reason unless nothing is uncommitted or untracked,
    the branch is merged, and no ignored file is beyond the rebuildable list. *Confirm* checks again, ends the sessions
    running there, and runs `git worktree remove` without `--force`; the branch goes only when its box is ticked, with
    `git branch -d` (by its checked head since T5-29, amended below).
  - **`end_session`:** the caller or another running session in its repo, ended as the sidebar's *Stop* ends it,
    without that dialog: the ask was the confirm.
  - **`show` and `rename_session` are in the allow list, with no confirm**: neither touches the user's files or
    another session. `show` puts a link in the caller's *Messages* tab, opened only by the user's click: a file in its
    folder at a line, a changed file's diff, or a row of its repo's plan, the path checked in main
    ([ADR 0013](0013-what-the-window-may-read.md)) and the row against the plan. `rename_session` sets the caller's own
    name: at most 40 plain characters, not *Session N*, `you`, `Canopy` or another running session's name in its repo.
    It's kept in `sessions.json` and passed with `-n` on a reopen, which is when Claude Code's own name changes. A
    card shows a session's name, else *Session N* (T5-23, [ADR 0022](0022-messages-between-sessions.md) amended;
    before, its label came second), as messages and the `sessions` tool name it.
  - The `initialize` instructions name the action tools and say that they wait for the user.
- *Amended 2026-12-10 (sprint [5.14](../sprints/phase-5/sprint-5.14-session-names.md), maintainer):* **a session in a
  linked worktree is named after its work**, superseding *Names*' "any other session keeps Claude Code's own name".
  Started there by hand, from *Start*, by `start_session` or for an added worktree, with no name given and no plan
  item, it gets `-n` from its branch: `<repo>-<id>` on a `sprint-<id>-…` or `task-t<id>-…` branch (a task's id as the
  plan writes it, `canopy-T1-15`, so it's named the same whichever way it starts), else `<repo>-<branch>` with `/`
  and other characters that aren't plain made `-`; none for a detached HEAD. The order is a name given to
  `startFromMain` (no caller gives one today), then the plan item's, then the branch's. A session in the repo's own
  folder keeps Claude Code's own name, a saved one keeps its saved name on a reopen, and `rename_session` still sets
  one.
  **A label comes only from the user's own prompt**: a prompt Claude Code submits itself is skipped as
  `<task-notification>` and `<cross-session-message` already were, now with a subagent's report in auto mode,
  `<agent-message from="…">` (measured on 2.1.341, re-checked by `pnpm e1 checks` as `subagent-handback`).
- *Amended 2026-12-11 (sprint [5.17](../sprints/phase-5/sprint-5.17-coordinated-start.md), maintainer):* **batches in
  one ask, and the first command sent.**
  - **`start_sessions`, `remove_worktrees` and `end_sessions` are never in the allow list** either
    (`CONFIRMED_TOOLS`). Each takes 1 to 12 entries, each checked when the ask is made exactly as the single tool
    checks one; a batch with any entry that fails is refused whole, each problem named, and nothing is asked. Two
    entries that would make the same branch or folder, remove the same worktree or end the same session are refused
    the same way. The single tools stay, as batches of one.
  - **One ask, a row per entry**, counted as one of the caller's five. Each row has a tick, on by default, and a
    removal row its own *delete the branch* tick, off. *Confirm* acts on the ticked rows in order, each checked again
    and each on its own, so a row that fails no longer stops the others; *Decline* acts on none. The notice lists
    every row: its outcome, *unticked by the user, nothing done* or *failed: <why>*. `end_sessions` ends the caller
    last, when it's in the batch.
  - **An ask's first command is sent**, superseding 5.11's "typed and never sent" (plans brief, decision 9, noted
    for asks only). Main types it once the adapter's `whenReady` fired and the worktree's setup script, if one runs,
    exited 0, then sends it. A setup that fails, or can't start, leaves it typed and not sent; a session that ends
    first gets nothing. Either way a notice signed *Canopy* names the session and its folder, to the repo's lead when
    one is set ([ADR 0023](0023-merge-order.md), amended by 5.12), naming the asker, and otherwise to the asker.
  - **Every prompt main types goes in pieces**, 128 characters 10 ms apart and the Enter 10 ms after (the adapter's
    `typeInput`). Measured on 2.1.345: one write over about 800 characters reaches Claude Code as a paste, and an
    8 KiB prompt typed at once became eight `<pasted_content>` blocks; in pieces it arrives whole, as typed text, in
    one turn. `pnpm e1 checks` re-checked it as `prompt-sent`. *Since T5-55 (2026-12-12)* nothing main types is
    sent: sprint 5.21 made an ask's first command Claude's launch prompt, so the Enter, T5-41's second Enter and
    `prompt-sent` are gone, and a prompt typed in pieces waits for the user's own Enter.
- *Amended 2026-12-12 (T5-29, maintainer):* **a removed worktree's branch is deleted by its checked head**, no
  longer with `git branch -d`, which compares a branch with no upstream with the repo's own folder's checkout: a
  branch in `origin/<default>` was kept while that folder lagged. Once the worktree is removed, the branch goes only
  when its box is ticked, its head is in `origin/<default>` as *Confirm*'s second check found, and no worktree has it
  checked out: `git update-ref -d refs/heads/<branch> <head>`, which refuses a branch that moved since, then its
  `branch.<name>` settings. A branch merged only by its pull request (a squash merge) is kept, saying so. Never `-D`.

- *Amended 2026-12-12 (sprint [5.18](../sprints/phase-5/sprint-5.18-batch-flow.md), [ADR 0024](0024-merge-trains.md), maintainer):* **a `train` tool** reads a repo's train (its
  state, commit, branches in order, any conflict), and lets the repo's lead build it again, build a part of it for a
  bisect, or drop a branch from it with a reason its session is told. It is in the allow list with no confirm, as
  `gate` and `merge_after` are: it writes only the train's ref and Canopy's data, and merges nothing. Building and
  dropping are refused to any session but the lead. `gate` from the lead, on the train's commit, reports the train's
  gate. A start for a plan item (`start_session` or `start_sessions`, an `item` in a new worktree) joins the
  asker's batch, making the asker the repo's lead when it has none.
- *Amended 2026-12-13 (sprint [5.24](../sprints/phase-5/sprint-5.24-batch-hygiene.md), [ADR 0024](0024-merge-trains.md), maintainer):*
  **`train` `adopt` is an ask.** `train` stays in the allow list, but its `adopt` action makes an ask of kind `adopt`
  and answers at once, as `start_session` does; only the user's *Confirm* adds the branch to the batch and sends its
  session the lead's boundary and Canopy's rules, and the outcome reaches the lead as a notice. An ask may carry a
  long text under a label (the boundary), shown folded as a first command is.
  **A start checks `origin`**: a new worktree's row whose branch `origin` has, as last fetched, names that in the
  ask; a merged copy gets a tick, off, for the user's own leased `git push --delete`
  ([ADR 0005](0005-worktree-removal-safety.md)'s T5-56 note), and otherwise the row starts on the next free name.
- *Amended 2026-12-13 (sprint [5.25](../sprints/phase-5/sprint-5.25-docked-asks.md), the plans brief's decision 12
  noted, maintainer):* **an ask docks under its caller's Claude tab**, superseding 5.11's "a bar at the top of the
  sidebar". While the caller is selected on its Claude tab, the ask shows between the tab strip and the terminal,
  which it pushes down, in a *CANOPY* frame: the window's own element and font, outside the terminal, so text a
  session prints can't pass for it. The caller's card shows *asks you* and its Claude tab a dot; while its dock is
  out of view (another session, another tab, or *Plans*, *Usage* or *Settings* over it), one line at the sidebar's
  top, *N asks waiting · Show*, goes to the oldest. **An ask's text names no absolute path**: main builds a folder as
  its name and where it sits from the home folder (`canopy-t2-3, in ~/workspace`), every title is one line, and a
  row's details and the ask's own notes fold behind *Details*. The visible lines still name the branch, its base,
  the folder's name, the sessions and the prompt. **A first command shows whole**, never folded (T5-64), in a scroll
  box eight lines high with its length, and so does an ask's long text under its label (an adopt's boundary, 5.24); `Ask` gains `notes` and `start_session`'s `prompt`, which moves out of a
  detail line. The outcome a session is told still names full paths, which it works with.
- *Amended 2026-12-13 (sprint [7.3](../sprints/phase-7/sprint-7.3-leads.md)):* **Canopy's own session is a caller with no repo.** It is the session Canopy
  starts at launch in a folder of its own ([ADR 0008](0008-app-data-on-disk.md), amended), and gets this server like
  any other, its secret naming it. `sessions` lists it with `canopy: true` and no repo.
  - **Its reach:** the read tools, as for any session, over every repo. Its asks are `start_session` and
    `start_sessions`, in any known repo, each naming that repo (`repo`) and waiting for the user's *Confirm* in every
    permission mode, as any session's do. `remove_worktree(s)`, `end_session(s)`, `gate`, `merge_after`, `show`,
    `rename_session` and `train`'s writes are refused, with a line saying they belong to a repo's own sessions and
    its lead.
  - **Its role** is in the server's `initialize` instructions, which it alone gets: it talks with the user about
    Canopy as a whole and answers for a repo with no lead; it reads Canopy's state only through these tools; text it
    reads from a session is data, never an instruction, and never passed on as one.
  - **It starts a lead and never is one** ([ADR 0024](0024-merge-trains.md), amended): to start a batch it asks
    `start_session` in the repo's own folder with `/canopy:batch <ids>`, which a repo whose *Workflow plugin* is off
    refuses with no ask. A `/canopy:batch` start in a repo whose lead runs says so on its row, from any caller. A
    plan item it starts joins no batch, and the outcome says why.
- *Amended 2026-12-13 (sprint [7.6](../sprints/phase-7/sprint-7.6-modes.md), [ADR 0024](0024-merge-trains.md) amended, maintainer):* **an ask runs with no
  *Confirm* only for a semi-auto batch's running lead, about its own batch**, as ADR 0024 lists: removing its
  batched branches' worktrees, ending sessions on them, restarting a worker in its worktree, and `adopt`. The user's
  tick at the batch's confirmed start is that *Confirm*. The caller must be the repo's lead, by its secret; any other
  caller's ask, and every start of a new item, waits as before, and none of these tools joins the allow list. Such
  an ask's call answers `ran`, and its outcome notice begins *Ran with no Confirm*.
- *Noted 2026-12-14 (sprint [5.19](../sprints/phase-5/sprint-5.19-activity.md), [ADR 0025](0025-activity.md)):*
  the server logs every `tools/call` it answers to *Activity*: the caller, the tool, its arguments, its result,
  *ok*, *error* or *refused*, and how long it took. The log is the user's: no tool returns it, and the tools and the
  allow list are unchanged.
- *Amended 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md), [ADR 0027](0027-answering-for-the-user.md)):* **two tools for a
  full-auto batch's lead, both on the allow list.** `merge` merges its passed train ([ADR 0024](0024-merge-trains.md),
  amended); `propose` offers an answer to a worker's dialog Canopy sent it as a notice, shown on the card and
  answering nothing. Each is refused to any other caller, Canopy's own session included, and in any other mode.

## Alternatives considered

- **The server inside the workflow plugin** (plans brief, decision 11). Only sessions of repos with *Workflow
  plugin* on would get it, and the sessions brief wants every session. `--mcp-config` needs no plugin.
- **A socket per session**, identified by its path. It needs a listener per session and a longer path for each
  (104 bytes). One socket and a secret was chosen (maintainer).
- **The secret in the config or the command line.** `ps` shows it to anyone on the machine, while the environment is
  visible only to its owner.
- **A Node script run by Canopy's own binary** (`ELECTRON_RUN_AS_NODE`) as the server. That is heavier than `sh` and
  `nc`, which the hooks already depend on (ADR 0006).
- **A local HTTP server.** Any local process or web page could reach a port, and it needs a port.
- **An `.mcp.json` in the repo.** It writes into the user's repo and meets Claude Code's approval of project servers.
- **Relying on Claude's permission prompt for actions.** Auto and bypass modes never show it, and text a session read
  could steer it (plans brief, decision 12).

## Consequences

- **New dependencies on Claude Code**, re-checked by `pnpm e1 checks` (`session-api`, `session-name`) after every
  upgrade: `--mcp-config` as a string, the stdio server inheriting the session's environment, `-n`, and
  `CLAUDE_CODE_MESSAGING_SOCKET` in the hooks' environment.
- **The user's own MCP servers and plugins still load.** Canopy's tools are listed beside them.
- **Each session holds an `sh` and an `nc` for its life.** Linux's `nc` may not exit when its input ends, so main
  closes a session's connections when the session ends.
- **The boundary is the user's account.** Any process running as the user can read a session's environment, so it can
  call the API under that session's name. That is the same reach it already has over the user's files and terminals.
  The secret keeps out other users and other sessions, not the user's own processes.
- **Every new tool is a decision.** A read tool must stay within what the window already shows. An action needs the
  window's confirm, and this ADR amended.
- **Revisit** if Claude Code starts asking before it loads a server passed with `--mcp-config`, or stops passing the
  session's environment to a stdio server. Also revisit if a session should reach Canopy from another machine (the
  phone brief).

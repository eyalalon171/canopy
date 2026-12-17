# 0026 — Answering a session from the window

- **Status:** Accepted (2026-12-15, maintainer: the transport, the send and the hook's wait, picked from P1's counts)
- **Date:** 2026-12-15
- **Sprint / PR:** [7.2](../sprints/phase-7/sprint-7.2-fly-answer.md)

## Context

*Fly* (sprints 7.1 and 7.7, the [Fly brief](../research/briefs/fly-design-brief.md)) shows every dialog a Claude
session waits on (a permission prompt, a question, a plan approval) and every turn that ended. Until now each card
only said *Open*: the user still had to find the session and answer in its terminal. The brief's *Done when* is that
the user answers every session from *Fly*.

Canopy's hooks only observe ([ADR 0006](0006-hook-transport.md)): async, they can't answer. Claude Code lets a
synchronous `PermissionRequest` hook answer the dialog it fires for, with `allow` or `deny`, an `updatedInput` and
`updatedPermissions` for the session. The Fly brief's trial of 2026-12-11, 7.1's re-run of it and 7.2's P1 (Claude
Code 2.1.345 to 2.1.347) measured that every kind *Fly* shows is answered that way: the terminal shows the dialog
while the hook waits, and an answer typed there first wins, the hook's later reply ignored.

What a card's prompt needs is different: the session's turn ended, so there is no hook to answer. Canopy types into
the session's terminal for an ask's first command already (`typing.ts`, T5-50), in 128-character pieces, since a
paste of a few KiB reaches Claude as `<pasted_content>` (P1 (a)).

## Decision

**A dialog is answered by Canopy's answering hook.** Each session that has the session API's secret
([ADR 0021](0021-session-api.md)) gets a second `PermissionRequest` handler in its `--settings`, beside the
forwarder: a synchronous command hook of `sh` and `nc` only (`ANSWER_COMMAND`). It sends its payload, wrapped with
Canopy's id for the session, the session's API secret and `canopy_answer: 1`, to the hook socket, and prints what
main replies. A writer in the background keeps `nc`'s input open (a space every 5 s, JSON whitespace), so macOS's `nc`
waits for the reply; its stdin is kept with `<&0`, as `sh` gives a background job `/dev/null`. With Canopy not
listening, it prints nothing and exits 0 at once, and the dialog is the terminal's.

**Main holds the connection** while the request waits, and checks it: the session runs, the secret is its own
(constant time), and the adapter knows the request. Anything else is answered at once with no decision. Each waiting
hook is kept with its session, its request and its start (P12). Main closes one with no decision as soon as its
request is gone: the light left *needs you* (an answer in the terminal, Esc), the session ended, Canopy quit. *Fly*'s
header says how many wait and the oldest's age.

**The hook may wait a day** (`timeout` 86 400 s; maintainer, 2026-12-15). At its timeout Claude Code ends the hook
and the dialog stays answerable in the terminal. Measured by `pnpm e1 checks`' `fly-hook-cost` on 2.1.347: a waiting
hook is 2 processes, about 3.8 MB resident, and no measurable CPU over a minute. Claude Code doesn't end the hook when
the terminal answers (it ran on until `SessionEnd`), which is why main closes it.

**The adapter builds every reply** ([ADR 0004](0004-agent-adapter-boundary.md)); *Fly* names a card and a choice:

- **A permission prompt:** *Allow*; *Deny* (with "The user denied this from Canopy."); or *Allow* with one of the
  request's `permission_suggestions` in `updatedPermissions`, its `destination` always `session`, so a rule never
  reaches a settings file. A suggestion is offered with its words (*Allow, and don't ask again this session:
  Bash(touch:\*)*, *…allow access to <folder> this session*, *…accept edits this session*); a `setMode` to any mode but
  `acceptEdits`, or a kind the adapter doesn't know, isn't offered. A subagent's request (`agent_id`) stays the
  terminal's.
- **A question:** `allow` with the questions as given plus `answers`, each question's text to its answer: the picks
  (one, or several for `multiSelect`) and typed text (at most 2,000 characters, plain), joined with ", ". A card with
  several questions answers them all at once.
- **A plan approval:** *Approve* (`allow` with the input as given, and a session `setMode` to `default`, the
  terminal's *Yes, manually approve edits*); *Approve, and accept edits* (the same, with `acceptEdits` in its place);
  *Keep planning* (`deny`, with the user's feedback in a message that says it is the user's answer from Canopy).
  `allow` without `updatedInput` leaves the approval on screen, so every approve passes the input. *Yes, and use auto
  mode* stays behind *Open*: a session's mode is the repo's ([ADR 0015](0015-settings.md), sprint 7.5). *Amended
  2026-12-16 (T7-26):* *Approve* names `default`. An `allow` with no mode returns the session to the mode it had before
  plan mode, and Shift+Tab from *Manual* passes *accept edits* on the way there, so a *Manual* session wrote with no
  request after *Approve* (T4-47's walk; the task's trial on 2.1.348). P1's trial had started its session in plan
  mode, where the mode before was `default`. Naming the mode only ever narrows it.

**The race rule.** The adapter keys a request by its tool and its whole input (sha256, as T1-10 matches a
`PermissionRequest` to its `PreToolUse`), and a card carries the key of the request it shows. Main refuses an answer,
and sends nothing, when the card is gone, the session's light has left *needs you*, a different request waits, no
hook waits for it any more, or the choice isn't one the card offered. Every answer and every refusal is a line in
*Fly*'s feed.

**A card's prompt is a confirmed send** (maintainer, 2026-12-15, from P1 (a): 20 of 20 on the first Enter). On a
*turn ended* card whose session still waits for a prompt (*turn ended* or *idle*), Canopy types the text in pieces,
presses Enter, and waits 2 s for the session's next `UserPromptSubmit`; with none, it presses Enter once more and
waits again; with none again, the card says *typed, not sent* and offers *Open*. One send at a time per session; at
most 8 KiB, plain text and line breaks only.

**The window** asks through two `CanopyApi` calls ([ADR 0007](0007-app-structure-and-security-baseline.md)): `flyAnswer(cardId, request,
choice)` and `flySendPrompt(cardId, text)`. It names a card, a request key and a choice; never a reply, a key sequence
or a path. Main checks each value's shape, then the race rule.

## Alternatives considered

- **The session API's socket** (ADR 0021) as the answer's transport. P1 (b) showed it works the same, but the hook
  needs its reply as the hook's own JSON, not a JSON-RPC response, so one exchange there would break that socket's
  protocol. The hook socket is Canopy's already, and its envelope now carries the session's secret.
- **Typing the dialog's keys** into the terminal. Each kind's keys change with Claude Code's screens, and a key typed
  as the dialog closes lands in the input. The hook's reply needs no measured keys.
- **An HTTP hook** for the answer. It needs a port, a token in the settings, and stalls every tool call when Canopy is
  slow; ADR 0006's reasons hold.
- **A typed-unsent prompt** (Fly types, the user presses Enter through *Open*). P1 (a)'s counts made the confirmed
  send safe, and it keeps the user in *Fly*.
- **A shorter wait** (minutes). A card the user reaches later would no longer answer anything; tracking the waiting
  hooks costs less than that.

## Consequences

- The user answers a session's dialogs and next prompt from *Fly*, as from its terminal. 7.4's full-auto answers
  and 6.3's phone go through the same calls.
- *Noted 2026-12-17 (sprint [7.4](../sprints/phase-7/sprint-7.4-full-auto.md), [ADR 0027](0027-answering-for-the-user.md)):*
  a full-auto lead's proposal shows on a card and answers nothing; the user's answer goes through this ADR's calls
  unchanged, and is counted against the proposal. Real answering by a lead, when it comes, goes through the same
  answering hook and its race rule.
- A session's `--settings` holds one synchronous hook, which only answers when Canopy's window gives a choice. A bug in
  main that held a connection would keep a dialog's hook alive until its day ran out; P12's count and `fly-hook-cost`
  watch for that.
- After a Claude Code upgrade, `pnpm e1 checks`' `fly-answer` scenario re-measures each reply, the send and the
  hook's cost (`fly-send`, `fly-answer-permission`, `fly-answer-question`, `fly-answer-plan`, `fly-hook-cost`), and
  `fly-approve` each approval's mode in a session started in *Manual* (`fly-approve-plain`, `fly-approve-edits`; T7-26).
- Revisit if Claude Code gains a way to answer a dialog without a hook (an API on the session), or ends a hook when the
  terminal answers.

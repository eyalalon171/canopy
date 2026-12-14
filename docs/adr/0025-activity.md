# 0025 — Activity: every turn, session-API call and window action, kept on this machine

- **Status:** Accepted (2026-12-14, maintainer)
- **Date:** 2026-12-14
- **Sprint / PR:** [5.19](../sprints/phase-5/sprint-5.19-activity.md)

## Context

Once sessions ask Canopy for things (ADR 0021), message each other (ADR 0022) and run a lead's batch (ADR 0024), the
user needs a record of what happened: which turn did what, which session-API call it made and what Canopy answered,
and what the window itself did (a lead marked, an ask confirmed or declined, a session started or ended). Today these
leave traces in different places (a session's terminal, `messages.json`, git) or none at all. The batch-flow brief's
(C) asks for one table.

Canopy already receives what a turn needs, so nothing new has to be read:

- every session's hooks (ADR 0003), forwarded with all their fields. The saved e1 runs of 2026-12-09 to 2026-12-13
  (Claude Code 2.1.340 to 2.1.346) show that every hook of a turn, from its `UserPromptSubmit` to its `Stop`, carries
  the same `prompt_id`, and that `Stop` carries the reply as `last_assistant_message`, beside `background_tasks`.
  An Esc sends no hook: the state rule ends that turn from the registry (`esc-early`). `pnpm e1 checks`'s
  `turn-fields` re-measures the fields after an upgrade;
- the status line's `cost.total_cost_usd` (ADRs 0011 and 0017);
- every session-API call, which goes through Canopy's own server (ADR 0021).

## Decision

- **A turn record** per turn, built by the Claude adapter (ADR 0004) from the hooks alone. No transcript is read and
  no model runs. A turn opens at a `UserPromptSubmit` while none is open. A prompt that joins a running turn (a
  message read mid-turn) stays in that turn. The turn ends at `Stop` (*done*, or *background* when `Stop` lists
  running work), at `StopFailure` (*failed*), when the state rule ends it with no hook (*stopped*: an Esc), or when the
  process exits (*exited*). A `Stop` that comes after the registry has ended the turn updates the same record. The
  fields it reads:
  - `prompt_id`;
  - `prompt`: its first line. A prompt Claude Code submits itself is named for what it is: *Message from
    @<name>: <text>* for another session's message or a notice from Canopy, *A background task ended*, *A subagent's
    report*;
  - `last_assistant_message`, `background_tasks`;
  - `tool_name` and `agent_id` of each `PreToolUse`, giving a count per tool, those made in subagents marked. A
    `PostToolUseFailure` counts as failed;
  - the path each edit names (ADR 0003's 5.12 note);
  - the session API's own tools (`mcp__canopy__<tool>`), counted apart;
  - spend: the status line's cost at the turn's end less its cost at the start, and none when the start's isn't known.
- **The session-API call log.** The server logs every `tools/call` it answers: the caller, the tool, its arguments,
  its result whole (*for now*, maintainer, 2026-12-14), *ok*, *error* or *refused* (a caller its secret doesn't name),
  and how long it took.
- **The window's own actions**, one line each, said as the user would: a lead marked, an ask's *Confirm* (with how
  many of its rows were on) or *Decline*, an ask a semi-auto lead ran with no *Confirm* (ADR 0024), a session started
  (by the user, from a confirmed ask, reopened, or Canopy's own) and a session ended (by the user's Stop, a confirmed
  ask, or its process ending).
- **Stored** in a new folder of the app data folder, `activity/` (0700), under ADR 0008's rules as amended here: one
  append-only file a day, `activity/<YYYY-MM-DD>.jsonl` (local date, 0600). Its first line is `{"version":1}`, then one
  JSON row a line. A row written again with the same `id` (a turn updated) replaces the earlier one when read. Rows
  are written at most a second after they happen, and at quit. A file without the version line is set aside as
  `.corrupt-<time>`. A newer version is left alone and nothing is added to it. A line that doesn't parse is skipped.
- **Kept 30 days.** Older day files are deleted at launch and at the first write of a new day.
- **Clipped:** a turn's prompt and reply are kept to 200 characters on disk and in the window. A session's last reply
  is kept whole in memory until the session goes or Canopy quits, so an open turn can show it. A turn's edited files
  are kept relative to the session's folder, and those outside it only as a count. Call arguments and results are
  kept whole.
- **Read** only by main. The window asks with named calls (ADR 0007): `activityDays()`, `activityRows(day)` (a day
  within the 30, checked in main), `turnReply(sessionId, turnId)` and `onActivity` for new rows. It reads no file. The
  *Activity* view shows a day at a time, newest first: each turn a block with its session-API calls under it, and the
  window's lines between them (sprint 5.19's look B).
- **Nothing in it leaves the machine.** No call is added. Sessions can't read it: no session-API tool returns it.

## Alternatives considered

- **One file, rewritten, with daily totals (as `usage.json`, ADR 0017).** Turns and calls are events, not totals, and
  rewriting a growing file each second costs more than appending to a day's.
- **SQLite.** Queries for free, but a native dependency to build for each platform (ADR 0016) for a table read a day at
  a time.
- **Reading Claude Code's transcripts** for whole prompts, replies and tool calls. More of Claude Code's private files
  (ADR 0003 names what may be read), an undocumented format, and everything the user typed copied into a second place.
- **Clipping call results now.** Deferred: the maintainer keeps them whole for now (2026-12-14), and clipping can come
  once the folder grows past 50 MB or on the maintainer's ask.
- **Linking each call to its turn in main.** The view nests a call under the turn of its session whose start and end
  hold its time. That needs no state shared between the server and the adapter, and a call with no turn shows on its
  own.

## Consequences

- One more folder in the app data folder to keep within its rules, and a format (version 1) to read forward.
- A day's file of a busy day can reach a few MB with whole call results; 30 days of them stay small next to a session's
  own transcripts. Clipping results is the next step if it doesn't.
- The turn record rests on `prompt_id` and `last_assistant_message`. When `turn-fields` fails after an upgrade,
  a turn record's reply or boundaries may be wrong until the adapter follows.
- Prompts and replies, clipped, now sit on disk in Canopy's folder as well as in Claude Code's transcripts. They never
  leave the machine, and go after 30 days.

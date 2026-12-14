---
sprint: "5.19"
phase: 5
title: Activity — every turn, every session-API call and the window's own actions, in one table
status: closed
planned:
opened: 2026-12-14
closed: 2026-12-14
branch: sprint-5.19-activity
base: main
depends_on: ["5.18", "7.3"]
touches:
  - src/main/agents/adapter.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/turns.ts
  - src/main/agents/claude/turns.test.ts
  - src/main/agents/claude/turns.fixture.json
  - src/main/agents/claude/index.test.ts
  - src/main/sessions.ts
  - src/main/sessions.test.ts
  - src/main/api/server.ts
  - src/main/api/server.test.ts
  - src/main/api/session-api.ts
  - src/main/batch/service.ts
  - src/main/batch/service.test.ts
  - src/main/batch/ipc.ts
  - src/main/asks/ipc.ts
  - src/main/asks/ipc.test.ts
  - src/main/activity/ipc.ts
  - src/main/activity/store.ts
  - src/main/activity/store.test.ts
  - src/main/activity/log.ts
  - src/main/activity/log.test.ts
  - src/shared/activity.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/main/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/ActivityView.tsx
  - src/renderer/src/activity-view.ts
  - src/renderer/src/activity-view.test.ts
  - src/renderer/src/styles.css
  - e2e/activity.spec.ts
  - e2e/fake-agent/claude
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - tools/e1-harness/README.md
  - docs/adr/0025-activity.md
  - docs/adr/README.md
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0021-session-api.md
  - docs/guide.md
issues: []
---

# Sprint 5.19 — Activity — every turn, every session-API call and the window's own actions, in one table

- **Phase:** 5 — Plans
- **Artifact:**
  - A record per turn of every session, built in the Claude adapter from the hooks each session already sends: the
    prompt's first line, the whole last reply (in memory), the tools with counts and each session-API call named,
    the files edited, the duration, the spend, and how the turn ended. No model runs and no transcript is read.
  - A log line for every session-API call, written by Canopy's own server, with its caller, arguments and result.
  - A log line for each of the window's own actions: a lead marked, an ask's *Confirm* or refusal, a session started
    or ended.
  - An *Activity* view beside *Usage* and *Plans*: one table across Canopy, filtered by repo, session and kind, and
    opened filtered from a session's menu. Kept 30 days in Canopy's data, one file per day.
  - ADR 0025, which names the hook fields read and the files.
- **Goal:** every turn and every call of every session, and what the window did about them, can be read and traced in
  one table, with no tokens spent.
- **Seed:** the [batch-flow brief](../../research/briefs/batch-flow-design-brief.md), (C), decisions 13 and 14; the
  roadmap row (window actions, maintainer, 2026-12-14); the [Fly brief](../../research/briefs/fly-design-brief.md)'s
  note of 2026-12-13 (the whole last reply kept in memory, for 7.1).

### Decisions at planning (maintainer, 2026-12-14)

- **One JSON Lines file per day**, `activity/<YYYY-MM-DD>.jsonl` in Canopy's data: rows appended, a version line
  heading each file, and a day past 30 deleted at launch. ADR 0008 gets a note for a folder of files.
- **A session-API call keeps its arguments and its whole result, for now** ("2 for now, maybe 1 later"): clipping
  the result to its outcome and first ~200 characters is deferred, with a trigger (*Open questions* → *Deferred*).
  Prompt and reply are still clipped on disk to about 200 characters, as the brief decided.
- **The view's look is a spike at the opening** (P1): three or four variants in one question, before any view code.

### What the saved runs already show (read 2026-12-14, no tokens)

From the e1 runs of 2026-12-09 to 2026-12-13 on Claude Code 2.1.340–2.1.346: every hook of a turn
(`UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `Stop`) carries the same `prompt_id`, so a turn
is keyed by it; `Stop` carries `last_assistant_message` (a string: the reply) beside `background_tasks`;
`PostToolUse` carries `tool_use_id` and `duration_ms`. `StopFailure`'s fields weren't in those runs. Every event 5.19
reads is one Canopy's settings already forward (ADR 0003), so **no session's hooks or `--settings` change**.

## Plan

- [x] **P1 The look, spiked** (`CLAUDE.md` → *Spike before deciding*): a static HTML page in the scratchpad with a
  switcher for three or four variants of the *Activity* view (one flat table with a kind filter; turns with their
  session-API calls nested under them; a timeline per session; a fourth if the first three suggest one), filled with
  rows shaped like P2–P4's, rendered dark with Playwright's Chromium, and settled in one question. Never merged. The
  pick is written in the Log, and P6 follows it.
- [x] **P2 Turn records, in the Claude adapter** (ADR 0004): a new `turns.ts` turns the hooks into one record per
  turn, keyed by `prompt_id`, and the adapter reports it through a new `SessionEvents.turn` event. Nothing outside the
  adapter reads a hook's field. Each record has:
  - the session, the start (`UserPromptSubmit`) and end times, and the duration between them, on Canopy's clock;
  - the prompt's first line, and the whole last reply (`Stop`'s `last_assistant_message`);
  - each tool used with its count, from `PreToolUse`, those inside a subagent counted apart (`agent_id`), and a
    failed call (`PostToolUseFailure`) counted as failed; each session-API call (`mcp__canopy__<tool>`) named;
  - the files edited (`editedPath`: `Edit`, `Write`, `NotebookEdit`), relative to the session's folder, and a count
    of those outside it with no path;
  - the spend: the status line's cost for the conversation at the turn's end minus at its start (ADR 0011); a report
    that arrives after `Stop` and before the next prompt updates the record;
  - how it ended: *done* (`Stop`), *background* (`Stop` with background tasks), *failed* (`StopFailure`), *stopped*
    (the state rule ended it with no `Stop`, as Esc does), or *exited* (the process ended mid-turn).

  A turn a message or a task notification started is recorded too, its prompt's first line as sent. Checked by unit
  tests in `turns.test.ts` from fixtures cut from the saved runs, keeping only the fields the code reads.
- [x] **P3 The session-API call log** (ADR 0021): Canopy's server (`src/main/api/server.ts`) writes a line for each
  `tools/call` it answers: the caller's session id and name, the tool, its arguments and its whole result, ok or
  error with the error's text, and the duration. `initialize`, `tools/list`, `ping` and notifications aren't logged; a
  refused caller's request is logged as refused, with no session. Unit tests in `server.test.ts`: a call, an error and
  a refused caller each give one line, with the fields above.
- [x] **P4 The window's own actions**, one log line each, with the session and repo they're about:
  - a lead marked, at `#setLead` in `src/main/batch/service.ts` (whichever way: the window, a start's join, `adopt`);
  - an ask's *Confirm* (with the rows left on) or *Decline*, in `src/main/asks/ipc.ts`, and a semi-auto ask that ran
    with no *Confirm* (7.6's *done*);
  - a session started (new, reopened, or from an ask) and a session ended (by the user's *Stop*, an ask, or its process
    exiting), in `src/main/index.ts`'s own block.

  One unit test per site: the action gives exactly one line.
- [x] **P5 The activity store** (`src/main/activity/`): rows appended to `activity/<YYYY-MM-DD>.jsonl` in Canopy's
  data (the day by local time), each file headed by `{"version":1}`, written at most once a second while rows wait
  and when Canopy quits; at launch every file of a day more than 30 days ago is deleted, and a file it can't read is
  set aside as ADR 0008 does. On disk the prompt and the reply are clipped to 200 characters (with `…`); in memory
  each session's last turn keeps its whole reply until the session is gone, for 7.1. Checked by unit tests with a
  driven clock: a launch on day 31 leaves no file older than 30 days; no row on disk has a prompt or reply over 200
  characters; a crash between writes loses at most a second's rows; a newer version's file is left alone.
- [x] **P6 The *Activity* view**, laid out as P1's pick (variant B, maintainer, 2026-12-14): each turn a block (time,
  session, prompt's first line, reply's first sentence, tools and files, duration, spend and ending on the right), the
  session-API calls it made indented under it (tool, arguments, outcome, duration), and the window's actions as amber
  lines between the blocks. A call belongs to the turn of its session whose start and end hold its time; one outside
  any turn is a line of its own.
  - an *Activity* button beside *Usage* and *Plans*, opening the view over the session pane as they do, one at a time,
    and keeping its filters and scroll when closed and opened again, or after a switch to another session and back;
  - every row of the last 30 days across Canopy, newest first: turns, session-API calls and window actions, with
    filters by repo (Canopy's own session as *Canopy*), session and kind;
  - a turn's block, opened, shows the whole reply for a session's last turn, the clipped one otherwise, and its files
    in full;
  - a call's line, opened, shows its arguments and result as text;
  - *Activity* in a session card's menu opens the view filtered to that session, the way the button opens it (mount
    included: `CLAUDE.md` → *A new way into an existing view*);
  - a new row reaches an open view within 2 s, with no reload; every text is shown as text, never HTML.
- [x] **P7 `CanopyApi`** (ADR 0007), in its own block commented *5.19* at the end of `CanopyApi`, `CHANNELS` and the
  preload's object: list the days kept, read a day's rows (newest first, by day), follow new rows, and read a session's
  whole last reply. Each checked in main: a day within the 30 kept; the window gets text from main and
  never a path to read.
- [x] **P8 `pnpm e1 checks`: `turn-fields`** (`CLAUDE.md`, sprint 2.7 retro): one Haiku turn that writes a file and
  replies with a known word, checking that every hook of the turn carries one `prompt_id`, `Stop`'s
  `last_assistant_message` is the reply, and each tool's `PreToolUse` has its `PostToolUse`; and, from the saved
  `esc-early` run, that an Esc'd turn has no `Stop`. The turn is `edit-paths`' own (it writes `e1-edit.txt` and
  replies *done*), so the check scores that scenario and spends nothing more; its fixture gains the two fields from
  the same run. `esc-early` already asserts the missing `Stop` (*Esc 20 ms after Enter: no `Stop`*).
- [x] **P9 Docs:**
  - ADR 0025, *Activity*: the hook fields read (`prompt_id`, `prompt`, `last_assistant_message`, `background_tasks`,
    `tool_name`, the edited path, `agent_id`), the status line's cost, the server's call log, the window's actions,
    the daily files, the 30 days, the 200-character clip, and that nothing leaves the machine. Proposed until the
    maintainer accepts it at the close (accepted 2026-12-14).
  - Dated notes on ADR 0003 (fields read for *Activity*), ADR 0008 (the `activity/` folder), ADR 0021 (every call
    logged); the index; `docs/guide.md`'s *Activity*.
- [x] **P10 The brief's criteria hold**, by an e2e test (`e2e/activity.spec.ts`) with the fake `claude`:
  - a turn ends: its row is in *Activity* within 2 s of `Stop`, and its session-API count equals the lines the server
    logged for that turn;
  - after a launch with a data folder seeded with old files: no file older than 30 days, no prompt or reply over 200
    characters on disk;
  - a lead marked, an ask confirmed and one declined, a session started and one ended: each one row, in the view.

## Testing

### Automated tests
- [x] `pnpm check` passes on the branch's pushed head (the train's gate is the lead's)
- [x] `turns.test.ts`, `store.test.ts`, `log.test.ts`, `server.test.ts`, `activity-view.test.ts`, and a test at each
  P4 site; a test of a fix is run once with the fix out, and must fail
- [x] `pnpm e2e e2e/activity.spec.ts` and `pnpm e2e e2e/session-api.spec.ts`, each within its 8 s a test
- [x] The fake `claude`'s `Stop` gains `prompt_id` and `last_assistant_message`, and its other hooks `prompt_id`, as
  the saved runs show, cited in its comments
- [x] `turn-fields` passes on the saved `edit-paths` run (2026-12-11, Claude Code 2.1.345), re-scored with
  `pnpm e1 analyze` on a copy; a live run comes with the next `pnpm e1 checks` after an upgrade

### Manual verification (in the batch's manual-check row, walked once the batch is on `main`)
- [ ] The maintainer runs two sessions in one repo through a few turns (one with an edit, one calling `batch` or
  `sessions`, one stopped with Esc), marks a lead, confirms one ask and declines another, and ends a session. *Activity*
  shows each turn with its prompt, reply, tools, files, spend and ending; each session-API call with its arguments and
  result; and each window action. *Activity* from a session's menu shows only that session.
- [ ] After a restart, the rows are still there; the `activity/` folder holds one file per day.

## Parallel work

In canopy lead's batch of 2026-12-14 (approved by the maintainer at the batch's start), beside T5-100, T7-2, T7-3,
T4-31 and T5-99. **First in the train: every other item merges after this one**, so this sprint declares no
`merge_after`.

- **Owns:** its hook files in `src/main/agents/claude/` (`turns.ts`, `index.ts`'s turn wiring) and the adapter's new
  `turn` event in `src/main/agents/adapter.ts`; the session-API call log in `src/main/api/server.ts`; one log line each
  in `src/main/batch/service.ts` (`#setLead`), `src/main/asks/ipc.ts` (*Confirm* and *Decline*) and where sessions
  start and end; the activity store (`src/main/activity/`, `src/shared/activity.ts`); the *Activity* view
  (`App.tsx`, `ActivityView.tsx`, `activity-view.ts`, its own block at the end of `styles.css`); its own block,
  commented 5.19, in `src/shared/api.ts`, `src/preload/index.ts` and `src/main/index.ts`; `e2e/activity.spec.ts`.
- **Stays out of:** the lead fields of `sessions` and `batch` and the second-lead check (T5-100); batch membership in
  `service.ts` (T5-99); Canopy's session's tabs (T7-2); the sidebar's pointer (T7-3); the *Changes* poll and
  `e2e/app.ts` (T4-31: a helper only in a block of its own).
- **Shared files** where the others merge second and keep both: `service.ts` (T5-99, T5-100: one line in `#setLead`
  here), `App.tsx` (T7-2, T7-3), `styles.css`, `api.ts`, the preload and `main/index.ts`. `src/main/api/protocol.ts`
  (T5-100's instructions) isn't touched: the log sits in the server around `answerLine`. `e2e/fake-agent/claude`
  gains fields on its hooks only, which no other item's specs read. `ModeViews.tsx`, named in the boundary, needs no
  change: the view's button sits in `App.tsx` beside *Usage* and *Plans*.
- **The other items' tests this reshapes:** none expected. The hooks and `--settings` every session starts with are
  unchanged, so the full `pnpm e2e` isn't run; if that changes, the lead is told before the run.
- **Heavy runs** one at a time through `lockf -k /tmp/canopy-batch-2026-12-14.lock <command>`.
- **Close:** `pnpm check`, the two specs, push, `gate` with `kind: check` on the pushed head; never `ci:report` or
  `ci:local`. No roadmap row or Changelog line on this branch: they, the follow-ups and the manual check go to canopy
  lead in the end message.

## Open questions

- **Clipping a session-API call's result** to its outcome and first ~200 characters ("maybe 1 later", maintainer,
  2026-12-14). Proposed Deferred row, trigger: the `activity/` folder passes 50 MB, or the maintainer asks.
- **Searching and exporting *Activity*** stays in the brief's Deferred pile (trigger: the maintainer asks).

## Log

- 2026-12-14 — opened; seed: the batch-flow brief, (C), and the roadmap row; in canopy lead's batch of 2026-12-14.
  Design questions settled with the maintainer (*Decisions at planning*); the saved e1 runs read for `prompt_id` and
  `Stop`'s fields.
- 2026-12-14 — P1: the look spiked as a static page with four variants (A a flat table, B turns with their calls
  nested, C a lane per session, D a feed of cards), screenshotted dark with Playwright's cached Chromium; the
  maintainer picked **B**. P6 follows it.
- 2026-12-14 — P2–P5, P7: the turn records, the server's call log, the window's lines and the day files, committed
  with their unit tests. A turn opens at a `UserPromptSubmit` while none is open, so a message read mid-turn stays in
  it; a `Stop` after the registry ended the turn updates the same record, and the store keeps the last row of an id.
  Asks log before they run, so a confirmed ask's sessions come after its line. P7 reads a day at a time, not by pages:
  the files are a day each.
- 2026-12-14 — P6, P10: the view and `e2e/activity.spec.ts` (4.2 s). The spec's first runs found the overlay's
  `display` beating `hidden` (the view never closed once mounted), fixed with `.activity-overlay[hidden]`; and that
  Canopy's notices to the asking session start message turns, which the fake runs beside the typed lines, so one free
  call fell inside one. The view nests it rightly; the spec counts every call line instead. A message turn's prompt
  showed its `<cross-session-message …>` tag, so the adapter names such prompts (`shownPrompt`). Looked at in the
  built app (hidden window, fake `claude`): blocks, nested calls, amber lines, an open turn and call kept after a switch
  to another session and back. `e2e/session-api.spec.ts` passes with the fake's new fields.
- 2026-12-14 — P8, P9: `turn-fields` scores `edit-paths`' turn (no new scenario, no tokens); ADR 0025 (Proposed), notes
  on ADRs 0003, 0008 and 0021, the index, and the guide's *Activity*.
- 2026-12-14 — closed: the maintainer accepted ADR 0025 (through the lead); `pnpm check` and the two specs passed on
  71be694, reported as `gate` `kind: check`; the roadmap rows, Changelog line, follow-ups and manual check sent to
  canopy lead.

## Close

- **Outcome:** *Activity* ([ADR 0025](../../adr/0025-activity.md), PR #162). The Claude adapter builds a record per
  turn from the hooks each session already sends (`turns.ts`): the prompt's first line (a message or notification
  named for what it is), the reply, the tools with counts, the session-API calls, the files edited, the spend and how
  it ended. Canopy's server logs every call it answers, with arguments, result, outcome and duration, and the window
  logs its own actions: a lead marked, an ask confirmed, declined or run semi-auto, a session started or ended. Rows
  go to one JSONL file a day in `activity/`, kept 30 days, prompts and replies clipped to 200 characters. The view
  (look B) shows turns as blocks with their calls nested under them and the window's lines in amber, filtered by repo,
  session and kind, a day at a time, live. It opens from the sidebar or, filtered, from a session card's menu. No hook
  and no `--settings` changed.
- **Tests:** `pnpm check` passes (1,469 tests, on 71be694). `e2e/activity.spec.ts` (4.2 s) and
  `e2e/session-api.spec.ts` (7.5 s) pass. The full e2e wasn't run, since the hooks and `--settings` every session starts
  with are unchanged. The new spec failed before its fix (the overlay never hid once mounted). `turn-fields` passes on
  the saved `edit-paths` run of 2026-12-11. In a batch, the train's gate is the lead's.
- **Manual verification:** the built app looked at with the fake `claude`: blocks, nested calls, amber lines, an open
  turn and call kept after a switch to another session and back. The maintainer's walk (turns with an edit, a call and
  an Esc; a lead; an ask confirmed and one declined; a session ended; the card's filter; a restart) is in the batch of
  2026-12-14's manual-check row, sent to the lead.
- **ADRs written:** [0025](../../adr/0025-activity.md), new, accepted 2026-12-14; dated notes in 0003, 0008 and 0021.
- **Retro:**
  - **Surprises** (from the Log): a view kept mounted under `hidden` needs its own `[hidden]` rule when its class sets
    `display`, as *Plans*' does; only the e2e test found it. Canopy's notices start turns in the session that asked,
    so a call can belong to a message turn. A turn's raw prompt can be Claude Code's own wrapper. P8's planned turn
    already existed as `edit-paths`', so the check costs no tokens.
  - **Durable:** none new. The look in the built app, the e2e test of the new way into the view, and reading the
    saved runs before a trial were each already in `CLAUDE.md`, and each paid off here.
- **Deferred:** clipping a call's stored result (trigger: `activity/` passes 50 MB, or the maintainer asks); search
  and export in *Activity* (the maintainer asks); a live `turn-fields` run with the next `pnpm e1 checks` after an
  upgrade. All three were sent to the lead as rows.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.19 activity
    change: 🟢 (#162)
    rationale: every Plan item done, pnpm check and the two specs passed, ADR 0025 accepted
  - action: reshape
    target: P8 turn-fields
    change: scores edit-paths' turn instead of a new scenario
    rationale: the same turn (a file written, the reply "done"), so no extra tokens
  - action: reshape
    target: P7 CanopyApi
    change: a day at a time, not pages
    rationale: the files are a day each
  ```
- **Next hint:** 7.1 can read a session's whole last reply with `turnReply`, and later items can add a row kind to
  `ActivityRow` with one `ActivityLog` method.

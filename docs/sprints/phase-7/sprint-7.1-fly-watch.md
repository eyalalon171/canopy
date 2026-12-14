---
sprint: "7.1"
phase: 7
title: Fly — one page that shows everything waiting on the user
status: closed
planned: 2026-12-10
opened: 2026-12-14
closed: 2026-12-14
branch: sprint-7.1-fly-watch
base: origin/main (9ea6989)
depends_on: ["7.3", "5.25", "5.19"]
touches:
  - src/main/fly/queue.ts
  - src/main/fly/feed.ts
  - src/main/fly/ipc.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/turns.ts
  - src/shared/activity.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/args.ts
  - src/main/agents/adapter.ts
  - src/main/hook-listener.ts
  - src/main/sessions.ts
  - src/main/settings-store.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/fly.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - src/renderer/src/SettingsView.tsx
  - src/renderer/src/WaitingPointer.tsx
  - src/renderer/src/waiting.ts
  - src/renderer/src/styles.css
  - e2e/fake-agent/claude
  - e2e/app.ts
  - e2e/fly.spec.ts
  - e2e/docked-asks.spec.ts
  - e2e/modes.spec.ts
  - e2e/messages.spec.ts
  - tools/e1-harness/src/hooks-config.ts
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/scenarios.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - src/main/agents/claude/fly.ts
  - e2e/canopy.spec.ts
  - plugin/skills/batch/SKILL.md
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - plugin/skills/batch/SKILL.md
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0013-what-the-window-may-read.md
  - docs/adr/0015-settings.md
  - docs/research/briefs/canopy-design-brief.md
  - docs/research/briefs/fly-design-brief.md
  - docs/research/briefs/phone-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 7.1 — Fly — one page that shows everything waiting on the user

- **Phase:** 7 — Fly
- **Artifact:** a *Fly* page in the window, beside *Plans*, *Usage* and *Activity*. It holds one queue of what waits
  on the user, across every repo, with *Not yet* and a *Later* fold. Beside the queue are each session's last reply,
  one feed of what happened, and each session's plan item with its progress. Claude's dialogs get their cards with
  *Open*. Canopy's own items (asks, held messages, messages queued for a reopen) are rendered on their cards by 5.25's
  own component and answered there. Fly's button carries a count, which replaces 5.25's sidebar pointer. 7.1 also
  re-runs the hook trial whose verdicts decide how 7.2 answers each kind of dialog.
- **Goal:** the maintainer sees everything waiting on them, and every session's progress, on one page, without
  clicking through sessions to find the one that waits.
- **Seed:** the [Fly brief](../../research/briefs/fly-design-brief.md): decisions 1–3, 6 (*Open*), 9–11 as amended
  on 2026-12-13, its accepted defaults, its pre-registered criteria for 7.1, its dated notes and its *Roadmap
  implications*; the Execution queue's row for 7.1.

### Decisions at planning (maintainer, 2026-12-10; amended 2026-12-11 and 2026-12-13)

- **Canopy's own items are answered from their cards, by 5.25's component** (2026-12-13; it was the top bar's
  buttons). 5.25 moves asks, held messages from another repo and messages queued for a reopen into a panel docked
  under the waiting session's Claude tab (`WaitingDock`), each drawn by `WaitingPanel` in a *CANOPY* frame. A Fly card
  for one of them mounts the same `WaitingPanel` with the same `WaitingAnswers`, the same `CanopyApi` calls. That makes
  one answering path, and no Fly code of its own answers an ask. Such a card shows its full text, a first command in
  5.25's scroll box, and is never cut (P4's 64 KiB cut is for Claude's dialogs only). Claude's own dialogs (prompts,
  questions, plan approvals) get *Open* only until 7.2.
- **Fly's button count replaces 5.25's sidebar pointer** (2026-12-13). 7.1 removes `WaitingPointer`; the docked panels
  and the *asks you* pill on each session stay.
- **A *turn ended* card leaves when the turn has been looked at.** It leaves when the session's light goes from
  *finished* to *seen*, which happens when the user opens the session or opens the card in Fly. It also leaves when
  a new turn the user started begins (by a prompt typed in the terminal, or 7.2's card), or when the session ends.
- **A turn started by a message makes no card** (2026-12-13). A turn whose `UserPromptSubmit` carries a message from
  Canopy or another session (`<cross-session-message …>`, the wrapper e1's `inbox-post` measures), or a background
  task's `<task-notification>`, ends in the feed only, with its reply. It still makes a *needs you* card if it stops to
  ask. A *turn ended* card the user's own earlier turn made stays, with that turn's reply. The fourth batch had eight
  *session ended* notices in two seconds (T5-69); as cards, each would have been one more thing to clear.
- **No card per *clear* branch** (2026-12-13). Since 5.18 a batch merges as a train, and its merge is one yes the lead
  asks in its own terminal (`plugin/skills/batch/SKILL.md`, step 6). That ask reaches Fly as the lead's *needs you*
  card. The train's events (built, stopped on a conflict, gated, merged as tested) and a branch outside a batch turning
  *clear* are feed lines.
- **Claude's task tools are on by default** (maintainer, 2026-12-13). The trial found `TaskCreated` and
  `TaskCompleted` fire only with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`. Canopy sets it, through the adapter, for each
  session it starts. A Settings choice switches to *use when present*: Canopy sets nothing, and task lines come only
  from sessions whose own environment turned the tools on.
- **A lead stays per batch, as shipped** (2026-12-13; 5.18, 5.22, T5-59). Fly shows the lead, Canopy's session and
  the modes as 7.3 ships them. Every answer a lead or Canopy's session makes is a feed line marked with who made it
  (leads brief, *Accepted defaults*).
- **Depends on 7.3, 5.25 and 5.19** (2026-12-13). 7.3 adds Canopy's session and the leads, whose pane and switch the
  layout carries. 5.25 adds the component Fly's Canopy cards mount. 5.19 builds the per-turn records Fly's feed and
  last replies read (*5.19 builds the layer*, maintainer, 2026-12-13). Restarted from the Fly brief's dated note of
  2026-12-11 (leads brief, decisions 12 and 13):
  - **P1** starts from the layout the maintainer picked (B, three columns: queue | sessions | feed). It adds the pane
    of Canopy's session and 7.3's mode switch to its variants.
  - **P2**'s verdicts on Claude Code 2.1.345 are in the Fly brief. The restart re-runs them on the Claude Code then
    current and records what changed.

### Decisions at the opening (maintainer, 2026-12-14)

- **The layout is variant C of the spike:** the three columns (queue | sessions | feed), each scrolling on its own,
  with Canopy's session in a drawer across the page's bottom, under all three. The drawer can be resized and hidden
  down to its title line, and has *Open*. The *semi-auto* chip stays on each repo's header in the sessions column, and
  *N batches semi-auto · All to manual* goes in the page's header, as 7.6 ships them.
- **A semi-auto *done* line goes in the feed, with a ✓ on Fly's button.** Removing `WaitingPointer.tsx` also removes
  T7-3's `DonePointer`. Its line becomes a feed line: 5.19's window action `ran`, marked *by the lead*. For the minute
  the dock keeps the line (`DONE_KEEP_MS`), and until it was seen in the dock or in Fly, Fly's button shows a green
  *✓ N* beside its count, using T7-3's `doneOutOfView` and `withSeen`. The line never counts as waiting: Fly's count is
  the queue's cards alone.
- **A subagent's report makes no card either** (judgement at the opening, from 5.19's `shownPrompt`): Claude Code
  submits `<agent-message>` itself, as it does a message or a task notification, so a turn it starts ends in the feed
  only, unless it stops to ask.

## Plan

- [x] **P1 Layout spike, at the opening:** a static HTML page with three or four variants of layout B, with the queue,
  the feed, the last replies, plan progress, the pane of Canopy's session and 7.3's mode switch, each with a switcher.
  Rendered to screenshots with Playwright's Chromium (`CLAUDE.md`, *Spike before deciding*). Canopy's cards are drawn
  as 5.25's `WaitingPanel` draws them. The maintainer picks one before any window code is written. The spike stays in
  the scratchpad and is never merged. *Picked 2026-12-14: C, the bottom drawer (Decisions at the opening).*
- [x] **P2 Hook trial, at the opening, before P3:** one session in a stable folder under the e1 harness's
  `canopy-e1/`, real `claude`, pinned by its own `--settings` and environment (`CLAUDE.md`: a trial never writes what
  every session reads). List `~/.claude.json`'s keys before and after. It re-runs the Fly brief's measurements of
  2026-12-11 on the Claude Code then current (2.1.346 on 2026-12-13), and each result goes in the Log against the
  brief's rule for decision 4:
  - (a) A `PermissionRequest` hook that waits 20 s: the terminal still shows the dialog, and an answer typed there
    wins over the hook's later reply.
  - (b) The same hook replying `allow`, `deny`, and `allow` with the request's own `permission_suggestions`. Each
    applies, and the rules land only in the session's scope.
  - (c) An `AskUserQuestion` answered by `PermissionRequest`'s `updatedInput.answers`, the question showing while the
    hook waits.
  - (d) A plan approval (`ExitPlanMode`): its payload's `plan`, and *allow* approving it.
  - (e) `Stop`'s fields, and `TaskCreated` and `TaskCompleted` with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` set for the one
    session. Also what else the variable changes in that session (its tools, its status line JSON, its first screen).
  - (f) A turn started by an inbox post: its `UserPromptSubmit`'s `prompt` starts with the wrapper, read from the
    saved `inbox-post` run first (`CLAUDE.md`: before a new trial, read the saved runs).

  A changed verdict is written into the Fly brief as a dated note for 7.2. An unchanged one is a line in the Log.
- [x] **P3 What the hooks carry, read in the Claude adapter** (ADR 0004). Canopy's settings gain `TaskCreated` and
  `TaskCompleted`, still async forwarders that change no light. The adapter turns hooks into Fly's events, and nothing
  outside it reads a hook's field. 5.19's turn records already carry the prompt, the whole last reply, tools and how
  the turn ended; 7.1 adds:
  - a turn's start: *the user*, *a message* (with its sender), *a task notification* or *a subagent's report*, from
    `UserPromptSubmit`'s `prompt`. 5.19's `shownPrompt` (`turns.ts`) already tells the wrappers apart for the prompt's
    text, and the record gains the kind beside it (`src/shared/activity.ts`);
  - `AskUserQuestion`'s `PermissionRequest` (else its `PreToolUse`) becomes a question card's questions, headers,
    options with their descriptions, and `multiSelect`;
  - `PermissionRequest` becomes a permission card's tool, its whole input and its `permission_suggestions`;
  - `ExitPlanMode`'s `PermissionRequest` becomes a plan card, its text the payload's `plan`. Canopy never reads
    `planFilePath` or anything under `~/.claude/plans/` (`CLAUDE.md`: Claude Code's own files only as an ADR names);
  - `TaskCreated` and `TaskCompleted` become feed lines with the task's subject.

  A *needs you* the adapter can't match to one of these is an unknown kind, and its card has *Open* only.
- [x] **P4 Fly's queue, kept in main** (`src/main/fly/`). Every card has an id, its session, its repo, its kind, its
  text and its time. The kinds come from the brief's decision 2, as amended:
  - *needs you*: permission prompt, question, plan approval, unknown;
  - *turn ended*, with the last reply, for a turn the user started (*Decisions at planning*);
  - *setup failed*: a session whose setup script failed (5.17's mark; since 5.21 its first command waits typed and
    unsent). *Open* goes to its *Setup* tab;
  - Canopy's items: an ask, a held message from another repo, messages queued for a reopen. Main's queue holds each
    as its kind and id, read from the lists main already keeps. The window draws its card from the same
    `waitingItems` 5.25's dock uses.

  A *needs you* card leaves when its session's light leaves *needs you*, whoever answered. A *turn ended* card leaves
  as in *Decisions at planning*. A *setup failed* card leaves when a turn starts or the session ends. A Canopy item's
  card leaves when its list drops it, answered from Fly, from the dock or by the session's end. Each card shows the
  full request before any choice: the tool and its whole input, every question and option. A Claude dialog's text over
  64 KiB is cut, and the card says so and offers *Open*. A Canopy item's text is never cut.
- [x] **P5 *Not yet* and the *Later* fold** (brief, decision 11). *Not yet* moves a card to *Later* without answering
  it, and its session's light and dock stay as they are. The card comes back to the queue by itself when its session
  does anything new (a new question, a turn ends, a message arrives), or when the user opens the fold and picks it.
  *Later* is kept in main by card id, for Canopy's items too.
- [x] **P6 The feed and the last replies.** One feed across sessions, of 5.19's turn records and Fly's own lines:
  turns ended (a message-started one marked with its sender), tasks created and completed, messages (5.6's log), the
  train's events and a *clear* branch outside a batch (5.7, 5.18), and every answer given from Fly or the dock (P8's,
  then 7.2's), marked with who gave it: the user, a lead or Canopy's session. It shows every repo, with a filter by
  repo, and keeps the last 1,000 lines in memory; what lasts is 5.19's *Activity*. Each session's last reply, whole, is
  kept in memory until the session is gone.
  *Read against 5.19's code at the opening:* `ActivityLog` (`src/main/activity/log.ts`) already emits each turn,
  session-API call and window action as a row (`confirm`, `decline`, `ran` for a semi-auto lead's run, `started`,
  `ended`, `lead`), and keeps each session's last reply whole (`reply(sessionId, turnId)`). Fly's feed takes those rows
  as they are emitted and adds its own (tasks, messages, the train's events). Its last replies read `reply`. A semi-auto
  *done* line is the `ran` row (*Decisions at the opening*). T5-104 rewords the window actions' text, so the feed
  shows that text as main sends it and builds none of its own.
- [x] **P7 Plan progress:** each session's plan item and its progress, as *Plans* reads them (`PlanProgress`), for
  sessions on a plan item's branch. A session with no item shows its branch only.
- [x] **P8 The page:**
  - The *Fly* button sits beside *Plans*, *Usage* and *Activity*. Its count equals the cards in the queue, *Later* left
    out, after every change. Fly never takes focus.
  - 5.25's `WaitingPointer` is removed: Fly's count is the one count of what waits (maintainer, 2026-12-13). T7-3's
    `DonePointer` goes with it, and its line becomes the feed's `ran` line and a *✓ N* on Fly's button for its minute
    (*Decisions at the opening*).
  - The page is laid out as P1's pick.
  - *Open* on any card goes to its session: its terminal, or for a Canopy item its docked panel, the two shown
    together.
  - Canopy's items are answered on their cards through `WaitingPanel`, and each answer is a line in the feed.
  - Switching sessions, opening *Plans*, *Usage*, *Activity* or *Settings* and coming back keeps the page's scroll,
    filter and open fold.
- [x] **P9 `CanopyApi`** (ADR 0007): calls to read Fly's queue and feed and to follow their changes, plus *Not yet*
  and *pick from Later*. Canopy's items are answered through 5.25's calls, unchanged. The window gets each card's text
  and each last reply from main, as it gets the light. It never gets a path to read or a command to run. Every text is
  shown as text, never as HTML.
- [x] **P10 Claude's task tools** (*Decisions at planning*): `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in the environment of
  each session Canopy starts, set by the Claude adapter, unless Settings says *use when present*. Then Canopy leaves
  the variable as the user's environment has it. A value the user set is never overwritten. Saved in `settings.json`,
  checked in main (ADR 0015).
- [x] **P11 The batch skill's merge ask is a question card** (*Decisions at planning*): Fly cards the train's merge
  only if the lead asks it as a question. `plugin/skills/batch/SKILL.md`'s step 6 says the yes is asked with the
  repo's question tool (`AskUserQuestion` in Claude Code), and so in a session's dialog, not in a reply's text. If the
  skill already says so at the opening, this item is a line in the Log.
- [x] **P12 `pnpm e1 checks`** (`CLAUDE.md`, sprint 2.7 retro): a check for each signal 7.1 reads (`TaskCreated` and
  `TaskCompleted` with the variable set; `AskUserQuestion`'s `PermissionRequest` fields; `PermissionRequest`'s tool,
  input and `permission_suggestions`; `ExitPlanMode`'s `plan`; `UserPromptSubmit`'s wrapper for a message-started
  turn), with fixtures cut from P2's run that keep only the fields the code reads. 5.19 checks `Stop`'s fields.
  The harness's question pattern (`SCREEN.question` in `scenarios.ts`) also matches 2.1.346's lowercase footer
  ("↑/↓ to navigate · enter to select · esc to cancel", P2's Log line): both `pnpm e1 run`'s question round and a
  `pnpm e1 checks` scenario wait on it.
- [x] **P13 Docs:**
  - ADR 0003 amended: `TaskCreated` and `TaskCompleted` are passed, and the payload fields P3 reads.
  - ADR 0015 amended, and `CLAUDE.md`'s settings rule: Canopy sets `CLAUDE_CODE_ENABLE_TODO_TOOLS` for its sessions,
    and the setting that stops it.
  - A dated note on ADR 0013: Fly's text is the hook's payload, sent by main, never read from disk.
  - The design brief amended: Fly exists, a page that drives every session.
  - The phone brief's dated note of 2026-12-13 brought up to date if what shipped differs.
  - P2's verdicts as a dated note on the Fly brief, where any changed.
  - `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and the PR's gate (`pnpm ci:report`, or the train's in a batch)
- [x] Unit: the adapter's hook → event mapping for each kind, an unknown kind included, from P2's fixtures; a turn's
  start (user, message, task notification) from `UserPromptSubmit`; a plan card's text from `plan`, with
  `planFilePath` never read
- [x] Unit: the queue's rules: each kind's leave rule, a message-started turn making no card while the user's earlier
  card stays, *Not yet* and its return on new activity, the count leaving *Later* out, the 64 KiB cut on a Claude
  dialog and none on a Canopy item; the feed's cap and its filter by repo
- [x] Unit: `buildHookSettings` passes `TaskCreated` and `TaskCompleted` as async forwarders, and `tools/e1-harness`'s
  hooks config the same; the adapter's environment sets the variable by default, not under *use when present*, and
  never over the user's own value
- [x] e2e (`e2e/fly.spec.ts`, the fake `claude` replaying P2's measured sequences in their measured order):
  - **(brief)** a session turns *needs you* (a permission prompt, then a question), and its card is in Fly within
    2 s with the request's text and options; an unknown kind shows *Open* only;
  - **(brief)** a turn ends, and its card shows the last reply within 2 s;
  - **(brief)** the count on Fly's button equals the cards in the queue after every change in this test, asserted
    in the DOM, and no `WaitingPointer` shows;
  - **(brief)** *Not yet* on a card puts it in *Later* and out of the count, and when its session ends a turn the
    card is back in the queue within 2 s;
  - a turn started by an inbox post ends with a feed line and no card;
  - a *turn ended* card leaves when its session is opened, and when the card is opened in Fly;
  - a session's ask shows as a card drawn by `WaitingPanel`, with a first command over 64 KiB in full; *Confirm* from
    Fly runs it, the session's dock drops it, and the feed has a line (a value crossing main and the window:
    `CLAUDE.md`);
  - a held message from another repo shows as a card, and *Deliver* from Fly delivers it;
  - *Open* on a card shows that session's terminal, and on a Canopy item its docked panel, with Fly's card gone
    from view only as the page switches;
  - the page keeps its place across a session switch and a visit to *Plans*
  - a semi-auto lead's *done* line that ran out of view is a `ran` line in the feed, and Fly's button shows *✓ 1*
    beside an unchanged count, gone once seen in the dock (T7-3's step in `e2e/modes.spec.ts`, rewritten here)
  - Canopy's session's drawer under the three columns, hidden to its title line and shown again
- [x] In a batch (`docs/workflow.md` → *batch*): typecheck, lint, `prettier --check` and `vitest related --run` on the
  changed files, `e2e/fly.spec.ts` and `e2e/docked-asks.spec.ts`, and one full `pnpm e2e` before *ready*, under the
  batch's lock. The whole `pnpm check` runs once, in the train's gate
- [x] `pnpm e1 checks` passes with P12's new checks, on the Claude Code installed at the close

### Manual verification
- [ ] **(brief)** A real session turns *needs you* in the built app with `CANOPY_USER_DATA_DIR` set to a temporary
  folder (the steps are given at the close). Its card is in Fly within 2 s with the request's text and options.
- [ ] A real session started by Canopy with the default setting lists a task in the feed; with *use when present*, it
  doesn't.
- [ ] The maintainer runs two or three sessions in two repos from Fly for a while, a lead's batch among them. They see
  what waits, the train's merge ask as the lead's card included, read the last replies and the feed, and use *Not
  yet* and *Open*, without clicking through sessions to find the one that waits.

## Parallel work

**At the opening (2026-12-14): the second batch of 2026-12-14, Session 1's**, approved by the maintainer at its start
(semi-auto). It runs beside 7.5 project-settings, T5-104, T5-106, T4-33 and T5-96. 7.3, 5.25, 5.19 and T1-18 are all
merged. The boundary, from the start prompt:

- **This sprint owns `e2e/fake-agent/` and `e2e/app.ts` for the batch.** Any other branch's change there comes
  through Session 1. It also owns every file in `touches` that no other branch names.
- **It merges last of the workers**, declared with `merge_after`:
  - after **7.5**, which shares `src/main/settings-store.ts`, `src/renderer/src/SettingsView.tsx`,
    `src/main/agents/claude/args.ts` and the adapter, ADR 0015, `docs/guide.md` and `CLAUDE.md`;
  - after **T5-96**, which shares `tools/e1-harness/src/checks.ts` and `checks-run.ts`.

  This sprint keeps both sides in each.
- **T5-104** rewords *Activity*'s window actions, which the feed shows: read its branch before building P6's lines.
  The lead (2026-12-14): T5-104 (#169) renames the batch world's `leadMarked` to `leadChanged`, which carries the
  Activity line's text, and passes an ask's `how` through to main's `endSession`. A feed that follows lead changes or
  why a session ended builds on `origin/task-t5-104-a-session-a-semi-auto`'s names, not `main`'s.
- **Files every branch adds to** (`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`): a block of its
  own, commented *7.1*.
- **E2E:** this sprint is the batch's only worker that runs the whole `pnpm e2e`, at the opening and once before its
  *ready*, both under the lock. Otherwise it runs `e2e/fly.spec.ts` and `e2e/docked-asks.spec.ts`, and the specs whose
  pointer steps it rewrites (`e2e/modes.spec.ts`, `e2e/messages.spec.ts`).
- **Every heavy run** (typecheck, lint, vitest, e2e, build, an app launch) goes through
  `lockf -k /tmp/canopy-batch-2026-12-14-2.lock <command>`, one at a time.
- **Close:** typecheck, lint, `prettier --check` and `vitest related --run` on the changed files, its specs, a push,
  then `gate` `kind: check` on the pushed head. It edits no roadmap row: its row's text, a Changelog line, follow-ups
  and its manual check go to Session 1 in its end message.

*As planned (2026-12-13):* this sprint starts after 7.3, 5.25 and 5.19 merge. Planned beside it on 2026-12-13: 5.24 batch-hygiene, 5.25
docked-asks, the 7.3 replan, and 8.1 and 8.2.

- **5.25 docked-asks** (a dependency): Fly mounts its `WaitingPanel` and `WaitingAnswers`
  (`src/renderer/src/WaitingPanel.tsx`) and reads its `waitingItems` (`src/renderer/src/waiting.ts`), and changes
  neither. 7.1 removes its `WaitingPointer` (5.25's Parallel work names this). If the component turns out tied to a
  session's tab, this sprint adapts it and says so in the Log.
- **5.19 activity** (a dependency): 5.19 builds the per-turn records in the Claude adapter, with the whole last reply
  in memory and only the copy on disk clipped. Fly's feed and last replies read them. If 5.19's records lack a field
  P6 shows, this sprint adds it in the adapter beside 5.19's code.
- **7.3 leads** (a dependency): Canopy's session, the leads and the mode switch, whose pane and switch Fly carries.
  Its `src/main/agents/claude/`, `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts` changes are
  merged before this sprint opens.
- **T1-18** (Claude's folder-trust prompt shows *Idle*): until it merges, Fly never cards a trust prompt, since it
  isn't *needs you*. It should merge before 7.1. Once it does, a trust prompt is a *needs you* of unknown kind with
  *Open*.
- **T5-69** (noisy notices) and **5.24 batch-hygiene**: Fly makes no card for a message-started turn, so their notices
  reach Fly as feed lines only, however many.
- **T5-70** (the `batch` skill's lessons) edits `plugin/skills/batch/SKILL.md`, as P11 may. The second to merge keeps
  both.
- **8.1 words** may rename *Fly* and Canopy's terms. This sprint names them as the window does at its opening.
- **Files every branch adds to** (`docs/workflow.md`): `src/shared/api.ts`, `src/preload/index.ts` and
  `src/main/index.ts`, each in a block of its own.
- **Tests this sprint reshapes:** two more hooks change `buildHookSettings`'s and the e1 hooks config's unit tests;
  the variable changes the adapter's launch tests; removing `WaitingPointer` changes 5.25's e2e steps that read it. A
  full `pnpm e2e` run at the opening confirms no other (`CLAUDE.md`, sprint 2.14 retro).
- **The merge order:** if any of these is still open when this sprint opens, the order goes in with `merge_after`
  once on the branch (ADR 0023).

## Open questions

- **The feed's cap** (P6): 1,000 lines is a guess. Revisit it if the maintainer misses a line.
- **A Claude dialog's text over 64 KiB** (P4): the cut and *Open* are a guess. Revisit it if a real prompt meets it.
- **Where *Activity* and *Fly* sit together** (P8): four buttons beside each other; the spike may group them.

## Log

- 2026-12-10 — planned; seed: the [Fly brief](../../research/briefs/fly-design-brief.md) and the Execution queue's
  row 39; the maintainer's three choices at planning (above)
- 2026-12-13 — amended to match what shipped and was decided: Canopy's items drawn by 5.25's component and never cut;
  Fly's count replaces 5.25's pointer; no card for a message-started turn; no *clear* card (5.18's train), the merge
  ask a lead's question card; *setup failed* cards; task tools on by default with *use when present*; a plan card from
  the payload's `plan` only; depends on 7.3, 5.25 and 5.19, which builds the turn records (maintainer)
- 2026-12-14 — opened (planned 2026-12-10), in the second batch of 2026-12-14, on `origin/main` at 9ea6989. 7.3, 5.25,
  5.19 and T1-18 are merged. Merge order declared with `merge_after`: after 7.5 and after T5-96 (*Parallel work*).
  - **Re-read against what shipped:** ADR 0025's turn record and `turns.ts` carry the prompt as shown, the whole
    reply, the tools, the calls, the files, the spend and the ending, but not who started the turn. P3 adds that kind
    beside `shownPrompt`, which already reads the wrappers. `ActivityLog` emits every row Fly's feed needs except
    tasks, messages and the train's, and keeps each session's whole last reply (P6's note). T1-18 makes the
    folder-trust prompt a *needs you* (`trust: true` in `state.ts`), which P4 cards as an unknown kind with *Open*.
    P2 (e)'s `Stop` fields are re-measured by 5.19's `turn-fields` check, so the trial reads only the task hooks
    there.
  - **T7-3's `DonePointer`** (#159) goes with `WaitingPointer.tsx`. Its line is carried into **Fly's feed** (the `ran`
    row) **and a *✓ N* on Fly's button** for its minute, never into the count (maintainer, *Decisions at the
    opening*).
  - **Full `pnpm e2e` at the opening:** 79 passed in 91 s at 4 workers, exit 0. 8 tests were over the 8 s budget, all
    in other sprints' specs (batch-coordination, batch, canopy, plans, messages, coordinated-start, session-api), none
    of them this sprint's.
  - **P1:** a static spike of four variants of layout B, each with Canopy's session's pane and 7.6's mode chip and
    *All to manual*, rendered dark with Playwright's cached Chromium. The maintainer picked **C, the bottom drawer**.
  - **P2 (f):** read from the saved `inbox-post` run of 2026-12-09, with no new tokens. A turn's `UserPromptSubmit`
    `prompt` is the message in Canopy's wrapper, `<cross-session-message from="canopy" from-name="…"
    from-mode="…">`, unchanged. P12's `pnpm e1 checks` at the close re-measures it on the Claude Code then current.
- 2026-12-14 — **P2, the hook trial**, on Claude Code 2.1.346 with Haiku. One session at a time ran in a PTY no one
  saw, in a stable folder under `canopy-e1/`, each pinned by its own `--settings`. It ran about 9 short turns, the
  question run twice. Against the Fly brief's rule for decision 4:
  - **(a) unchanged.** A `PermissionRequest` hook waited 20 s. The terminal drew the dialog about 1 s after the
    request. Enter typed there 6 s later ran the command, and the hook's *deny* at 20 s was ignored. Rule (b) holds.
  - **(b) unchanged, with one new finding for 7.2.** *allow* and *deny* each applied at once. *allow* with the
    request's own `permission_suggestions` applied them in the session's scope only, and no settings file changed. For
    `touch`, though, the suggestions were an `addDirectories` (session) and a **`setMode` to `acceptEdits`**
    (session). Applying them all moved the session to `acceptEdits`, so the next `touch` ran with no request. This
    goes in the Fly brief as a dated note.
  - **(c) unchanged.** `PermissionRequest` fires for `AskUserQuestion`, with its questions, headers, options with
    descriptions, and `multiSelect`. The terminal showed the question while the hook waited, in a screen taken 4.5 s
    into an 8 s wait. *allow* with `updatedInput.answers` gave Claude the chosen label (*Blue*). **The question's
    footer changed** to "↑/↓ to navigate · enter to select · esc to cancel" (*enter* in lower case). Canopy reads no
    screen text for a question, but the e1 harness's `SCREEN.question` does, so it goes into P12. The first run of
    (c) missed the screen on that pattern.
  - **(d) unchanged.** `ExitPlanMode`'s `PreToolUse` and `PermissionRequest` carry `plan` (Markdown). The terminal
    showed the approval while the hook waited. *allow* with the input as given approved it, and the mode went from
    `plan` to `default`. Claude Code wrote the plan with its own `Write` under `~/.claude/plans/` (one more file there),
    which Canopy never reads.
  - **(e) unchanged.** `Stop` carries `prompt_id`, `permission_mode`, `model`, `last_assistant_message` and
    `background_tasks`, as 5.19's `turn-fields` checks, and also `effort`, `context_window` and `session_crons`.
    `TaskCreated` and `TaskCompleted` fire only with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`, each with `task_id`,
    `task_subject`, `task_description` and the turn's `prompt_id`. The variable gives the session `TaskCreate`,
    `TaskGet`, `TaskList` and `TaskUpdate`, deferred behind ToolSearch. Its status line JSON keeps the same fields,
    and its first screen differs only by its random tip.
  - **What every session reads:** `~/.claude.json`'s top-level keys unchanged. Its `projects` gained this trial's folder
    once, plus one entry that isn't a folder this trial used; the re-run of (c) added none. The user's and the folder's
    settings files were unchanged. This trial used a new folder, not the 2026-12-11 one, so that folder's trust was
    accepted once more. A re-run adds nothing.

- 2026-12-14 — **P3–P13 built** (maintainer's go-ahead after P1 and P2).
  - **P3:** the adapter's `fly.ts` reads a dialog (`flyDialog`: a permission prompt's tool, whole input and
    suggestions; a question's questions, from `PermissionRequest`, else its `PreToolUse`; a plan's `plan`) and a task
    (`flyEvent`). The tests come from a fixture cut from P2's run, which keeps only those fields. `turnFrom` reads who
    started a turn from the same wrappers as `shownPrompt`. The turn record gains `from` and `sender`
    (`src/shared/activity.ts`), both optional, so 5.19's saved days still read. A *needs you* with no dialog read,
    T1-18's trust prompt among them, is a card of no known kind with *Open* and *Not yet*.
  - **P4, P5:** `FlyQueue` (`src/main/fly/queue.ts`) keeps the Claude cards and *Later*. A turn's card is made only
    for a turn the user started that ended *done*, *in the background* or *stopped*. **The seen-time rule:** no card
    is made for a turn whose record ended before the window last showed the session *seen*. The e2e drawer test first
    counted 2. A debug print showed the test's own race: it clicked away before the Canopy session's `Stop` reached the
    window. The test now waits for *seen*. The rule stays, as a late record would make the same stray card. With the
    rule taken out, its two unit tests fail.
  - **P6:** `FlyFeed` (`src/main/fly/feed.ts`) takes turns from the session sink's `turn` and window actions from
    main's `windowAction`, the text `ActivityLog` writes, unchanged: T5-104's rewording reaches it as it is. Tasks
    come from the adapter's events, and messages from 5.6's log. **The train's events** (*clear*, conflicts, merged)
    are Canopy's notices to its sessions, so they reach the feed as message lines. An ask's answer was shown three
    times (the window's line, Canopy's note to the user, the notice to the asker); main now leaves out the two
    notices of an answer whose window line the feed has (`flyAnswerNotices`). The answers by you or a lead are marked.
  - **P7:** a session's progress is read in the window from the plans *Plans* already gets: its sprint by branch or
    item, with the branch's own copy of the row first, and its task by item or by its `task-t<p>-<n>` branch.
  - **P8:** layout C. The *Fly* button sits above *Plans*, with its count and T7-3's ✓. **T7-3's `DonePointer` went
    with `WaitingPointer.tsx`**, as decided at the opening. A semi-auto lead's run out of view is a `ran` line in the
    feed (*by the lead*) and a ✓ N on Fly's button, gone once Fly or the lead's dock shows it; the count is unchanged.
    `e2e/modes.spec.ts`'s T7-3 test checks it. Fly's *Open* takes the place of the pointer's *Show* in
    `e2e/docked-asks.spec.ts` and `e2e/messages.spec.ts`. The drawer folds to its title line.
  - **P9:** `fly()`, `onFlyQueue`, `onFlyLine`, `flyNotYet` and `flyPick`, each checked in main (`fromOurWindow`, and
    `isFlyCardId` for an id).
  - **P10:** *Claude* → *Task tools*, *On for Canopy's sessions* (default) or *Use when present*, read at each launch.
    A value in the user's own environment is passed through, `0` included (`e2e/fly.spec.ts`, test 3).
  - **P11:** the batch skill's step 6 asks the merge's yes with the question tool, so it waits in the session's
    dialog and Fly cards it as a question.
  - **P12:** `pnpm e1 checks` gains the `fly-dialogs` scenario and the checks `fly-permission`, `fly-question`,
    `fly-tasks` and `fly-message-turn` (on `inbox-post`'s run), each reading with the adapter's own `fly.ts`. All pass
    on 2.1.346. A plan approval isn't driven, as Claude Code saves each plan under the user's `~/.claude/plans/`; its
    `plan` is tested from P2's fixture. The scenario runs in a folder of its own with `--permission-mode default`. In
    `check-background`'s folder, and in the user's default mode, the `touch` ran with no prompt. The harness's
    `sessionApiFolder` now makes its folder: `--only inbox-post` failed without `session-api` before it.
    `~/.claude.json`'s top-level keys were unchanged; its `projects` gained the new stable folder once.
  - **P13:** ADR 0003 and ADR 0015 amended, a note on ADR 0013, the design brief amended, a note on the phone brief,
    `CLAUDE.md`'s settings rule, and `docs/guide.md` (*Fly*, *Task tools*, and the asks' and *done* lines' way back).
  - **Tests:** typecheck, lint, `prettier --check` and `vitest related --run` (51 files, 784 tests) on the changed
    files, exit 0. `e2e/fly.spec.ts` passed, 5 tests, the slowest 4.6 s. The full `pnpm e2e` before *ready*: 83 of
    84 passed. The failure was `canopy.spec.ts`'s settings test, whose saved `agents` now carry `taskTools`; it was
    updated, and its spec passes (15). As at the opening, 7 tests were over the 8 s budget, all in other sprints'
    specs.
  - **Trial merges:** `origin/main` and T5-104 merge with no conflict. 7.5 (with T5-96's blocks) and T5-96 conflict
    only where both add a block at the same place: ADR 0015's amendments, `adapter.ts`'s `LaunchOptions`,
    `sessions.ts`'s launch, `preload`, `api.ts`, `styles.css`'s end, and the e1 files' scenario lists, checks and
    fixtures. Each is keep-both, theirs first.

## Close

- **Outcome:** *Fly*, a page over the session pane, in layout C. Its queue holds what waits on the user, oldest
  first: each Claude dialog in full, a turn the user started that ended, a failed setup, and Canopy's asks and held
  or queued messages through 5.25's `WaitingPanel`. Beside it are every session with its light, mode, branch,
  progress and last reply, and a feed. Canopy's session sits in a drawer, and the count is on Fly's button.
  `WaitingPointer` and T7-3's `DonePointer` are gone, and a semi-auto *done* out of view is a feed line and a ✓.
  Claude's task tools are on for Canopy's sessions, and their tasks reach the feed.
- **Tests:** unit tests for the adapter's reading, the queue, the feed, the window's merge of the queue, the setting
  and the hooks; `e2e/fly.spec.ts` (5); the rewritten steps in `docked-asks`, `messages` and `modes`; four new
  `pnpm e1 checks`, all passing on 2.1.346. The whole `pnpm check` runs once, in the train's gate.
- **Manual verification:** deferred to the batch's manual-check row, which the lead writes (`docs/workflow.md` →
  *batch*). The steps went to Session 1 in the end message.
- **Decisions recorded:** ADR 0003 amended (the task hooks and the fields Fly reads), ADR 0015 amended (*Task
  tools*), ADR 0013 noted (Fly's text comes from main, never from disk), the design brief amended, the phone brief
  noted, `CLAUDE.md`'s settings rule.
- **Retro:** at the batch's retro.
- **Deferred:** answering a Claude card in place, typing in the drawer, and offering a suggestion as what it is (P2's
  `setMode`): all sprint 7.2's.
- **Deviations:**
  ```yaml
  - action: changed
    target: P4, Canopy's items in main's queue
    change: the window puts Canopy's items in the queue from 5.25's `waitingItems`, beside main's cards; main keeps only their *Later* ids, and drops one no longer waiting (`canopyItem`)
    rationale: the window already holds those lists and draws them with `WaitingPanel`; a second copy in main would only follow them
  - action: changed
    target: P6, the feed's source
    change: turns from the session sink and window actions from `windowAction`, not `ActivityLog`'s rows; the same text
    rationale: the rows are written where those calls are made, so the feed gets them first, with no reading back
  - action: changed
    target: e2e, an ask's first command over 64 KiB
    change: tested with an 8 KiB command shown whole
    rationale: a start's first command is at most 8 KiB (`PROMPT_MAX_BYTES`), so a Canopy item never reaches the cut
  - action: dropped
    target: P12, a plan approval in `pnpm e1 checks`
    change: its `plan` is tested from P2's fixture only
    rationale: driving one saves a plan under the user's `~/.claude/plans/`, which a trial must not write
  ```
- **Next hint:** 7.2 answers Fly's Claude cards by a hook's reply (the Fly brief, rule (b)), and offers P2's `setMode`
  suggestion as what it is.

---
sprint: "7.1"
phase: 7
title: Fly — one page that shows everything waiting on the user
status: planned
planned: 2026-12-10
opened:
closed:
branch: sprint-7.1-fly-watch
base:
depends_on: ["7.3"]
touches:
  - src/main/fly/
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/state.ts
  - src/main/agents/adapter.ts
  - src/main/hook-listener.ts
  - src/main/sessions.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/fly.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - e2e/fake-agent/claude
  - e2e/fly.spec.ts
  - tools/e1-harness/
  - docs/adr/
  - docs/research/briefs/canopy-design-brief.md
  - docs/research/briefs/phone-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 7.1 — Fly — one page that shows everything waiting on the user

- **Phase:** 7 — Fly
- **Artifact:** a *Fly* page in the window, beside *Plans* and *Usage*. It holds one queue, across every repo, of what
  waits on the user, with *Not yet* and a *Later* fold. Beside the queue are each session's last reply, one feed of
  what happened, and each session's plan item with its progress. Each card has *Open*, and Canopy's own asks have
  their buttons. The page's button carries a count. 7.1 also runs the hook trial whose verdict decides how 7.2
  answers each kind of dialog.
- **Goal:** the maintainer sees everything waiting on them, and every session's progress, on one page, without
  clicking through sessions to find the one that waits.
- **Seed:** the [Fly brief](../../research/briefs/fly-design-brief.md): decisions 1–3, 6 (*Open*), 9–11, its accepted
  defaults, its pre-registered criteria for 7.1, and its *Roadmap implications*.

### Decisions at planning (maintainer, 2026-12-10)

- **Canopy's own asks get their buttons in 7.1.** 5.11's confirms, a held message's *Deliver* and *Decline*, and
  queued messages on a reopen are answered from their cards. Each card calls the same `CanopyApi` call as the
  sidebar's top bar, so there's no new answering path. Claude's own dialogs (prompts, questions, plan approvals) get
  *Open* only until 7.2.
- **A *turn ended* card leaves when the turn has been looked at.** It leaves when the session's light goes from
  *finished* to *seen*, which happens when the user opens the session or opens the card in Fly. It also leaves when
  a new turn starts or the session ends.
- **Depends on 5.11 only** (5.7 has merged). Fly lists 5.11's asks (brief, decision 9). 7.1 may run beside 5.14,
  5.13 and 5.12.
- *Amended 2026-12-11 ([leads brief](../../research/briefs/leads-design-brief.md), decisions 12 and 13, maintainer):*
  7.1 was opened and paused for the leads interview, and its paused work removed. It restarts after 7.3 leads
  (`depends_on`), from the Fly brief's dated note on that work:
  - **P1** starts from the layout the maintainer picked (B, three columns: queue | sessions | feed) and adds the pane
    of Canopy's session and a mode switch per project to its variants.
  - **P2**'s verdicts on Claude Code 2.1.345 are in the Fly brief; at the restart it re-runs them on the Claude Code
    then current and records what changed.
  - Every answer a lead or Canopy's session makes goes in the feed, marked with who made it (leads brief,
    *Accepted defaults*).

## Plan

- [ ] **P1 Layout spike, at the opening:** a static HTML page with three or four layouts of the queue, the feed, the
  last replies and plan progress, each with a switcher, rendered to screenshots with Playwright's Chromium
  (`CLAUDE.md`, *Spike before deciding*). The maintainer picks one before any window code is written. The spike also
  settles how a last reply shows (Open questions). It stays in the scratchpad and is never merged.
- [ ] **P2 Hook trial, at the opening, before P4:** one session in a stable folder under the e1 harness's
  `canopy-e1/`, real `claude`, pinned by its own `--settings` (`CLAUDE.md`: a trial never writes what every session
  reads). List `~/.claude.json`'s keys before and after. Each result goes in the Log against the brief's rule for
  decision 4, and a verdict per kind (a hook's answer, measured keys, or *Open* only) is written into the Fly brief as
  a dated note for 7.2:
  - (a) A `PermissionRequest` hook that waits 20 s before replying. While it waits, does the terminal still show the
    dialog, and does an answer typed there close it with the hook's later reply ignored? Either way, it's written
    down, and `~/.claude.json`'s keys are unchanged.
  - (b) The same hook replying `allow`, `deny`, and `allow` with a "don't ask again" rule. Each applies, and the rule
    lands only in the session's scope.
  - (c) An `AskUserQuestion` answered by `updatedInput.answers`, through `PermissionRequest`, else `PreToolUse`.
    Claude gets the chosen label. Whether the terminal showed the question while the hook waited is written down.
  - (d) A plan approval (`ExitPlanMode`): its hook payload, and whether a hook can answer it, written down.
  - (e) For P3: the payloads of `Stop` (`last_assistant_message`), `TaskCreated` and `TaskCompleted` on 2.1.341, read
    from the same run.
- [ ] **P3 What the hooks carry, read in the Claude adapter** (ADR 0004). The settings Canopy passes gain `TaskCreated`
  and `TaskCompleted`, still async forwarders that change no light. The adapter turns a hook into Fly's events, and
  nothing outside the adapter reads a hook's field:
  - `Stop`'s `last_assistant_message` becomes the session's last reply;
  - `AskUserQuestion`'s `PreToolUse` becomes a question card's questions, headers, options with their descriptions,
    and `multiSelect`;
  - `PermissionRequest` becomes a permission card's tool, its whole input and its `permission_suggestions`;
  - `ExitPlanMode` becomes a plan card, as P2 (d) found it;
  - `TaskCreated` and `TaskCompleted` become feed lines with the task's subject.

  A *needs you* the adapter can't match to one of these is an unknown kind, and its card has *Open* only. A `Stop`
  with a reply of 100 KB reaches main whole.
- [ ] **P4 Fly's queue, kept in main** (`src/main/fly/`). Every card has an id, its session, its repo, its kind, its
  text and its time. The kinds come from the brief's decision 2:
  - *needs you*: permission prompt, question, plan approval, unknown;
  - *turn ended*, with the last reply;
  - 5.11's asks, a held message from another repo, and queued messages on a session's reopen, read from the lists
    their own services keep;
  - a branch 5.7 says is *clear* to merge.

  A *needs you* card leaves when its session's light leaves *needs you*, whoever answered. A *turn ended* card leaves
  as in *Decisions at planning*. An ask's card leaves when its list drops it. A *clear* card leaves when the branch is
  no longer clear or has merged. Each card shows the full request before any choice: the tool and its whole input,
  every question and option. A text over 64 KiB is cut, and the card says so and offers *Open*.
- [ ] **P5 *Not yet* and the *Later* fold** (brief, decision 11). *Not yet* moves a card to *Later* without answering
  it, and its session's light stays as it is. The card comes back to the queue by itself when its session does
  anything new (a new question, a turn ends, a message arrives), or when the user opens the fold and picks it.
- [ ] **P6 The feed and the last replies, in memory only** (brief, decision 3). There is one feed across sessions:
  turns ended, tasks created and completed, messages (5.6's log), merges and gates passed (5.7), and every answer
  given from Fly (P8's buttons, then 7.2's). It shows every repo, with a filter by repo, and keeps the last 1,000
  lines. Each session's last reply is kept until the session is gone. Nothing is written to disk.
- [ ] **P7 Plan progress:** each session's plan item and its progress, as *Plans* reads them (`PlanProgress`), for
  sessions on a plan item's branch. A session with no item shows its branch only.
- [ ] **P8 The page:**
  - The *Fly* button sits beside *Plans* and *Usage*, with a count equal to the cards in the queue, *Later* left out,
    after every change. Fly never takes focus.
  - The page is laid out as P1's pick.
  - *Open* on any card goes to its session's terminal. A *clear* branch with no session goes to its row in *Plans*.
  - Canopy's asks have the top bar's buttons, through the same calls, and each answer is a line in the feed.
  - Switching sessions, opening *Plans*, *Usage* or *Settings* and coming back keeps the page's scroll, filter and
    open fold.
- [ ] **P9 `CanopyApi`** (ADR 0007): calls to read Fly's queue and feed and to follow their changes, plus *Not yet*
  and *pick from Later*. The window gets each card's text and each last reply from main, as it gets the light. It
  never gets a path to read or a command to run. Every text is shown as text, never as HTML.
- [ ] **P10 `pnpm e1 checks`** (`CLAUDE.md`, sprint 2.7 retro): a check for each signal 7.1 reads (`Stop`'s
  `last_assistant_message`, `TaskCreated`, `TaskCompleted`, `AskUserQuestion`'s `PreToolUse` fields,
  `PermissionRequest`'s tool, input and `permission_suggestions`, and `ExitPlanMode`'s payload), with fixtures cut
  from P2's run that keep only the fields the code reads.
- [ ] **P11 Docs:**
  - ADR 0003 amended: `Stop`'s last reply is read as data, and `TaskCreated` and `TaskCompleted` are passed.
  - A dated note on ADR 0013: Fly's text is the hook's payload, sent by main, never read from disk.
  - The design brief amended: Fly exists, a page that drives every session.
  - A dated note on the phone brief: its cards and typed keys become Fly's, and its Deferred row "the phone
    confirming a session's request" falls out (Fly brief, *Touchpoints*).
  - P2's verdicts as a dated note on the Fly brief.
  - `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and `pnpm ci:report` on the sprint PR
- [ ] Unit: the adapter's hook → event mapping for each kind, an unknown kind included, from P2's fixtures; the
  queue's rules (each kind's leave rule, *Not yet* and its return on new activity, the count leaving *Later* out,
  the cut at 64 KiB); the feed's cap and its filter by repo
- [ ] Unit: `buildHookSettings` passes `TaskCreated` and `TaskCompleted` as async forwarders; `tools/e1-harness`'s
  hooks config the same
- [ ] e2e (`e2e/fly.spec.ts`, the fake `claude` replaying P2's measured sequences in their measured order):
  - **(brief)** a session turns *needs you* (a permission prompt, then a question), and its card is in Fly within
    2 s with the request's text and options; an unknown kind shows *Open* only;
  - **(brief)** a turn ends, and its card shows the last reply within 2 s;
  - **(brief)** the count on Fly's button equals the cards in the queue after every change in this test, asserted
    in the DOM;
  - **(brief)** *Not yet* on a card puts it in *Later* and out of the count, and when its session ends a turn the
    card is back in the queue within 2 s;
  - a *turn ended* card leaves when its session is opened, and when the card is opened in Fly;
  - a held message from another repo shows as a card, and *Deliver* from Fly delivers it and leaves a line in the
    feed;
  - *Open* on a card shows that session's terminal;
  - the page keeps its place across a session switch and a visit to *Plans*
- [ ] `pnpm e1 checks` passes with P10's new checks, on a run of 2.1.341

### Manual verification
- [ ] **(brief)** A real session turns *needs you* in a dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary
  folder, beside the maintainer's own (the steps are given at the close). Its card is in Fly within 2 s with the
  request's text and options.
- [ ] The maintainer runs two or three sessions in two repos from Fly for a while. They see what waits, read the last
  replies and the feed, and use *Not yet* and *Open*, without clicking through sessions to find the one that waits.

## Parallel work

This sprint starts after 5.11 merges. The sprints and tasks open as it's planned are T5-16, T5-17, T5-18, 5.11, 5.14
and 5.13, and 5.12 follows them. Where they share files with this one:

- **5.11 session-actions** (a dependency, merged first): Fly reads its asks list in main and calls its *Confirm* and
  *Decline*. If 5.11's list doesn't have the stable shape the brief's *Touchpoints* ask for (the session, what will
  happen, the choices), this sprint adapts it and says so in the Log.
- **5.14 session-names, 5.13 plans-several and 5.12 batch-coordination** all edit `src/main/index.ts`,
  `src/shared/api.ts`, `src/preload/index.ts` and `App.tsx`. Each keeps the others' blocks. This sprint adds the
  *Fly* button beside *Plans* and *Usage* and a page of its own, and leaves the cards and the top bar as they are.
  5.14 and 5.12 edit `e2e/fake-agent/claude` and the e1 harness (5.14) or the Claude adapter (5.12): this sprint adds
  its own hooks and fake sequences beside theirs. 5.12 edits `src/main/batch/` and `src/main/messages/`. This sprint
  only reads them (the *clear* notices, merges, gates passed and messages) and changes neither.
- **Tests this sprint reshapes:** passing two more hooks changes `buildHookSettings`'s and the e1 hooks config's unit
  tests. No other sprint's e2e test clicks what this one moves. A full `pnpm e2e` run at the opening confirms it
  (`CLAUDE.md`, sprint 2.14 retro).
- **T5-17** (the waiting mark on the cards) and **T5-18** (a *clear* sent once) merge first. Fly's *clear* card
  follows T5-18's rule for when a branch is clear.
- **The merge order:** if any of these is still open when this sprint opens, the order goes in with `merge_after`
  once on the branch (ADR 0023).

## Open questions

- **How a last reply shows** (P1): as plain text with its line breaks kept, or as Markdown rendered without HTML.
  The spike settles it.
- **The feed's cap** (P6): 1,000 lines is a guess. Revisit it if the maintainer misses a line.
- **A card's text over 64 KiB** (P4): the cut and *Open* are a guess. Revisit it if a real prompt meets it.

## Log

- 2026-12-10 — planned; seed: the [Fly brief](../../research/briefs/fly-design-brief.md) and the Execution queue's
  row 39; the maintainer's three choices at planning (above)

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
- **Retro:**
- **Deferred:**
- **Deviations:**
  ```yaml
  - action:
    target:
    change:
    rationale:
  ```
- **Next hint:**

---
sprint: "5.25"
phase: 5
title: Docked asks — what waits on you, under the session it's for
status: in-progress
planned: 2026-12-13
opened: 2026-12-13
closed:
branch: sprint-5.25-docked-asks
base: origin/main
depends_on: []
touches:
  - src/shared/asks.ts
  - src/main/asks/list.ts
  - src/main/asks/start-session.ts
  - src/main/asks/start-session.test.ts
  - src/main/asks/remove-worktree.ts
  - src/main/asks/remove-worktree.test.ts
  - src/main/asks/list.test.ts
  - src/main/asks/shown-path.ts
  - src/main/asks/test-text.ts
  - src/main/asks/adopt.ts
  - src/main/api/batch-tools.test.ts
  - src/main/api/action-tools.ts
  - src/main/api/action-tools.test.ts
  - src/renderer/src/waiting.ts
  - src/renderer/src/waiting.test.ts
  - src/renderer/src/waiting-imports.test.ts
  - src/renderer/src/WaitingPanel.tsx
  - src/renderer/src/AskPanel.tsx
  - src/renderer/src/CanopyFrame.tsx
  - src/renderer/src/WaitingDock.tsx
  - src/renderer/src/WaitingPointer.tsx
  - src/renderer/src/AskBar.tsx
  - src/renderer/src/HeldMessageBar.tsx
  - src/renderer/src/QueuedMessagesDialog.tsx
  - src/renderer/src/messages-view.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/styles.css
  - e2e/docked-asks.spec.ts
  - e2e/session-actions.spec.ts
  - e2e/coordinated-start.spec.ts
  - e2e/batch.spec.ts
  - e2e/batch-coordination.spec.ts
  - e2e/messages.spec.ts
  - e2e/fake-agent/claude
  - tsconfig.node.json
  - tsconfig.web.json
  - docs/adr/0021-session-api.md
  - docs/adr/0022-messages-between-sessions.md
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.25 — Docked asks

- **Phase:** 5 — Plans
- **Artifact:** everything that waits on the user's answer docks under the Claude tab of the session it's for, in a
  *CANOPY* frame. That covers a session's ask (`start_session(s)`, `remove_worktree(s)`, `end_session(s)`), a held
  message from another repo, and the messages queued for a reopened session. Each ask has trimmed text and shows its
  first command in full. The session's card carries an *asks you* pill, its Claude tab a red dot, and the sidebar's
  top one pointer line. The answering component takes one item and its answer calls, so Fly's cards (7.1) can mount
  it.
- **Goal:** the user answers an ask beside the session that asked, reads every word it will act on, and can't
  mistake terminal text for it.
- **Seed:** [T5-75](../../roadmap.md) (T4-21's walk, 2026-12-13: the maintainer chose placement (a) of four spiked
  ones), with [T5-64](../../roadmap.md) folded in (T4-19, 2026-12-12: a folded first command can be confirmed
  unread). The spike was a static page with a switcher for its four placements. Its page and screenshots were in a
  scratchpad that has since been cleared, so this file holds what was chosen.

## Plan

- [x] **P1 What waits, as one list** (`src/renderer/src/waiting.ts`). `Waiting` is one of three kinds:
  - `{ kind: 'ask', ask }` waits on `ask.caller.sessionId`;
  - `{ kind: 'held', message }` waits on the message's receiver;
  - `{ kind: 'queued', sessionId, messages }` waits on a reopened, running session with messages queued for it.

  `waitingItems(asks, messageLog, sessions)` lists them oldest first, and `waitingFor(items, sessionId)` lists one
  session's. Unit tests cover:
  - each kind's session;
  - the order;
  - a held message for a closed receiver kept, waiting on that session;
  - an ask dropped once its caller ends, as main drops it (ADR 0021);
  - queued messages listed only while their session runs, as today's dialog.
- [x] **P2 One answering component, mountable anywhere.** The pieces:
  - `CanopyFrame` is the frame and its *CANOPY* label.
  - `AskPanel({ ask, onConfirm, onDecline })` holds today's `AskBar` card: choices, a row's tick, *Confirm N of M*.
  - `WaitingPanel({ item, answers })` renders any `Waiting` in the frame. `answers` is `WaitingAnswers`:
    `confirmAsk(id, on)`, `declineAsk(id)`, `deliver(id)`, `declineMessage(id)`, `answerQueued(sessionId, ids)`, the
    same calls as `window.canopy`.

  None of these imports `App.tsx`, the model or anything about tabs. A unit test reads their imports and fails on any
  other local one. `AskBar.tsx`, `HeldMessageBar.tsx` and `QueuedMessagesDialog.tsx` are gone, their content moved.
  The panel keeps the region name `A session asks you`. A held message's region is `A message waits for you` and a
  queued one's `Messages wait for you`, as today.
- [x] **P3 Trimmed text** (main builds it: `src/main/asks/`, `src/main/api/action-tools.ts`):
  - Every ask's and row's title is one line.
  - No title, detail or row anywhere in an ask holds an absolute path. A folder is named by its folder name
    (`canopy-t2-3`), and where it sits is named from the home folder (`~/…`). The caller's repo is named by its name.
  - A row's details sit behind a closed *Details* disclosure, as do the ask's own notes (*Removed with git worktree
    remove, never forced*, the Claude Code history line). Choices and ticks stay in view.

  Decision 12 holds: the visible lines still name the branch, its base, the folder's name, the sessions and the
  prompt. Unit tests assert that no string in a built ask, for each kind, starts with or contains the test's home
  folder or `/`-rooted path, and that each title has no newline.
- [x] **P4 Each first command in full** (T5-64). `Ask` gains an optional `prompt` for `start_session`. That moves its
  first command out of a detail line and into the same place as a `start_sessions` row's. A first command shows whole,
  never folded, in a scroll box of fixed height (8 lines), with its length beside it (*1,234 characters*). *Confirm*
  works as today. In an 8 KiB command, the last 20 characters show once the box is scrolled to its end, and nothing
  else on the panel moves.
- [x] **P5 The dock.**
  - While the selected session's Claude tab shows, the items waiting on that session dock between the tab strip and
    the terminal. The oldest shows, with *1 of N* when more wait.
  - The dock pushes the terminal down: the terminal shrinks and refits, and Claude's PTY gets the new size. The dock
    is capped at half the pane's height, with its own scroll.
  - On *Files*, *Changes* or *Messages* the dock hides, and it shows again on the way back to the Claude tab.
  - Switching to another session and back keeps an unanswered item's ticks.
- [x] **P6 The *CANOPY* frame, which terminal text can't pass for.** The frame is a DOM element outside the
  terminal's element. Its top edge joins the Claude tab, which is open into it, like a folder's tab. Its *CANOPY*
  label is in the window's UI font, not the terminal's. In e2e terms:
  - the dock isn't inside `.xterm`;
  - its box starts at the tab strip's bottom edge;
  - the terminal's box starts below the dock's bottom edge (both show together).
- [x] **P7 The marks.** While any item waits on a session:
  - its card in the sidebar shows an *asks you* pill;
  - its Claude tab shows a red dot, also while another of its tabs is open.

  Both go within 1 s of the last item being answered or dropped.
- [x] **P8 The pointer.** At the sidebar's top, one line *N asks waiting · Show* shows while any item waits on a
  session whose dock isn't in view: another session is selected, another tab is open, or *Plans*, *Usage* or
  *Settings* covers the workspace. N counts every kind. *Show* goes to the oldest such item and opens it the way a
  click on its card would (`CLAUDE.md` → *A new way into an existing view*):
  - it selects the session and opens its Claude tab;
  - it closes the covering view;
  - it unfolds a folded repo or worktree row.

  After *Show*, the card with its pill and the dock with the item show together. The line goes once nothing waits out
  of view.
- [x] **P9 Held messages dock under their receiver** (maintainer, 2026-12-13). *Deliver* and *Decline* work as today
  (ADR 0022). For a receiver that isn't running, *Show* selects the closed session and the item docks under its
  closed note. *Deliver* there queues it for the reopen, as `deliverHeld` does today. The repo row's held count stays.
- [x] **P10 Queued messages dock under the reopened session** (maintainer, 2026-12-13), in place of the modal. The
  panel has a tick per message and *Deliver*, and nothing reaches Claude before the answer, as with today's dialog.
  `answerQueued` is unchanged.
- [x] **P11 The records:**
  - **ADR 0021**, amended: an ask shows docked under its caller's Claude tab, with the pointer, not in a bar at the
    sidebar's top. Its visible text has no absolute path. A first command shows whole.
  - **ADR 0022**, amended: a held message docks under its receiver, and queued messages under the reopened session.
  - **The sessions brief**: a dated note on its held-message bar (line 142).
  - **`docs/guide.md`**: *Requests you confirm* and the messages section.

  (The plans brief's decision 12 note was written when this sprint was planned.)
- [x] **P12 The e2e specs** find an ask where it now docks:
  - `session-actions`, `coordinated-start`, `batch`, `batch-coordination` and `messages` either select the asking
    session or click the pointer's *Show*;
  - `messages`' queued case answers in the dock, not the dialog.
- [x] **P13 A changed setup script's diff shows only in its own session's view** (T5-81, folded in at the start,
  2026-12-13; T4-25's walk). Today the diff of T5-63's setup ask stays in the main pane after a switch to another
  session, without its *Run once*, *Trust this version* and *Skip*, covering that session's view. The fix is in
  `src/renderer/src/ShellPane.tsx` and what mounts it: the diff hides with its choices. An e2e test in
  `docked-asks.spec.ts`: with a changed script, the *Setup* tab shows the diff and its three buttons; after a switch to
  another session neither the diff nor the buttons are visible, and that session's own pane is; back in the first
  session both show again. Run once with the fix taken out, failing.

## Testing

### Automated tests
- [x] `pnpm check` passes; the sprint's gate as `CLAUDE.md` → *Toolchain* has it, or the train's in a batch.
- [x] `waiting.test.ts` (P1) and the import test of P2.
- [x] The ask builders' tests: one-line titles and no absolute path in any ask (P3); `start_session`'s `prompt`
  (P4).
- [x] `e2e/docked-asks.spec.ts`, a value that crosses from main to the window and back (`CLAUDE.md` → *Toolchain*):
  - A `start_sessions` ask from a session that isn't selected shows the pointer. *Show* selects it, and its card's
    pill and the dock show together (P8). The frame's boxes sit as P6 says.
  - An 8 KiB first command shows its length, and its last characters show once the box is scrolled (P4).
  - The panel's visible text holds no absolute path (P3).
  - A switch to another session and back keeps an unticked row unticked (P5).
  - *Files* hides the dock and the Claude tab's dot stays (P5, P7).
  - *Confirm* starts the session; the pill and the dot go (P7).
  - A held message for a closed receiver docks under its closed note, and *Deliver* queues it (P9).
- [x] P10's queued case in `messages.spec.ts`, ticks and all.
- [x] P13's switch-and-back test in `docked-asks.spec.ts`.
- [x] Each fix's test run once with the fix taken out, failing (`CLAUDE.md` → *Toolchain*): the trim of P3 and the
  scroll box of P4 at least, and P13's hide.
- [x] The full `pnpm e2e`, once, through the batch's lock: asks reach many specs, and this sprint is the batch's one
  worker that runs it.

### Manual verification
- [x] Looked at in the built app, hidden, with the e2e fake `claude` and stubbed dialogs (`CLAUDE.md` → *Working
  together*):
  - screenshots of a single ask, a batch of three rows, a held message, the queued panel, the pointer and the marks;
  - each in light and dark;
  - a switch to another session and back.
- [ ] In a batch, a row in the batch's manual checks, walked once the batch is on `main`: in a throwaway repo under
  `canopy-e1/`, the maintainer has a lead ask `start_sessions` for two items with long first commands. The pointer
  shows while another session is selected. *Show* lands on the lead's Claude tab with the ask docked, each first
  command readable to its end and no path from the maintainer's machine shown. *Confirm* starts both, and the pill and
  the dot go. A message from a session in another repo docks under its receiver with *Deliver*. 5.24's adopt ask and
  the start row's origin tick dock too. **T5-81:** a changed setup script's diff shows only in its own session's view.
  Both are in the batch's row, T4-26.

## Parallel work

**In the second batch of 2026-12-13** (Session 2's, approved by the maintainer at its start), beside 5.24
batch-hygiene and T5-77. Its boundary, as the start prompt gave it:

- **Merges after 5.24**, declared with `merge_after` at the start (2026-12-13). 5.24 is brought in only when Canopy says
  this train conflicts: its branch merged, keeping both sides.
- **Owned here:** the renderer's asks and messages (`waiting.ts`, `WaitingPanel`, `AskPanel`, `CanopyFrame`,
  `WaitingDock`, `WaitingPointer`, `HeldMessageBar`, `QueuedMessagesDialog`, `messages-view`), `App.tsx`,
  `styles.css`, `ShellPane.tsx`, ADR 0022, the sessions brief, and `e2e/docked-asks.spec.ts`,
  `session-actions.spec.ts`, `batch-coordination.spec.ts` and `messages.spec.ts`.
- **Shared with 5.24**, which merges first and adds an `adopt` ask kind and a start row's origin tick:
  `src/shared/asks.ts`, `src/main/asks/start-session.ts`, `src/main/api/action-tools.ts`,
  `src/main/asks/remove-worktree.ts`, `AskBar.tsx`, `e2e/batch.spec.ts`, `e2e/coordinated-start.spec.ts`, ADR 0021 and
  `docs/guide.md`. Once 5.24 is in, its adopt ask and tick get P3's trim and P4's prompt.
- **Stays out of** `src/main/batch/` (5.24's).
- **Files every branch adds to** (`src/shared/api.ts`, `src/preload/index.ts`, `src/main/index.ts`): this sprint's
  block at the end, commented 5.25.
- **e2e:** the named specs first, then the full `pnpm e2e` once (this sprint is the batch's one worker that runs it).
  Every heavy run goes through `lockf -k /tmp/canopy-batch-6.lock`, one at a time.
- **Ready** is `pnpm check`, the e2e, a push and `gate` `kind: check` on the pushed head; no roadmap row or Changelog
  line here (the lead's).
- **The grep of every open branch for code that builds an `Ask` or `AskSpec`** (2026-12-13, at the start): 5.24 and
  T5-77 have no commits yet, so only `main`'s builders exist: `src/main/asks/list.ts` (`AskList.add` copies an
  `AskSpec` into an `Ask`, so P4's `prompt` goes there too), `start-session.ts`, `remove-worktree.ts` and
  `src/main/api/action-tools.ts` (the end asks); the window reads them in `AskBar.tsx` and `useAsks.ts`. Nothing in
  `src/main/batch/` builds one. 5.24's planned `src/main/asks/adopt.ts` will, and its `touches` name `AskBar.tsx`,
  which P2 removes: whichever side merges second moves its change into `AskPanel`.

Planned beside 5.24, 7.1/7.2, 7.3 and 8.1/8.2 on 2026-12-13, each on its own `plan-2026-12-13-*` branch:

- **7.3 leads** touches `src/shared/asks.ts`, `src/main/asks/`, `src/main/api/`, `AskBar.tsx`, `HeldMessageBar.tsx`,
  `App.tsx`, `styles.css`, ADR 0021 and `e2e/`. It adds asks from Canopy's own session and a lead, a push ask, and
  semi-auto's "done, with no buttons" in the top bar. 5.25 lands first, before v0.5.0. 7.3 then builds on
  `WaitingPanel`, docking Canopy's session's asks under its pinned card's Claude tab, and its "done" lines move from the
  top bar to the dock. Its `touches` should name `AskPanel.tsx`/`WaitingPanel.tsx` in place of `AskBar.tsx` and
  `HeldMessageBar.tsx`.
- **7.1 fly-watch** mounts `WaitingPanel` on Fly's cards, with the same `WaitingAnswers`, and `waitingItems` feeds
  Fly's Canopy items, so it depends on 5.25. Its planner was told the names in P1–P2 on 2026-12-13. **The pointer is
  5.25's until 7.1** (maintainer, 2026-12-13): once Fly ships, its button's count replaces it, one count in one place,
  and 7.1's Plan removes `WaitingPointer`. The docked panels and the *asks you* pill stay. 5.25 builds P8 as planned.
- **5.24 batch-hygiene** adds an `adopt` ask kind (T5-72). `AskKind` and the builders in `src/main/api/action-tools.ts`
  change on both. Whichever merges second gives the other's asks P3's trim (one-line titles, no absolute path) and P4's
  `prompt`. The panel renders any kind from `title`, `details`, `rows` and `choices`, so an `adopt` ask needs no UI of
  its own.
- **8.1 words** renames the words in asks (*asks you*, *N asks waiting*, *Deliver*). It changes P7's and P8's
  strings, and the e2e specs that find them by name, after 5.25.
- **A change to `Ask`'s fields** (P4's `prompt`) greps every open branch for code that builds an `Ask` or `AskSpec`
  (`CLAUDE.md` → *Branches*), and names what it finds here at `/canopy:sprint-start`.

## Open questions

- ~~The dock's 8-line box and half-pane cap are first guesses, to settle in the built app's look (P5, P4).~~ Settled
  in the look (2026-12-13): a batch of three with an 8 KiB command fills the cap with the terminal's last lines still
  in view below, and the box shows eight lines of a long command; both kept.

## Log

- 2026-12-13 — planned; seed: T5-75 with T5-64 folded in. The maintainer's choices, 2026-12-13:
  - placement (a) of four spiked;
  - it lands before v0.5.0 (T4-16);
  - one component for the dock and Fly's cards;
  - held messages dock under their receiver, and queued messages under the reopened session;
  - an item for a closed session docks under its closed note;
  - the dock pushes the terminal down;
  - once 7.1 ships, Fly's button count replaces the pointer, which 7.1 removes (through the Fly planner).
- 2026-12-13 — opened (planned 2026-12-13), in the second batch of 2026-12-13; T5-81 folded in as P13; `merge_after` 5.24
  declared.
- 2026-12-13 — P3 and P4 in main (`9a93628`): `shownFolder` names a folder `<name>, in ~/<parent>` (or `…/<parent>`
  outside home), each row's title carries its branch, base, folder name and the sessions running there, so it reads
  with the details folded; `Ask` gains `notes` (behind *Details*) beside P4's `prompt`. A test helper,
  `test-text.ts`, checks every kind's shown text; a session's own prompt is left out of it, as its own words. The
  trim's test failed with `shownFolder` returning the path. The dock, its panels, marks and pointer (`2e72a70`);
  T5-81 (`a84c3e9`) is `display: none` on a hidden setup ask: some of Monaco's own elements set their visibility, so
  the pane's `visibility: hidden` let the diff show through over another session; its test failed before the rule.
  The e2e (`129ed78`): the fake `claude` gains `apifile <tool> <file>`, as a terminal line caps at 1,024 bytes and
  P4's test sends an 8 KiB command; the scroll box's test failed with the box's height uncapped. The full `pnpm e2e`
  once, through the lock: 59 passed, and `docked-asks`' scroll check, written then as a string the page never called,
  failed; rewritten as a typed function, it passed, and failed again with the box uncapped.
- 2026-12-13 — looked at in the hidden built app (fake `claude`, a temporary data folder, no dev-server URL): a single
  ask, the pointer and pill from another session and back, a batch of three with an 8 KiB command and a row's
  *Details* open with one unticked, *Files* with the dot and the pointer, the batch after a switch to another session
  and back (its untick kept), a held message from another repo, and the queued panel on a reopen. Dark only: Canopy has
  no light theme (`color-scheme: dark`), so *each in light and dark* had one to show. A card with the pill and *Stop*
  shortens its name to *Sessi…* at the sidebar's width.
- 2026-12-13 — 5.24 brought in before ready (`0414068`), at the lead's word, as its `AskBar.tsx` and `list.ts` edits
  would stop the train on this branch; both sides kept. Its adopt ask's boundary (`Ask.text`) shows whole in the first
  command's box under its own label, its worker line moves to `notes`, and a new worktree's clash lines and origin
  tick keep P3's title and folder line. A `start_sessions` row's clash line sits behind its *Details* with the row's
  others; the tick's own label names the merged copy. `pnpm check` and the six ask specs (16 tests, 5.24's two new
  ones among them) pass on the merge.
- Within the Plan, as built: **P9**'s "docks under its closed note" is under the ended session's own terminal, which a
  stopped session shows in place of a closed note; **P2**'s import test allows `messages-view` and the shared types
  beside the components; `AskPanel` keeps an unanswered ask's ticks in a module map, so a switch away (which unmounts
  the dock) keeps them (P5).

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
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

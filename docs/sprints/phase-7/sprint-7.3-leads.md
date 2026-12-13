---
sprint: "7.3"
phase: 7
title: Leads — Canopy's own session, which starts a repo's lead and never is one
status: closed
planned: 2026-12-12
opened: 2026-12-13
closed: 2026-12-13
branch: sprint-7.3-leads
base: origin/main
depends_on: ["5.18", "5.25"]
touches:
  - src/main/canopy-session.ts
  - src/main/canopy-session.test.ts
  - src/main/index.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/inbox.ts
  - src/main/agents/claude/inbox.test.ts
  - src/main/api/directory.ts
  - src/main/api/tools.ts
  - src/main/api/action-tools.ts
  - src/main/api/action-tools.test.ts
  - src/main/api/canopy-caller.test.ts
  - src/main/api/protocol.ts
  - src/main/batch/service.ts
  - src/main/batch/service.test.ts
  - src/main/messages/center.ts
  - src/main/messages/center.test.ts
  - src/main/messages/loop-guard.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/TerminalPane.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/model.test.ts
  - src/renderer/src/WaitingPanel.tsx
  - src/renderer/src/messages-view.ts
  - src/renderer/src/messages-view.test.ts
  - src/renderer/src/styles.css
  - e2e/app.ts
  - e2e/canopy-session.spec.ts
  - e2e/batch.spec.ts
  - e2e/batch-coordination.spec.ts
  - e2e/coordinated-start.spec.ts
  - e2e/session-actions.spec.ts
  - tools/e1-harness/README.md
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - docs/adr/0008-app-data-on-disk.md
  - docs/adr/0010-reopening-sessions.md
  - docs/adr/0021-session-api.md
  - docs/adr/0022-messages-between-sessions.md
  - docs/adr/0024-merge-trains.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 7.3 — Leads — Canopy's own session, which starts a repo's lead and never is one

- **Phase:** 7 — Fly
- **Artifact:**
  - *Canopy*, a Claude Code session of Canopy's own. It starts with Canopy in a folder of its own in Canopy's data,
    resumes its conversation after a restart, and sits on a card pinned at the top of the sidebar. The user talks to
    it about every project at once.
  - **It starts a repo's lead and never is one.** Asked to run a batch, it asks to start one session in the repo's
    main folder with `/canopy:batch <ids>` as its first command. That session becomes the repo's lead by its own
    start ask, as since 5.18 (ADR 0024). A start asked by Canopy's session, or by a session of another repo, joins no
    batch and makes no lead.
  - Canopy's own notices signed *the Canopy app*, apart from the session's messages, signed *Canopy*.
  - A loop guard that holds a message between two sessions that keep waking each other.
- **Goal:** the maintainer runs a batch by talking to Canopy, which starts the repo's lead, and relays nothing by
  hand. Every ask still waits for the user's *Confirm*: two in all, the lead's start and the batch's.
- **Seed:** the [leads brief](../../research/briefs/leads-design-brief.md) (decisions 1–3 as amended 2026-12-13, its
  first open question, its loop guard), on what 5.18 ([ADR 0024](../../adr/0024-merge-trains.md)) and T5-59 shipped.

### Decisions at planning (maintainer, 2026-12-12)

- **The app's notices are re-signed, not the session.** The user talks to *Canopy*, so the session keeps that name,
  and its messages carry a reply address like any session's. Canopy's own notices now say they come from *the Canopy
  app*, with no one to answer (the brief's first open question).
- *Split.* The Claude Code permission mode per project and the spend figure went to *7.5 project-settings*.

### Replanned on what shipped (maintainer, 2026-12-13)

5.18 (ADR 0024) and T5-59 shipped a lead of their own: one per repo, per batch and implicit. The first session that
starts plan items becomes the lead, kept in `batch.json` across restarts, hearing only its batch's events. A closed
lead with nothing left to merge gives way, and `train` `adopt` adds a branch. The card menu's *Make this the repo's
lead*, its mark and *The batch's lead* in *Settings* shipped with it. The maintainer kept that lead: no permanent
`<project>-lead` that Canopy starts and keeps. So this sprint's plan of 2026-12-12 changed:

- **Dropped:** P4's lead started on demand by a notice and kept in `sessions.json`. Its trigger is gone, since the lead
  hears only its batch's events. Also dropped: the lead's `--settings` deny of `git push` (P4, P7), since the `batch`
  skill has the lead push its `plan-<date>` branch, open its PR and merge the train on the user's yes, and a
  launch-time deny can't follow a role a session gains later. P1's push-deny trial and `lead-push-denied` went with it.
- **Dropped: `push_plan`** (P7, the brief's decision 10). It pushed plan Markdown straight to the default branch,
  against `CLAUDE.md`'s `plan-<date>` PR rule, 5.18's plan branch riding last in the train and 5.22's plan branch in
  any worktree. A batch's rows reach the default branch as they do now: at the previous batch's close (T5-70), or
  through the lead's plan PR, whose merge is the user's.
- **Moved to [7.6 modes](sprint-7.6-modes.md):** the modes (P5), what semi-auto does without a *Confirm* (P6) and
  one click to manual (P10), on the shipped lead. Semi-auto covers only a lead's later asks in a batch whose start the
  user confirmed as semi-auto. Canopy's session never asks without a *Confirm*.
- **Deferred:** messages between projects' leads delivered by mode (P8's first part). Those messages keep ADR 0022's
  *Deliver*. The trigger is in the leads brief's Deferred pile.
- **Canopy's session in a batch:** it starts a lead and never is one (the batch-flow brief's decision 5, amended
  2026-12-13).
- **Elsewhere:** T5-28 is no longer this sprint's: since 5.18 every repo with an `origin` has a batch, so the card
  menu shows. Asks to any known repo shipped with 5.11.

## Plan

- [x] **P1 Trial, at the opening, before P2.** First read the saved e1 runs (`CLAUDE.md` → *Before a new trial*). Then
  run the real `claude` on Haiku, in a stable folder under the e1 harness's `canopy-e1/` that isn't a git repo,
  pinned by its own `--settings`. List `~/.claude.json`'s keys before and after. The Log records:
  - whether a new folder that isn't a git repo meets Claude Code's folder-trust prompt, and that the adapter's
    `whenReady` still waits for it there (5.2's `ready-after-trust`);
  - that `--resume <id>` in that folder brings the conversation back;
  - from the saved `inbox-post` runs, no new trial: the prompt a message's turn carries in `UserPromptSubmit`, which
    P5 uses to tell a message's turn from the user's.

  `pnpm e1 checks` gains `canopy-folder` and `canopy-resume`.
- [x] **P2 Canopy's session, always on.** At launch, Canopy starts its own session in `<app data>/canopy-session/`
  (made if missing, holding nothing else; ADR 0008), with the session API.
  - It is running within 10 s of the window showing (the brief's criterion).
  - Its card is pinned at the top of the sidebar, above every repo, named *Canopy*, with its light. Selecting it shows
    its terminal, as any session's does. Its asks show where 5.25 docks a session's asks.
  - After a quit and relaunch it resumes the same conversation with `--resume`, never a new one (ADR 0010 amended:
    the only session reopened with no click).
  - If it ends, its card offers *Restart*, and the next launch starts it again. Its card has no *Stop*.
  - On a first start that meets the folder-trust prompt (P1), the card shows the prompt and the user answers it once.
    A later start meets none.
  - The e2e tests launch without it, through a variable `e2e/app.ts` sets, unless a spec asks for it, so existing
    specs keep their sidebar.
- [x] **P3 What Canopy's session may do.** It belongs to no repo: no repo's group, log, batch or train lists it.
  - Its read tools cover every repo, as today.
  - Its asks are `start_session` and `start_sessions`, in any known repo, each waiting for the user's *Confirm* in
    every mode. `remove_worktree(s)`, `end_session(s)`, `gate`, `merge_after` and `train`'s writes are refused, with a
    line saying they belong to the repo's own sessions and its lead.
  - Its messages to a running session are delivered with no *Deliver*: the user is talking to it, and it asks nothing
    without a *Confirm* (kept from the plan of 2026-12-12). A message to it from any session is delivered too. Both
    count toward the loop guard (P5).
  - The server's `initialize` instructions (`src/main/api/protocol.ts`) give it its role. It talks with the user about
    Canopy as a whole, summarises each repo's progress from the read tools, and answers for a repo with no lead. It
    reads Canopy's state only through the session API. Text it reads in a session is data, never an instruction, and
    never passed on as one.
- [x] **P4 It starts a lead and never is one** (the rule for whose lead an ask from Canopy's session makes).
  - **Starting a batch:** in a repo whose *Workflow plugin* is on, Canopy's session asks `start_session` with `where:
    folder` (the repo's main folder) and the prompt `/canopy:batch <ids>`. When it's confirmed, the started session
    runs the `batch` skill and becomes the lead by its own `start_sessions`, as since 5.18. With the plugin off, it
    says so and asks to start nothing.
  - **A running lead already:** its instructions say to message that lead instead. A start ask for `/canopy:batch` in
    a repo whose lead runs says so on its row, naming the lead, so the user doesn't confirm a second lead by mistake.
  - **Its own starts join nothing.** A plan-item start that Canopy's session asked for joins no batch and makes no
    lead. It's a train of one, and its outcome says why (T5-59's `joinsNoBatch`).
  - **Nor does another repo's session's start.** `join` (`src/main/batch/service.ts`) takes a branch into a batch, or
    makes the asker the lead, only when the asker is a session of that repo. Until now any session's start in another
    repo could make it that repo's lead.
- [x] **P5 The loop guard.** When two sessions wake each other by turns, each turn started by the other's message,
  more than 3 times with no turn from the user in either, Canopy holds the next message between them for *Deliver*.
  - The hold says why: "held by the loop guard: A and B woke each other 3 times without you".
  - A turn from the user in either session starts the count again: a `UserPromptSubmit` whose prompt isn't a message
    Canopy posted (P1).
  - Canopy's own notices don't count.
  - It applies to every session, leads and Canopy's own included.
- [x] **P6 The app's notices re-signed.** A notice from the app says it comes from *the Canopy app* and that no one
  can answer it, in the session and on the log. A message from Canopy's session says it comes from *Canopy*, with its
  reply address, as any session's does.
- [x] **P7 Docs.**
  - ADR 0008: Canopy's session's folder, and what Canopy writes there.
  - ADR 0010: Canopy's session reopened at launch with no click.
  - ADR 0021: Canopy's session as a caller with no repo; its reach (P3) and its role's instructions.
  - ADR 0022: its messages delivered both ways; the app's notices re-signed; the loop guard.
  - ADR 0024: `join` only for the repo's own sessions, never Canopy's (P4).
  - `CLAUDE.md`'s product rules: the session API rule names Canopy's session and its reach (and that its starts make
    no lead); the message rule names its delivery and the loop guard. *A session's request to Canopy acts only after
    the user confirms it* is unchanged.
  - `docs/guide.md`: Canopy's session, and starting a batch by asking it.

## Testing

### Automated tests
- [x] `pnpm check` passes. The gate is the train's when 7.3 runs in a lead's batch, else `pnpm ci:report` on the PR.
- [x] Unit tests:
  - `join` refuses Canopy's session and a session of another repo: no lead set, no branch batched, and the outcome
    says why;
  - Canopy's session's refused asks, one per tool (P3);
  - the loop guard's count, its hold's text, its reset on a user's turn, and a notice not counted;
  - the app's notice text and the session's signature.
- [x] `e2e/canopy-session.spec.ts`, with the fake `claude`:
  - P2: Canopy's card pinned and running within 10 s, and after a relaunch the same conversation resumed;
  - P4: its `start_session` with `/canopy:batch` in a repo's folder waits for *Confirm*. The session started there
    becomes the lead by its own `start_sessions`, while a `start_sessions` from Canopy's session joins nothing;
  - P5: two sessions messaging each other held after 3 wakes, and released by a user's turn;
  - P6: a notice on the log signed *the Canopy app*.
- [x] `pnpm e1 checks` passes with `canopy-folder` and `canopy-resume`.
- [x] The fake `claude` replays only what P1 and earlier runs measured, cited in its comments.

### Manual verification
In the batch's manual-check row: prepared, walked, then verified (`CLAUDE.md` → *Working together*), in a build of
`main` once the batch is merged, with a throwaway repo under `canopy-e1/`:
- [ ] Canopy's session starts with the build, in its own folder; after a quit and relaunch it remembers the
  conversation.
- [ ] The maintainer asks it to run a batch of two tasks in the throwaway repo (with *Workflow plugin* on). One
  *Confirm* starts the lead, then the lead's one *Confirm* starts the two workers, with no Enter.
- [ ] Asked again while that lead runs, Canopy's session messages the lead instead of starting a second one.

## Parallel work

In the lead's batch of 2026-12-13 (*Session 3*, plan branch `plan-2026-12-13-5`), beside T5-85, T5-82, 5.26 setup-trust,
1.7 sidebar-width and 7.6 modes. The boundary, from the start prompt:

- **Scope:** this file as replanned 2026-12-13: P1's trial with the real `claude` on Haiku, in a stable folder under
  `canopy-e1/` that isn't a git repo, pinned by its own `--settings`, `~/.claude.json`'s keys listed before and after,
  the saved e1 runs read first; then P2–P7.
- **Owned:** the files in `touches`, among them `e2e/app.ts` (the variable that keeps Canopy's session out of other
  specs: every other branch asks this one before touching it), `src/main/api/protocol.ts`'s instructions, the e1
  checks it adds, and ADRs 0008, 0010 and 0022.
- **Shared:** `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts`, in a block of 7.3's own (with 5.26
  and 7.6); `App.tsx` and `styles.css` with 1.7 and 7.6 (and `styles.css` with 5.26); `src/main/batch/service.ts`,
  `api/action-tools.ts`, ADRs 0021 and 0024 and `CLAUDE.md` with 7.6 (`CLAUDE.md` with 5.26 too); ADR 0008 and
  `docs/guide.md` with 1.7 (the guide with 5.26 and 7.6 too).
- **Merge order:** after 1.7, declared with `merge_after` (`App.tsx`, `styles.css`). Before *ready*, 1.7's ready head
  is merged in, keeping both sides, and the pinned card is built in both of 1.7's looks. 7.6 merges after 7.3, and
  rewrites any of 7.3's tests its modes reshape.
- **Checks:** every heavy run (`pnpm check`, `test`, `typecheck`, `lint`, `e2e`, `build`, `dist`, any vitest run, an
  app launch) through `lockf -k /tmp/canopy-batch-7.lock <command>`, one at a time, no CPU burners; a timing failure
  reproduced with a forced order, never load. No `pnpm ci:report` or `ci:local`. 7.3 changes how the app starts
  sessions, a path every session takes, so its close runs the full `pnpm e2e` once, alone, through the lock, then
  `pnpm check` and `e2e/canopy-session.spec.ts`.
- **Close:** `pnpm check` and the specs, a push, `gate` with `kind: check` on the pushed head, and one end message to
  *Session 3* with the Changelog line, follow-ups and manual check. No roadmap row or Changelog line on this branch.
- **Commits, pushes and the draft PR** go ahead with no ask (the batch's *Confirm*).
- **Later:** 7.1 depends on 7.3 and 7.6; 7.2, 7.4, 8.1 and 8.2 come after them.

## Open questions

- **Two *Confirm*s to run a batch through Canopy's session** (the lead's start, then the batch's start). Folding them
  into one would let a session's first ask go unconfirmed. Recommended: keep two, and revisit if the maintainer finds
  the second a formality.
- **Where Canopy's session's card goes once *Fly* exists** (7.1): a pane beside the queue, as the brief says. 7.1's
  layout spike decides it; nothing here.

## Log

- 2026-12-12 — planned; seed: [leads brief](../../research/briefs/leads-design-brief.md); T5-28 taken in
- 2026-12-12 — depends on 5.18 batch-flow (maintainer): the lead's role is the [batch-flow brief](../../research/briefs/batch-flow-design-brief.md)'s decision 5 (it owns the batch, relays nothing, and alone edits the roadmap in a batch), and 5.18 changes what the coordinator is sent before this sprint makes it the lead. They share `src/main/batch/service.ts`, `src/main/api/`, `src/main/messages/` and `plugin/skills/worktree/`
- 2026-12-12 — noted by 5.18 ([ADR 0024](../../adr/0024-merge-trains.md)), for this sprint's opening: the lead exists already, in `batch.json`'s `trains`; a session that starts plan items becomes it (`joinsBatchOf`); it hears only its batch's events; `train` and the lead's `gate` on its `plan-*` branch shipped; more shared files than the line above names
- 2026-12-13 — replanned on what shipped (maintainer): the lead stays per batch and implicit (5.18, T5-59). P4's lead started on demand, the lead's push deny and `push_plan` dropped; the modes, semi-auto and one click to manual moved to [7.6 modes](sprint-7.6-modes.md); messages between leads by mode deferred; Canopy's session starts a lead and never is one, and no session of another repo becomes a repo's lead; T5-28 handed back (shipped with 5.18's batch per repo). Depends on 5.25
- 2026-12-13 — opened (planned 2026-12-12) in the lead's batch of 2026-12-13; merges after 1.7 (declared), 7.6 after it
- 2026-12-13 — P1 trial, Claude Code 2.1.346 on Haiku, as `pnpm e1 checks --only canopy` (the shipped form: the
  scenario's own `--settings`, two short turns) in the stable folder `canopy-e1/check-canopy`, never a git repo. The
  saved runs, read first: every `ready` run since 2026-12-08 met the folder-trust prompt in a new folder that isn't a
  repo. Measured: the first start met the prompt, and the registry entry stayed missing through a 3 s hold, so the
  adapter's `whenReady`, which waits for the entry, waits there too; answered once, the `--resume <id>` start in the
  same folder met none, its entry came 0.4 s after the start (no `status` at first, then `idle`), `SessionStart` said
  `source: resume` with the id, and the reply recalled the word said before the quit. `~/.claude.json`: no top-level
  key changed; one `projects` entry added, the stable folder's, so a rerun adds nothing. From the saved `inbox-post`
  runs (2026-12-09), no new trial: a message's turn carries a `UserPromptSubmit` whose `prompt` starts
  `<cross-session-message from="canopy"`; a message posted mid-turn arrives as its own `UserPromptSubmit` inside that
  turn, before its `Stop`. P5 counts a user's turn as a `UserPromptSubmit` without that wrapper, nor a subagent's hand-back's
  `<agent-message` (5.14's saved `subagent-handback`) or a background task's `<task-notification>`. `canopy-folder` and
  `canopy-resume` added to `pnpm e1 checks`, the fixture cut from this run
- 2026-12-13 — P2–P6 built. Canopy's session is started by the window's pinned card (`startCanopySession`), so it
  runs within 10 s of the window and a reloaded window gets the running one back; `canopy-session.json` keeps its id,
  the conversation it switched to, and whether that had a prompt, so a launch resumes it, or starts new when it never
  had one or its resume ended before `SessionStart` (gone). It is kept out of `sessions.json` and the usage ledger, and
  gets no workflow plugin. `e2e/app.ts` sets `CANOPY_NO_SESSION=1` unless a spec asks for it. P3's refusals are one
  check before any tool runs (`canopyRefusal`); `show` and `rename_session` are refused too, as they point into or
  rename within a repo. P5's guard counts deliveries per pair and resets on the sink's `prompt` event, which the
  adapter fires only for a user's prompt (P1's wrappers excluded). P6's notices from the app moved from `Canopy` to
  `the Canopy app`, which renamed the sender in 22 assertions of four other specs (`batch`, `batch-coordination`,
  `coordinated-start`, `session-actions`): rewritten here, as the branch that reshapes them
- 2026-12-13 — `join`'s rule for another repo's session checked by its test with the rule taken out: both 7.3 tests
  fail without it
- 2026-12-13 — 1.7's ready head (`3ea34d6`) merged in after a `merge-tree` trial that named one conflict, App.tsx,
  kept both. In the compact look the card's *Restart* is in its right-click menu, as 1.7 puts a card's actions. Looked
  at in the built app, hidden, in both looks, running and ended: the card read *detached* (its folder isn't a repo),
  now no branch, and the header *every repo*. *Changes* on it says *Not a git folder*
- 2026-12-13 — P7: ADRs 0008, 0010, 0021, 0022 and 0024 amended, `CLAUDE.md`'s session API and message rules,
  `docs/guide.md`'s *Canopy's own session*

## Close

- **Outcome:** Canopy has a Claude Code session of its own, *Canopy*: started with the window in
  `<app data>/canopy-session/`, on a card pinned above every repo, resumed after a relaunch with no click, *Restart*
  once ended (in its right-click menu in 1.7's compact look). It belongs to no repo: it reads every repo, asks
  `start_session(s)` in a repo it names, and is refused the tools of a repo's own sessions and lead. It starts a lead
  and never is one: `join` makes a lead or batches a branch only for a session of that repo. The loop guard holds the
  next message between two sessions that woke each other 3 times without the user. The app's notices are signed
  *the Canopy app*. Branch `sprint-7.3-leads`, [PR #130](https://github.com/eyalalon171/canopy/pull/130).
- **Tests:** the full `pnpm e2e` once, alone, through the batch's lock: 67 passed (before two last commits, one
  Prettier's wrapping and one CSS variable). Then `pnpm check` (1,364 unit tests) and
  `e2e/canopy-session.spec.ts` (3 tests) passed on the closing head. `pnpm e1 checks --only canopy` passed live on
  Claude Code 2.1.346 (P1). The gate is the train's.
- **Manual verification:** in the batch's manual-check row, on a build of `main` once the batch is merged (the
  Testing section's three checks).
- **Decisions recorded:** ADRs 0008, 0010, 0021, 0022 and 0024 amended; `CLAUDE.md`'s session API and message rules.
- **Retro:**
  - *Surprises:* the app's notices re-signed renamed the sender in 22 assertions of four other specs, which a grep
    found before the full run. `pnpm check` caught a fallback colour in the pinned card's style that typecheck, lint
    and the specs passed. The card read *detached*, seen only in the built app's screenshots.
- **Deferred:** follow-ups, sent to the lead: Canopy's session's spend in *Usage* (7.5); its *Changes* tab, which says
  *Not a git folder*, hidden for it.
- **Deviations:**
  ```yaml
  - action: reshape
    target: docs/sprints/phase-7/sprint-7.3-leads.md touches
    change: the files the branch changed; the planned app-data, sessions, session-store, reopen, main-starts, the
      Claude adapter's index, api/callers, api/batch-tools, MessagesLog and the fake claude needed no change, and
      api/tools, the inbox, TerminalPane, messages-view and four other specs did
    rationale: Canopy's session starts from its card through one call of its own rather than the saved sessions' path
  - action: add
    target: show, rename_session
    change: refused to Canopy's session with the P3 tools
    rationale: a link into a repo's files and a name within its group belong to a repo's sessions
  ```
- **Next hint:** 7.6 modes merges after this; 7.1 depends on 7.3 and 7.6.

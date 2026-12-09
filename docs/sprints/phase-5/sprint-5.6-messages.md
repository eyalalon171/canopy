---
sprint: "5.6"
phase: 5
title: Messages between sessions
status: closed
planned:
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-5.6-messages
base: main
depends_on: ["5.4"]
touches:
  - src/main/api/
  - src/main/messages/
  - src/main/sessions.ts
  - src/main/session-store.ts
  - src/main/agents/adapter.ts
  - src/main/agents/claude/commands.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/index.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/preload/index.ts
  - src/renderer/src/
  - e2e/messages.spec.ts
  - e2e/session-api.spec.ts
  - e2e/fake-agent/
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.fixture.json
  - tools/e1-harness/README.md
  - docs/adr/
  - docs/research/briefs/sessions-design-brief.md
  - CLAUDE.md
  - README.md
  - docs/guide.md
issues: []
---

# Sprint 5.6 — Messages between sessions

- **Phase:** 5 — Plans
- **Artifact:** a session Canopy started messages another through Canopy's `message` tool. Canopy delivers it to the
  receiver's inbox, which wakes it, when both are in one repo; holds it for the user's OK in the window when they
  aren't; queues it for a session that isn't running and asks on reopen which to deliver. A per-repo log in the
  window shows every message, and a session's card shows a mark when it got one. Claude Code's own `SendMessage` and
  `ListAgents` are off in the sessions Canopy starts.
- **Goal:** sessions of one batch tell each other what they found without the maintainer relaying it.
- **Seed:** [the sessions brief](../../research/briefs/sessions-design-brief.md) (2026-12-09): its 5.6 row, decisions
  3, 6, 7, 8 and 11, the 5.6 pre-registered criteria and the *Touchpoints*; [ADR 0021](../../adr/0021-session-api.md)
  and 5.4's Next hint

**Settled at the opening** (maintainer, 2026-12-09):

- **The `message` tool runs with no Claude Code prompt:** it joins the read tools in each session's `--settings`
  allow list. Messages are information, not actions (brief, decision 6). The trust rule is Canopy's: one repo is
  delivered, another repo is held in the window. ADR 0022 and `CLAUDE.md`'s session API rule say so.
- **The log keeps 30 days:** delivered and declined entries older than 30 days are dropped at startup; queued and held
  ones stay until handled.

**Out of scope, 5.7's:** Canopy's own notices (merged, `main` moved, ended), the merge order, waiting lines on cards,
ownership warnings, the coordinator setting, starting a session from a session, and the workflow's merge-order steps.
A message to every session of a repo at once comes with 5.7's coordinator.

## Plan

- [x] **P1 Trial at the opening**, the real `claude` 2.1.340 (Haiku), one short session per case, in the hidden window
  or the e1 harness's `canopy-e1/` folder (a stable folder already trusted, so nothing new is written to
  `~/.claude.json`). `CLAUDE.md`'s trial rules apply: the saved e1 runs read first (5.4's `session-name` run has the
  inbox, nothing posted to it); the smallest case first; the exact form to be shipped; `~/.claude.json`'s keys hashed
  before and after; nothing written to a settings file (every setting goes through the session's own `--settings`).
  The docs (read 2026-12-09) say a script may post to a session's socket, with `{"type":"auth","token":…}` as an
  optional first line on macOS and Linux. They don't say what follows it, whether the socket replies, how the sender
  is named, or what happens while a prompt is open. Measured, in this order:
  - **the format:** what a posted line must hold to be delivered (plain text, or JSON and its fields); whether a
    sender's name can be given, and how the receiver shows it (5.4's P1 saw `<cross-session-message from=…
    from-name=… from-mode=…>` from `SendMessage`); whether anything comes back on the connection;
  - **with or without the token:** a post without the auth line, with and without `crossSessionInbound: accept` in
    the receiver's `--settings`, then with the token. Each one's result: delivered, held behind Claude Code's
    approval dialog, or dropped;
  - **the brief's criteria:** idle (a turn starts within 5 s, and the session treats the message as from another
    session, not the user); busy (read before its turn ends); waiting on a permission prompt and on an
    `AskUserQuestion` question (what Claude Code does with a post then, which decides whether Canopy's hold in P5 is
    only a guard or a need);
  - **`SendMessage` denied** in the session's `--settings` (5.4's P1 measured that it can't send) while posts to its
    inbox still arrive; whether `ListAgents` stays.

  Recorded in the Log; the open questions below settled from it with the maintainer; the e2e fake replays what it
  measured, in the measured order.
- [x] **P2 ADR 0022, messages**, written once P1 is in: posting to Claude Code's inbox (an outside, partly
  undocumented interface: the format P1 found, posted without the token, and how a FAIL is caught); the trust rule;
  Claude Code's own hold during a prompt; the queue; the log and what it keeps in Canopy's data (ADR 0008). Amends ADR 0003 (the
  `SendMessage` and `ListAgents` deny rules and the `message` allow rule in `--settings`), ADR 0004 (the
  inbox's post and the deny rules in the Claude adapter), ADR 0008 (the new file) and ADR 0021 (the `message` tool, not a read
  tool, allowed with no prompt; the token stays unread)
- [x] **P3 The `message` tool** in the session API: `message` with a receiver (a session's name, or its id from
  `sessions`) and a text of at most 8 KB. It answers at once with what happened: *delivered*, *held for the user*,
  *waits for <receiver>'s prompt*, *queued until <receiver> reopens*, or refused (an unknown receiver, the caller
  itself, a text too long or empty). `sessions` lists the sessions saved but not running too, as the sidebar does,
  each marked so, so a session can address one. Not `readOnlyHint`; allowed in `--settings` (settled above)
- [x] **P4 Delivery to the inbox** by the Claude adapter (ADR 0004): main hands the adapter a message, with its
  sender's name, repo and branch, and the adapter posts it to the receiver's inbox in the format P1 found. The
  receiver can tell it came from another session through Canopy, and from which (its name and branch), and can answer
  with `message`. The post is the shape P1 measured, with no token. Its content is Claude Code's own wrapper:
  `<cross-session-message from="canopy" from-name="<sender>" …>`, then a line saying it came through Canopy, with the
  sender's repo and branch and how to answer (settled after P1). The screen shows *Message from @<sender>*. A turn a
  message starts fires `UserPromptSubmit` with the message as its prompt (P1): it never labels the session or counts
  as the user's first prompt. A post that fails (no inbox yet, a refused connection) leaves the message queued and the log says
  why; it's retried when the inbox is known, never sent twice
- [x] **P5 The trust rule** (brief, decision 6):
  - one repo: delivered at once;
  - another repo: held. The window shows its sender, receiver and full text with *Deliver* and *Decline*; nothing is
    posted before *Deliver*. A held message waits for the user, it doesn't expire;
  - a receiver on a permission prompt or a question: posted at once. Claude Code holds it until the user answers
    (P1), so it can't answer the prompt. Canopy keeps no hold of its own, and P10's check asserts Claude Code's
    after every upgrade (settled after P1)
- [x] **P6 The queue** (brief, decision 11): a message to a session saved but not running is kept on disk with the
  log. Its card shows how many wait. On reopen, before anything is posted, the window lists them and asks which to
  deliver (all, some or none); the ones not chosen are marked declined. A queued message survives a Canopy restart
- [x] **P7 The log** (brief, decision 7): every message in Canopy's data (`messages.json`, ADR 0008), with its sender,
  receiver, time, text, and whether it was delivered, held, waited on a prompt, queued or declined. Entries settled
  more than 30 days ago are dropped at startup. A per-repo view in the window lists them, newest first, and follows
  new ones live. From the spike (maintainer, 2026-12-09): **one per-repo log, reached two ways**, from a button on
  the repo's row in the sidebar (showing how many wait for the user) and from a *Messages* tab in each session, beside
  *Claude*, *Changes* and *Files*, showing its repo's log. A held message (P5) shows **both** as a bar at the top of
  the sidebar, as the *Reopen all* bar does, and on its row in the log, each with *Deliver* and *Decline*
- [x] **P8 The card's mark** (brief, decision 7, and *Touchpoints*): a session's card shows *✉ N new* on its second
  line, beside the branch, when N messages were delivered to it since it was last selected, cleared on selecting it
  (spike, maintainer, 2026-12-09); a closed session's card shows *N waiting*.
  Built after 2.14 merges and `main` comes in (*Parallel work*)
- [x] **P9 `SendMessage` and `ListAgents` denied** in every session Canopy starts or reopens: deny rules in its own
  `--settings` (ADR 0003). `sessions` replaces `ListAgents` (settled after P1). Posts to the session's inbox still
  arrive (P1). The user's other Claude Code sessions are untouched
- [x] **P10 `pnpm e1 checks` gains `inbox-post`** (brief criterion, `CLAUDE.md`: a sprint that depends on a trial adds
  its check): the adapter's post, as shipped, reaches an idle session and starts a turn within 5 s that shows it as
  from another session, with *Message from @<sender>* on screen. It also posts to a busy session and asserts the
  message was read before the turn ended. And it posts during a permission prompt: the prompt stays unanswered and
  the message's `UserPromptSubmit` comes only after the answer. Each step that fails names what changed (dropped, no
  preview, delivered during the prompt). Its fixture is cut from the run and keeps only the fields the
  check reads; unit tests show it fails on each of its causes. Its row goes in the harness README's checks table once
  T1-14 has merged
- [x] **P11 Docs:** `CLAUDE.md`'s product rules, after T2-26 merges: the rule on Claude Code's files gains the inbox
  (Canopy posts only the messages the trust rule let through, and reads nothing from it), and the session API rule
  allows the `message` tool and says "a session's message reaches a session in another repo only after the user
  confirms it in the window". A dated note in the sessions brief (decisions 3, 6, 7, 11 as built). The README and
  `docs/guide.md` say what messages do, and where to see and confirm them

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` posts green `ci:local (macOS)` and `ci:local (Linux)` on the
  sprint PR's pushed head (T4-8)
- [x] Unit tests in `src/main/messages/` and `src/main/api/`: the trust rule for each case (one repo, another repo,
  not running), with what `message` answers; a held message never posted before *Deliver*, and posted once; the queue saved and read back across a
  restart; the 30-day pruning leaves queued and held entries; refused calls (unknown receiver, itself, too long, empty)
- [x] Adapter tests: the post's bytes as P1 measured them, against a real Unix socket; a refused connection leaves the
  message queued; the `SendMessage` and `ListAgents` deny rules and the `message` allow rule in the session's
  `--settings`
- [x] e2e (`messages.spec.ts`, fake `claude`): the fake's inbox, a socket of its own, receives a same-repo message and
  replays the measured turn (its `UserPromptSubmit`); a cross-repo message shows held in the window, and *Deliver*
  posts it; a message-started turn doesn't label the session; a message to a
  closed session is listed on reopen, and only the chosen ones are posted; the log lists them all; the card's mark
  shows and clears on selection (asserted in the DOM). Each test of a hold is run once with the hold taken out, and
  must fail (`CLAUDE.md`)
- [x] **Brief criteria** (sessions brief, step 5.6), by P1 then `inbox-post`: idle, a turn within 5 s, as from another
  session; busy, read before the turn ends; on a permission prompt, the prompt not answered and the message delivered
  after the user answers (Claude Code's own hold, P1 then `inbox-post`); after an upgrade, `inbox-post` PASS or a FAIL
  naming the changed format

### Manual verification
- [x] Two sessions of this repo in worktrees: ask one to tell the other something through Canopy. The other wakes
  with it, says it came from the first session (not from the maintainer), and the repo's log shows it delivered; the
  receiver's card shows the mark until it's selected. Passed on `main` (2026-12-09, maintainer). Found T5-13: the reply
  address of a sender with no name was refused, the log named an unnamed session `session-<hex>` where the sidebar
  says *Session 2*, the log has no *From*/*To* labels, and a session's tab showed the whole repo's log
- [x] A session in another repo messages one here: the window shows it held, with sender, receiver and text; *Deliver*
  posts it and the receiver wakes; another one, *Decline*, posts nothing and the log says declined. Passed on `main` (2026-12-09, maintainer)
- [x] A message to a session waiting on a permission prompt: the prompt stays until the maintainer answers it, then
  the message arrives. Passed on `main` (2026-12-09, maintainer)
- [x] Close a session, message it, quit and restart Canopy, reopen it: the window asks which waiting messages to
  deliver, and only those arrive. Passed on `main` (2026-12-09, maintainer)
- [x] In a Canopy session, Claude Code's own `SendMessage` and `ListAgents` aren't offered. Passed on `main` (2026-12-09,
  maintainer)

## Parallel work

One of seven worktrees started 2026-12-09, coordinated by the maintainer's planning session (`canopy-b3`): sprints
**2.14 seen-light**, **5.9 plan-init** and **5.6**, tasks **T5-8** (with T5-4), **T2-22**, **T2-26** and **T1-14**.
**This sprint merges last of the batch** (order from `canopy-b3`, 2026-12-09: T5-11, T5-8, T2-26, 2.14, 5.9, then
5.6). Before its PR is marked ready, `main` comes in with a merge and its gate, `pnpm ci:report`, runs on the pushed
head (`CLAUDE.md`, from T4-8). Workflow changes for coordination (merge order in `/sprint-close`, `/worktree`) are 5.7's,
not this sprint's.

**CI hold** (maintainer, through `canopy-b3`, 2026-12-09): this branch opens no ready PR, marks none ready, starts or
reruns no CI run, and runs no `pnpm ci:report`. `canopy-b3` runs each branch's gate, one at a time, in merge order,
and 5.6 is last. **While another branch's gate runs, no full suite runs here** (`pnpm e2e`, `pnpm ci:local`);
targeted tests are fine.

- **Owned here:** `src/main/messages/` (new), the `message` tool and the delivery in `src/main/api/`, ADR 0022,
  `e2e/messages.spec.ts`, the log view and the held-message and reopen dialogs in the renderer.
- **2.14 seen-light merges before this sprint.** It owns `src/renderer/src/model.ts`, `Light.tsx`, `App.tsx` and the
  lights' styles in `styles.css`. P8's card mark is built after bringing `main` in once 2.14 has merged. Until then,
  renderer work stays in new files. 2.14's `e2e/lights-agents.spec.ts` drives the cards; P8 adds a mark beside what it
  asserts and moves nothing, so its tests stand.
- **T2-26 merges before this sprint.** It owns `src/main/agents/claude/statusline.ts`, amends ADR 0011 and edits
  `CLAUDE.md`'s product rule on reading Claude Code's files. This sprint's changes to `src/main/agents/claude/` and to
  that bullet (P11) come after it merges, with `main` brought in.
- **T1-14** owns `tools/e1-harness/README.md`'s checks table; P10's `inbox-post` row is added after it merges. Done
  after T2-26's merge, below its `settings-env` row. **5.9 adds no check or scenario** (coordinator, 2026-12-09): it
  only rewords the `plugin-loads` row, so the count stays nineteen and its merge brings at most that one row's text.
- **Shared, one block each at the end, commented `sprint 5.6`:** `src/shared/api.ts`, `src/preload/index.ts`,
  `src/main/index.ts`. 5.9 does the same; the second to merge keeps both blocks.
- **Additive only:** `tools/e1-harness/src/checks.ts` (`inbox-post` in a block of its own; 5.9 and 2.14 add there
  too) and `e2e/fake-agent/` (5.9 and 2.14 touch it). The fake replays measured sequences in the measured order.
- **5.4's `e2e/session-api.spec.ts`** (on `main`) asserts the `sessions` tool's answer; P3's saved sessions in that
  answer are this sprint's to fit there. **2.14's new light after a seen turn** (coordinator, 2026-12-09, corrected
  the same day): a finished turn's light is no longer `idle` once 2.14 merges. `session-api.spec.ts` waits for `idle`
  only before a turn and passes unchanged. Any new wait of this sprint's own for `idle` after a seen turn becomes
  `seen` when `main` comes in after 2.14.
- **5.9's lines outside its block** (coordinator, 2026-12-09): `StartSessionRequest` gains `planInit?: true` beside
  5.8's `issue` in `src/shared/api.ts`; `isStartRequest` and `typeStartPrompt` in `src/main/index.ts` gain a line
  each; `model.ts` gains three lines beside `issue`; `App.tsx` changes PlansView's props and adds `startPlanInit`.
  Where this sprint touches the same places, keep both sides.
- **2.14's `SessionEntry.hasTurn`** (coordinator, 2026-12-09): a required `boolean`, so every `SessionEntry` literal of
  this sprint's (test helpers, the mark's actions) needs `hasTurn: false` once `main` comes in after 2.14.
- **T5-8, T2-22** touch `src/main/plans/` and the terminal link test, which this sprint doesn't change.

## Open questions

- ~~**Which inbox post Canopy ships.**~~ Settled by P1: the measured shape, **without the token**, which stays unread
  (ADR 0021). It was delivered in default and auto mode with `crossSessionInbound` unset, so nothing is added for it.
- ~~**How the receiver sees the sender.**~~ Settled after P1 (maintainer): Claude Code's own wrapper, `from-name` the
  sender (P4).
- ~~**Canopy's hold while a prompt waits.**~~ Settled after P1 (maintainer): Claude Code holds it, and `inbox-post`
  checks it (P5, P10).
- **A loop guard:** the brief counts on Claude Code's throttling (it queues at most 50 accepted messages) and a success
  measure (no loop past three wakes without a user turn). Canopy builds no guard of its own unless the e2e work or use
  shows one is needed.

## Log

- 2026-12-09 — opened; seed: docs/research/briefs/sessions-design-brief.md (the 5.6 row, criteria, touchpoints), in a
  worktree beside 2.14, 5.9, T5-8, T2-22, T2-26 and T1-14, merging last. Claude Code 2.1.340, as 5.4's P0 and e1
  checks measured: no upgrade regression needed first. The docs on cross-session messaging read: the auth line, the
  30-second line timeout, delivery while busy, `crossSessionInbound`, and the `SendMessage` and `ListAgents` deny
  rules. Undocumented: the format after the auth line, a reply, the sender's naming, posts during a prompt. Settled
  (maintainer): the `message` tool runs with no Claude Code prompt; the log keeps 30 days.
- 2026-12-09 — **P1 trial**, real `claude` 2.1.340 (Haiku), ten short sessions, each launched with `-n` in
  `canopy-e1/check-session-api` (trusted before), `--permission-mode default` unless noted, `SendMessage` denied in the
  receiver's `--settings`. A throwaway script posted to the receiver's inbox, which its `SessionStart` hook reported
  (the token held in the script's memory only, never written). The saved e1 runs had nothing posted to an inbox to
  read first.
  - **The format.** A plain text line is dropped silently, with or without the auth line, and so are six guessed JSON
    shapes (`text`, `content`, `message`, with and without `type`). Nothing is written back on the connection in any
    case, delivered or not. To learn the format from Claude Code itself, one trial session's `SendMessage` to another
    passed through a logging relay put on the receiving trial session's own socket path (the socket moved aside, then
    restored). It wrote `{"type":"auth","token":…}` (the sender's) and one JSON line:
    `{"msgV":1,"msg_id":"<uuid>","type":"user","message":{"role":"user","content":"<cross-session-message
    from=\"uds:/tmp/cc-socks/<pid>.sock\" from-name=\"<name>\" from-mode=\"prompting\">\n<text>\n</cross-session-message>"},"priority":"next","from":"uds:…"}`.
    **The sender writes the wrapper into the content itself**, and the receiver takes it as it is.
  - **That shape, posted by the script, is delivered**, with `from: "canopy"` and a wrapper naming
    `canopy-trial-sender`: idle, `UserPromptSubmit` carries the content unchanged ~0.1 s after the post, and the screen
    shows *› Message from @canopy-trial-sender: …*. The name on screen is the wrapper's `from-name`.
  - **No token needed:** delivered without the auth line in default mode and in **auto mode**, with
    `crossSessionInbound` unset. With the receiver's own token it's delivered the same. Bypass mode wasn't tried (its
    first use asks for an acceptance that may be saved).
  - **Without the wrapper** the content still arrives as another session's: the receiver's screen shows *Another
    Claude session sent a message: … This came from another Claude session — not typed by your user …*, and Claude
    answered that it came from another session. `UserPromptSubmit`'s `prompt` is the bare content.
  - **Busy** (during an 8 s `Bash`): the message comes as a second `UserPromptSubmit` 50 ms after the tool's
    `PostToolUse`, mid-turn, and is read before the turn's `Stop`. The receiver, which had no Canopy tool, said it
    couldn't answer the sender.
  - **A permission prompt waiting:** the message's preview shows above the prompt; the prompt stays unanswered; the
    message's `UserPromptSubmit` comes after the user answers (after `PostToolUse`). **An `AskUserQuestion` question
    waiting:** the same. Claude Code holds it itself.
  - **For Canopy:** a turn a message starts fires `UserPromptSubmit` with the message as its `prompt`, so the label
    and the directory's first prompt must skip what Canopy posted.
  - `~/.claude.json`, hashed per key before and after: counters, tips, caches and `check-session-api`'s `last*` values
    only. Three new folders appeared under `projects` (`check-settings-env`, `plan-init-app`, `plan-init-bare`). Going
    by their names they're from the parallel worktrees' trials, not this one. The throwaway scripts are deleted.

- 2026-12-09 — **settled after P1** (maintainer): Canopy posts without the token and keeps no hold of its own while a
  prompt waits, since Claude Code holds the message and `inbox-post` checks that after every upgrade. A message
  carries Claude Code's own wrapper, `from="canopy"` and `from-name` the sender. `ListAgents` is denied with
  `SendMessage`. The coordinator corrected 2.14's note: `session-api.spec.ts` needs no change.

- 2026-12-09 — **main side built** (P3, P4, P9 and the rules of P5–P7), not yet in the window: `src/main/messages/`
  (`center.ts` the rules, `store.ts` `messages.json` with the 30-day keeping, `ipc.ts` the window's calls), the
  Claude adapter's `inbox.ts` (the measured post, Node's own modules only, so the harness posts as shipped),
  `deliver` on the adapter interface, `message` and closed sessions in the API's tools, `SendMessage` and
  `ListAgents` denied beside the allow rules. `isUserPrompt` (in `state.ts`, outside the state rule) skips a message's
  `UserPromptSubmit`, so a message never labels a session. Unit tests: the post's bytes against a real socket, every
  rule, the store. The batch's other branches had not merged yet; the boundary is kept by merge order, not by waiting.
- 2026-12-09 — **P10, `inbox-post`**, real `claude` 2.1.340 (Haiku), in `check-session-api`, with the adapter's post
  and deny rules as shipped: **PASS**, all five assertions. Idle: a turn 81 ms after the post. Busy: read 1.1 s before
  `Stop`. Permission prompt: handed over 124 ms after the answer. The run showed the screen's preview starting with
  Canopy's routing line and cutting off the message, so **the text now comes first**, the routing line after it.
  Rerun: PASS again, and the preview reads *Message from @canopy-e1-sender: A probe from pnpm e1 checks: …*. The
  fixture is cut from the second run. `~/.claude.json`: counters and caches only, no new folder.
- 2026-12-09 — **the spike** (P7, P8, P5): a static page with four places for the log, three ways to ask about a held
  message, three card marks and the reopen question, rendered with Playwright's cached Chromium. Chosen
  (maintainer): the log **reached from the repo row and from a *Messages* tab in each session** (B and C together);
  the held message **in a sidebar bar and on its log row** (H1 and H3); the mark **on the card's second line** (M3).
  The reopen question as drawn: a dialog listing the waiting messages with a checkbox each, *Deliver N* and *Deliver
  none*.
- 2026-12-09 — **P2, ADR 0022** written (*Proposed* until the close), with amendments to 0003 (the deny rules, a
  message's prompt), 0004 (`deliver` on the adapter), 0008 (`messages.json`) and 0021 (`message` in the allow list,
  `closed` in `sessions`). P3, P4, P9 and P10 checked: unit tests, and `inbox-post` against the real `claude`. The
  window's parts are built as new files (`MessagesLog`, `HeldMessageBar`, `QueuedMessagesDialog`, `messages-view`);
  wiring them into `App.tsx` waits for 2.14, which owns it.
- 2026-12-09 — **`main` in** after T2-26 (#47), with T1-14, T2-22, T4-8, T4-9, T5-8 and T5-11. Conflicts in the
  e1 harness's `SCENARIOS`, `CHECKS`, tests and fixture, and the Changelog, each kept both: T2-26's `settings-env`
  first, then `inbox-post`. P11 in part: `CLAUDE.md`'s rules on Claude Code's files (the inbox posted to, never read)
  and on the session API (`message` allowed, the deny rules, a message from another repo only after *Deliver*), and
  the harness README's `inbox-post` row, scenario count and side effects. Targeted tests only (harness, agents,
  messages, API: 285 pass); the full suites wait for 5.6's turn.
- 2026-12-09 — **`main` in after 2.14** (181410c), then **after 5.9** (12b750c), each keeping both sides: 5.9's
  blocks first in `src/main/index.ts` and `src/preload/index.ts`. The roadmap's merge showed a slip from this
  sprint's opening: its Phase 5 row had gone into the Execution queue; it's now in the Phase 5 table, after 5.9.
- 2026-12-09 — **the window wired** (P5–P8): `useMessages` keeps the window's copy of the log (loaded once, then each
  entry from `onMessage`) and what the user has seen. The repo row's ✉ opens the repo's log over the session pane, as
  *Plans* does, with the held count; a *Messages* tab after *Files* shows the session's repo's log (not one of the
  ⌘1…⌘3 tabs); the held bar sits under the reopen bar; the card shows *✉ N new* on its second line and a closed one
  *N waiting*; a running session with queued messages shows the reopen question, which Esc doesn't dismiss.
- 2026-12-09 — **found by the e2e test:** `message` named a session by id or name only, but a session with no name is
  shown, and signs its messages, by its label, so its receiver couldn't answer it. `find` now matches the name a
  session is shown by (`displayName`): its name, else its label. Unit test added; the tool's `to` says so.
- 2026-12-09 — **e2e `messages.spec.ts`** passes, with the fake `claude`'s inbox (`e2e/fake-agent/inbox.ts`, the
  measured turn: preview, `busy`, `UserPromptSubmit` 80 ms after the post, `idle`, `Stop`). Run once with each guard
  taken out, and each run failed: the cross-repo hold (*status=delivered* where *held* was asked), the reopen choice
  (*queued-second* arrived), and `isUserPrompt`'s skip (the card's label became the wrapper). Three tests that list
  the session tabs exactly (`canopy.spec.ts` twice, `session-tabs.spec.ts`) gain *Messages*. Looked at in the built
  app, hidden, with screenshots of each state; the log's time column was widened so it doesn't wrap.
- 2026-12-09 — **P11:** the user guide's *Messages between sessions*, the README's feature and settings lines, and a
  dated note in the sessions brief. `pnpm check` (838 tests) and `pnpm ci:local` (32 e2e) pass.

## Close

- **Outcome:** Sessions Canopy starts message each other through it (ADR 0022). The session API's `message` tool
  (`src/main/api/tools.ts`) hands each message to the trust rule in `src/main/messages/`: delivered at once within a
  repo, held for the user's *Deliver* from another repo, queued for a closed session and asked about on its reopening;
  `messages.json` keeps settled messages 30 days. The Claude adapter posts to the receiver's inbox in Claude Code's
  own shape, with no token (`src/main/agents/claude/inbox.ts`), and `SendMessage` and `ListAgents` are denied in the
  sessions it starts. The window shows each repo's log from its row's ✉ and a session's *Messages* tab, a held
  message in a bar at the top of the sidebar, *✉ N new* and *N waiting* on the cards, and the reopen question.
  `pnpm e1 checks --only inbox-post` re-measures the inbox after an upgrade. Branch `sprint-5.6-messages`.
- **Tests:** `pnpm check` passes (838 tests); `pnpm ci:local` passes (32 end-to-end, the new `messages.spec.ts`
  among them, each of its guards run once taken out, each run failing); `inbox-post` PASS on Claude Code 2.1.340
  (idle, busy, a permission prompt), twice. `pnpm ci:report` on
  [PR #54](https://github.com/eyalalon171/canopy/pull/54)'s head f168c63: `ci:local (macOS)` passed (2m56s, Node
  24.23.0), `ci:local (Linux)` passed (6m36s, amd64 in Docker, Node 24.24.0; most of it a `pnpm install` that
  downloaded every package again).
- **Manual verification:** deferred by the maintainer (2026-12-09) until everything is on `main`: the five checks
  in *Testing*, walked after the merge.
- **ADRs written:** 0022 (messages between sessions), accepted at this close; amended 0003, 0004, 0008 and 0021.
- **Retro:**
  - *Surprises:* P1's trial settled the inbox before any code: no token, and Claude Code itself holds a message while
    a prompt waits, so the planned hold of Canopy's own went away. The e2e test found what the unit tests missed: a
    session with no name signs with its label, and `message` couldn't be sent to a label, so a receiver couldn't
    answer it. The opening put 5.6's Phase 5 row in the Execution queue, unseen until the merge with 5.9. Merging last
    of a batch of seven cost only the Changelog, the shared tables and the blocks at the end of `index.ts` and the
    preload, as *Parallel work* planned.
  - *Differently:* nothing in particular (maintainer).
  - *Durable (applied):* `CLAUDE.md` gains **a trial posts only to an inbox it started**: checking the fake's inbox,
    this sprint picked the newest socket in `/tmp/cc-socks/` by listing it; it was the fake's, but a real session's
    would have taken the probe. `/sprint-start` step 10, and the plugin's skill, re-read each roadmap row in its own
    table.
- **Deferred:** the manual checks, to after the merge (above). Nothing else.
- **Deviations:**
  ```yaml
  - action: none
    target: docs/roadmap.md
    change: 5.6 messages 🟢 in the Execution queue and the Phase 5 table
    rationale: built as planned; Phase 5 stays 🟡 for 5.7
  ```
- **Next hint:** 5.7 (batch coordination, not yet a roadmap row) posts Canopy's notices and the merge order through
  `MessageCenter` and the adapter's `deliver`; the repo's log view is where the user orders a batch (brief, decision 9).

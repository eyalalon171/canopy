---
sprint: "5.6"
phase: 5
title: Messages between sessions
status: in-progress
planned:
opened: 2026-12-09
closed:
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
  aren't; holds it while the receiver waits on a prompt; queues it for a session that isn't running and asks on
  reopen which to deliver. A per-repo log in the window shows every message, and a session's card shows a mark when
  it got one. Claude Code's own `SendMessage` is off in the sessions Canopy starts.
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

- [ ] **P1 Trial at the opening**, the real `claude` 2.1.340 (Haiku), one short session per case, in the hidden window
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
- [ ] **P2 ADR 0022, messages**, written once P1 is in: posting to Claude Code's inbox (an outside, partly
  undocumented interface: the format P1 found, the token if it's needed, and how a FAIL is caught); the trust rule;
  the hold during a prompt; the queue; the log and what it keeps in Canopy's data (ADR 0008). Amends ADR 0003 (the
  `SendMessage` deny rule and the `message` allow rule in `--settings`; what `SessionStart` reports), ADR 0004 (the
  inbox and the deny rule in the Claude adapter), ADR 0008 (the new file) and ADR 0021 (the `message` tool, not a read
  tool, allowed with no prompt; the token, if P1 needs it)
- [ ] **P3 The `message` tool** in the session API: `message` with a receiver (a session's name, or its id from
  `sessions`) and a text of at most 8 KB. It answers at once with what happened: *delivered*, *held for the user*,
  *waits for <receiver>'s prompt*, *queued until <receiver> reopens*, or refused (an unknown receiver, the caller
  itself, a text too long or empty). `sessions` lists the sessions saved but not running too, as the sidebar does,
  each marked so, so a session can address one. Not `readOnlyHint`; allowed in `--settings` (settled above)
- [ ] **P4 Delivery to the inbox** by the Claude adapter (ADR 0004): main hands the adapter a message, with its
  sender's name, repo and branch, and the adapter posts it to the receiver's inbox in the format P1 found. The
  receiver can tell it came from another session through Canopy, and from which (its name and branch), and can answer
  with `message`. A post that fails (no inbox yet, a refused connection) leaves the message queued and the log says
  why; it's retried when the inbox is known, never sent twice
- [ ] **P5 The trust rule** (brief, decision 6):
  - one repo: delivered at once;
  - another repo: held. The window shows its sender, receiver and full text with *Deliver* and *Decline*; nothing is
    posted before *Deliver*. A held message waits for the user, it doesn't expire;
  - a receiver whose light is *needs you* (a permission prompt or a question): the message waits in Canopy and is
    posted once the light leaves *needs you*, so it can't answer the prompt, whatever P1 found Claude Code does
- [ ] **P6 The queue** (brief, decision 11): a message to a session saved but not running is kept on disk with the
  log. Its card shows how many wait. On reopen, before anything is posted, the window lists them and asks which to
  deliver (all, some or none); the ones not chosen are marked declined. A queued message survives a Canopy restart
- [ ] **P7 The log** (brief, decision 7): every message in Canopy's data (`messages.json`, ADR 0008), with its sender,
  receiver, time, text, and whether it was delivered, held, waited on a prompt, queued or declined. Entries settled
  more than 30 days ago are dropped at startup. A per-repo view in the window lists them, newest first, and follows
  new ones live. Where it sits and how it looks are settled by a static HTML spike with three or four variants
  (`CLAUDE.md`), together with P8's mark and P5's held message
- [ ] **P8 The card's mark** (brief, decision 7, and *Touchpoints*): a session's card shows a mark when a message was
  delivered to it since it was last selected, cleared on selecting it; a closed session's card shows its queued count.
  Built after 2.14 merges and `main` comes in (*Parallel work*)
- [ ] **P9 `SendMessage` denied** in every session Canopy starts or reopens: a deny rule in its own `--settings`
  (ADR 0003); the user's other Claude Code sessions are untouched
- [ ] **P10 `pnpm e1 checks` gains `inbox-post`** (brief criterion, `CLAUDE.md`: a sprint that depends on a trial adds
  its check): the adapter's post, as shipped, reaches an idle session and starts a turn within 5 s that shows it as
  from another session. It posts to a busy session too and asserts the message was read before the turn ended. A
  changed format gives a FAIL that names what changed. Its fixture is cut from the run and keeps only the fields the
  check reads; unit tests show it fails on each of its causes. Its row goes in the harness README's checks table once
  T1-14 has merged
- [ ] **P11 Docs:** `CLAUDE.md`'s product rules, after T2-26 merges: the rule on Claude Code's files gains the inbox
  (Canopy posts only the messages the trust rule let through, and reads nothing from it), and the session API rule
  allows the `message` tool and says "a session's message reaches a session in another repo only after the user
  confirms it in the window". A dated note in the sessions brief (decisions 3, 6, 7, 11 as built). The README and
  `docs/guide.md` say what messages do, and where to see and confirm them

## Testing

### Automated tests
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] Unit tests in `src/main/messages/` and `src/main/api/`: the trust rule for each case (one repo, another repo,
  *needs you*, not running), with what `message` answers; a held message never posted before *Deliver*; a message
  waiting on a prompt posted once the light leaves *needs you*, and only once; the queue saved and read back across a
  restart; the 30-day pruning leaves queued and held entries; refused calls (unknown receiver, itself, too long, empty)
- [ ] Adapter tests: the post's bytes as P1 measured them, against a real Unix socket; a refused connection leaves the
  message queued; the `SendMessage` deny rule and the `message` allow rule in the session's `--settings`
- [ ] e2e (`messages.spec.ts`, fake `claude`): the fake's inbox, a socket of its own, receives a same-repo message and
  replays the measured turn (its `UserPromptSubmit`); a cross-repo message shows held in the window, and *Deliver*
  posts it; a message to a session on its permission prompt is posted after the prompt is answered; a message to a
  closed session is listed on reopen, and only the chosen ones are posted; the log lists them all; the card's mark
  shows and clears on selection (asserted in the DOM). Each test of a hold is run once with the hold taken out, and
  must fail (`CLAUDE.md`)
- [ ] **Brief criteria** (sessions brief, step 5.6), by P1 then `inbox-post`: idle, a turn within 5 s, as from another
  session; busy, read before the turn ends; on a permission prompt, the prompt not answered and the message delivered
  after the user answers (P1 and the e2e test, since Canopy holds it); after an upgrade, `inbox-post` PASS or a FAIL
  naming the changed format

### Manual verification
- [ ] Two sessions of this repo in worktrees: ask one to tell the other something through Canopy. The other wakes
  with it, says it came from the first session (not from the maintainer), and the repo's log shows it delivered; the
  receiver's card shows the mark until it's selected
- [ ] A session in another repo messages one here: the window shows it held, with sender, receiver and text; *Deliver*
  posts it and the receiver wakes; another one, *Decline*, posts nothing and the log says declined
- [ ] A message to a session waiting on a permission prompt: the prompt stays until the maintainer answers it, then
  the message arrives
- [ ] Close a session, message it, quit and restart Canopy, reopen it: the window asks which waiting messages to
  deliver, and only those arrive
- [ ] In a Canopy session, Claude Code's own `SendMessage` isn't offered

## Parallel work

One of seven worktrees started 2026-12-09, coordinated by the maintainer's planning session (`canopy-b3`): sprints
**2.14 seen-light**, **5.9 plan-init** and **5.6**, tasks **T5-8** (with T5-4), **T2-22**, **T2-26** and **T1-14**.
**This sprint merges last of the batch.** Before its PR is marked ready, `main` comes in with a merge and
`pnpm ci:local` runs again. Workflow changes for coordination (merge order in `/sprint-close`, `/worktree`) are 5.7's,
not this sprint's.

- **Owned here:** `src/main/messages/` (new), the `message` tool and the delivery in `src/main/api/`, ADR 0022,
  `e2e/messages.spec.ts`, the log view and the held-message and reopen dialogs in the renderer.
- **2.14 seen-light merges before this sprint.** It owns `src/renderer/src/model.ts`, `Light.tsx`, `App.tsx` and the
  lights' styles in `styles.css`. P8's card mark is built after bringing `main` in once 2.14 has merged. Until then,
  renderer work stays in new files. 2.14's `e2e/lights-agents.spec.ts` drives the cards; P8 adds a mark beside what it
  asserts and moves nothing, so its tests stand.
- **T2-26 merges before this sprint.** It owns `src/main/agents/claude/statusline.ts`, amends ADR 0011 and edits
  `CLAUDE.md`'s product rule on reading Claude Code's files. This sprint's changes to `src/main/agents/claude/` and to
  that bullet (P11) come after it merges, with `main` brought in.
- **T1-14** owns `tools/e1-harness/README.md`'s checks table; P10's `inbox-post` row is added after it merges.
- **Shared, one block each at the end, commented `sprint 5.6`:** `src/shared/api.ts`, `src/preload/index.ts`,
  `src/main/index.ts`. 5.9 does the same; the second to merge keeps both blocks.
- **Additive only:** `tools/e1-harness/src/checks.ts` (`inbox-post` in a block of its own; 5.9 and 2.14 add there
  too) and `e2e/fake-agent/` (5.9 and 2.14 touch it). The fake replays measured sequences in the measured order.
- **5.4's `e2e/session-api.spec.ts`** (on `main`) asserts the `sessions` tool's answer; P3's saved sessions in that
  answer are this sprint's to fit there. **Its waits for `data-light="idle"` after a turn break once 2.14 merges**
  (coordinator, 2026-12-09): a finished turn's light is no longer `idle`. 2.14 rewrites those waits in the files it
  owns, not in this one: this sprint fixes `session-api.spec.ts`'s waits when it brings `main` in, and every new wait
  it writes uses the light after a turn that 2.14 settles (ask its session, `canopy-2-14-e7`).
- **T5-8, T2-22** touch `src/main/plans/` and the terminal link test, which this sprint doesn't change.

## Open questions

- **Which inbox post Canopy ships**, settled by P1 with the maintainer: without the token (it stays unread, as ADR
  0021 says; may need `crossSessionInbound: accept` in each session's `--settings`, which also accepts the user's
  other sessions), or with it. The token would then be reported at `SessionStart` as the inbox is, and kept in main's
  memory only like the API secret; the docs say it marks a post as the session's own. *Leaning:* whichever delivers
  without Claude Code's approval dialog. With both delivering, without the token.
- **How the receiver sees the sender**, settled by P1: a name field in the post if the format has one, otherwise a
  first line Canopy writes ("From canopy-5.4 (branch …), through Canopy:").
- **A loop guard:** the brief counts on Claude Code's throttling (it queues at most 50 accepted messages) and a success
  measure (no loop past three wakes without a user turn). Canopy builds no guard of its own unless P1 or the e2e work
  shows one is needed.

## Log

- 2026-12-09 — opened; seed: docs/research/briefs/sessions-design-brief.md (the 5.6 row, criteria, touchpoints), in a
  worktree beside 2.14, 5.9, T5-8, T2-22, T2-26 and T1-14, merging last. Claude Code 2.1.340, as 5.4's P0 and e1
  checks measured: no upgrade regression needed first. The docs on cross-session messaging read: the auth line, the
  30-second line timeout, delivery while busy, `crossSessionInbound`, and the `SendMessage` and `ListAgents` deny
  rules. Undocumented: the format after the auth line, a reply, the sender's naming, posts during a prompt. Settled
  (maintainer): the `message` tool runs with no Claude Code prompt; the log keeps 30 days.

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

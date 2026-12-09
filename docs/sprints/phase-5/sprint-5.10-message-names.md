---
sprint: "5.10"
phase: 5
title: One name for a session in messages
status: closed
planned:
opened: 2026-12-09
closed: 2026-12-09
branch: sprint-5.10-message-names
base: main
depends_on: []
touches:
  - src/shared/label.ts
  - src/shared/label.test.ts
  - src/shared/api.ts
  - src/main/index.ts
  - src/main/messages/
  - src/main/agents/adapter.ts
  - src/main/agents/claude/inbox.ts
  - src/main/agents/claude/inbox.test.ts
  - src/main/api/directory.ts
  - src/main/api/tools.ts
  - src/main/api/protocol.test.ts
  - src/renderer/src/model.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/TerminalPane.tsx
  - src/renderer/src/MessagesLog.tsx
  - src/renderer/src/messages-view.ts
  - src/renderer/src/messages-view.test.ts
  - src/renderer/src/styles.css
  - e2e/messages.spec.ts
  - e2e/fake-agent/
  - tools/e1-harness/src/checks-run.ts
  - docs/adr/0022-messages-between-sessions.md
  - docs/research/briefs/sessions-design-brief.md
  - docs/guide.md
issues: []
---

# Sprint 5.10 — One name for a session in messages

- **Phase:** 5 — Plans
- **Artifact:** a session with no name or label is *Session N* everywhere a message names it (the sidebar, the
  *Messages* log, the sessions tool and the receiver's `from-name`), from one rule in `src/shared/`; a message's
  reply line gives the sender's session id, so an answer always reaches it; a session's *Messages* tab shows only that
  session's messages, as a chat, and the repo row's ✉ keeps the repo's whole log.
- **Goal:** a receiver can always answer a message, and the user can tell who sent what to whom.
- **Seed:** [T5-13](../../roadmap.md) (5.6's manual checks, 2026-12-09, maintainer); [ADR
  0022](../../adr/0022-messages-between-sessions.md); [sprint 5.6](sprint-5.6-messages.md)'s spike (P7), which this
  sprint reverses in part.

**Settled at the opening** (maintainer, 2026-12-09):

- **The log's layout is D, chat**, picked from a static page of four variants (today's with the sender bold; a table
  with *Time*/*From*/*To*/*Message*/*Status* headers; a card per message with *From* and *To* labels; chat). In a
  session's tab its own messages are on the right and the others' on the left, oldest first; in the repo's log there
  is no own side, so each bubble is on the left under *From → To*.
- **The window keeps numbering sessions** and tells main: the number goes with the existing `startSession` and
  `reopenSession` requests, checked in main, and main keeps it beside the label. One source, no new call. A saved
  session always has a label from its first prompt, so *Session N* names only a running session before its first
  prompt.
- **A name more than one session has** goes to the one in the sender's own repo when that repo has exactly one;
  otherwise the answer is still "more than one".
- **A session's *Messages* tab shows only its own messages in and out**; the repo row's ✉ keeps the repo's log
  (maintainer, T5-13). This reverses half of 5.6's spike choice (B and C together: the same per-repo log reached two
  ways).

## Plan

- [x] **P1 One name rule, shared.** `shownName()` in `src/shared/label.ts` gives a session's name from what is known of it: its
  Canopy name (`-n`), else its label, else *Session N*. The window's `sessionLabel()` and main's `displayName()` both
  use it, and `session-<8 hex>` is gone. The window sends each session's number with `startSession` and
  `reopenSession` (a whole number ≥ 1, else refused in main); main keeps it in the session directory and in what the
  message center reads. Checkable: a second session in a repo, with no prompt sent, is *Session 2* in the sidebar, in
  the sessions tool, in the log entry of a message it sends, and in the receiver's `from-name` (`Session-2`).
- [x] **P2 The sessions tool names it the same.** A running session with no name or label is listed with
  `label: "Session N"`, the sidebar's label, so the tool's `to` description ("its name, or its label when it has
  none") stays true. Checkable: `api sessions` in the e2e test lists the unnamed session as *Session 2*.
- [x] **P3 `message` finds it by that name.** `to` matches a session's id or the name P1 gives it. When more than one
  running session matches, the one in the sender's repo wins if it is the only match there; otherwise "more than one
  session is named …: give its id". The same for closed sessions. Checkable: unit tests for *Session 2* in two repos
  (the sender's wins), two in the sender's repo (refused), and a label with spaces and `…`.
- [x] **P4 The reply line gives the sender's id.** The receiver reads *(Sent through Canopy by the session
  <name>, repo <repo>, branch <branch>. To answer, use Canopy's message tool with to "<sender's session id>".)*, the
  name as it is shown (one line, not cleaned for the attribute). The wrapper's `from-name` stays cleaned. Checkable:
  a message from a session labelled *Tell the other canopy session through…*, answered with the line's `to`, reaches
  the sender (unit test and e2e).
- [x] **P5 A session's *Messages* tab shows its own messages.** The tab lists only messages from or to that session,
  in and out; the repo row's ✉ lists every message of the repo, as today. Checkable: in the e2e test the tab of a
  session with one of the repo's two messages shows one, and the repo's log two.
- [x] **P6 The log as a chat** (spike D). A session's tab: its sent messages on the right, received ones on the left,
  oldest first, each with the other side's name (its repo when another, and its branch where there's room) and the
  time over the bubble, the status chip under it, and *Deliver* and *Decline* under a held one. The repo's log: every
  bubble on the left under *From → To*. Both open scrolled to the newest message and stay there as one arrives.
  Checkable: in the e2e test the tab's sent message has the right-hand class and the received one doesn't; the newest
  message is in view on opening. Looked at in the hidden built app, with a switch to another session and back.
- [x] **P7 Docs.** ADR 0022 amended (dated): the tab shows one session's messages; `to` takes *Session N* and the
  sender's repo first; the reply line gives the sender's id. A dated note in the sessions brief's 5.6 section. The
  guide's *Messages between sessions* and its *Messages* tab line follow.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:local` (both 2026-12-09, after `main` came in: 846 unit tests, 33 e2e); `pnpm ci:report` on the PR's pushed head
- [x] `label.test.ts`: name, else label, else *Session N*; a number from the window is a whole number from 1
- [x] `center.test.ts`: an unnamed session named *Session N* in its entry and found by it; *Session 2* in two repos
  (the sender's wins) and twice in one (refused); a label with spaces and `…` found by `to`
- [x] `inbox.test.ts`: the reply line gives the sender's id and its name uncleaned; `from-name` still cleaned
- [x] `protocol.test.ts`: an unnamed session listed with `label: "Session 2"`; `messages-view.test.ts`: a session's
  own log
- [x] `e2e/messages.spec.ts`: an unnamed sender shows as *Session 2* in the log; the receiver answers with the reply
  line's `to` and it arrives; the session's tab shows only its messages, sent ones on the right, and counts only its
  held ones; the repo log shows all
- [x] **Each fix run once with it taken out, and failing** (CLAUDE.md): the label-with-`…` reply (P4), the unnamed
  session's name (P1), the tab's filter (P5); the failures recorded in the Log
- [x] `pnpm e1 checks --only inbox-post` once with real `claude` (Haiku): the posted content changed (P4), so the
  receiver still takes it

### Manual verification

In the dev Canopy with `CANOPY_USER_DATA_DIR` set to a temporary folder, beside the maintainer's own Canopy (the exact
steps are given at the close):

- [x] *(deferred to T5-14, on `main`)* In one repo, start two sessions and send no prompt to the second. In the first, with a first prompt with
  spaces long enough that its label ends in `…`, ask Claude to tell *Session 2* something and ask for an answer. The
  second, which has had no prompt of the user's, answers with the reply line's `to`, and the answer arrives with no
  refusal. Passed on `main` (2026-12-10, maintainer, T5-14)
- [x] *(deferred to T5-14, on `main`)* The first's screen shows *Message from @Session-2*; the sidebar, the log and the sessions tool all call the
  second *Session 2*. Passed on `main` (2026-12-10, maintainer, T5-14)
- [x] *(deferred to T5-14, on `main`)* Each session's *Messages* tab shows only its own messages, as a chat (sent on the right); the repo row's ✉
  shows them all. Open another session's tab, then the first's again: each shows its own. Passed on `main` (2026-12-10, maintainer, T5-14)

## Parallel work

- **T4-10** (`task-t4-10-ci-linux-store`, in `~/workspace/canopy-t4-10`) touches only `scripts/ci-report.ts`, its
  test and `scripts/ci-linux/Dockerfile`: no shared files. `pnpm ci:report` runs one at a time on this machine; if
  T4-10 is gating, this sprint waits.
- **Other sprints' tests that drive what this one reshapes:** `canopy.spec.ts` and `session-tabs.spec.ts` assert the
  session's tab names, *Messages* among them; the tab stays, so they need nothing. Only `e2e/messages.spec.ts` opens
  the tab's content, and it is this sprint's.
- New `CanopyApi` calls, if any, go in a 5.10 block at the end of `src/shared/api.ts`, `CHANNELS` and the preload. The
  `number` field on the two start requests is not a new call.
- Roadmap: only 5.10's rows and T5-13's.

## Log

- 2026-12-09 — opened; seed: T5-13 (5.6's manual checks), through the coordinating session. The layout spike (a
  static page of four variants, rendered with Playwright's cached Chromium) and three questions settled at the
  opening, above. 5.6's spike choice of one per-repo log reached two ways is reversed for the session's tab
  (maintainer, T5-13).
- 2026-12-09 — **main** (P1–P4): the rule went into `src/shared/label.ts` beside `labelFromPrompt` (the file the
  window and main already share for a session's label), not a new `session-name.ts`. `StartSessionRequest` and
  `ReopenSessionRequest` carry `number`, checked with `isSessionNumber` in main and kept in the session directory;
  the message center reads it. `sessions` gives a running session with no label `label: "Session N"`. `find()` keeps
  the sender's repo's single match when several repos have one. `AgentMessage.from` gains the sender's `id`, and the
  reply line names it; the sentence names the sender as shown. The e1 harness's post (`checks-run.ts`) gives an id
  too, to compile.
- 2026-12-09 — **each fix taken out once** (CLAUDE.md). Unit: `displayName` back to `session-<8 hex>` failed the
  *Session N* and the two-repos tests; `find()` without the sender's repo failed the two-repos test; the reply line by
  name (and no `from.id`) failed four (the label with `…`, the reply line, the delivery's post). e2e, built each time:
  P1 out failed at `api: message to=Session 2 status=delivered`; P4 out at `reply-to: <sender's id>`; P5 out (the tab
  given the repo's log) at the tab's count of 2. Each passes with its fix.
- 2026-12-09 — **the fake `claude`**: its `api` split its arguments at spaces, so `{"to":"Session 2",…}` broke; it now
  takes the rest of the line. It prints each session's `label` in `api sessions`, and after a message's preview a
  `reply-to:` line with the reply line's address, which the real one reads in the prompt and this one can't (marked as
  not Claude Code's screen in its comment).
- 2026-12-09 — **the window** (P5, P6): `MessagesLog` as a chat, oldest first, scrolled to the newest when one arrives;
  the tab given `sessionLog()`, the repo row's ✉ `repoLog()`. Found looking at the hidden built app: the tab's red count
  was still the repo's held count, so a session's tab showed **1** for a message it doesn't list; it now counts the
  session's own held messages (e2e asserts s1's none and s2's one). A click on a session opens its *Claude* tab (T2-27),
  so the switch-and-back check reopens *Messages*; the manual check's wording follows. Screenshots: each session's tab
  and the repo's log, with a held message from another repo; the first look ran on a stale `out/` from a
  fix-taken-out build (the tab showed the repo's three), and was right once rebuilt.
- 2026-12-09 — **`pnpm e1 checks --only inbox-post`**, real `claude` 2.1.341 (Haiku): PASS, all five (idle turn in
  108 ms, the wrapper unchanged, *Message from @canopy-e1-sender*, a busy session reads it, held through a permission
  prompt). `~/.claude.json`'s keys hashed before and after: the same keys; counters, caches, tips and `projects`
  changed, as in 5.6's run.
- 2026-12-09 — P7: ADR 0022 amended (dated), a dated note in the sessions brief, and the guide's *Messages* lines.
- 2026-12-09 — `pnpm ci:local` passed (845 unit tests, 33 e2e). The manual checks run once everything is on `main`
  (maintainer): a task at the close, as 5.9's T5-12.
- 2026-12-09 — **close**: `main` merged in (T4-10, #56; no conflict). The open question settled (maintainer): a log
  entry keeps the name it was sent under, as a record; reopened only if it confuses in use.

## Close

- **Outcome:** a session with no name or label is *Session N* everywhere a message names it, from `shownName()` in
  `src/shared/label.ts`: the sidebar, the log, the sessions tool's `label`, `to` and the `from-name`; the window sends
  its number with the start request. A message's reply line gives the sender's session id, so an answer reaches a
  sender whatever its label; a name several repos share goes to the sender's repo first. A session's *Messages* tab
  shows and counts only its own messages, as a chat (spike D); the repo row's ✉ keeps the repo's log. ADR 0022
  amended. Branch `sprint-5.10-message-names`.
- **Tests:** `pnpm check` and `pnpm ci:local` pass, before `main` came in (845 unit tests, 33 e2e) and after (846, 33); each
  fix taken out once failed its unit and e2e tests (Log); `pnpm e1 checks --only inbox-post` PASS on 2.1.341.
  `pnpm ci:report` on [#57](https://github.com/eyalalon171/canopy/pull/57)'s head `da5a1b6`: `ci:local (macOS)` pass
  (3m03s), `ci:local (Linux)` pass (1m28s).
- **Manual verification:** deferred to after the merge (maintainer): T5-14, run on `main`.
- **ADRs written:** none new; ADR 0022 amended (dated).
- **Retro:** the spike settled the layout in one question of four variants, as CLAUDE.md asks. Two surprises, kept in
  the Log only (maintainer): the first look at the built app ran on a stale `out/` from a fix-taken-out e2e run, and
  showed a bug that wasn't there until rebuilt; `git stash` was refused in auto mode, so the hand-split names commit
  was checked by typechecking the index exported to the scratchpad. The tab's red count, still the repo's, was found
  only by looking at the built app.
- **Deferred:** the manual checks → T5-14. The open question (a log entry's old name) settled as a record, not
  deferred.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 5.10 message-names (Execution queue, Phase 5 table)
    change: 🟢
    rationale: closed; P1–P7 done
  - action: reshape
    target: T5-13
    change: 🟢 sprint 5.10
    rationale: built by this sprint
  - action: add
    target: T5-14
    change: run 5.10's manual checks once it's on main
    rationale: the maintainer runs them on main after the merge
  ```
- **Next hint:** none.

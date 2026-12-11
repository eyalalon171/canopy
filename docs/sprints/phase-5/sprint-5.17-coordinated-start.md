---
sprint: "5.17"
phase: 5
title: Coordinated start — one ask per batch, and each session gets to work
status: closed
planned: 2026-12-11
opened: 2026-12-11
closed: 2026-12-11
branch: sprint-5.17-coordinated-start
base: main
depends_on: []
touches:
  - src/main/api/action-tools.ts
  - src/main/asks/
  - src/main/main-starts.ts
  - src/main/sessions.ts
  - src/main/worktrees.ts
  - src/main/shells.ts
  - src/main/plans/start.ts
  - src/main/agents/claude/index.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/asks.ts
  - src/shared/plan.ts
  - src/preload/index.ts
  - src/renderer/src/AskBar.tsx
  - src/renderer/src/ShellPane.tsx
  - src/renderer/src/ShellPanel.tsx
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/styles.css
  - e2e/fake-agent/claude
  - e2e/session-actions.spec.ts
  - e2e/coordinated-start.spec.ts
  - tools/e1-harness/
  - docs/adr/0021-session-api.md
  - docs/adr/0009-creating-worktrees.md
  - docs/research/briefs/plans-design-brief.md
  - docs/guide.md
  - src/main/api/protocol.ts
  - e2e/app.ts
  - e2e/plans.spec.ts
  - CLAUDE.md
  - .claude/commands/sprint-close.md
  - plugin/skills/sprint-close/SKILL.md
issues: []
---

# Sprint 5.17 — Coordinated start — one ask per batch, and each session gets to work

- **Phase:** 5 — Plans
- **Artifact:**
  - A lead asks once for a batch of sessions, each with where it runs, its branch and its first command. The user
    confirms them all with one *Confirm*, and can untick any row first. After the merges, one ask removes several
    merged worktrees, and one ends several sessions, each confirmed once.
  - Each confirmed session's first command is **sent**, not only typed, once Claude is ready and the worktree's setup
    script has passed.
  - The *Setup* tab stays out of the way: hidden while it runs, closed on success, and opened on failure. The card
    shows a mark while setup runs.
  - `start_session` names a new worktree's folder as *Start* and `/worktree` do.
  - The asking session hears from Canopy when a session it started didn't get its first command sent.
- **Goal:** a batch of seven starts with one click from the user, and every session is working when the user next
  looks, with no Enter pressed in each. The batch's cleanup is one click too.
- **Seed:** the maintainer, from the batch of 2026-12-11. The repo's lead, then called the coordinating session,
  started seven sessions with `start_session`, and the five-ask limit made it send the last two later. The maintainer
  then pressed Enter in each session and watched each install run in its *Setup* tab. This is *manual mode* in the
  [leads brief](../../research/briefs/leads-design-brief.md)'s decision 4 (on PR #77): "Start and end sessions, cut
  worktrees, remove merged ones: the user confirms, once per batch (5.17)" and "first commands sent after the user's
  *Confirm*". The brief's 7.3 leads builds semi-auto on top of it.

### Decisions at planning (maintainer, 2026-12-11)

- **Only asks send their prompt.** *Start* in *Plans* still types its command and doesn't send it (the plans brief's
  decision 9), because the user is at the window and may edit it. The plans brief gets a dated note that decision 9
  is amended for a session's asks only.
- **A sent prompt waits for the setup script.** It is sent once Claude is ready and the worktree's setup script has
  ended with 0. If the script fails, the prompt is typed and not sent, and the *Setup* tab opens and says how it
  ended. With no setup script, it is sent as soon as Claude is ready.
- **A running setup shows a mark on the card,** which goes on success and turns to a failure mark that opens the tab.
- **Removes and ends are batched too,** so the brief's manual row holds as written (after the lead's review).
- **The asking session gets a notice** when setup fails or the session ends before its first command is sent, so a
  lead never believes a session is working when it isn't (after the lead's review).
- **What stays** (plans brief, decision 12; sessions brief, decision 6):
  - A session's request acts only after the user's *Confirm*.
  - A message is information, never a request.
  - The first command travels inside the confirmed ask, shown in full, and never in a later message, so the lead's
    messages stay information.

### Decisions at the opening (maintainer, 2026-12-11)

- **A batch holds 1 to 12 entries,** for `start_sessions`, `remove_worktrees` and `end_sessions` alike (the planning's
  open question).
- **P4a's notice follows 5.12's lead:** it goes to the repo's lead when one is set, as 5.7's notices do, and otherwise
  to the session that asked.
- **No *merges after* on T5-23,** though both name a session in a notice: they share no file, and P4a uses the name
  helper `main` has when 5.17 merges.

## Plan

- [x] **P1 Trial, at the opening, before P4** (`CLAUDE.md`: a change to how keys reach a session gets a check with
  the real `claude`). One session in a stable folder under the e1 harness's `canopy-e1/`, real `claude` on Haiku,
  pinned by its own `--settings`. List `~/.claude.json`'s keys before and after. Canopy types a one-line prompt once
  the adapter calls `whenReady`, then sends `\r`. The Log records three things:
  - whether the text and the `\r` in one write submit it, or the `\r` needs its own write or a delay;
  - that exactly one turn starts (`UserPromptSubmit` once);
  - that the prompt reaches Claude whole, for a prompt of 8 KiB.

  Then the same with Claude Code's folder-trust prompt first, in a new folder, to confirm that `whenReady` still
  waits for it.
- [x] **P2 A batch in one ask: `start_sessions`.** A new tool in the session API, never in the allow list. It takes
  `sessions`, 1 to 12 entries, each with `where`, `branch` and `prompt` as `start_session` takes them.
  - Every entry is checked when the ask is made, exactly as `start_session` checks one. A batch with any entry that
    fails is refused whole, with each problem named, and nothing is made.
  - The ask counts as one of the session's five waiting asks.
  - `start_session` stays as it is, the same as a batch of one.
- [x] **P3 The batch's confirm in the top bar.** The ask shows one row per entry: the repo, where it runs (folder,
  new branch or existing worktree), the branch and folder, and the first command in full, which unfolds when long.
  Each row has a tick, on by default. *Confirm* starts the ticked rows, and *Decline* starts none.
  - Each ticked row is checked again at *Confirm*, as `start_session`'s is. A row that fails no longer stops the
    others.
  - The reply to the asking session lists each row as *started* (with its session's id and name), *unticked by the
    user* or *failed: <why>*.
  - A declined or unticked row leaves no worktree, branch or session behind (the plans brief's criterion).
- [x] **P4 The first command is sent.** For a session started from an ask (`start_session` or `start_sessions`)
  with a prompt, main types the prompt and sends it, as P1 found, once `whenReady` has fired and the session's setup
  script (if it runs one) has ended with 0.
  - If the setup script fails, the prompt is typed and not sent.
  - If the session ends first, nothing is typed.
  - The ask's text says "sent once Claude is ready" in place of "typed and not sent", and the tool's description
    says the same.
  - **Every prompt main types goes in pieces** (P1; maintainer, 2026-12-11): 128 characters 10 ms apart, through the
    adapter's `typePrompt`, so it lands as typed text and never as a paste. That covers an ask's sent prompt and the
    typed-not-sent ones (*Start*'s, 5.14's in an added worktree, plan-init's, `start_session`'s without a send).
  - A prompt is still one line of at most 8 KiB, with no control characters. Multi-line first commands are out of
    scope. 7.2 builds multi-line typing for a card's prompt, which an ask could reuse later.
- [x] **P4a A notice when the first command isn't sent.** When a session started from an ask with a prompt has its
  setup fail, or ends before its prompt is sent, Canopy sends a notice signed *Canopy*, as 5.7's notices are. It goes
  to the repo's lead when one is set (5.12's `coordinatorOf`, read and not changed), naming the session that asked,
  and otherwise to the session that asked. The notice names the session, its folder and what happened ("setup failed in `<folder>` with exit
  code 1; its first command was typed, not sent", or "ended before its first command was sent"). A session asked for
  in a batch is named as its row. No notice goes when the prompt is sent.
- [x] **P5 The *Setup* tab stays out of the way** (`ShellPane.tsx`, `ShellPanel.tsx`).
  - The setup script still runs in its tab, but the shell panel doesn't open for it, and if it's open, the tab isn't
    selected.
  - On exit 0 the tab closes itself and the panel stays as the user left it.
  - On a non-zero exit, or a script that couldn't start, the panel opens on the *Setup* tab. The tab stays, says how
    it ended (as today), and takes no more keys.
  - Applies to every setup run: from an ask, *Start* in *Plans*, the *New session* dialog, or an added worktree's
    session.
- [x] **P6 The card's setup mark.** While a session's setup script runs, its card shows a small *setting up* mark
  with a tooltip that names the script. On success the mark goes. On failure it becomes a *setup failed* mark, and a
  click opens the *Setup* tab. A sent prompt that waits on the setup says so in the same tooltip ("its first command
  is sent when setup finishes").
- [x] **P7 One folder rule for new worktrees** (ADR 0009). `start_session`'s and `start_sessions`'
  `new_worktree` name the folder `<repo>-<id in lower case>` when the branch is a plan item's branch, as the plan
  format names them (`sprint-5.12-…` → `canopy-5.12`, `task-t5-19-…` → `canopy-t5-19`), with the item's key for a
  keyed plan as *Start* does. Any other branch keeps `<repo>-<branch>`. The rule is shared with *Start*'s
  `itemFolderName` (`src/main/plans/start.ts`), not copied, so 5.15's deeper ids follow it
  (`sprint-2.4.1-x` → `<repo>-2.4.1`).
- [x] **P7a Batched removes and ends: `remove_worktrees` and `end_sessions`.** Two new tools in the session API, never
  in the allow list, beside `remove_worktree` and `end_session`, which stay as batches of one. Each takes 1 to 12
  entries: branches of the caller's repo's linked worktrees, or sessions as `end_session` names them.
  - Every entry is checked when the ask is made, exactly as the single tool checks it. For a removal that means ADR
    0005's safe case only: nothing uncommitted, the branch merged, nothing ignored beyond the rebuildable. A batch
    with any entry that fails is refused whole, with each problem named.
  - The ask counts as one of the five, and shows one row per entry with a tick, on by default. Each removal row
    also has its own *Delete the branch* tick, off by default, as `remove_worktree` has.
  - *Confirm* checks each ticked row again and acts on the rows that pass. Removing a worktree ends the sessions
    running there, as today, and never uses `--force` or `git branch -D`.
  - The reply lists each row's outcome, as P3's does.
- [x] **P8 `pnpm e1 checks` gains `prompt-sent`** (`CLAUDE.md`: once a sprint depends on a trial, it adds a check).
  It covers P1's typing and send on the real `claude`, one turn started, and the fixture is cut from P1's run,
  keeping only the fields the code reads. The fake `claude` replays the measured order, so the e2e test meets what
  the real one does.
- [x] **P9 ADRs, briefs and the guide.**
  - **ADR 0021** is amended for `start_sessions` and the sent first command.
  - **ADR 0009** is amended for P7's folder rule.
  - **The plans brief** gets the dated note above.
  - **The guide's** *Asks* section shows a batch's confirm and the *Setup* tab's new behaviour.

## Testing

### Automated tests
- [x] `pnpm check` passes locally, and `pnpm ci:report` passes on the sprint PR's pushed head
- [x] P2: `start_sessions` refuses 0 and 13 entries, and a batch with one bad entry, naming each problem with nothing
  made. A batch counts as one of the five asks
- [x] P3: *Confirm* with one row unticked starts the others, and the reply lists each row's outcome. A row whose
  branch was taken between ask and *Confirm* fails alone
- [x] P4: `typePrompt` types in 128-character pieces 10 ms apart and stops when the session is gone (unit test). A
  session from an ask with a prompt gets the text and the send in the measured order after `whenReady`,
  and only after its setup script's exit 0. A failed setup types it without sending. *Start* in *Plans* still types
  without sending (a test that fails if it sends)
- [x] P5/P6: the setup tab isn't selected while running, closes on exit 0, and opens on exit 1. The card's mark
  follows the script
- [x] P7: `start_session` on `task-t5-19-unique-names` makes `<repo>-t5-19`, on `sprint-5.12-batch-coordination`
  `<repo>-5.12`, on `sprint-2.4.1-x` (5.15's deep id) `<repo>-2.4.1`, and on `feat/login` `<repo>-feat-login`
- [x] P4a: a failed setup, and a session ended before its prompt is sent, each send the asking session one notice
  naming the session and folder; with a lead set, the lead gets it instead, naming the asker. A sent prompt sends none
- [x] P7a: `remove_worktrees` refuses a batch with one unmerged or dirty worktree, naming it, with nothing removed.
  *Confirm* with one row unticked removes the others without `--force`, and deletes a branch only where its own tick
  was on. `end_sessions` ends the ticked sessions only
- [x] e2e (`e2e/coordinated-start.spec.ts`, fake `claude` with a setup script): a session asks for a batch of three.
  The top bar shows one ask with three rows. One row unticked, *Confirm* starts two. Each starts a turn by itself (its
  light goes *working* with no key pressed), and neither *Setup* tab is shown once its script passed. The test is
  run once with P4's send taken out, and must fail (`CLAUDE.md`)
- [x] P8: `pnpm e1 checks` passes `prompt-sent`, and its replay test passes on the fixture

### Manual verification
- [ ] The maintainer has a session ask for a batch of seven sessions in new worktrees, each with a first command.
  It's one ask, and one *Confirm* gets seven sessions working, with no Enter pressed and no *Setup* tab in the way
  (the seed's case)
- [ ] In a repo whose setup script fails, the session's prompt is typed and not sent, the *Setup* tab opens with its
  exit code, and the card shows *setup failed*
- [ ] *Start* in *Plans* still types its command and waits for Enter
- [ ] After the batch's branches merge, the maintainer has the session ask to remove their worktrees in one
  `remove_worktrees`. One *Confirm* removes them, and a dirty one, if any, is refused by name before anything is
  removed
- [ ] The worktree folders from the batch are named `<repo>-<id>`, as *Start* names them

**Deferred** until 5.17, T5-23 and 5.16 are all on `main`, and run together in one build of it (maintainer,
2026-12-11, the batch rule in `CLAUDE.md`): T5-24.

## Parallel work

5.12 (#81) and 5.15 (#80) merged before the opening, so P7 builds on 5.15's `branchItem` and deep ids as merged, and
`e2e/session-actions.spec.ts`'s asks tests are rewritten here. The batch beside 5.17, each in its own worktree:

- **5.16 one-workflow** changes `.claude/commands/`, `plugin/`, `CLAUDE.md` and the workflow docs. No shared file.
  If it merges first, this sprint's close runs its steps from the plugin's skills.
- **T5-20 merge-after-ids** changes `#resolve` in `src/main/batch/service.ts`. No shared file. P4a reads
  `coordinatorOf` from that file and doesn't change it.
- **T5-23 lead-names** changes how an unnamed session is named in Canopy's notices (`src/main/batch/service.ts`,
  and the name helpers it uses). No shared file, and no *merges after* (maintainer). P4a names sessions with
  whatever helper `main` has, and the trial merge before 5.17's merge shows whether T5-23 changed it.
- **At the close (2026-12-11):** T5-20 merged (#82) and was brought in, with no conflict. The order is now 5.17,
  T5-23, 5.16 (the lead): T5-23 edits `model.ts`, `App.tsx` and `e2e/session-actions.spec.ts` for a card's name,
  where 5.17 changed `withSetupTab`, the `shellExited` and `shellFailed` cases, the card's setup mark (after the lead's
  mark) and the first `start_session` test. The retro's lessons edit `CLAUDE.md` (the session API's product rule),
  `.claude/commands/sprint-close.md` and `plugin/skills/sprint-close/SKILL.md` (step 3), which 5.16 also changes: its
  merge keeps both. The close adds task rows T1-17 and T5-24; 5.16's close picks its own ids after them.
- **Next:** 7.3 leads (the leads brief, PR #77) builds semi-auto on P2–P4 and P7a: a lead's batch acts without the
  confirm, and the user is told, with one click back to manual. Nothing in 5.17 should make *Confirm* hard to skip
  per mode later. The confirm is a step before the same action, not part of it. **8.2 create** (planned) puts branch
  folders inside a created project, and builds on P7's single rule.

## Log

- 2026-12-11 — planned; seed: the maintainer's notes from the batch of 2026-12-11, through the repo's lead,
  and the leads brief's manual mode (PR #77). *Start* in *Plans* stays typed, a sent prompt waits for setup, and a
  setup mark goes on the card (maintainer).
- 2026-12-11 — reviewed by the repo's lead against the leads brief: removes and ends batched (P7a) and a notice when
  a first command isn't sent (P4a), both chosen by the maintainer; 5.15 named in *Parallel work*, with a deep-id test
  for P7; T5-19 dropped from *Parallel work* (merged, #74).
- 2026-12-11 — opened (planned 2026-12-11) in its own worktree, beside 5.16, T5-20 and T5-23. 5.12 and 5.15 are
  merged. A batch holds up to 12, P4a's notice goes to the repo's lead when one is set, and there's no *merges after*
  (maintainer). `touches` gains `src/main/shells.ts` (setup's exit reaches P4) and `src/shared/plan.ts` (P7's
  `branchItem`).
- 2026-12-11 — P1 trial on Claude Code 2.1.345, Haiku, in the scenario folder `canopy-e1/check-prompt-sent`
  (`pnpm e1 checks --only prompt-sent,ready`). Prompts were written on the registry entry's first status, as
  `whenReady` fires.
  - **Enter:** text and `\r` in one write submit it, as do `\r` as its own write and `\r` 200 ms later. Each form
    started exactly one turn (`UserPromptSubmit` once), 75–264 ms after the write.
  - **8 KiB written at once doesn't arrive as typed.** The terminal hands it over in reads of about 1 KiB. Claude Code
    takes each read as a paste and wraps it in `<pasted_content id="…">`, so the prompt reached Claude as seven or
    eight pasted blocks plus a plain 16-character tail. The pieces joined are the text exactly. But Claude treats
    pasted text as material and not the user's words, and here the user's "own words" would be the tail.
  - **Where a paste starts** (typed, never sent, no tokens): one write of 800 characters stays plain text, and 1,000
    becomes `[Pasted text #1]`. 64-character writes with no pause still merge into a paste. With 5 ms between
    64-character writes, or 10 ms between 256-character ones, 8 KiB stays plain.
  - **So main types in pieces:** 128 characters 10 ms apart, then `\r` 10 ms later. That's
    `src/main/agents/claude/typing.ts`, import-free, which the harness runs as shipped. With it, `prompt-sent` passed:
    the short prompt and the 8 KiB one each submitted once and arrived whole as plain text, the long one in 829 ms.
  - **Trust:** `ready-after-trust` passed on 2.1.345. The fresh folder showed the trust prompt, the registry entry
    stayed missing under it, typed text was dropped, and the entry appeared 40 ms after the input box. So `whenReady`
    still waits for the trust prompt.
  - **`~/.claude.json`:** the same top-level keys before and after. `projects` gained the scenario's own stable
    folder, trusted on its first run like every scenario's, so a rerun adds nothing.
- 2026-12-11 — every prompt main types goes in pieces, sent or not, so a long `start_session` prompt no longer lands
  in the box as a paste (maintainer, after P1).
- 2026-12-11 — P2–P4a and P7–P7a built. `start_sessions`, `remove_worktrees` and `end_sessions` share the single
  tools' checks (`checkStart`, `checkRemove`), so a row is checked as one ask would be, at the ask and again at
  *Confirm*. Duplicates in a batch (one branch, folder, worktree or session twice) are refused at the ask. A start's
  outcome now comes back from the window through main's ticket (`MainStarts.outcome`), so a row says *started* only
  once the session runs. The first command waits on `FirstCommands`, which joins the adapter's `whenReady` with
  the setup shell's exit; a signalled exit counts as a failure. The notice's routing (lead, else asker) is
  `firstCommandMessage`, unit-tested. P7's rule is `branchFolderName`, built on 5.15's `branchItem`.
- 2026-12-11 — P5–P6: the *Setup* tab is added without touching the panel; exit 0 removes it, a failure or a script
  that couldn't start (*Setup · didn’t start*) opens the panel on it. The card's mark is a button on a line of its own,
  as 5.12's lead mark is; its tooltip names the script and, when a first command waits, says so. The start result
  gained `sendsAfterSetup` (a new field, so nothing on another branch changes meaning). 5.2's model tests and
  `e2e/plans.spec.ts`'s *Setup · done* check were rewritten: the script now leaves a file to show it ran.
- 2026-12-11 — e2e: `coordinated-start.spec.ts` passes, and fails with P4's send taken out (the light never goes
  *working*), as does 5.11's rewritten `start_session` test. The fake `claude` needed no change: typed pieces and a
  separate `\r` reach its line reader as one line, as they reach Claude Code as one prompt. It shows a message's
  first line only, as Claude Code's preview does, so the test reads the row outcomes from `messages.json`. Looked at
  in the built app (hidden window, own data): the ask's rows, an unticked row struck through, *Confirm 2 of 3*, a long
  first command folded and unfolded, *⚙ setting up* on two cards with the panel shut, *⚠ setup failed* with the panel
  open on *Setup · exit 1*. Unfolding first showed the start twice; fixed.
- 2026-12-11 — closed. The close's drift check named the three batch tools in the session API's `initialize`
  instructions and `CLAUDE.md`'s rule; reading each ticked Testing item clause by clause found P2's "one of the five
  asks" untested, and its new test a fixed ask id in the test's own world. `pnpm ci:local` failed once on T1-16's
  race test (T1-17), then passed.

## Close

- **Outcome:** a session asks for a batch in one ask: `start_sessions`, `remove_worktrees` and `end_sessions`, 1 to
  12 entries each, checked whole at the ask and row by row at *Confirm*, with a tick per row and one *Confirm N of M*;
  the notice lists every row's outcome. An ask's first command is sent once Claude is ready and the worktree's setup
  script passed (`src/main/asks/first-command.ts`), typed and not sent when the setup fails, with a notice to the
  repo's lead, else the asker. Every prompt main types goes in 128-character pieces (`src/main/agents/claude/typing.ts`).
  The *Setup* tab runs out of the way, closes on success and opens on a failure; the card shows *⚙ setting up*, then
  *⚠ setup failed*. A new worktree from an ask on a plan item's branch is named `<repo>-<id>`, as *Start* names it.
  `pnpm e1 checks` gains `prompt-sent`. PR: [#83](https://github.com/eyalalon171/canopy/pull/83).
- **Tests:** `pnpm check` passed after `main` (T5-20) came in: 100 files, 1,127 tests; the full `pnpm e2e` passed
  before it (48 specs, `e2e/coordinated-start.spec.ts` new), and the new spec and 5.11's rewritten `start_session`
  test failed with P4's send taken out. `pnpm e1 checks --only prompt-sent,ready` PASS on Claude Code 2.1.345. The
  first `pnpm ci:local` at the close failed on one unit test that isn't 5.17's, T1-16's race test (`#76`), whose
  child's exit won the race (T1-17). The rerun passed: `pnpm ci:local` exit 0, 100 files and 1,128 tests, 48 e2e
  specs. `pnpm ci:report` on the PR's head `b7f5782` ([#83](https://github.com/eyalalon171/canopy/pull/83)): `ci:local (macOS)` passed
  (`pnpm ci:local`, 5m07s, 100 files and 1,128 tests, 48 e2e specs), `ci:local (Linux)` passed (`pnpm check`, 2m03s,
  Docker amd64).
- **Manual verification:** deferred until 5.17, T5-23 and 5.16 are all on `main` (maintainer, 2026-12-11), as T5-24.
- **ADRs written:** none new. Amended: [0021](../../adr/0021-session-api.md) (the batch tools, the sent first
  command, typing in pieces), [0009](../../adr/0009-creating-worktrees.md) (one folder rule, the *Setup* tab out of
  the way). The plans brief's decision 9 has a dated note: amended for asks only.
- **Retro:**
  - *Surprised us:* P1's trial found one write over about 800 characters reaches Claude Code as a paste (8 KiB became
    eight `<pasted_content>` blocks), so typing in pieces covers every prompt main types, not only a sent one; the
    close's drift check found the session API's `initialize` instructions and `CLAUDE.md`'s rule naming none of the
    three new tools; two ticked Testing clauses had no test (P2's "one of the five asks", P4a's lead), and the first
    found a fixed ask id in the test's own world; the look in the built app caught an unfolded first command shown
    twice, which the e2e passed.
  - *Made durable:* **a new session-API tool is named in the `initialize` instructions and in `CLAUDE.md`'s rule by
    the sprint that adds it** (`CLAUDE.md`); **a ticked Testing item names a test for each of its clauses**
    (`/sprint-close` step 3 and the plugin's `sprint-close`); **an e2e test of a notice with several lines reads it
    from `messages.json`**, since the fake shows a message's first line, as Claude Code does (`e2e/app.ts`).
- **Deferred:**
  - Manual verification → T5-24 (Phase 5 Tasks).
  - T1-16's race test fails when the exit wins under load → T1-17 (Phase 1 Tasks).
  - Multi-line first commands → 7.2, as planned.
- **Deviations:**
  ```yaml
  - action: add
    target: Phase 5 Tasks
    change: T5-24 run 5.17's manual checks once the batch (5.17, T5-23, 5.16) is on main
    rationale: the maintainer deferred them under the batch rule, to run in one build of main
  - action: add
    target: Phase 1 Tasks
    change: T1-17 T1-16's race test fails when the child's exit wins the race
    rationale: it failed 5.17's first ci:local at the close, unrelated to 5.17 (maintainer)
  ```
- **Next hint:** 7.3 leads lets a lead's batch skip *Confirm*: the batch tools' `act` is the same action after the
  ask, so semi-auto calls it without the ask; the first command's send and the lead's notice need no change.

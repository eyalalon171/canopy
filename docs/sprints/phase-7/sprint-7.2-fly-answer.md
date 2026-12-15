---
sprint: "7.2"
phase: 7
title: Fly — answer every session in place
status: closed
planned: 2026-12-10
opened: 2026-12-15
closed: 2026-12-15
branch: sprint-7.2-fly-answer
base: main
depends_on: ["7.1", "7.7"]
touches:
  - src/main/fly/queue.ts
  - src/main/fly/answers.ts
  - src/main/fly/ipc.ts
  - src/main/agents/claude/hooks.ts
  - src/main/agents/claude/commands.ts
  - src/main/agents/claude/index.ts
  - src/main/agents/claude/answers.ts
  - src/main/agents/claude/typing.ts
  - src/main/agents/adapter.ts
  - src/main/hook-listener.ts
  - src/main/api/protocol.ts
  - src/main/pty-session.ts
  - src/main/sessions.ts
  - src/main/index.ts
  - src/shared/api.ts
  - src/shared/fly.ts
  - src/preload/index.ts
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - e2e/fake-agent/claude
  - e2e/fly.spec.ts
  - tools/e1-harness/src/hooks-config.ts
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/checks-run.ts
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0006-hook-transport.md
  - docs/adr/0021-session-api.md
  - docs/research/briefs/fly-design-brief.md
  - docs/guide.md
  - CLAUDE.md
issues: []
---

# Sprint 7.2 — Fly — answer every session in place

- **Phase:** 7 — Fly
- **Artifact:** Fly's cards answer Claude's dialogs in place, each by a hook's reply. A permission prompt gets allow,
  deny and its session-scoped rules. A question gets its options and a typed answer. A plan approval gets the choices a
  hook can give. A *turn ended* card takes the next prompt, sent the way the opening trial decides. Every answer is
  matched to the request it was given for, and refused once that request is gone. Its own ADR and `pnpm e1 checks`
  cover it.
- **Goal:** the maintainer answers every session from Fly without looking for the session that waits (the Fly brief's
  *Done when*).
- **Seed:** the [Fly brief](../../research/briefs/fly-design-brief.md): decisions 4–6 as amended on 2026-12-13, its
  accepted defaults (the race rule, matching each answer to its request), its pre-registered criteria for 7.2, its
  *Touchpoints*, and its dated notes: the hook trial of 2026-12-11 and 7.1's re-run of it.

### Decisions at planning (maintainer, 2026-12-10; amended 2026-12-13)

- **A question card offers a typed answer** beside its options, as the terminal does, if the opening trial shows
  `updatedInput.answers` carries free text. If it doesn't, the card offers *Open* for a typed answer.
- **A prompt from a card is multi-line, at most 8 KiB.** Shift+Enter adds a line and Enter sends, the same cap as
  5.11's `start_session`.
- **A permission card offers Allow, Deny and the session's rules** (2026-12-13). It offers *Allow*, *Deny*, and each
  of the request's `permission_suggestions` as *Allow, and don't ask again this session: <rule>*. The hook applies each
  in the session's scope, as the trial measured. The terminal's own choices differ (*Yes, and always allow access to
  the folder from this project*, *Yes, and switch to auto mode*), so they stay behind *Open*. No card switches a session
  to auto mode: a session's permission mode is 7.5's, per project. The Fly brief's decision 6 is amended to say so.
- **How a card's prompt reaches the session is decided by a trial at the opening** (2026-12-13, P1). The send path
  that pressed Enter by machine was removed (T5-55). 5.21 made it unused when an ask's first command became `claude`'s
  own prompt argument, which works at launch only. T5-50's lost Enter came right after `claude` started, before its
  input box was ready. A card's prompt goes to a session whose turn ended and whose input box has long been up, a case
  never measured. A message through the inbox isn't a way: it arrives as from another session, and a message is
  information, not the user's prompt (ADR 0022).
- **Canopy's items are not this sprint's.** 7.1 answers them through 5.25's `WaitingPanel`. Claude's dialog cards are
  never drawn in its *CANOPY* frame, which says that Canopy itself asks.

### How each kind is answered (the Fly brief's note of 2026-12-11; re-run by 7.1's P2)

Rule (b) held for every kind tried on Claude Code 2.1.345. The terminal showed the dialog while the hook waited, and
an answer typed there won over the hook's later reply. So each kind is answered by **a hook's reply**:

- **A permission prompt:** `PermissionRequest`'s `allow` or `deny`, and `allow` with the chosen suggestion in
  `updatedPermissions`.
- **A question:** `PermissionRequest` for `AskUserQuestion`, `allow` with `updatedInput` (the questions plus
  `answers`, each question to its label).
- **A plan approval:** `ExitPlanMode`'s `PermissionRequest`, `allow` with the input as given (approve, the mode from
  `plan` to `default`). Its other choices are tried at the opening (P1).

No kind needs measured keys. If 7.1's re-run or P1 finds a kind or a choice a hook no longer answers, it gets *Open*
only, and its keys become a follow-up sprint after a trial; this sprint types no answer keys.

## Plan

- [x] **P1 Trials, at the opening,** in one session pinned by its own `--settings` under `canopy-e1/`, real `claude`,
  `~/.claude.json`'s keys listed before and after (`CLAUDE.md`). Each result goes in the Log, and the verdicts into the
  Fly brief as a dated note:
  - (a) **A card's prompt:** after a turn ended and the session sat idle at least 5 s, the text pasted and Enter
    pressed by machine, 20 times, short and multi-line texts. Each try's `UserPromptSubmit` is matched to the text.
    Then the confirmed send (below) on the same 20. The maintainer picks the send from the counts:
    - **confirmed send:** paste, Enter, then wait for `UserPromptSubmit` carrying the text. With none in 2 s, Enter
      once more. With none again, the card says *typed, not sent* and offers *Open*;
    - **typed unsent:** Fly pastes the text and the user presses Enter in the terminal, through *Open*. The Fly brief's
      decision 5 is amended.
  - (b) **The answer's transport:** a synchronous hook that waits for main's reply. It is tried two ways, and the
    answering ADR records the pick:
    - over the hook socket, made two-way for this hook only (ADR 0006 amended);
    - through the session API's socket (ADR 0021), whose caller is the session its secret names.

    Each must reply within the hook's timeout, and return at once with no decision when Canopy isn't listening. No
    process but the session's own hook may take a reply meant for it.
  - (c) **A plan approval's other choices:** whether a hook's reply can give each (keep planning with feedback, and
    approve with edits accepted for the session), in the session's scope. A choice that switches to auto or bypass
    mode isn't offered (*Decisions at planning*).
  - (d) **A typed answer:** whether `updatedInput.answers` takes free text for a question, as the terminal's *Other*
    does.
- [x] **P2 Answers in the Claude adapter** (ADR 0004). The dialog kinds, the choices each offers and each hook reply
  live in the adapter. Fly's queue in main names a card and a choice, and never builds a reply itself. A kind the
  adapter doesn't recognise keeps *Open* only.
- [x] **P3 The answering hook:**
  - Canopy passes a synchronous `PermissionRequest` hook. It waits for main's reply over P1 (b)'s transport, and no
    other hook does.
  - The hook returns at once, with no decision, when Fly has nothing to say: Canopy isn't listening, or the session
    has no card for it.
  - The hook's timeout is a day, 86 400 s (maintainer, 2026-12-15, from P1 (b)): at its timeout Claude Code ends the
    hook and the dialog stays answerable in the terminal, so a card answered within a day still lands.
  - An answer typed in the terminal closes the dialog, and the hook's later reply is ignored, as the trial found.
  - The hook is `sh` and `nc` only. Its payload's writer runs in the background with its stdin kept (`<&0`) and holds
    `nc`'s input open, a space every 5 s, so macOS's `nc` waits for main's reply; the hook ends when `nc` does, and
    the writer at its next write (P1 (b)).
- [x] **P4 Permission prompts:** the card offers *Allow*, *Deny* and each suggestion as a session rule (*Decisions at
  planning*), with the rule's text as the suggestion gives it. A rule lands only in the session's scope, never in a
  settings file. *Open* stays, for the terminal's other choices.
- [x] **P5 Questions:** each question with its options. `multiSelect` allows several picks, and a typed answer is
  offered as in *Decisions at planning*. A card with several questions sends them all in one answer.
- [x] **P6 Plan approvals:** the choices P1 (c) found a hook gives: *Approve* (`allow` with the input as given; the
  session goes to `default`, as the terminal's *Yes, manually approve edits*), *Approve, and accept edits this session*
  (the same with a session `setMode` to `acceptEdits`), and *Keep planning* with typed feedback (`deny` with the
  feedback as its message; Claude revises and asks again). The terminal's *Yes, and use auto mode* stays behind *Open*
  (*Decisions at planning*). The plan's text is the payload's `plan`, as 7.1 shows it.
- [x] **P7 A prompt from a *turn ended* card,** sent as P1 (a) decided. It reaches the session once, and the card
  leaves when the turn starts. It is refused if the session isn't waiting for a prompt any more: a turn started, a
  message started one, or the session ended.
- [x] **P8 The race rule** (brief, accepted defaults). Each answer carries the exact request it was given for, matched
  as T1-10 matches a `PermissionRequest` to its `PreToolUse` (the tool and its input). Main refuses an answer when:
  - the session's light has left *needs you*;
  - a different request now waits;
  - the card is gone.

  A refused answer is never sent, and the card says why. Every answer and every refusal is a line in 7.1's feed.
- [x] **P9 `CanopyApi`** (ADR 0007): `flyAnswer(cardId, request, choice)` and `flySendPrompt(cardId, text)`, each
  checked in main. The choice must be one the card offered, the typed text plain, and the prompt at most 8 KiB. The
  window names a card and a choice, never a hook reply or a key sequence.
- [x] **P10 `pnpm e1 checks`:** a scenario for each kind answered in place, which answers it the shipped way and checks
  Claude got that choice, and one for the card's prompt sent the shipped way. Short Haiku turns in a session pinned by
  flags. After a Claude Code upgrade, a FAIL names the change before a user answers wrongly.
- [x] **P12 Waiting hooks are tracked** (maintainer, 2026-12-15: a day's wait may cost resources, so it is watched).
  Main holds each waiting hook's connection with its session, request and start time, and:
  - closes it with no decision as soon as its request is gone (the light left *needs you*, a different request, the
    session ended, the card gone), so no hook outlives its dialog;
  - shows how many hooks wait, and the oldest's age, in *Fly*'s header when any wait;
  - P10's check measures what one waiting hook holds: its processes, and their CPU time over a minute's wait.
- [x] **P11 Docs:**
  - A new ADR (the next free number): answering sessions from the window. Which kinds are answered how, the hook's
    replies, the transport P1 (b) picked, how a card's prompt is sent, the race rule, and what's refused.
  - ADR 0006 or ADR 0021 amended, for the transport picked.
  - ADR 0003 amended: the synchronous hook.
  - `CLAUDE.md`'s product rules: a session's permission dialog answered from Fly, as the user, in the window; with
    ADR 0021's rule if its socket carries the answer (a new call named in `src/main/api/protocol.ts` too).
  - A dated note on the Fly brief.
  - `docs/guide.md`.

## Testing

### Automated tests
- [ ] `pnpm check` passes locally, and the PR's gate (`pnpm ci:report`, or the train's in a batch)
- [x] Unit: the adapter's hook reply for each kind and choice, from the trial's fixtures; the race rule's refusals
  (light left *needs you*, a different request, the card gone); `flyAnswer`'s and `flySendPrompt`'s checks in main (a
  choice not offered, text over 8 KiB); the synchronous hook returning at once with no decision when main isn't
  listening; the prompt's send as P1 (a) decided (a confirmed send's second Enter and its *typed, not sent*)
- [x] e2e (`e2e/fly.spec.ts`, the fake `claude` replaying sequences measured in 7.1's trial and this sprint's, in the
  measured order):
  - **(brief)** an answer from Fly for each kind closes the dialog with that choice, and the light leaves *needs you*
    within 3 s;
  - **(brief)** an answer in the terminal while Fly's card shows: the card leaves within 2 s, and a click on it after
    that is refused with nothing sent;
  - **(brief)** a prompt sent from a card reaches the session once, and the light is *working* within 2 s;
  - a session rule from a permission card, with no settings file written;
  - a question card with `multiSelect` and a typed answer;
  - a prompt over 8 KiB is refused in the window and in main
- [x] Each test of a fix is run once with the fix taken out, and fails (`CLAUDE.md`, sprint 2.12 retro); the race
  rule's e2e step is run that way
- [x] **(brief)** `pnpm e1 checks` passes with P10's scenarios on the installed Claude Code. After a Claude Code
  upgrade, it gives a PASS, or a FAIL that names the change.

### Manual verification
- [ ] In the built app with `CANOPY_USER_DATA_DIR` set to a temporary folder (the steps are given at the close), the
  maintainer answers, from Fly only:
  - a permission prompt, a session rule included;
  - a question, with a typed answer;
  - a plan approval;
  - the next prompt after a turn ends.

  Each answer picks the choice clicked (the feed against the session's transcript).

## Parallel work

In Session 1's batch of 2026-12-15 (the lead's `plan-2026-12-15`), beside T7-16, T5-94 and the batch's other tasks,
approved by the maintainer at the batch's start. The boundary, as the start prompt gives it:

- **This sprint's own files** (no one else touches them this batch): `src/main/fly/`, the Claude adapter's answering
  files (`src/main/agents/claude/hooks.ts`, `answers.ts`, `typing.ts`, `commands.ts`, `index.ts`),
  `src/main/agents/adapter.ts`, `src/main/hook-listener.ts`, `src/main/pty-session.ts`, `src/main/sessions.ts`,
  `src/main/api/protocol.ts`, `src/shared/fly.ts`, `e2e/fake-agent/claude`, `e2e/fly.spec.ts` beyond T7-16's block,
  the e1 harness's `tools/e1-harness/src/checks.ts`, `checks-run.ts`, `checks.test.ts`, `checks.fixture.json` and
  `hooks-config.ts`, and the ADRs and Fly brief this file names.
- **Shared, a block of its own commented 7.2:** `src/main/index.ts`, `src/shared/api.ts` and `src/preload/index.ts`
  (T5-94 adds there too).
- **`FlyView.tsx` and `fly-view.ts` with T7-16, which merges first** (declared with `merge_after`: both edit them).
  T7-16 messages what it changed; this sprint keeps its overview, *Later* and selection changes.
- **The state rule** (`src/main/agents/claude/state.ts`): if it changes, `pnpm e1 analyze` on a saved run.
- **The close** runs as a worker's (`docs/workflow.md` → *batch*): `pnpm typecheck`, `pnpm lint`,
  `pnpm exec prettier --check` and `pnpm exec vitest related --run` on the changed files, the e1 harness's test files
  by name, then the **full `pnpm e2e`**, since this sprint changes how every session's hooks run: alone, Session 1
  told when it starts. Every heavy run goes through `lockf -k /tmp/canopy-batch-2026-12-15.lock <command>`, one at a
  time. Then a push, `gate` kind check on the pushed head, and one message to Session 1 with the Changelog line,
  follow-up rows and manual check. No roadmap rows or Changelog on this branch: the lead's.
- **Later work:** 7.4 full-auto answers through this sprint's answering (leads brief, decision 12) and reads the
  answering ADR; 7.5's per-project permission mode is why no card here switches a session's mode; Phase 6's 6.3
  carries these answers to the phone.

## Open questions

None open. Settled on 2026-12-15 from P1's counts (maintainer): the confirmed send, the hook socket, and a day's
timeout with waiting hooks tracked (P12).

## Log

- 2026-12-10 — planned; seed: the [Fly brief](../../research/briefs/fly-design-brief.md) and the Execution queue's
  row 40; the maintainer's two choices at planning (above)
- 2026-12-13 — amended to match what shipped and was decided: every kind answered by a hook's reply (the 2026-12-11
  trial), no measured keys; permission cards with Allow, Deny and session rules, never auto mode; a card's prompt and
  the answer's transport decided by trials at the opening (T5-50, T5-55); Canopy's items left to 7.1 and 5.25
  (maintainer)
- 2026-12-14 — after 7.7 fly-inbox (the [Fly inbox brief](../../research/briefs/fly-inbox-design-brief.md)): its
  answers go into 7.7's detail pane, each with its key, not into a card; the Plan is checked against that brief at the
  opening
- 2026-12-15 — opened (planned 2026-12-10), in Session 1's batch of 2026-12-15; seed: the Fly brief and the Fly inbox
  brief. Claude Code is 2.1.347 (7.1's P2 ran on 2.1.346). Checked against the Fly inbox brief: the answers go into
  the detail pane, each with its key shown on its button (its decision 8); the Plan's items hold as written
- 2026-12-15 — **P1, the trials**, on Claude Code 2.1.347 with Haiku. One session at a time, pinned by its own
  `--settings` (Canopy's own async forwarders, a synchronous `PermissionRequest` hook, `plansDirectory` inside the
  folder) in the e1 harness's trusted `check-fly-dialogs` folder, `--permission-mode default` (`plan` for (c)). About
  60 short turns. `~/.claude.json`'s top-level keys were the same 89 before and after every run, and
  `~/.claude/plans/` gained no file.
  - **(a) A card's prompt.** A probe first: a short prompt and a two-line one, each typed and pasted, all reached
    `UserPromptSubmit` exact; a line feed typed inside the text is a new line, not Enter. **A 3 KiB paste reached Claude
    as `<pasted_content>`**, which it took as material rather than a request; typed in Canopy's 128-character pieces
    (`typing.ts`), the same text arrived exact. So a card's prompt is typed, never pasted. Then 20 tries after at
    least 5 s idle (short, two-line, and every fifth about 1.7 KiB), typed and Enter 10 ms after: **20 of 20 reached
    the session on the first Enter**, each exact and once, `UserPromptSubmit` 34–156 ms after the Enter. The confirmed
    send on the same 20: 20 of 20 on the first Enter, its second Enter never needed. **The maintainer picked the
    confirmed send.**
  - **(b) The transport.** macOS's `nc` quits as soon as its input ends, dropping a reply (checked with no tokens),
    and Linux's OpenBSD `nc` doesn't. So the hook's writer runs in the background and holds `nc`'s input open (a
    space every 5 s, JSON whitespace) until main replies and closes: `nc` then exits about 1 s later, whether main ends
    or destroys the connection. The first background form lost the payload, as `sh` gives a background job
    `/dev/null` for stdin; `<&0` keeps it. Both ways, the hook socket with the API secret in its envelope and the API
    socket with its first line, passed the same four cases: *allow* after 3 s (the dialog drawn meanwhile, the command
    run 3.2 s after the request), *deny* at once (applied), no decision (the dialog stayed, and Enter in the terminal
    ran it), and nothing listening (the same). With the hook's `timeout` at 5 s and the reply due at 8 s, Claude Code
    ended the hook at 5.0 s, the dialog stayed answerable in the terminal, and the late reply did nothing. No writer
    was left running after any run. Through the API socket the reply must be the hook's own JSON, not a JSON-RPC
    response, so that one exchange would break ADR 0021's protocol. **The maintainer picked the hook socket**, and a
    day's timeout with waiting hooks tracked (P12).
  - **(c) A plan approval's choices.** 2.1.347's terminal offers *Yes, and use auto mode*, *Yes, manually approve
    edits* and *Tell Claude what to change*. From the hook: `deny` with a message kept Claude planning, and it asked
    again with the plan revised by the feedback; `allow` with the input as given approved, the mode `default`; the
    same with a session `setMode` to `acceptEdits` approved, the mode `acceptEdits`, and a `Write` after it ran with no
    request. **`allow` without `updatedInput` didn't close the approval**: the dialog stayed on screen. So every
    approve passes the input as given.
  - **(d) A typed answer.** `updatedInput.answers` takes free text: "Teal, which I typed myself" reached Claude as
    given. A `multiSelect` question took "Red, Blue", and two questions in one call took both answers in one reply.
    With the hook's reply due at 20 s, Enter in the terminal won ("Red"), and the hook's reply was ignored.
- 2026-12-15 — **the build.** The adapter keys each request (sha256 of its tool and input), builds every reply and
  offers each suggestion in words, never a `setMode` but `acceptEdits` nor a subagent's request (`answers.ts`). The
  answering hook goes in `--settings` for a session with the API's secret; main holds its connection, checks the
  secret, and closes it with no decision when its request is gone or Canopy quits (`hook-listener.ts`,
  `sessions.ts`, `fly/answers.ts`). The window: each kind's answers under its dialog in the detail pane, each with its
  key (`a`, `d`, `1`–`9`, `e`, `p`, `r`, none of T7-16's), a prompt box on a turn that ended, drafts kept across a
  switch, the waiting hooks in the header (`FlyAnswer.tsx`). The look in the built app found a question's options
  shown twice and a typed draft lost on a switch; both fixed. The fake `claude` runs the answering hook beside its
  dialogs and acts on the reply in P1's measured order. The e2e's race step, run with the race rule taken out (no
  card check, waiters left open), sent the late answer (`ok: true`) and failed, as it must.
- 2026-12-15 — **P1 (d), read again:** in the trial's runs where the terminal answered first, the hook's connection
  closed only at `SessionEnd`, not with the answer: Claude Code leaves the hook running. So P12's closing on the
  light is what ends it, not the terminal.
- 2026-12-15 — **`pnpm e1` didn't load on `main`:** since 7.7, `src/main/agents/claude/fly.ts` imports a value from
  `../../../shared/fly` with no extension, which Node's own loader can't resolve. A resolve hook loaded with
  `--import` (`tools/e1-harness/src/resolve-ts.ts`, the `e1` script) tries a missing relative import again as `.ts`.
- 2026-12-15 — **P10, `pnpm e1 checks --only fly-answer`** on 2.1.347, Haiku, three runs, `~/.claude.json` at 89 keys
  before and after each. The harness's forwarder reads `CANOPY_HOOK_SOCKET` too, so the scenario's listener passes
  every line that isn't an answering hook on to the harness. **The first run failed `fly-answer-plan`:** *Keep
  planning*'s bare message reached Claude as the tool's result, and Claude set it aside as text from a tool, not the
  user, and asked again with the same plan. The message now says it is the user's answer from Canopy, and the next
  run took the step in. Measured: each prompt sent from a card submitted on the first Enter and exact; a `touch`
  allowed with Claude's `addDirectories` for the session, `PostToolUse` 190–246 ms after the reply, no settings file
  and no key written; the question's "Blue, a little darker" in `tool_response.answers`; the plan approved with edits
  accepted, `Stop` in `acceptEdits` and the file written with no request; one waiting hook 2 processes, about 3.8 MB,
  0–10 ms of CPU in a minute, none left open. A Bash `touch` is never offered `addRules` (every saved run on 2.1.346
  and 2.1.347), so the check of a rule covering a second `touch` was dropped; the reply's shape for `addRules` is the
  unit tests'. The fixture is cut from the third run.
- 2026-12-15 — **the close's checks:** typecheck, lint, Prettier and `vitest related` on the changed files (888
  tests), and the e1 harness's tests (107). `vitest related` found `index.test.ts`'s dialog event missing the request
  key this sprint added; fixed. The full `pnpm e2e`, alone through the batch's lock: 92 of 93. The one failure,
  `canopy-session.spec.ts:157`, was a *Restart* that hadn't landed within 5 s. This sprint doesn't touch that step,
  and the spec passed alone 3 of 3, so it is a flake, sent to the lead as a row.
- 2026-12-15 — **the batch's train failed on Linux** (Ubuntu 24.04, `dash` as `sh`, OpenBSD's `nc`): 4 of
  `hook-listener.test.ts`'s answering-hook tests timed out, and the branch left the train. Two causes, each found in
  the gate's own image and each needed: `dash` gives a background job `/dev/null` as its stdin before the job's `<&0`,
  so the hook sent no payload; and OpenBSD's `nc` stays open after a half-close while its input is open, so the hook
  would have waited out its day. The hook now saves its stdin as fd 3 before the job, and main closes both ways once
  the reply is out. In that image the file passes 21 of 21, and with either fix taken out the same 4 fail.
- 2026-12-15 — **`canopy-session.spec.ts:157` was this branch's after all:** it failed in every full run with 7.2 and
  not in the train without it. A light reads *exited* from `SessionEnd`, a moment before the process's exit reaches
  the window, and the compact card's menu offers *Restart* only after that; the step right-clicked inside the gap, and
  this sprint's fake, a little slower to exit, made it open every time under load. Found by recording the window's
  steps in memory (logging to the console hid it). The step now waits for the header's "exited with code 0". Without
  that wait it failed 4 full runs of 4; with it, and `origin/main` merged in, the full `pnpm e2e` passed 96 of 96.

## Close

- **Outcome:** *Fly* answers Claude's dialogs in place. Under each dialog in the detail pane are its answers, each
  with its key: a permission prompt's *Allow*, *Deny* and session rules; a question's options, picks and typed text;
  a plan's *Approve*, *Approve, and accept edits* and *Keep planning* with feedback. A *turn ended* card takes the
  next prompt, typed in and confirmed by its `UserPromptSubmit`. Every answer goes back through Canopy's answering
  hook, a synchronous `PermissionRequest` hook of `sh` and `nc` over the hook socket, with the session's API secret.
  The adapter builds the reply, and main refuses one whose request is gone. Main closes a waiting hook as soon as its
  request goes, and *Fly*'s header counts those that wait.
- **Tests:** unit tests of the adapter's replies from P1's fixture, the hook with the real `sh` and `nc` (reply, no
  decision, nothing listening, killed, Canopy quitting), the race rule's refusals, `flyAnswer`'s and
  `flySendPrompt`'s checks, and the confirmed send. `e2e/fly.spec.ts` has three new tests and two changed ones,
  against the fake `claude`'s answering hook. The race step was run with the rule taken out, and failed. The full
  `pnpm e2e`, after the train's Linux failure was fixed, `canopy-session.spec.ts:157`'s race made certain and
  `origin/main` merged in: 96 of 96. `pnpm e1 checks --only fly-answer` gives five new checks, all passing on
  2.1.347. The whole `pnpm check` runs once, in the train's gate.
- **Manual verification:** deferred to the batch's manual-check row, which the lead writes (`docs/workflow.md` →
  *batch*). The steps went to Session 1 in the end message.
- **Decisions recorded:** [ADR 0026](../../adr/0026-answering-from-the-window.md) (new); ADR 0006 and ADR 0003
  amended; `CLAUDE.md`'s product rule; the Fly brief's notes on decisions 5 and 6, and P1's verdicts.
- **Retro:** at the batch's retro.
- **Deferred:**
  - a rule's `addRules` covering a later call, checked live: on 2.1.346–2.1.347 no `touch` is offered one;
  - *Yes, and use auto mode* and the terminal's project-wide rules, behind *Open*: no card switches a mode, and 7.5
    owns that;
  - a subagent's request (`agent_id`), behind *Open*.
- **Deviations:**
  ```yaml
  - action: changed
    target: P10, the permission's rule
    change: the check applies Claude's `addRules` if offered, else `addDirectories`, and no longer checks a second `touch` ran with no request
    rationale: a Bash `touch` is never offered `addRules` on 2.1.346-2.1.347 (every saved run), so that step could only WARN; the reply's shape for `addRules` is the unit tests'
  - action: added
    target: package.json's `e1` script, tools/e1-harness/src/resolve-ts.ts
    change: a resolve hook loaded with `--import`, so `pnpm e1` loads the app's extensionless imports again
    rationale: since 7.7 `pnpm e1` stopped at its first import, and P10 needs it; outside the boundary, named to the lead
  - action: added
    target: src/renderer/src/FlyAnswer.tsx, fly-answer.ts, styles.css, src/main/agents/index.ts
    change: the answers' view in its own files beside FlyView.tsx, its styles, and the adapter's new exports
    rationale: FlyView.tsx is shared with T7-16; keeping the answers out of it leaves that merge small
  - action: added
    target: e2e/canopy-session.spec.ts, the compact card's Restart step
    change: waits for the header's "exited with code 0" before the right-click
    rationale: the step raced the exit, and this sprint's fake lost it in every full run; outside the boundary, named to the lead
  - action: dropped
    target: P11, ADR 0021 amended; src/main/api/protocol.ts, src/main/pty-session.ts
    change: untouched
    rationale: the hook socket carries the answer (P1 (b)), so the session API gains no tool; the send uses the session's own writer
  ```
- **Next hint:** 7.4's full-auto answers go through `FlyAnswers.answer` with a choice of the lead's; 6.3 carries
  `flyAnswer` and `flySendPrompt` to the phone.

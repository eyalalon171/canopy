# Fly — design brief

- **Produced by:** `/interview`, 2026-12-10, 3 rounds; decisions 10 and 11 added the same day after review.
- **Subject:** one place in Canopy's window where the user drives every session: everything that needs them, from
  any session in any repo, lands there and is answered there, beside each session's progress.
- **Seed:** the maintainer's note: "a single window where i 'drive' canopy. i get all the questions/options that need
  me from any session, updates on the progress of each, and i respond there. i can think of multiple ways to do this
  including a dedicated master claude code session that interfaces with all of canopy repos and sessions and program
  ...or maybe a dedicated page like 'Control'."
- **Amends:** the [phone brief](phone-design-brief.md): its decision 8, its accepted default on answering with typed
  keys, and its order (see *Touchpoints*).
- **Next step:** `/sprint-plan 7.1 fly-watch` with this brief as seed, after 5.7 and 5.11 (see *Roadmap
  implications*).
  *Note, 2026-12-13:* both sprints are planned ([7.1](../../sprints/phase-7/sprint-7.1-fly-watch.md),
  [7.2](../../sprints/phase-7/sprint-7.2-fly-answer.md)) and were amended on this date (the note under
  *Pre-registered criteria*). 7.1 starts after 7.3, 5.25 and 5.19.

## Terrain (what is physically here)

- **Load-bearing, shipped:**
  - The lights come from per-session hooks (ADR 0003) sent one way to a Unix socket (ADR 0006); Canopy never replies
    on it. *Needs you* is a permission prompt or a question (`AskUserQuestion`), held through a late `PreToolUse`
    (T1-10). The Claude adapter owns all of it (ADR 0004).
  - Canopy owns every session's PTY, so it can type into any of them, as *Start* from *Plans* already does (5.2).
  - The session API (ADR 0021) and messages between sessions (ADR 0022): a per-repo log, held messages from another
    repo shown in a bar at the top of the sidebar with *Deliver* and *Decline*, queued messages asked on reopen.
    *Note, 2026-12-13:* sprint 5.25 docks both, and 5.11's asks, under the waiting session's Claude tab, each in a
    *CANOPY* frame, with a pointer at the sidebar's top.
  - Sprint 5.7 (planned) adds the merge order, its *clear* and *merged* notices and waiting marks; 5.11 (planned)
    adds a session's requests to Canopy, each confirmed in the window (plans brief, decision 12).
  - The phone brief (Phase 6, after Phase 5) plans the same reading and answering from a phone: cards built from
    hooks, answers typed as keys measured from the real `claude`, a terminal fallback.
- **What the hooks carry** (the hooks reference, read 2026-12-10; the first two points measured in the saved
  `pnpm e1 checks` runs of 2026-12-06 to 2026-12-09):
  - `Stop` carries `last_assistant_message`, Claude's final reply. The reference says to use it rather than read the
    transcript. `SubagentStop` carries the same for a subagent.
  - `AskUserQuestion`'s `PreToolUse` carries each question, its header, its options' labels and descriptions, and
    `multiSelect`. `PermissionRequest` carries the tool, its input and `permission_suggestions` (the terminal's
    "don't ask again" choices).
  - **A hook can answer.** A `PermissionRequest` hook may return `decision.behavior` `allow` or `deny` (with
    `updatedPermissions` for a lasting rule). For `AskUserQuestion`, a hook returns `allow` with
    `updatedInput.answers`, a map from each question to the chosen label. `ExitPlanMode` also needs `updatedInput`;
    its answer's shape isn't documented.
  - **The catch:** a hook that answers must wait for the user. `PreToolUse` runs before the terminal shows a dialog,
    so while it waits the terminal can't show the question. Whether the terminal shows a `PermissionRequest`'s dialog
    while its hook runs isn't documented. A command hook times out after 600 s by default, and its output is then
    discarded.
  - `TaskCreated` and `TaskCompleted` fire as Claude's task list changes, with the task's subject. `Notification`
    carries a message and its type.
- **The coordinating session** of each parallel batch is today's hand-made master session: it reads every session
  through the API and messages them. It never answers another session's prompt, and couldn't.

## Decisions

1. **Fly is a page in the window** (maintainer), beside *Plans* and *Usage*. **No master Claude session** answers
   for the user: a session that approves another's prompt breaks ADR 0022's "a message never answers a prompt" and
   the plans brief's decision 12, text one session read could steer it, and Canopy can't tell the user's answer
   relayed by a session from the session's own.
   *Note, 2026-12-11 ([leads brief](leads-design-brief.md), maintainer):* amended. *Canopy*, a session of Canopy's
   own, always on, and a *lead* per project exist. In full-auto, a lead answers its own sessions' questions and the
   permission prompts whose effect stays in their worktree, after a shadow trial, escalating what it isn't sure of.
   Everything else still comes to the user, and the page holds the pane of Canopy's session.
   *Note, 2026-12-13 (maintainer):* a lead stays per batch, as 5.18, 5.22 and T5-59 shipped it.
2. **Fly's queue holds everything that needs the user** (maintainer), across every repo:
   - permission prompts, questions with their options and plan approvals (*needs you*);
   - turns that ended and wait for the next prompt, each with Claude's last reply;
   - Canopy's own asks: 5.11's confirms, a held message from another repo, queued messages on a session's reopen;
   - the merge order: a branch 5.7 says is *clear* to merge.

   *Note, 2026-12-13 (maintainer; sprint 7.1 amended):*
   - **No *clear* card.** Since 5.18 a batch merges as a train, on one yes the lead asks in its own terminal; that
     ask reaches Fly as the lead's question card. The train's events and a branch outside a batch turning *clear* are
     feed lines.
   - **A turn started by a message makes no card.** A turn whose prompt is a message from Canopy or another session,
     or a background task's notification, ends in the feed only. It still cards if it stops to ask. Otherwise a lead
     would get a card for each of the notices T5-69 counted.
   - **A session whose setup script failed** (5.17, 5.21) is a card, with *Open* to its *Setup* tab.
   - **Claude's folder-trust prompt** shows *Idle* until T1-18, so Fly cards it only once T1-18 has merged.
3. **Progress beside the queue** (maintainer):
   - each session's last reply, from `Stop`'s `last_assistant_message`;
   - one event feed across sessions: turns ended, tasks created and completed, messages, merges, gates passed, and
     every answer given from Fly;
   - each session's plan item and its progress, as *Plans* reads them.

   A summary written by a model is deferred.

   *Amended 2026-12-14, sprint 7.7 (maintainer):* the [Fly inbox brief](fly-inbox-design-brief.md) replaces the three
   columns. The same progress shows around the selected item instead: its plan item and its batch in the rail beside
   it, every session's last reply in the overview when nothing waits, and the feed as a ticker of the latest lines that
   matter (turns that ended, messages between sessions, Canopy's notes to the user and the user's own answers; task
   lines and Canopy's notices to a session stay out of it). The feed itself is still kept, and *Activity* has it whole.

   *Note, 2026-12-13 (maintainer):*
   - **The per-turn records are 5.19's.** Sprint 5.19 activity (the [batch-flow brief](batch-flow-design-brief.md),
     part C) builds them from hooks in the Claude adapter, with the session-API call log and a 30-day file. Fly's
     feed and last replies read the same records, the whole reply kept in memory, and 5.19 goes before 7.1.
   - **Claude's task tools are on by default.** `TaskCreated` and `TaskCompleted` fire only with
     `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` (the trial of 2026-12-11). Canopy sets it for the sessions it starts, through
     the adapter, and a setting switches to *use when present* (ADR 0015 amended by 7.1).
   - **A plan's text is the hook's `plan`.** Canopy never reads `planFilePath` or `~/.claude/plans/`.
4. **Answers are given in place.** How each kind of dialog is answered is decided by the 7.1 trial against the
   pre-registered rule below (maintainer): a hook's answer where it leaves the terminal usable, keys measured from the
   real `claude` where it doesn't, and no buttons, only *Open*, for a dialog Canopy doesn't recognise.
5. **A turn that ended takes the next prompt from its card,** sent on Enter into the session's terminal, as if typed
   there (maintainer). It is the user's own action in the window, so it needs no confirm.
   *Note, 2026-12-13 (maintainer):* how it's sent is decided by a trial at 7.2's opening. The machine's Enter lost its
   race once, right after `claude` started (T5-50), and the send path was removed (T5-55). A card's prompt goes to a
   session idle since its turn ended, which was never measured. The maintainer picks from the trial's counts: a send
   confirmed by its `UserPromptSubmit` (one more Enter, then *typed, not sent* with *Open*), or typed unsent with the
   Enter left to the user.
   *Note, 2026-12-15 (sprint 7.2, maintainer):* **the confirmed send**, picked from P1 (a)'s counts: 20 of 20 typed
   prompts reached an idle session on the first Enter, each exact and once. It is typed in pieces, never pasted: a 3 KiB
   paste reached Claude as `<pasted_content>`. At most 8 KiB ([ADR 0026](../../adr/0026-answering-from-the-window.md)).
6. **A permission card offers every choice the terminal offers,** "don't ask again" included, **and *Open*** to go
   to the session's terminal (maintainer).
   *Note, 2026-12-13 (maintainer):* amended. A hook can't give the terminal's own choices (the trial of 2026-12-11), so
   a card offers *Allow*, *Deny*, and each `permission_suggestions` rule as *don't ask again this session*, in the
   session's scope. The terminal's project-wide rule stays behind *Open*. No card switches a session to auto mode,
   which is 7.5's per-project mode.
   *Note, 2026-12-15 (sprint 7.2):* as shipped ([ADR 0026](../../adr/0026-answering-from-the-window.md)). Each
   suggestion is offered in words (*Allow, and don't ask again this session: Bash(touch:\*)*, *…allow access to
   <folder> this session*, *…accept edits this session*); a `setMode` to any other mode isn't offered. On 2.1.346 and
   2.1.347 a Bash `touch` is offered `addDirectories` and `setMode`, never `addRules` (every saved e1 run).
7. **Fly comes before the phone** (maintainer). Phase 6 then carries Fly's queue, cards and answers over the
   network; its own cards and typed keys are replaced by Fly's.
8. **Two sprints, watch then answer** (maintainer), in **a new Phase 7 — Fly**, run ahead of Phase 6, with no
   renumbering (maintainer).
9. **5.11 session-actions comes first** (maintainer). It keeps its confirms as a list main holds, shown in the
   sidebar's top bar as held messages are; Fly lists the same items later, and the bar stays.
   *Note, 2026-12-13 (maintainer):* superseded. Sprint 5.25 docks asks, held messages and messages queued for a
   reopen under the waiting session's Claude tab, each drawn by one component in a *CANOPY* frame, its full text in a
   scroll box. Fly's cards for them mount that same component, with the same calls: one answering path, and never cut.
   Once 7.1 ships, Fly's button count replaces 5.25's pointer at the sidebar's top; the docked panels and the *asks
   you* pill stay.
10. **The page is called *Fly*** (maintainer, 2026-12-10, after review; the working name was *Control*).
11. **A card can wait: *Not yet*** (maintainer, 2026-12-10, after review). It moves the card to a *Later* fold
    without answering it, and the session's light stays as it is. The card comes back to the queue on its own when its
    session does anything new (a new question, a turn ends, a message arrives), or when the user opens the fold and
    picks it. The count on Fly's button leaves out what's in *Later*.

## Accepted defaults (stated with veto; not vetoed)

- Fly never takes focus. Its button carries a count of what waits.
- A card shows the full request before any choice: the tool and its whole input (the command, the file), every
  question and option.
- The page's layout is picked at 7.1's opening from a static HTML spike with three or four variants (`CLAUDE.md`).
- The feed spans every repo, with a filter by repo. The feed and last replies are kept in memory only, since sessions
  don't outlive Canopy.
- A card leaves when its session's light leaves *needs you*, whoever answered. An answer given after that is refused,
  never typed, and the card says why.
- Each answer is matched to the exact request it was given for, as T1-10 matches a `PermissionRequest` to its
  `PreToolUse` by tool and input, and is refused if a different request is now waiting.
- The window gets a card's text from main, as it already gets the light. It never gets a path to read or a command
  to run. Every answer is a named `CanopyApi` call, checked in main (ADR 0007).

## Pre-registered criteria

**The rule for decision 4, per dialog kind** (a permission prompt, a question, a plan approval): **a hook answers**
only if (a) the hook's answer applies the chosen option, and (b) while the hook waits, the terminal still shows the
dialog and an answer typed there closes it, with the hook's later reply ignored. If (b) fails, Canopy's hook returns
at once and Fly types the measured keys. If neither works, that kind gets *Open* only.

| Step | Criterion | Pass |
|---|---|---|
| 7.1 trial | A `PermissionRequest` hook that waits 20 s before replying, real `claude`, in a session pinned by flags (`CLAUDE.md`: a trial never writes what every session reads) | (b) above holds or fails, written down; `~/.claude.json`'s keys unchanged |
| 7.1 trial | The same hook replying `allow`, `deny`, and `allow` with a "don't ask again" rule | Each applies, and the rule lands only in the session's scope |
| 7.1 trial | An `AskUserQuestion` answered by `updatedInput.answers` (through `PermissionRequest`, else `PreToolUse`) | Claude gets the chosen label; whether the terminal showed the question while the hook waited, written down |
| 7.1 trial | A plan approval (`ExitPlanMode`) | Its hook payload and whether a hook can answer it, written down |
| 7.1 | A session turns *needs you* (the fake `claude`, then a real session) | Its card is in Fly within 2 s, with the request's text and options, or *Open* only for an unknown kind |
| 7.1 | A turn ends | Its card shows the last reply within 2 s |
| 7.1 | The count on Fly's button | Equals the cards in the queue, after every change |
| 7.1 | *Not yet* on a card, then its session ends a turn | The card is in *Later* and out of the count; it's back in the queue within 2 s of the turn's end |
| 7.2 | An answer from Fly, for each kind the trial passed | The dialog closes with that choice, and the light leaves *needs you* within 3 s |
| 7.2 | An answer in the terminal while Fly's card shows | The card leaves within 2 s; a click on it after that is refused, and nothing is typed |
| 7.2 | A prompt sent from a card | Reaches the session once, and the light is *working* within 2 s |
| 7.2 | `pnpm e1 checks` for each answered kind, after a Claude Code upgrade | PASS, or a FAIL that names the change before a user answers wrongly |

A failed criterion triggers diagnosis and a discussion with the maintainer, not automatic abandonment.

*Note, 2026-12-15 (sprint [7.2](../../sprints/phase-7/sprint-7.2-fly-answer.md), P1's verdicts on Claude Code
2.1.347; [ADR 0026](../../adr/0026-answering-from-the-window.md)):*

- **Every kind is answered by Canopy's answering hook** over the hook socket (the maintainer's pick), a synchronous
  `PermissionRequest` hook of `sh` and `nc` that waits up to a day. Claude Code doesn't end it when the terminal
  answers, so main closes each waiting hook once its request is gone, and *Fly*'s header counts those that wait. One
  waiting hook is 2 processes, about 3.8 MB, and no measurable CPU over a minute (`pnpm e1 checks`' `fly-hook-cost`).
- **A plan approval** takes *Approve* (the mode `default`), *Approve, and accept edits* (`acceptEdits` for the
  session) and *Keep planning* with feedback; every approve passes the input as given, or the approval stays on
  screen. A bare feedback message reached Claude as a tool's text, which it set aside: it is sent as the user's answer
  from Canopy.
- **A question** takes free text in `updatedInput.answers` (the terminal's *Other*), several picks for `multiSelect`,
  and every question of a card in one reply.

*Note, 2026-12-11 (sprint 7.1, opened and paused for the [leads brief](leads-design-brief.md); its worktree removed,
its results kept here for 7.1's restart and for 7.2):*

- **P1, the layout:** of four layouts in a static spike, the maintainer picked **three columns: queue | sessions
  (plan progress and last reply) | feed**, each scrolling on its own, with the *Later* fold under the queue and the
  repo filter over the feed. A last reply shows as Markdown built as elements, never as HTML: any HTML in it shows as
  text. The restart's spike adds the pane of Canopy's session and a mode switch.
  *Amended 2026-12-14, sprint 7.7:* the [Fly inbox brief](fly-inbox-design-brief.md) replaces this layout with an
  inbox, the selected item large, a context rail, an overview when the queue is empty and a ticker; Canopy's session is
  a drawer closed by default.
- **P2, the hook trial** (Claude Code 2.1.345 on Haiku, one session pinned by its own `--settings` in a stable folder
  under `canopy-e1/`). Rule (b) holds for every kind tried:
  - **A permission prompt:** a `PermissionRequest` hook waited 20 s while the terminal showed the dialog; Enter
    there at 6.5 s ran the command, and the hook's later *deny* was ignored. Replying at once, *allow* and *deny*
    each applied. *allow* with the request's own `permission_suggestions` applied them in the session's scope only
    (no settings file changed). **The suggestions are not the terminal's choices:** the terminal offered *Yes*, *Yes,
    and always allow access to the folder from this project*, *Yes, and switch to auto mode* and *No*. A hook that
    replies at once still lets the dialog draw for an instant.
  - **A question:** `PermissionRequest` fires for `AskUserQuestion`, and the terminal shows the question while the
    hook waits. *allow* with `updatedInput` (the questions plus `answers`, question to label) gave Claude the chosen
    label. An answer typed first won, and the hook's later one was ignored. Through `PreToolUse` the answer works
    too, but no question shows while it waits.
  - **A plan approval:** `ExitPlanMode`'s `PreToolUse` and `PermissionRequest` carry `plan` (Markdown) and
    `planFilePath` (under `~/.claude/plans/`). The terminal showed its three choices while the hook waited. *allow*
    with the input as given approved it, and the mode went from `plan` to `default`. A choice typed first won. The
    other two choices weren't tried from a hook.
  - **The task hooks:** `Stop` carries `last_assistant_message` (and `prompt_id`, `permission_mode`, `model`,
    `background_tasks`). With 2.1.345's defaults a session has no task tools, so `TaskCreated` and `TaskCompleted`
    never fire. With `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` set for the one session they do, each with `task_id`,
    `task_subject` and `task_description`. A `SubagentStop` sometimes follows a turn's `Stop`.
  - **What every session reads:** `~/.claude.json`'s top-level keys unchanged; its `projects` gained the trial
    folder once. The user's settings files untouched. Plan mode left three plan files in `~/.claude/plans/`.

*Note, 2026-12-13 (maintainer; sprints 7.1 and 7.2 amended to match what shipped and was decided):*

- **What changed in Canopy since this brief:** 5.18's train (a batch's merge is one yes the lead asks), with a lead
  per batch, kept as shipped; 5.17's and 5.21's setup scripts and first commands; T5-55's removal of the machine's
  Enter; 5.25's docked asks, planned beside this note.
- **Decisions 2, 3, 5, 6 and 9** carry notes of this date: no *clear* card and none for a message-started turn; the
  turn records are 5.19's and task tools are on by default; a card's prompt sent as 7.2's trial decides; a permission
  card's choices; Canopy's items drawn by 5.25's component, and Fly's count in place of its pointer.
- **Rule (b) held for every kind**, so 7.2 answers each by a hook's reply and types no keys. 7.1's P2 re-runs the
  trial on the Claude Code then current, and a changed verdict comes here as a note.
- **The answer's transport** is tried at 7.2's opening: the hook socket made two-way for one hook (ADR 0006), or the
  session API's socket (ADR 0021), whose caller is the session its secret names.

*Note, 2026-12-14 (sprint 7.1, P2: the trial re-run on Claude Code 2.1.346, Haiku, one pinned session at a time):*

- **Rule (b) still holds for every kind**: a permission prompt, a question and a plan approval each show in the
  terminal while a `PermissionRequest` hook waits, and an answer typed there wins over the hook's later reply. Each
  hook answer applied as on 2.1.345. The details are in [7.1's Log](../../sprints/phase-7/sprint-7.1-fly-watch.md).
- **For 7.2: a suggestion can change the session's mode.** A `PermissionRequest`'s `permission_suggestions` aren't
  only rules. For a `touch`, they were an `addDirectories` and a `setMode` to `acceptEdits`, both in the session's
  scope. *allow* with all of them moved the session to `acceptEdits`, and its next file command ran unasked.
  Decision 6's note offers each suggestion as *don't ask again this session* and switches no session's mode. So 7.2
  offers a `setMode` suggestion as what it is (*accept edits for this session*), or leaves it behind *Open*. It never
  applies one inside a plain *don't ask again*.
- **A question's footer** now reads "↑/↓ to navigate · enter to select · esc to cancel". Canopy reads no screen text
  for a question; the e1 harness's pattern follows it in 7.1's P12.

## Deferred pile (each with a named trigger)

| Item | Trigger |
|---|---|
| A summary of each session's work written by a model | The maintainer reads several last replies to piece together what a session did, most days |
| ~~A master Claude session as a narrator or coordinator over Fly (never answering prompts)~~ | Revived 2026-12-11 in the [leads brief](leads-design-brief.md): the maintainer kept a coordinating session by hand before 5.12 and Fly shipped |
| The feed kept across a restart | Sessions survive a Canopy restart (already deferred) |
| Fly taking focus, or a sound, when something new waits | The maintainer misses a card while working in another app; revives sprint 1.3's notifications |
| Answering an unrecognised dialog kind in place | One kind shows *Open* only, more than weekly |

## Touchpoints (what the build must change on purpose, not drift from)

- **The phone brief:** a note that decision 8's cards and the default "answers are typed as keys" become Fly's
  cards and answers (decision 4 here); 6.3 phone-act carries them over the network; its Deferred row "the phone
  confirming a session's request" falls out, since Fly's queue holds 5.11's confirms.
- **The design brief:** an amendment that Fly exists, a page that drives every session.
- **ADR 0003 (7.1):** the hooks Canopy passes gain `Stop`'s last reply as read data, and `TaskCreated` and
  `TaskCompleted`.
- **ADR 0006 (7.2, if a hook answers):** the hook transport becomes two-way for the answering hook: it waits for
  main's reply, which no other hook does.
- **A new ADR (7.2): answering sessions from the window.** Which kinds are answered how, the measured keys or the
  hook's reply, the race rule, and what's refused.
- **ADR 0004:** dialog kinds, their answers and their keys live in the Claude adapter.
- **ADR 0007 and 0013:** new `CanopyApi` calls (Fly's queue and feed; answer; send a prompt), each checked in
  main. The window gets the request's text and the last reply from main, never a path.
- **`pnpm e1 checks` (7.2):** a scenario for each answered kind, as the phone brief planned for 6.3.
- **Sprint 5.11:** its confirms are a list main keeps with a stable shape (the session, what will happen, the
  choices), not a one-off dialog, so Fly can show them.
- **Sprint 5.25 (2026-12-13):** its `WaitingPanel` takes an item and its answer calls, tied to no tab, so Fly's cards
  mount it; 7.1 removes its `WaitingPointer`.
- **Sprint 5.19 (2026-12-13):** its per-turn records keep the whole last reply in memory and clip only the copy on
  disk, so Fly reads them.
- **ADR 0015 (7.1, 2026-12-13):** Canopy sets `CLAUDE_CODE_ENABLE_TODO_TOOLS` for its sessions, unless the setting
  says *use when present*.
- **`CLAUDE.md`'s product rules** hold unchanged: Fly answers as the user, in the window.

## Roadmap implications

A new **Phase 7 — Fly**, ahead of Phase 6 in the Execution queue, after 5.7 and 5.11 (maintainer).

| Sprint | Ships |
|---|---|
| 7.1 fly-watch | The layout spike; the hook trial; the Fly page: the queue, with *Not yet* and its *Later* fold (prompts, questions and plan approvals with their options; turns ended with the last reply; Canopy's asks; *clear* branches), the feed, plan progress, *Open* on each card; the count on its button; ADR 0003 amended |
| 7.2 fly-answer | Answers in place, each kind as the trial decided; all of a permission prompt's choices; prompts sent from a card; the race rule; the answering ADR, ADR 0006 amended if a hook answers; a `pnpm e1 checks` scenario per kind |

*Note, 2026-12-13:* 7.1 now carries no *clear* cards, draws Canopy's items with 5.25's component, takes over 5.25's
pointer with its count, cards a failed setup, reads 5.19's turn records, and turns Claude's task tools on by default
(ADR 0015 amended). 7.2 answers every kind by a hook's reply, offers a permission prompt's session rules rather than
every terminal choice, and opens with trials of a card's prompt and the answer's transport (ADR 0006 or 0021 amended).

Phase 6's 6.3 phone-act shrinks to carrying 7.2's answers to the phone.

**Done when:** the maintainer answers every session from Fly without looking for the session that waits.

## Success measures (after two weeks of use, pre-registered)

- Most things that needed the maintainer were answered from Fly, not from the session's own terminal.
- No answer from Fly picks a choice other than the one clicked (the feed against the session).
- The maintainer doesn't click through sessions to find which one waits.

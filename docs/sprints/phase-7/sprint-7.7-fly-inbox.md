---
sprint: "7.7"
phase: 7
title: Fly inbox — what waits, large, and the rest out of the way
status: closed
planned: 2026-12-14
opened: 2026-12-14
closed: 2026-12-14
branch: sprint-7.7-fly-inbox
base: main
depends_on: ["7.1"]
touches:
  - src/shared/plan.ts              # PlanProgress.steps, optional (P4)
  - src/main/plans/canopy-format.ts
  - src/main/plans/canopy-format.test.ts
  - src/main/api/tools.ts           # the plan tool leaves steps out (P4)
  - src/main/api/protocol.test.ts   # the plan tool's test lives here
  - src/shared/fly.ts               # FlyLine from/to/action (P6); what started a turn (P12)
  - src/main/fly/feed.ts
  - src/main/fly/feed.test.ts
  - src/main/fly/ipc.ts             # P12
  - src/main/agents/claude/turns.ts # P12: the whole prompt, in memory
  - src/main/agents/claude/fly.ts   # P12: AskUserQuestion's answers
  - src/main/agents/claude/fly.test.ts
  - src/main/index.ts               # windowAction's action (P6); P12's wiring
  - e2e/fake-agent/                 # P12: PostToolUse with answers, as measured
  - tools/e1-harness/src/checks.ts  # P12: the answers' shape
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - src/renderer/src/session-badges.tsx # new: the sidebar card's badges, shared with Fly
  - src/main/agents/claude/index.ts         # P12: a turn's start as a Fly event
  - src/main/agents/claude/index.test.ts
  - src/main/agents/claude/turns.test.ts
  - src/main/agents/claude/fly.fixture.json
  - docs/adr/0003-per-session-hook-injection.md # amended: the answers and the whole prompt (P12)
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - src/renderer/src/fly-view.test.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/markdown.tsx   # new
  - src/renderer/src/PlansView.tsx  # its Inline, moved to markdown.tsx
  - e2e/fly.spec.ts
  - e2e/docked-asks.spec.ts
  - e2e/modes.spec.ts
  - e2e/project-settings.spec.ts
  - e2e/messages.spec.ts
  - e2e/sidebar-width.spec.ts
  - tools/screenshots/screenshots.spec.ts
  - docs/guide.md
  - docs/research/briefs/fly-design-brief.md
issues: []
---

# Sprint 7.7 — Fly inbox

- **Phase:** 7 — Fly
- **Artifact:** *Fly* as an inbox (a list of what waits, grouped by repo), a large detail pane for the selected item
  and a context rail with its plan item, batch and train; an overview of every session's tile, shown when nothing
  waits and on a key; Canopy's session as a drawer; a one-line ticker in place of the feed; and the sidebar folded to
  a rail of lights while *Fly* shows. All keyboard-first.
- **Goal:** what waits on the user gets most of *Fly*'s width, and the rest of the page gets out of its way.
- **Seed:** the [Fly inbox brief](../../research/briefs/fly-inbox-design-brief.md) (2026-12-14), with its three
  spikes; T7-11 folded in.

## Plan

- [x] **P1 — The inbox.** *Fly*'s left column lists every queue item, one row each: the light, the session's name, its
  branch, the kind as a pill (*Permission*, *Question*, *Plan*, *Canopy asks*, *Turn ended*), a one-line summary and
  its age. Rows group under their repo's name, with its spend mark (T7-4); within a repo, an item that blocks a
  session comes before a *turn ended* one, and within each, the oldest first (`fly-view.ts`, unit-tested). The *Later*
  fold stays at the list's end. The sessions column and the three-column layout are gone.
- [x] **P2 — The detail.** The selected row's item shows right of the list, large: the session's name and kind, `repo
  › branch` and age, then its whole reply or dialog, scrolling in its pane, and its actions (*Open*, *Mark seen* on a
  turn that ended, *Not yet*), as 7.1's cards had them, with the same leave rules. The first row is selected when
  *Fly* opens; when the selected item leaves, the next row is selected, or the one before at the list's end.
  Selecting a row marks nothing seen.
- [x] **P3 — Markdown as text (T7-11).** A reply in the detail and in Canopy's drawer shows as elements built from
  its Markdown (paragraphs, lists, code, emphasis), never as HTML and never raw: no `##`, `**` or backticks show.
  A small renderer of its own (`markdown.tsx`, from T7-8's `plainText` and *Plans*' inline cells), no new dependency:
  one would need an ADR.
- [x] **P4 — The context rail.** Right of the detail, about 270 px: the session's plan item (its id, title, done of
  total, and its steps when *Plans* has them), its batch (each branch with its state: *ready*, *asks you*, *working*,
  *rides last*; the lead; the mode) and the train's state, then the session's PR, context % and spend today. A session
  in no batch, or with no plan item, says so in a line. Read from what the window holds (`plans`, `batches`, the
  sessions' usage and PR); any gap found is a named `CanopyApi` call, checked in main, recorded in the Log.
  **A sprint's steps are its `## Plan` checkboxes** (maintainer, 2026-12-14, at the opening): Canopy's plan reader
  (`canopy-format.ts`), which today only counts them, also returns each checkbox's text (its first line) and whether
  it is ticked, as an optional `steps` on `PlanProgress` (`src/shared/plan.ts`), unit-tested on the fixture; the rail
  lists them, ticked ones marked. The field is new and optional, so no other reader changes. The session API's `plan`
  tool leaves `steps` out, so its answer stays the size it is (a repo with a hundred sprint files would add every
  step's text). A task has no file: its rail shows its row's *Task* text and *Next step*.
- [x] **P5 — The overview.** Every running session as a tile, grouped by repo: its light, name, branch, plan item and
  progress, last line, and its context bar with %, PR badge and artifact badge, each only when it has one. Each repo's
  heading carries its batch's branches as small bars and the train's state. It shows in place of the inbox when
  nothing waits, and on `v` (or its button) while things wait; `i` (or its button) goes back. A tile's click opens its
  session as *Open* does.
- [x] **P6 — The ticker.** One line at *Fly*'s foot with the latest few feed lines that matter, and *Activity →*, which
  opens *Activity* as its own button does. **Its rule is by sender and kind, never by a line's text** (maintainer,
  2026-12-14, at the opening): it shows turns that ended, messages between sessions, Canopy's notes to the user (the
  train's events: a branch ready, a gate, a merge) and the user's own answers; it leaves out Canopy's notices to a
  session (a lead set or moved, a mode note, a plan branch named) and task lines. The rule is one function in
  `fly-view.ts`, unit-tested per kind.
- [x] **P7 — Canopy's drawer.** Canopy's session moves from its pane to a drawer over the page's right side, closed by
  default, opened by a header button or `c`, closed by the same or Esc. Its asks still reach the inbox like any
  session's.
- [x] **P8 — Keys.** While *Fly* shows and focus isn't in a text field: `j`/`k` (and ↓/↑) move the selection, `o`
  opens, `s` marks a turn seen, `l` is *Not yet*, `v` and `i` switch views, `c` toggles the drawer, Esc closes the
  drawer, then *Fly*. Each key shows on its button. The selected row scrolls into view.
- [x] **P9 — The sidebar's rail.** While *Fly* shows, the sidebar folds to a rail about 56 px wide: *Fly*'s button,
  then each repo's short name and its sessions' lights, with *Plans*, *Usage*, *Activity* and *Settings* as icons at
  its foot. A light's tooltip names its session; a click opens it and leaves *Fly*, as *Open* does, and the full
  sidebar and the session show together. Closing *Fly* any way brings the sidebar back at its saved width, compact or
  not (1.7); the rail is never saved as a width, and the border can't be dragged on it.
- [x] **P10 — The header.** *Fly*, the count of what waits, the *Inbox* and *Overview* buttons, *Canopy's session* and
  the repo filter, which narrows the inbox and the overview alike. The count in the header, on *Fly*'s button and in
  the window's tab stays the queue's.
- [x] **P12 — What started it** (maintainer, 2026-12-14, added after the opening). Above the item, the detail shows
  what the user last said to its session: *You asked* with the prompt that opened its current turn (for a *turn
  ended* item, the turn that ended), whole and scrolling with the detail; or *From <sender>* for a turn a message, a
  notice or a task started (T5-110's `from` and `sender`); then *You answered: <question> → <answer>* for each
  question the user answered in that turn, the latest last. Kept in main's memory only (nothing written beyond what
  *Activity* already writes), capped like a reply, and dropped with the session; where it isn't known (a session
  started before Canopy saw its prompt, a resumed one), nothing shows rather than a guess. The whole prompt is kept
  apart from `TurnRecord.prompt`, which stays the first line, capped, as *Activity* writes it. A question's answer
  is `AskUserQuestion`'s `PostToolUse` `tool_response.answers` (an object keyed by each question's text), read in the
  adapter (`fly.ts`) and nothing else of the response; the fake `claude` sends it only as measured, and
  `pnpm e1 checks` gets a check that it keeps that shape.
- [x] **P11 — Docs.** The Fly brief notes on its decision 3 and P1 that the inbox brief replaced the three columns;
  `docs/guide.md`'s *Fly* section and its screenshots (`pnpm screenshots`) show the new page.

## Testing

### Automated tests
- [x] The worker's close (`docs/workflow.md` → *batch*): `pnpm typecheck`, `pnpm lint`, `pnpm exec prettier --check`
  and `pnpm exec vitest related --run` on the changed files, through the batch's lock; the whole `pnpm check` runs
  once, in the train's gate
- [x] Unit (`fly-view.test.ts`): the inbox's order (repo, then blocking, then oldest), the selection after an item
  leaves, the ticker's filter by sender and kind (C4: none of Canopy's notices to a session nor task lines pass), the
  rail's and the overview's rows built from sessions, plans and batches
- [x] Unit (`canopy-format.test.ts`): a sprint file's `steps`, each checkbox's first line and its tick, in order, with
  a fenced block's boxes and the *Testing* section's left out; (`protocol.test.ts`) the `plan` tool's sprints carry no
  `steps`; (`feed.test.ts`) a message line's `from` and `to`, a window line's `action`
- [x] Unit and e2e (P12): the adapter reads `tool_response.answers` and nothing else of the response; the whole
  prompt kept in memory, dropped with the session; an e2e step with the fake `claude` shows *You asked*, *From
  <sender>* and *You answered* in the detail (a value that crosses main and the window); `pnpm e1 checks`' new check
  on the answers' shape
- [x] e2e `fly.spec.ts`, rewritten for the layout: each kind's row and detail; *Open*, *Mark seen* and *Not yet* by
  click and by key, with the next row selected (C3); a 40-line reply shown whole in the detail (C2); the overview
  when the queue empties and on `v`; the drawer on `c`; the rail's light opens its session with the sidebar back at
  its saved width
- [x] e2e: ten sessions and five items waiting in a 1280 px window, every row reachable in the list with no sideways
  scroll (C1)
- [x] e2e: a reply with `##`, `**` and backticks shows none of them in the detail or the drawer (P3); run once with
  the fix out, and it fails
- [x] `docked-asks`, `modes`, `project-settings`, `messages` and `sidebar-width` specs pass, changed only where they
  read *Fly*'s old cards or columns
- [x] Each spec run alone, without `--` (`pnpm e2e e2e/fly.spec.ts`, then the five above), each test under 8 s
- [x] The built app looked at (`CANOPY_HIDE_WINDOW=1`, a temporary `CANOPY_USER_DATA_DIR`, no
  `ELECTRON_RENDERER_URL`), switching to another session and back

### Manual verification

In the batch's manual-check row, which the lead writes, walked once the batch is on `main`:

- [ ] In a `pnpm dist` build with real sessions in two repos: answer a prompt and clear two *turn ended* items by
  keys alone, and see the next row selected each time
- [ ] With nothing waiting, *Fly* shows the overview; a tile's context %, PR and artifact match its sidebar card
- [ ] A batch's worker selected: the rail shows its plan item, the batch's branches and states, and the train's state
  as `batch` and `train` report them
- [ ] Close *Fly* with the sidebar compact, and with it wide: it comes back as it was
- [ ] After a week of use, the brief's criteria C1–C4 judged by the maintainer (in the batch's retro)

## Parallel work

- **In canopy-lead's batch** (semi-auto), its only branch, place 1; the lead's `plan-<date>` branch rides last and
  holds this sprint's roadmap rows and Changelog line, which this branch's end message sends. No `merge_after`.
- **Owns** everything in `touches`: `src/shared/plan.ts`, `src/main/plans/canopy-format.ts` and its test, the
  session API's `tools.ts` and its test, the window's files listed, `e2e/` and its helpers and the fake `claude` if
  needed, `tools/screenshots/`, `docs/guide.md` and the Fly brief's note.
- **Close as a worker:** the checks under *Automated tests*, the push, `gate` with `kind: check` on the pushed head,
  and a *ready* message to the lead, who builds and gates the train. Heavy runs go through the lock the lead names.
- 7.2 fly-answer waits for this sprint: its answers go into P2's detail pane. A branch that changes *Fly*'s cards or
  `FlyView.tsx` meanwhile conflicts with all of P1–P8.

## Log

- 2026-12-14 — planned; seed: [the Fly inbox brief](../../research/briefs/fly-inbox-design-brief.md), T7-11 folded in.
- 2026-12-14 — opened (planned 2026-12-14), in canopy-lead's semi-auto batch as its only branch. The Plan kept as
  planned (maintainer); its two open questions settled into P4 (a sprint's steps from the plan reader, a task's row
  text) and P6 (the ticker by sender and kind). Added to `touches`: the plan reader, `PlanProgress` and the session
  API's `plan` tool, which leaves the new `steps` out.
- 2026-12-14 — P6 needs a line's sender, receiver and window action, which `FlyLine` didn't carry: main's feed now
  marks a message `from` (`app`, `session`) and `to` (`user`, `session`), and a window line with its `action`. The
  ticker also shows a semi-auto lead's *ran* lines, marked *by the lead*: T7-3's ✓ on Fly's button points to them
  (to confirm with the maintainer). The sidebar card's badges moved to `session-badges.tsx` for the overview and the
  rail; *Plans*' `Inline` moved to `markdown.tsx`.
- 2026-12-14 — P12 added by the maintainer (through the lead): what started the selected item's turn.
- 2026-12-14 — P12 built: the adapter sends a turn's start to main as it opens (`turn-start`: its id, who started it,
  the whole prompt up to 64 KiB) and a question's answers (`answers`, read from `tool_response.answers` alone); main
  keeps the last 3 starts a session, in memory, in `FlySnapshot.starts`. ADR 0003 amended; `pnpm e1 checks` gets
  `fly-answers`, its fixture cut from the 2026-12-14 checks run on 2.1.347; the fake's `flyanswer` replays it.
- 2026-12-14 — e2e: `fly.spec.ts` rewritten (8 tests, each under 7 s), the other five specs changed only where they
  read Fly's cards or clicked a session while Fly showed (now its rail light). P3's checks of the detail and the drawer
  and P12's of *You answered* each run once with the fix out: each failed at its own step. `##` maps to `h3`, under
  the detail's heading. A permission's row shows its command, file or URL rather than its JSON.
- 2026-12-14 — P11: the guide's *Fly* section rewritten with a key table and a new `fly.png`; `pnpm screenshots`
  also refreshed every other image, which predated *Fly* and *Activity* in the sidebar. The screenshot's waiting
  prompt is the fake's `flyask`, so Fly shows a whole input. `protocol.ts` names no `plan` field, so it stays.
- 2026-12-14 — Looked at in the built app (hidden window, its own data folder, 1280 px): the inbox, a Markdown reply
  with a table, code and a quote as elements, the overview, and the rail's light to a session and back to Fly.

## Close

- **Outcome:** *Fly* is an inbox. Its left column lists what waits, one row each (light, name, kind's pill, one line,
  age), grouped by repo with what blocks first; the selected item shows large beside it, with *What started it* (the
  user's prompt, a message's sender, the questions answered in the turn) and Claude's Markdown as elements; the
  context rail shows its plan item (a sprint's steps, a task's row), its batch and the session; the ticker has the
  latest lines that matter by sender and kind; the overview shows every session as a tile when nothing waits or on
  `v`; Canopy's session is a drawer on `c`; every action has a key; the sidebar folds to a rail of lights while *Fly*
  shows. Branch `sprint-7.7-fly-inbox`, [PR #185](https://github.com/eyalalon171/canopy/pull/185).
- **Tests:** on the closing tree, through the batch's lock: `pnpm typecheck`, `eslint` and `prettier --check` on the
  changed files, `vitest related --run` on them (39 files, 700 tests) and `tools/e1-harness/src/checks.test.ts` (96);
  `e2e/fly.spec.ts` (8 tests, the slowest 6.5 s), then `docked-asks`, `modes`, `project-settings`, `messages` and
  `sidebar-width` (10 tests, the slowest 7.1 s), each alone. The gate is the train's.
- **Manual verification:** in the batch's manual-check row, on a build of `main` once the batch is merged (the Testing
  section's five checks).
- **Decisions recorded:** ADR 0003 amended (`tool_response.answers`, the prompt kept in memory); the Fly brief's notes
  on decision 3 and P1; `docs/guide.md`'s *Fly* section.
- **Retro:**
  - *Surprises:* the ticker rule as settled (by sender and kind) leaves out a semi-auto lead's *ran* lines, yet T7-3's
    ✓ on Fly's button points to them and `modes.spec.ts` reads them on Fly: kept in the ticker, to confirm. Every
    screenshot in `docs/images/` predated *Fly* and *Activity* in the sidebar, so `pnpm screenshots` changed them all.
    The first look at the built app caught a turn's reply before it arrived (it fills in a moment after `Stop`),
    which a look has to wait out.
- **Deferred:** the rail's *Session* part shows the context bar and spend only; its light, mode and branch are in the
  detail's head and the inbox row. A selected row isn't kept across closing and reopening *Fly*: the first row is
  selected on show.
- **Deviations:**
  ```yaml
  - action: add
    target: src/shared/fly.ts FlyLine
    change: from (app, session), to (user, session) and action (the window action), set by main's feed
    rationale: P6's rule is by sender and kind, which the line didn't carry
  - action: add
    target: P6's ticker
    change: a semi-auto lead's ran lines are shown, marked by the lead
    rationale: T7-3's ✓ on Fly's button points to them; to confirm with the maintainer
  - action: add
    target: src/renderer/src/session-badges.tsx, src/renderer/src/markdown.tsx
    change: the sidebar card's badges and Plans' Inline moved out of App.tsx and PlansView.tsx
    rationale: the overview, the rail and the detail reuse them
  - action: add
    target: P12
    change: added after the opening (maintainer, through the lead), with ADR 0003's amendment and the fly-answers check
    rationale: the detail says what started the turn
  ```
- **Next hint:** 7.2 fly-answer puts its answers into the detail's action row, beside *Open*, with keys of their own.

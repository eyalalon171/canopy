---
sprint: "7.8"
phase: 7
title: Fly focus — arrows through the overview, a pop-out, and a HUD
status: closed
planned: 2026-12-15
opened: 2026-12-16
closed: 2026-12-16
branch: sprint-7.8-fly-focus
base: origin/main
depends_on: ["7.7", "7.2"]
touches:
  - src/renderer/src/FlyView.tsx       # the overview's focus, the pop-out, Enter, the Esc ladder
  - src/renderer/src/fly-focus.ts      # new: moving by position, the pop-out's side, the HUD's ring
  - src/renderer/src/fly-focus.test.ts # new
  - src/renderer/src/FlyHud.tsx        # new: the HUD, its readable centre and its ring
  - src/renderer/src/FlyOverview.tsx   # new: the overview's tiles, their focus and the pop-out
  - src/renderer/src/FlyParts.tsx      # new: the parts the detail, the pop-out and the HUD share
  - src/renderer/src/styles.css
  - src/renderer/src/App.tsx           # where Fly was opened from; the terminal's host while live
  - src/renderer/src/TerminalPane.tsx  # P8: the session's one terminal moved into the HUD and back
  - src/renderer/src/terminal.ts
  - src/renderer/src/ShellPane.tsx     # P10: its fits held while Fly shows
  - e2e/fly.spec.ts
  - tools/e1-harness/src/checks.ts     # P1: Claude's redraw after a resize, as measured
  - tools/e1-harness/src/checks-run.ts
  - tools/e1-harness/src/checks.test.ts
  - tools/e1-harness/src/checks.fixture.json
  - tools/e1-harness/src/session.ts    # a session's resize and its whole buffer
  - tools/screenshots/screenshots.spec.ts # the HUD's screenshot
  - docs/images/
  - docs/research/briefs/fly-inbox-design-brief.md # a note on decisions 6 and 8
  - docs/guide.md
issues: []
---

# Sprint 7.8 — Fly focus: arrows through the overview, a pop-out, and a HUD

- **Phase:** 7 — Fly
- **Artifact:** *Fly*'s overview driven by the keyboard: a focus moved by arrows, the focused session popping out over
  its neighbours, a HUD (`Enter`) with one session's readable centre and every other session around it, the session's
  own terminal on a key, and one Esc ladder back to where the user came from.
- **Goal:** triage and supervise every session from the keyboard in *Fly*, without losing one's place.
- **Seed:** the [Fly focus brief](../../research/briefs/fly-focus-design-brief.md) (2026-12-15, 4 rounds and one
  spike), decisions 1–12; it amends the [Fly inbox brief](../../research/briefs/fly-inbox-design-brief.md)'s decisions 6
  and 8.

## Plan

- [x] **P1 The live terminal's trial, at the opening** (the brief's C5): with the real `claude` in a throwaway repo
  under `canopy-e1/`, in the hidden built window, move a running session's terminal into a HUD-sized host and back ten
  times, resized each way. It passes when no output is lost (its scrollback included), Claude's screen reads right after
  each redraw, and it shows within 150 ms each way. The result and the numbers go in the Log; P8 is built only if it
  passes (else the brief's deferral, and the rest ships). Claude's redraw after a resize gets a `pnpm e1 checks` check
  (`CLAUDE.md` → *Once a sprint depends on what a trial measured*).
- [x] **P2 A focus in the overview, moved by position** (decision 2): one tile has a visible focus ring and a real focus
  (a roving `tabindex`, announced by its session's label); ←↑→↓ focus the nearest tile in that direction, across repo
  groups, and past the last tile it stays; a click focuses. With twelve sessions in three repos at 1280 × 800, any
  session is focused from any other in five presses or fewer (C1, amended 2026-12-16: the grid's own distance).
- [x] **P3 The focused tile pops out** (decision 3): about twice its size, drawn over the tiles to its right and below,
  opening left or up near the window's edge so it is never cut off. It shows the repo › branch, the plan item and
  progress, context % and spend, the tool running, the last reply as Markdown elements, the plan's steps, and a waiting
  dialog with 7.2's buttons, which a click answers and its keys don't (decision 8). Moving the focus moves no other
  tile, by 0 px (C2).
- [x] **P4 One focus, kept** (decision 10): the session focused in the overview is the one whose item the inbox selects,
  and the other way round; `v` and `i` keep it in view. Closing and reopening *Fly* shows the view it was left in on the
  same focus, never the HUD or the live terminal (C4).
- [x] **P5 The HUD on `Enter`** (decisions 4 and 5): from the overview or the inbox, on the focused session: a 5 × 5
  grid, the session in the 3 × 3 centre, the others in the ring in the overview's order, the nearest 16 when there are
  more. ←/→ centre the previous or next session, ↑/↓ the previous or next repo's first; a click on a ring tile centres it.
- [x] **P6 The HUD's readable centre** (decision 5): the session's head as the pop-out's, its last three turns from
  *Activity*'s rows (`activityRows`: the prompt, the tool calls in one line, the reply as Markdown elements) and the last
  reply, updating as the session works, and a waiting dialog with 7.2's answers, whose keys answer there (decision 8).
  No new `CanopyApi` call; a gap found is a named call checked in main.
- [x] **P7 The HUD counts as looking** (decision 7): a session put in the HUD's centre has its *turn ended* item marked
  seen, as *Open* does; focusing a tile or its pop-out never does.
- [x] **P8 The live terminal on `t`** (decision 6, if P1 passed): the session's own terminal moves into the HUD's
  centre, fitted to it, and takes the keys; **⌘Esc** gives it back to the readable centre, plain Esc reaching Claude.
  Leaving the HUD returns it to the workspace fitted to its pane there; never a second xterm.
- [x] **P9 The Esc ladder** (decision 11, C3): live terminal → (⌘Esc) HUD → (Esc) the overview on the same focus → (Esc)
  the workspace, on the session and tab the user opened *Fly* from; Canopy's drawer, when open, closes first. `o` opens
  the focused session instead.
- [x] **P10 The workspace keeps its place** (accepted default, C4): after a round trip through *Fly* with no live
  terminal, the session shows the same tab at the same scroll, and its terminal was not resized or redrawn.
- [x] **P11 No animation** (decision 9): the focus, the pop-out, the HUD and each view switch are instant.
- [x] **P12 The docs:** `docs/guide.md`'s *Fly* section with the keys; the Fly inbox brief's note on decisions 6 and 8;
  the README's and the guide's screenshots taken again (`pnpm screenshots`).

## Testing

### Automated tests

- [ ] `pnpm check` passes; the train's gate passes
- [x] `fly-focus.test.ts`: moving by position across groups of uneven rows; staying at the edges; the pop-out's side at
  each edge; the ring's slots and the nearest 16 of 20
- [ ] `fly-view.test.ts`: the shared focus between the overview and the inbox; reopening on the view and focus left,
  never the HUD
- [x] `e2e/fly.spec.ts`, with the fake `claude`:
  - C1: twelve sessions in three repos at 1280 × 800, every pair reached in five presses or fewer
  - C2: every other tile's box unchanged, to the pixel, across a run of arrow presses with the pop-out open
  - C3: each Esc of the ladder goes up one level, ending on the session and tab Fly was opened from
  - C4: leaving and reopening Fly keeps its view and focus; the workspace's tab and scroll come back unchanged
  - the HUD marks a *turn ended* item seen and the pop-out doesn't; a dialog's key answers in the HUD and not from the
    pop-out
  - each test of a fix run once with the fix taken out, failing (`CLAUDE.md`)
- [x] `pnpm e1 checks`: the new resize-redraw check passes on the installed Claude Code

### Manual verification

In the batch's manual-check row, once the batch is on `main`:

- [ ] With the real `claude` in several sessions, the maintainer drives the overview by arrows only, opens the HUD with
  `Enter`, steps through sessions with ←/→ and repos with ↑/↓, and answers a waiting permission in the HUD by its key
- [ ] `t` in the HUD: the session's terminal, typeable, readable after its redraw; ⌘Esc back; Esc out of the HUD and
  out of Fly lands on the session and tab Fly was opened from
- [ ] After two weeks, the brief's success measures

## Parallel work

In the lead's batch of 2026-12-16 (Session 1's), approved by the maintainer at its start, beside T7-20, T5-116 and
T5-115. Its boundary:

- **Owns** `e2e/fly.spec.ts` and `e2e/app.ts` this batch. T5-116 owns `e2e/fake-agent/`: a change there is asked of
  T5-116's session by message.
- **T7-20** adds *Activity* logging of *Fly*'s card actions: its branch is merged into this one once its session says
  it is ready, and the HUD's answers and keys log through its call, whose shape it sends early.
- **The e1 check files** (`tools/e1-harness/src/checks.ts`, `checks-run.ts`, `checks.test.ts`,
  `checks.fixture.json`): T5-116 adds its check first; this branch keeps both.
- **`App.tsx` and `styles.css`:** T5-115 edits the sidebar card and merges first; keep both.
- **`docs/guide.md`:** T5-116 adds a settings section; keep both.
- **A `CanopyApi` call**, if one is needed, goes in a block of its own commented 7.8 at the end of `CanopyApi`, of
  `CHANNELS` and of the preload's object.
- **Stays out of** `src/main/batch/`, `scripts/`, `vitest.config.ts`, the Claude adapter and *Settings*.
- **Tests:** `pnpm e2e e2e/fly.spec.ts` and any other spec the change reaches, not the full suite (the train's gate
  runs it); every heavy run through `lockf -k /tmp/canopy-batch-2026-12-16.lock`. UI changes looked at in the built app
  (hidden window, a temporary `CANOPY_USER_DATA_DIR`, no `ELECTRON_RENDERER_URL`), switching sessions and back;
  `pnpm screenshots` for P12, through the lock.
- **Merge order:** last of the workers, after T7-20, T5-116 and T5-115 (declared with `merge_after`).

## Open questions

- None that block the opening; P1's result decides P8.

## Log

- 2026-12-15 — planned; seed: the [Fly focus brief](../../research/briefs/fly-focus-design-brief.md)
- 2026-12-16 — opened (planned 2026-12-15), in the lead's batch of 2026-12-16
- 2026-12-16 — P1's trial (C5), Claude Code 2.1.348 with Haiku in a throwaway repo under `canopy-e1/`, the hidden
  built window at 1280 × 800: the session's xterm element moved into a 734 × 456 host (92 × 30) and back to its pane
  (131 × 49), fitted each way. **At rest**, after a 150-line reply, ten round trips lost nothing, and the screen read
  right after each redraw (screenshots); it showed in 5.6–16.3 ms (median 12 ms into the HUD, 8 ms back), and
  Claude's redraw arrived 4–20 ms after the fit. **During a turn** streaming 300 lines, seven round trips lost 8 lines,
  in pairs about every 67 (1044–1045, 1110–1111, …), though the transcript has them all; **a plain window resize at the
  same cadence lost the same kind of pairs** (2028–2029, 2095–2096, …), and a turn with no resize lost none: the loss is
  Claude Code's redraw on a change of height while it streams, which the workspace meets today on any window resize,
  not the move's. Each grow back also leaves about 15 lines of Claude's last screen again in the scrollback, as a
  window resize does. C5 as written fails during a turn; the decision on P8 went to the maintainer
- 2026-12-16 — P8 is built as planned (maintainer): a move during a turn loses lines as a window resize does today;
  the e1 check records it after each Claude Code upgrade, and the guide says the transcript keeps every line
- 2026-12-16 — C1 amended (maintainer): five presses or fewer, the grid's own distance. The overview has 4 tiles a
  row at 1280 px (240 px columns), and any grid of 12 tiles is 5 presses corner to corner; decision 2 stands
- 2026-12-16 — T7-20's branch merged in at 7a647f3 (no conflicts): the HUD's answers log through `FlyAnswer`, which
  logs itself; T5-116's branch merged in at 2260766 before the e1 check, which goes after its `ask-line`
- 2026-12-16 — P10: Fly's fold of the sidebar widened the workspace and refitted every terminal; the fits are held
  while Fly shows (`holdTerminals`) and a lent terminal is resized back to its saved size, so a round trip leaves the
  xterm at 47 rows, as it was. Without the hold the e2e test's width check fails (1205 px for 1025)
- 2026-12-16 — the look in the built window (3 repos × 4 sessions at 1280 × 800) found three bugs, each with an e2e
  assertion run once with its fix out, failing: the pop-out drawn at the overview's bottom left after the HUD (its
  layout effect read the section's ref, which React attaches after a child's layout effects on a remount; it reads its
  own parent now); the focused tile's ring peeking around its pop-out; and the HUD's open turn hidden while a dialog
  waits in it (shown only while *working*). The 7.7 overview's all-clear line sat under the overview, now positioned
  for its pop-out, and took no clicks: it stacks above it again
- 2026-12-16 — `pnpm e1 checks --only resize-redraw` on Claude Code 2.1.348 with Haiku: twenty resizes at rest each
  redrew in 2.7–13.6 ms with the input box after every one; five round trips while 300 lines streamed lost 4 lines
  (23, 83, 143, 203), every 60, the transcript holding all 300: P1's measure in the harness's own terminal. The check
  fails past two lines a round trip
- 2026-12-16 — `pnpm e2e` of fly, activity, docked-asks, messages, modes and project-settings: 27 passed;
  `messages.spec.ts:65` took 9.2 s beside the others and 7.6 s alone (it opens Fly's inbox once, which 7.8 leaves as
  it was); `pnpm screenshots` retaken, with the HUD's (`docs/images/fly-hud.png`)

## Close

- **Outcome:** Fly's overview is driven by the arrows: a focus moved by position across repo groups, any of twelve
  sessions in three repos within five presses at 1280 × 800, and the focused tile's pop-out over its neighbours,
  moving none, with the session's head, its last reply whole, its plan's steps and a waiting dialog answered by a
  click. `Enter` puts the focused session in the HUD's centre, the nearest 16 around it, its last three turns readable
  from *Activity*'s rows and its dialog answered by key, and marks its ended turn seen. `t` lends the centre the
  session's own terminal (never a second xterm) and ⌘Esc gives it back. Each Esc goes up one level, to the session and
  tab Fly was opened from, its terminal as it was; Fly reopens on its view and focus, never in the HUD.
- **Tests:** `fly-focus.test.ts` (moves, reach, the pop-out's side, the ring, the HUD's steps, a session's card, the
  tools line, the turns kept); two e2e tests in `e2e/fly.spec.ts` for C1–C4, P2–P10 and decision 8, and the T7-7
  test's tile opened by a double click; `pnpm e1 checks`' `resize-redraw`, with its fixture and four unit tests. Each
  fix's assertion was run once with the fix out, failing (*Log*). The worker's checks: typecheck, lint,
  `prettier --check` and `vitest related --run` on the changed files, and `pnpm e2e` of the six specs that open Fly.
  `pnpm check` and the full suite are the train's gate.
- **Manual verification:** in the batch's manual-check row (*Testing → Manual verification*).
- **Decisions recorded:** C1 amended to the grid's own distance, and P8 built though a move while Claude streams
  drops lines as a window resize does (maintainer, *Log*). The Fly inbox brief notes the amendment of its decisions 6
  and 8. No ADR: no new `CanopyApi` call, no new data from main.
- **Retro:** the look found what the unit tests couldn't: a layout effect that read a parent's ref, which React sets
  only after the children's layout effects on a remount, left the pop-out unplaced once the HUD closed; and the HUD
  hid the turn a dialog waits in. Both needed the built window and a round trip through the HUD to show. A harness
  fixture must score PASS on every check (`checks.test.ts`), so a loss known and accepted is asserted as a bound, not
  left as a standing WARN.
- **Deferred:**
  - The tool a session runs, in the pop-out's head (P3): the window has no source for it; only the Claude adapter
    sees a tool's start, and this sprint stayed out of the adapter. The head names a waiting dialog's tool instead. A
    task row: the adapter reports a session's running tool, and the head shows it.
  - `messages.spec.ts:65` is at 7.6 s alone against its 8 s budget, and over it beside other specs.
- **Deviations:**
  ```yaml
  - action: changed
    target: P3, the tool running
    change: the pop-out's head shows the tool a dialog waits on, not the one running
    rationale: only the Claude adapter sees a tool's start, and the boundary kept this sprint out of it; a task row
  - action: changed
    target: P9, the HUD's Esc
    change: Esc from the HUD goes back to where it was opened, the inbox or the overview, on its session
    rationale: Enter opens the HUD from the inbox too (P5); going back to the overview from there would change the view
  - action: changed
    target: Testing, fly-view.test.ts
    change: the shared focus and the reopen are tested end to end only, in the HUD's e2e test
    rationale: they are FlyView's state, with no pure function to test; fly-view.ts is unchanged
  - action: changed
    target: P7, the look's Activity row
    change: putting a session in the HUD marks its turn seen without a row in Activity
    rationale: T7-20's call logs a card's button or key; a look is neither, as a look at the session in the workspace
  ```
- **Next hint:** the running-tool row (the adapter's) before Fly's next look; then the brief's success measures after
  two weeks.

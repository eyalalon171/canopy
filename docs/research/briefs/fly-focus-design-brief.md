# Fly focus — design brief

- **Produced by:** `/canopy:interview`, 2026-12-15, 4 rounds and one spike.
- **Subject:** driving *Fly*'s overview by keyboard: a focused session that grows to a "medium" size, a HUD that shows
  one session almost whole with the others around it, and the transitions between the workspace and *Fly* and inside
  *Fly*.
- **Seed:** the maintainer's note: "a way to scroll through using keyboard different sessions … one is highlighted and
  then i would just navigate using keyboard arrows … the focussed session would be expanded to 'medium' size … and then
  can also select to see a HUD view … almost the full session in a focussed center and all the other sessions visible
  around it. Also we need to review UX on transitions between pages and tabs."
- **Amends:** the [Fly inbox brief](fly-inbox-design-brief.md): its decision 6 (the overview, mouse only) and decision 8
  (keys, the inbox's only); it brings back, in a new form, its deferred *column per session* ("a per-session view could
  then open from a tile").
- **Next step:** `/canopy:sprint-plan 7.8 fly-focus` with this brief as seed, as the next batch's lead item.

## Terrain (what is physically here)

- **Load-bearing, shipped:** 7.7's overview (`Overview` in `FlyView.tsx`): tiles grouped by repo with the light, name,
  branch, plan progress, last line, context %, PR and artifact badges, a click opening the session. Fly's keys
  (`FlyView.tsx`, `onKey`): `j`/`k` and ↑/↓ in the inbox, `o`, `s`, `l`, `v`, `i`, `c`, and Esc closing the drawer,
  then Fly. T7-15 keeps Fly's selection across a reopen; T7-16 opens the inbox with *Later* open.
- **7.2 (merged 2026-12-15):** answers in place in the inbox's detail, each with its key (`a d e p r 1–9`), through
  Canopy's answering hook (ADR 0026).
- **One terminal per session:** every running session's `TerminalPane` stays mounted, hidden while another shows
  (`App.tsx`); an xterm draws in one place, so a terminal shown in the HUD is the same one moved there, and showing it
  at another size resizes Claude's screen, which redraws it.
- **The inbox brief's rule:** selecting a row looks at nothing (a *turn ended* item leaves only on *Open*, *Mark seen*
  or the user's next turn).
- **Scale:** more than ten sessions across repos; a window 1280 px wide must work.

## The spike

One static page, private, with eleven sessions in three repos at the rail's width, driven by the real keys:
four medium tiles (A a pop-out over the neighbours, B grown in place with the grid reflowing, C a detail dock beside the
grid, D a peek panel under the focused row), four HUDs (1 tiles around the centre, 2 side columns, 3 a filmstrip, 4 the
rail's lights with the neighbours peeking), motion of none, 120 or 200 ms, and arrows by position or in order. Picked:
**A**, **1**, **none**, **by position**.

## Decisions

1. **Scanning and supervising both** (maintainer): the overview with its focus is for triage, the HUD for following one
   session while the others stay in view, about as often each.
2. **A focus in the overview, moved by arrows by position** (maintainer): each arrow focuses the nearest tile in its
   direction, across repo groups; past the last tile it stays. The focused tile has a ring.
3. **The focused tile grows in place** (maintainer, spike A; amended 2026-12-16 by T7-25, spike B): over two columns and
   two rows from its own place, and the grid makes room, so no tile is covered, though the tiles after it move; in the
   last column it grows left, in a one-column grid down only. The arrows go by the tiles' places with none grown, so
   the room it makes never changes where an arrow goes. It shows (T7-23, spike 2's D with C's band) a band in the
   sidebar's pill colour with the status and its time, the session's repo › branch, plan item and progress, the tool its
   dialog waits on, what was asked and the turn's tools, the last reply (Markdown as elements, a few paragraphs), the
   plan's steps, any dialog waiting with 7.2's buttons, and at its foot context %, spend and the lead's mark. *Was:*
   about twice its size, drawn above the tiles to its right and below, which never moved; near the window's edge it
   opened left or up. In T4-47's walk (2026-12-16, step 8) it hid the neighbour beside it until the focus moved.
4. **Enter opens the HUD on the focused session**, from the overview or the inbox (maintainer).
5. **The HUD: a readable centre with every other session as a tile around it** (maintainer, spike 1): a 5 × 5 grid, the
   centre 3 × 3, the others in the ring in order, the nearest 16 when there are more (the rest stay the rail's lights).
   The centre is live-updating and readable: the session's head (T7-23: one strip tinted in its light's colour, with
   its status and time, name, place and marks; each ring tile has the overview tile's edge and status line), its recent
   turns (the user's prompt, the reply as Markdown elements, the tool calls in a line), and a waiting dialog with 7.2's
   answers. In the HUD, ←/→ step to the previous or next session, ↑/↓ to the previous or next repo; a click on a ring
   tile centres it. The rail marks the centre's session as the sidebar marks the selected one (T7-24).
6. **The live terminal on a key** (maintainer): `t` moves the session's own terminal into the HUD's centre, resized to
   it (Claude redraws), typeable; **⌘.** steps back to the readable centre, since Esc belongs to Claude (it
   interrupts a turn), and so does a click on the key's hint below it. Leaving the HUD gives the terminal back to the
   workspace at its size there. *Amended 2026-12-16 (maintainer, T7-28): the key was ⌘Esc, which a real keystroke
   never brought to Canopy on a Mac in T7-28's check (the ⌘ key arrived and the Escape didn't, in main, the page and
   the menu alike), while ⌘., macOS's own cancel, did. Main catches the key in `before-input-event`, ahead of the page
   and xterm, and takes ⌘Esc too where it arrives.*
7. **The HUD counts as looking; focus doesn't** (maintainer): a session put in the HUD's centre marks its *turn ended*
   item seen, as *Open* does; moving focus over tiles, the pop-out included, never does.
8. **Answer keys where the dialog shows whole** (maintainer): 7.2's keys answer in the inbox's detail and the HUD's
   centre; the pop-out shows the dialog and its buttons, which a click answers, but its keys don't, so scanning with
   arrows can't misfire.
   *Amended 2026-12-16 (maintainer, T4-50's walk; T7-34):* the pop-out's keys answer too. Its buttons carried T7-22's
   keycaps, which a press didn't honour, and the walk stalled on it; the arrows only move the focus, and the grown tile
   shows the whole dialog and its session before a key answers it. The HUD's centre says when text runs past its top
   or bottom edge, `j` and `k` scroll it, and a dialog that opens below the fold is scrolled into view (T7-34).
   *Amended 2026-12-17 (maintainer, #228; T7-36):* Shift+↑ and Shift+↓ scroll the HUD's centre and the pop-out, in
   place of `j` and `k`, which move the inbox's selection; no Shift+arrow moves the focus. The pop-out scrolls under
   its band, says what runs past its edges and scrolls a dialog that opens below its fold into view, as the centre
   does, and a question card's answer row stays at the foot of either (T7-30).
9. **No animation** (maintainer): focus, the pop-out, the HUD and every view switch are instant.
10. **One focus, kept** (maintainer): the session focused in the overview is the one whose item the inbox selects, and
    the other way round; `v`/`i` keep it in view. Reopening Fly shows the view it was left in (inbox or overview) on the
    same focus, never the HUD or the live terminal.
11. **The Esc ladder** (maintainer; ⌘. since T7-28, decision 6): live terminal → (⌘.) the HUD → (Esc) the overview
    on the same focus → (Esc) the workspace, on the session and tab the user came from; `o` opens the focused session
    instead. Canopy's drawer, when open, closes first, as today.
12. **One sprint, the live terminal's trial at its opening** (maintainer): **7.8 fly-focus**, the next batch's lead
    item. The live terminal is built only if the trial passes C5; otherwise it is deferred with that trigger, and the
    rest ships.

## Accepted defaults (stated with veto; not vetoed)

- **The workspace keeps its place:** coming back from Fly, the session shows the tab it showed (Claude, Files, Changes,
  a shell) at the same scroll, its terminal not redrawn.
- **Entering Fly never moves the view under the user:** the sidebar folds to the rail at once (7.7), and Fly opens on
  its last focus (T7-15).
- **No new data from main:** the pop-out and the HUD read what the window holds (the cards, the last reply, the plan
  items, the batch view) and *Activity*'s turn rows, which the window already reads; a gap found while building is a
  named `CanopyApi` call in the sprint, checked in main.
- **The mouse still does everything:** a click focuses a tile, a double click or *Open* opens it, a ring tile's click
  centres it; hovering moves nothing.
- **Accessibility:** the focus is a real focus (a roving `tabindex`), visible, announced by its session's label.

## Pre-registered criteria

For the 7.8 build, judged in its e2e tests and by the maintainer after a week of use:

- **C1, reach:** with twelve sessions in three repos at 1280 × 800, any session is focused from any other in four arrow
  presses or fewer.
- **C2, stillness** (amended 2026-12-16, T7-25): moving the focus covers no tile, at the right edge too, measured in an
  e2e test; the tiles after the focused one move to make it room. *Was:* moving the focus moves no tile but the focused
  one, by 0 px.
- **C3, the Esc ladder:** each step of decision 11 goes up exactly one level, none skipped or repeated.
- **C4, place kept:** leaving and reopening Fly gives the same view and focus; the workspace's tab, scroll and terminal
  come back unchanged.
- **C5, the live terminal** (the trial at 7.8's opening, with the real `claude` in a throwaway repo): moving a running
  session's terminal into the HUD and back ten times loses no output (its scrollback included), leaves Claude's screen
  readable after each redraw, and shows within 150 ms each way.

A failed criterion triggers diagnosis and a discussion with the maintainer, not an automatic rollback.

## Deferred pile (each with a named trigger)

- **Animation of the focus, the pop-out and the HUD:** back if the maintainer finds an instant switch disorienting
  twice in a week.
- **The other HUD layouts** (side columns, filmstrip, lights and peeks): back if the ring leaves the centre too small to
  read at 1280 px.
- **Arrows in the list's order:** back if moving by position surprises the maintainer in use.
- **Answer keys in the pop-out:** back if triage from the overview feels slow after two weeks.
- **The live terminal in the HUD**, only if C5 fails: back once a way to move or mirror the terminal passes it.

## Touchpoints (what the build must change on purpose, not drift from)

- **The Fly inbox brief:** a note on decisions 6 and 8 that this brief adds the overview's focus, the pop-out, the HUD
  and their keys; its deferred *column per session* answered by the HUD.
- **The Fly brief and ADR 0026:** none to change; 7.2's answers and their keys are reused, in the HUD's centre too.
- **Sprint 7.7's spec `e2e/fly.spec.ts`:** grows with the focus, the pop-out, the HUD and the Esc ladder; C2 and C3 are
  tests there.
- **`TerminalPane.tsx` and `terminal.ts`:** the live terminal moves the session's one terminal, never a second xterm,
  and gives it back fitted; the workspace's own tests (`e2e/canopy.spec.ts`'s switching) still hold.
- **ADR 0007 and 0013:** no new `CanopyApi` call is planned; any added is checked in main.
- **`docs/guide.md`'s *Fly* section and the README's screenshots** (`pnpm screenshots`).

## Roadmap implications

- A new sprint, **7.8 fly-focus**, in Phase 7, the next batch's lead item, before 7.4 full-auto.

## Success measures (after two weeks of use)

- The maintainer follows a session from the HUD rather than opening it, for a turn's length at least, most days.
- Triage of five or more waiting items happens from the keyboard, with no mouse, in Fly's overview or inbox.
- No report of losing one's place on leaving or reopening Fly.

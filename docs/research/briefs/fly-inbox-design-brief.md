# Fly inbox — design brief

- **Produced by:** `/canopy:interview`, 2026-12-14, 4 rounds and three spikes.
- **Subject:** *Fly*'s layout, rethought after a day of use. The 7.1 page (queue | sessions | feed) gives a third of its
  width to what waits on the user, the most important thing on it, and the rest to two columns the maintainer finds
  redundant (the sessions column repeats the sidebar) and busy (the feed).
- **Seed:** the maintainer's note: "the sessions column is redundant, the feed is very busy and the things that need
  me are too small, and they are actually the most important things. It should really be a clean, neat, modern,
  useful experience."
- **Amends:** the [Fly brief](fly-design-brief.md): its decision 3 (progress beside the queue) and its P1 layout
  (three columns, picked 2026-12-11 before 7.2's answers were designed into the cards).
- **Next step:** `/canopy:sprint-plan 7.7 fly-inbox` with this brief as seed, before 7.2 fly-answer.

## Terrain (what is physically here)

- **Load-bearing, shipped:** 7.1's main side stays as it is: `FlyQueue` (cards, *Later*, each card's leave rule),
  the feed's lines and each session's last reply (`src/main/fly/`), with T7-13's `flySeen` and T7-10's *Mark seen*.
  The redesign is the window's: `FlyView.tsx` and `fly-view.ts`, which 7.1, T7-7, T7-9 and T7-13 shaped.
- **Already in the window:** what the sidebar's cards show (2.11's context bar and auto-compact tick, the PR badge
  from the status line, 2.12's artifact badge, 1.7's compact card), a batch's branches and states (`batch-view.ts`,
  5.7 and 5.18), each session's plan item as *Plans* reads it (7.1's sessions column), T7-4's spend mark, T7-7's
  `repo › branch`.
- **7.2 is next**, and puts each answer into the card: a permission prompt's *Allow*, *Deny* and session rules, a
  question's options and a typed answer, a plan approval, a prompt sent from a turn's card. Whichever layout wins
  must give the item being answered the room.
- **Scale:** the maintainer runs more than ten sessions at once across repos. A column per session holds about five
  across before it scrolls sideways.

## The spikes

Two static pages, private, with sample data of twelve sessions in three repos and five items waiting.

1. **Five layouts:** a column per session (the maintainer's first idea), an inbox and detail, one item at a time, a
   board by state, and a band of waiting cards over session tiles. Picked: **the inbox and detail**. The columns
   showed the scale problem at twelve sessions: what waits was spread across them, half off screen.
2. **The inbox in depth:** three places for plan progress and the batch's state (a context rail, the list's rows, a
   header strip), and the view when nothing waits. Picked: **the context rail**, and the overview as drawn, with
   each session's context %, PR and artifact added.
3. **In the built window:** the inbox drawn over the real app with nine sessions in three repos at 1440 × 900, beside
   five ways to treat the sidebar while Fly shows (left as is, dragged to its compact width, folded to a rail of
   lights, hidden, or turned into the inbox itself). The full sidebar took about 330 px and repeated the inbox and
   the overview, and the detail's buttons wrapped. Picked: **the rail**.

## Decisions

1. **Fly is for acting on what waits** (maintainer). Watching running sessions is secondary; the sidebar and the
   overview (decision 6) cover it.
2. **An inbox and a detail** (maintainer, spike 1, layout B): on the left, a list of what waits, one row each (the
   light, the session's name, its branch, the kind as a pill, a one-line summary, its age); on the right, the
   selected item, large: its whole reply or dialog, its actions, and from 7.2 its answers and a reply box. 7.1's
   cards, actions and leave rules carry over unchanged (*Open*, *Not yet* and the *Later* fold, *Mark seen* on a
   turn that ended).
3. **The list's order: by repo, then what blocks a session, then the oldest** (maintainer). Within each repo's group,
   a permission prompt, a question, a plan approval and Canopy's ask (a session waits until it is answered) come
   before a turn that ended; within each, the oldest first. A repo's heading carries its spend mark (T7-4).
4. **The sessions column goes; the feed becomes a one-line ticker** (maintainer). The ticker shows the latest few
   events that matter (a turn ended, a branch ready, a gate, a merge), with none of Canopy's own bookkeeping (lead
   changes, mode notes, a plan branch named), and links to *Activity*, which keeps the whole history (5.19).
5. **A context rail for the selected item** (maintainer, spike 2): a narrow column right of the detail with its
   session's plan item (its id, title, done of total and its steps), its batch (each branch with its state:
   *ready*, *asks you*, *working*, *rides last*; the lead; the mode) and its train's state, then the session's
   PR, context % and spend today. A session in no batch, or with no plan item, says so in a line.
6. **The overview** (maintainer): every running session as a tile, grouped by repo, with its light, name, branch,
   plan item and progress, last line, **context %, PR or MR badge and artifact badge** (each only when it has one,
   from the parts the sidebar's cards use), and each repo's batch bar and train state by its heading. It is what Fly
   shows when nothing waits, and a second view a key toggles while things wait.
   *Amended 2026-12-16 by the [Fly focus brief](fly-focus-design-brief.md) (sprint 7.8):* the overview is driven by
   keys too. A focus the arrows move by position, a pop-out of the focused tile, and the HUD on `Enter`.
7. **Canopy's session is a drawer** (maintainer), closed by default, opened by a header button or a key. Its asks and
   any reply that waits on the user come into the list like any session's.
8. **Keyboard first** (maintainer): `j`/`k` move through the list, `o` opens, `s` marks a turn seen, `l` is *Not
   yet*, `c` opens Canopy's drawer, a key toggles the overview, and from 7.2 each answer has its key, shown on its
   button. The focused row is always visible; the mouse still does everything.
   *Amended 2026-12-16 by the [Fly focus brief](fly-focus-design-brief.md) (sprint 7.8):* the keys reach past the
   inbox: the arrows in the overview and the HUD, `Enter` for the HUD, `t` for a session's live terminal, and an Esc
   ladder that goes up one level at a time. An answer's key works where its dialog shows whole (the detail, the HUD),
   not from a tile's pop-out.
9. **The sidebar folds to a rail while Fly shows** (maintainer, spike 3): about 56 px, with Fly's button at the top
   and then each repo's sessions as their lights, under the repo's short name. A light's tooltip names its session,
   and a click opens it, which leaves Fly as *Open* does. Leaving Fly brings the sidebar back at its own width (1.7);
   the rail is not a width the user drags to.
10. **A sprint before 7.2** (maintainer): **7.7 fly-inbox** builds decisions 2 to 9 on today's cards and actions;
   7.2 then builds its answers into the detail pane.

## Accepted defaults (stated with veto; not vetoed)

- **The list is never cut.** Past what fits, it scrolls; a repo's group can fold. The count in Fly's header and its
  tab stays the queue's count.
- **The repo filter stays** in Fly's header, over the list and the overview alike.
- **The detail shows a reply as Markdown built as elements**, never as HTML (7.1's rule), and whole, scrolling in
  its pane; T7-11's raw Markdown on the card is fixed by this.
- **Selecting a row looks at nothing.** A *turn ended* item leaves only on *Open*, *Mark seen* or a new turn of the
  user's, as today; the selection alone never marks it seen.
- **No new data from main.** The overview and the rail read what the window already holds (the sessions' cards, the
  batch view, the plan items, the spend marks); a gap found while building is a named `CanopyApi` call in the
  sprint, checked in main.

## Pre-registered criteria

For the 7.7 build, judged by the maintainer after a week of use, with the batch's walk and the retro's counts:

- **C1, the inbox:** with ten or more sessions and five or more items waiting, every item is reachable in the list
  with no sideways scroll, in a window 1280 px wide.
- **C2, the detail:** a reply of 40 lines shows whole in the detail with no truncation; 7.1's cards clipped at three
  lines in the sessions column.
- **C3, keys:** each item can be opened, marked seen or put off with one key, and the next is selected after it.
- **C4, noise:** the ticker shows none of Canopy's bookkeeping lines, counted against a batch's *Activity*.

A failed criterion triggers diagnosis and a discussion with the maintainer, not an automatic rollback.

## Deferred pile (each with a named trigger)

- **A column per session** (the maintainer's first idea): back if the maintainer, after a week of 7.7, still follows
  one session's run more than what waits; a per-session view could then open from a tile.
- **A summary written by a model** (the Fly brief's own deferral): unchanged.
- **One item at a time** (layout C) as a mode of the inbox: when the list is long and the maintainer clears it in
  one sitting, a key could step through the detail alone.
- **The feed as a column:** gone. *Activity* is the history; back only if the ticker hides something the maintainer
  needed twice in a week.

## Touchpoints (what the build must change on purpose, not drift from)

- **The Fly brief:** a note on decision 3 and P1 that this brief replaces the three columns; decisions 2, 4, 5, 6,
  10 and 11 hold.
- **Sprint 7.1's file:** none to change; its spec `e2e/fly.spec.ts` changes with the layout, and so does
  `e2e/docked-asks.spec.ts`, which reads Fly's cards.
- **Sprint 7.2's file:** its answers go into the detail pane, not a card; its plan is checked against this brief at
  its opening.
- **T7-11** (raw Markdown on Fly's card and drawer) folds into 7.7; **T7-5** (typing to Canopy's session in *Fly*)
  meets decision 7's drawer, and stays with 7.2's prompts.
- **Sprint 1.7's sidebar width:** the rail is a state of the sidebar while Fly shows, not a width; the saved width
  and the compact sidebar are kept for when Fly closes, and `e2e/sidebar-width.spec.ts` still holds.
- **ADR 0007 and 0013:** no new `CanopyApi` call is planned (*Accepted defaults*); any added is checked in main.
- **The README's and the guide's Fly screenshots** are taken again (`pnpm screenshots`).

## Roadmap implications

- A new sprint, **7.7 fly-inbox**, in Phase 7 before 7.2 fly-answer, with T7-11 folded in.
- 7.2's row and file note that its answers go into 7.7's detail pane.

## Success measures (after two weeks of use)

- The Fly brief's three measures hold.
- The maintainer opens *Activity* for history and Fly for what waits, and no longer reads the feed to find out what
  needs them.
- No blocking item (a prompt, a question, a plan approval, Canopy's ask) waits more than five minutes while Fly is
  open, though the list is ordered by repo first (read from *Activity* and the sessions' transcripts).

---
sprint: "7.7"
phase: 7
title: Fly inbox — what waits, large, and the rest out of the way
status: in-progress
planned: 2026-12-14
opened: 2026-12-14
closed:
branch: sprint-7.7-fly-inbox
base: main
depends_on: ["7.1"]
touches:
  - src/shared/plan.ts              # PlanProgress.steps, optional (P4)
  - src/main/plans/canopy-format.ts
  - src/main/plans/canopy-format.test.ts
  - src/main/api/tools.ts           # the plan tool leaves steps out (P4)
  - src/main/api/tools.test.ts
  - src/renderer/src/FlyView.tsx
  - src/renderer/src/fly-view.ts
  - src/renderer/src/fly-view.test.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/markdown.tsx   # new
  - src/renderer/src/PlansView.tsx  # its inline Markdown, if shared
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

- [ ] **P1 — The inbox.** *Fly*'s left column lists every queue item, one row each: the light, the session's name, its
  branch, the kind as a pill (*Permission*, *Question*, *Plan*, *Canopy asks*, *Turn ended*), a one-line summary and
  its age. Rows group under their repo's name, with its spend mark (T7-4); within a repo, an item that blocks a
  session comes before a *turn ended* one, and within each, the oldest first (`fly-view.ts`, unit-tested). The *Later*
  fold stays at the list's end. The sessions column and the three-column layout are gone.
- [ ] **P2 — The detail.** The selected row's item shows right of the list, large: the session's name and kind, `repo
  › branch` and age, then its whole reply or dialog, scrolling in its pane, and its actions (*Open*, *Mark seen* on a
  turn that ended, *Not yet*), as 7.1's cards had them, with the same leave rules. The first row is selected when
  *Fly* opens; when the selected item leaves, the next row is selected, or the one before at the list's end.
  Selecting a row marks nothing seen.
- [ ] **P3 — Markdown as text (T7-11).** A reply in the detail and in Canopy's drawer shows as elements built from
  its Markdown (paragraphs, lists, code, emphasis), never as HTML and never raw: no `##`, `**` or backticks show.
  A small renderer of its own (`markdown.tsx`, from T7-8's `plainText` and *Plans*' inline cells), no new dependency:
  one would need an ADR.
- [ ] **P4 — The context rail.** Right of the detail, about 270 px: the session's plan item (its id, title, done of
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
- [ ] **P5 — The overview.** Every running session as a tile, grouped by repo: its light, name, branch, plan item and
  progress, last line, and its context bar with %, PR badge and artifact badge, each only when it has one. Each repo's
  heading carries its batch's branches as small bars and the train's state. It shows in place of the inbox when
  nothing waits, and on `v` (or its button) while things wait; `i` (or its button) goes back. A tile's click opens its
  session as *Open* does.
- [ ] **P6 — The ticker.** One line at *Fly*'s foot with the latest few feed lines that matter, and *Activity →*, which
  opens *Activity* as its own button does. **Its rule is by sender and kind, never by a line's text** (maintainer,
  2026-12-14, at the opening): it shows turns that ended, messages between sessions, Canopy's notes to the user (the
  train's events: a branch ready, a gate, a merge) and the user's own answers; it leaves out Canopy's notices to a
  session (a lead set or moved, a mode note, a plan branch named) and task lines. The rule is one function in
  `fly-view.ts`, unit-tested per kind.
- [ ] **P7 — Canopy's drawer.** Canopy's session moves from its pane to a drawer over the page's right side, closed by
  default, opened by a header button or `c`, closed by the same or Esc. Its asks still reach the inbox like any
  session's.
- [ ] **P8 — Keys.** While *Fly* shows and focus isn't in a text field: `j`/`k` (and ↓/↑) move the selection, `o`
  opens, `s` marks a turn seen, `l` is *Not yet*, `v` and `i` switch views, `c` toggles the drawer, Esc closes the
  drawer, then *Fly*. Each key shows on its button. The selected row scrolls into view.
- [ ] **P9 — The sidebar's rail.** While *Fly* shows, the sidebar folds to a rail about 56 px wide: *Fly*'s button,
  then each repo's short name and its sessions' lights, with *Plans*, *Usage*, *Activity* and *Settings* as icons at
  its foot. A light's tooltip names its session; a click opens it and leaves *Fly*, as *Open* does, and the full
  sidebar and the session show together. Closing *Fly* any way brings the sidebar back at its saved width, compact or
  not (1.7); the rail is never saved as a width, and the border can't be dragged on it.
- [ ] **P10 — The header.** *Fly*, the count of what waits, the *Inbox* and *Overview* buttons, *Canopy's session* and
  the repo filter, which narrows the inbox and the overview alike. The count in the header, on *Fly*'s button and in
  the window's tab stays the queue's.
- [ ] **P11 — Docs.** The Fly brief notes on its decision 3 and P1 that the inbox brief replaced the three columns;
  `docs/guide.md`'s *Fly* section and its screenshots (`pnpm screenshots`) show the new page.

## Testing

### Automated tests
- [ ] The worker's close (`docs/workflow.md` → *batch*): `pnpm typecheck`, `pnpm lint`, `pnpm exec prettier --check`
  and `pnpm exec vitest related --run` on the changed files, through the batch's lock; the whole `pnpm check` runs
  once, in the train's gate
- [ ] Unit (`fly-view.test.ts`): the inbox's order (repo, then blocking, then oldest), the selection after an item
  leaves, the ticker's filter by sender and kind (C4: none of Canopy's notices to a session nor task lines pass), the
  rail's and the overview's rows built from sessions, plans and batches
- [ ] Unit (`canopy-format.test.ts`): a sprint file's `steps`, each checkbox's first line and its tick, in order, with
  a fenced block's boxes and the *Testing* section's left out; (`tools.test.ts`) the `plan` tool's sprints carry no
  `steps`
- [ ] e2e `fly.spec.ts`, rewritten for the layout: each kind's row and detail; *Open*, *Mark seen* and *Not yet* by
  click and by key, with the next row selected (C3); a 40-line reply shown whole in the detail (C2); the overview
  when the queue empties and on `v`; the drawer on `c`; the rail's light opens its session with the sidebar back at
  its saved width
- [ ] e2e: ten sessions and five items waiting in a 1280 px window, every row reachable in the list with no sideways
  scroll (C1)
- [ ] e2e: a reply with `##`, `**` and backticks shows none of them in the detail or the drawer (P3); run once with
  the fix out, and it fails
- [ ] `docked-asks`, `modes`, `project-settings`, `messages` and `sidebar-width` specs pass, changed only where they
  read *Fly*'s old cards or columns
- [ ] Each spec run alone, without `--` (`pnpm e2e e2e/fly.spec.ts`, then the five above), each test under 8 s
- [ ] The built app looked at (`CANOPY_HIDE_WINDOW=1`, a temporary `CANOPY_USER_DATA_DIR`, no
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

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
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

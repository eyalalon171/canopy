---
sprint: "2.8"
phase: 2
title: Lights and usage
status: closed
planned:
opened: 2026-12-06
closed: 2026-12-06
branch: sprint-2.8-lights-usage
base: main
depends_on: []
touches:
  - src/renderer/src/Light.tsx
  - src/renderer/src/styles.css
  - src/renderer/src/App.tsx
  - src/renderer/src/UsageView.tsx
  - src/renderer/src/usage-chart.ts
  - src/main/usage-store.ts
  - src/main/usage-ledger.ts
  - src/main/index.ts
  - src/preload/
  - src/shared/api.ts
  - tools/e1-harness/src/checks.ts
  - e2e/
  - tools/screenshots/
  - docs/images/
  - docs/guide.md
  - docs/adr/
issues: []
---

# Sprint 2.8 — Lights and usage

- **Phase:** 2 — Workspace
- **Artifact:** a sidebar whose rows show each session's light as a thick bar down their left edge, a header pill
  that names the light, and a *Usage* view, opened from the sidebar, of spend and session time per day, per repo and
  per session, from a new `usage.json` in app data (ADR 0017).
- **Goal:** make a session's state hard to miss, and show what the sessions cost and how their time went, kept on
  this machine only, before the v0.1.0 release (T4-2).
- **Seed:** the maintainer, 2026-12-06: a more dominant light, and spend and session time over time, local only.

## Plan

- [x] **P1** **The cost trial, as a check.** The Log records how `cost.total_cost_usd` behaves through `/clear`,
  `/compact`, `/resume <id>` and `--resume` (measured at opening). `pnpm e1 checks` gains `statusline-cost`, which
  reads the `resume` and `switch` scenarios it already runs (no new turns): `/clear` reports 0 under the new id;
  `/compact` keeps the id and never lowers the cost; `/resume <id>` reports that conversation's own total;
  `--resume` starts from the conversation's total, not 0. It passes on Claude Code 2.1.337; ADR 0011's consequences
  list it.
- [x] **P2** **The light as an edge bar** (spike choice C). Each session row in the sidebar has a 6-px bar the
  row's height on its left edge, in the light's colour and with its shape: *working* solid and pulsing,
  *background* striped, *needs you* wider with a glow, *finished* solid, *idle* hollow, *exited* dashed, *starting*
  dotted, *closed* none. The dot stays. The selected row keeps its shade and drops its 2-px accent edge, which the
  bar replaces. Each light is still told apart in greyscale, and with reduced motion nothing pulses. The legend
  shows the bar beside each dot. Colours come from the variables (`styles.test.ts` still passes).
- [x] **P3** **A pill in the header.** The session pane's header shows the light's name on a pill in its colour
  (*Needs you*, *Working*, …) in place of its dot, with the same tooltip. The *Claude* tab keeps its dot.
- [x] **P4** **Spend recorded per session and day.** Main adds each status line report's increase in cost to the
  session's total for the local day. The last cost seen is kept per conversation, saved, so: a drop (`/clear`, or
  `/resume` to a cheaper conversation) adds nothing; a conversation resumed (`--resume`, `/resume`) adds only what
  it gained since Canopy last saw it, including a last report lost when it exited; a conversation Canopy never saw
  starts from its first report, so spend from before Canopy isn't counted. Unit tests replay the trial's sequences.
- [x] **P5** **Time recorded per session and day, by light.** From the adapter's state changes, main adds the time
  a running session spends in *working*, *background*, *needs you* and *idle* (turn ended or idle: main can't tell
  *finished* from *idle*, and both mean Claude is waiting) to its total for the local day, split at midnight. An
  exited session, or one from an earlier run, adds nothing. Time while Canopy isn't running isn't counted.
- [x] **P6** **`usage.json`.** Daily totals per session (its repo and label kept beside them, so they outlive the
  session's row) and the last cost per conversation, under ADR 0008's rules: version 1, written atomically, a bad
  file set aside, a newer one left alone. Written at most once a minute while something changed and when Canopy
  quits, so a crash loses at most a minute. ADR 0017 records the format; ADR 0008 is noted; ADR 0011 is amended
  (cost is now saved, as totals).
- [x] **P7** **The Usage view.** A *Usage* button above *Settings* in the sidebar opens it over the session pane,
  as Settings does (the sessions stay as they were underneath); clicking it again or *Settings* leaves it. It shows,
  for 7 days, 30 days (the default), 90 days or all: tiles for spend, session time, time working and time needing
  you; spend per day as bars; session time per day as bars stacked by light, with a legend; and tables per repo and
  per session with spend, time and the split by light. Each bar and segment has a tooltip with its value. The
  spend is labelled an estimate at list price. With nothing recorded yet it says so. Charts are hand-made SVG; no new
  dependency.
- [x] **P8** **One named call.** `CanopyApi.usage(range)` returns the totals for the range, computed in main from
  `usage.json`; the range is checked in main (ADR 0007). The window reads no file.
- [x] **P9** **Docs and pictures.** The guide covers the edge bar, the pill and the Usage view; the README's
  screenshots are taken again (`tools/screenshots/`), with one of the Usage view if it reads well.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR; `pnpm ci:local` before CI runs
- [x] Unit: the cost ledger replays the trial's sequences (`/clear`, `/compact`, `/resume` up and down, two
  `--resume`s of one conversation, a lost last report) and adds only new spend
- [x] Unit: time per light, split at local midnight, nothing for an exited session, nothing while Canopy was closed
- [x] Unit: `usage-store` follows ADR 0008 (missing, corrupt, newer version, atomic write); the range check
- [x] Unit: the chart geometry (`usage-chart.ts`): bar heights, the stacking gaps, axis steps
- [x] e2e: a fake `claude` turn shows the edge bar change with the light; the Usage view shows the turn's spend
  (from the fake's measured status line) and time; the view leaves and the session's terminal is as it was
- [x] `pnpm e1 checks`: `statusline-cost-switch` and `statusline-cost-resume` PASS with the other 13

### Manual verification
- [x] Claude, in the hidden built app with temporary app data: screenshots of the sidebar in every light, switching
  to another session and back, and of the Usage view; checked, then shown to the maintainer
- [x] The maintainer runs the branch's build for a while and finds the Usage view's day and session totals plausible
  against what they did

## Parallel work

Run in its own worktree (`canopy-2.8`). No other sprint is open; the maintainer's own Canopy runs `pnpm dev` from
the main checkout, so every launch here uses `CANOPY_USER_DATA_DIR` set to a temporary folder and no
`ELECTRON_RENDERER_URL`.

## Log

- 2026-12-06 — opened; seed: the maintainer's two asks (a more dominant light; spend and session time over time,
  local only), decided 2026-12-06, before T4-2.
- 2026-12-06 — **cost trial**, read from the morning's saved `pnpm e1 checks` run on 2.1.337 (status lines tagged
  per scenario; no new tokens). `cost.total_cost_usd`:
  - `/clear`: 0 under the new session id.
  - `/compact`: same id, keeps counting; the compaction adds cost ($0.0033 → $0.0060).
  - `/resume <id>` inside a session: the counter becomes that conversation's own saved total — here it *dropped*
    ($0.0060 → $0.0033); resuming a dearer one would raise it.
  - `--resume <id>`: starts at the conversation's saved total, not 0; a second process resuming the same
    conversation starts from the same total.
  - A session's last report before it exited never arrived (its cost $0.0001 at the last report, $0.0033 on resume).
  - So a per-process "increase" isn't enough: the baseline is kept per conversation (P4).
- 2026-12-06 — **spike** (static page, Playwright's Chromium, in the scratchpad): four light styles (filled row,
  tinted row, thick edge bar, needs you the loudest), each with the selected session needing you and idle and a
  greyscale copy, plus the header and tab; and a Usage view mockup. The maintainer chose: the **thick edge bar**; a
  **pill in the header**, the tab keeping its dot; a **daily-totals** `usage.json` (not an event log); **hand-made
  SVG** charts (no dependency, no ADR).

- 2026-12-06 — **P1:** the check is two, one per scenario it reads: `statusline-cost-switch` (`/compact`, `/resume
  <id>`, `/clear`) and `statusline-cost-resume` (`--resume`). Both PASS on the fixture and on the morning's saved run
  re-scored (`pnpm e1 analyze`); a fresh `pnpm e1 checks` run waits for the close. Not checked: the lost last report,
  which the fixture's run didn't show, and which of two resumed processes sent a report (reports carry no pid).
- 2026-12-06 — **P2–P9 built.** The call is `usageSummary(range)`, not `usage(range)` (the window already has an
  `onUsage`). Time asleep isn't counted (`powerMonitor`), which the plan didn't name. The e2e switching test now
  checks the Usage view: two replies, a `/clear` and a `/resume` of an older conversation come to $0.31, the two
  replies only. `pnpm check` 426 tests, `pnpm e2e` 15 passed. The README's screenshots were taken again, plus
  `docs/images/usage.png`, from a month of made-up history the screenshot scene writes into its own app data; looked
  at by Claude (edge bars, pill, legend, Usage view) before handing over. ADR 0017 Proposed; 0008 noted, 0011 amended.
- 2026-12-06 — the maintainer accepted ADR 0017, tested the branch's build and found it right.

## Close

- **Outcome:** each session's light is now a bar down its sidebar row's left edge beside the dot, with the light's
  colour and shape (`Light.tsx`, `styles.css`), and the header names it on a pill. A *Usage* view, above *Settings*
  in the sidebar, shows spend and session time per day split by light, with totals per repo and per session
  (`UsageView.tsx`, `usage-chart.ts`, hand-made SVG). Main records them in `usage.json` (`usage-ledger.ts`,
  `usage-store.ts`): each cost report's increase, counted per conversation so `/clear`, `/resume` and a reopen never
  count twice, and time per light from the adapter's states, split at local midnight. ADR 0017. `pnpm e1 checks`
  re-measures how the cost moves (`statusline-cost-switch`, `statusline-cost-resume`). Branch
  `sprint-2.8-lights-usage`.
- **Tests:** `pnpm ci:local` passes: 426 unit tests, 15 e2e (the switching test checks the Usage view's $0.31 across
  `/clear` and `/resume`; the lights test the bar and the pill). On Claude Code 2.1.337 a fresh `pnpm e1 checks`: 15/15
  PASS, the two new checks included. CI on [PR #19](https://github.com/eyalalon171/canopy/pull/19): green at
  `1775c28` ([run 47687029538](https://github.com/eyalalon171/canopy/actions/runs/47687029538): macOS and Ubuntu).
- **Manual verification:** confirmed. Claude looked at the hidden built app's screenshots (every light, the legend,
  the Usage view); the maintainer ran the branch's build and found it right.
- **ADRs written:** 0017 (usage over time, recorded on this machine), accepted. Noted: 0008 (`usage.json`). Amended:
  0011 (cost is now saved as daily totals; the new checks).
- **Retro:**
  - *Surprises:* the maintainer picked the quiet edge bar (C) over the recommendation (D, needs you loudest); the
    pictures settled it in one question. The repo's Playwright wanted a newer Chromium than the cached one, so the
    spike pointed at the cached build.
  - *Durable* (applied in this close, `CLAUDE.md`): before a new trial, read the saved E1 runs, which keep every
    scenario's hooks, registry reads and status lines; a spike's screenshots use a cached Chromium via
    `executablePath` rather than downloading one.
  - Drift fixed at the close: `CLAUDE.md` lists `usage.json` among the files a second Canopy overwrites; the brief's
    decision 6 notes usage over time.
- **Deferred:** none; every plan item is done. Not checked by `pnpm e1 checks`, as the Log says: a lost last report
  (the runs didn't show one) and which of two resumed processes sent a report.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.8 lights-usage
    change: 🟢 in the Phase 2 Sprints table and the Execution queue
    rationale: every plan item done and verified
  - action: reshape
    target: Phase 2
    change: 🟢, and its Ships names usage over time
    rationale: all its sprints are 🟢; its open tasks (T2-9, T2-11) don't need a sprint
  ```
- **Next hint:** T4-2, tag `v0.1.0`; it was waiting on this sprint.

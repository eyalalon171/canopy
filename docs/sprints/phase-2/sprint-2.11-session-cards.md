---
sprint: "2.11"
phase: 2
title: Session cards
status: closed
planned: 2026-12-08
opened: 2026-12-08
closed: 2026-12-08
branch: sprint-2.11-session-cards
base: main
depends_on: []
touches:
  - src/renderer/src/App.tsx
  - src/renderer/src/model.ts
  - src/renderer/src/worktree-rows.ts
  - src/renderer/src/UsageBar.tsx
  - src/renderer/src/styles.css
  - src/main/agents/claude/statusline.ts
  - src/main/agents/claude/index.ts
  - src/main/
  - src/shared/api.ts
  - src/preload/
  - tools/e1-harness/src/checks.ts
  - tools/e1-harness/src/scenarios.ts
  - e2e/
  - e2e/fake-agent/
  - tools/screenshots/
  - docs/images/
  - docs/guide.md
  - docs/adr/0011-usage-from-the-status-line.md
issues: []
---

# Sprint 2.11 — Session cards

- **Phase:** 2 — Workspace
- **Artifact:** a sidebar where each session card has two lines (its label; then branch, context bar and age),
  shows its open pull request as a badge, and marks on the context bar where the session compacts; worktree and
  branch titles that stand out from the repo's tint; and a worktree whose folder is gone that can't be missed.
- **Goal:** make the sidebar readable at a glance: less text per card, the groups clearly titled, and the state
  that matters (a PR, a coming compaction, a lost folder) visible without opening the session.
- **Seed:** the maintainer's feedback, 2026-12-08 (this sprint's planning session): group titles that don't stand
  out (a screenshot), two-line cards with cost only in the header, a PR shown on the card as Claude Code shows it
  under the session, a missing worktree that is only greyed, and sessions compacting at about 90% of the bar.

## Plan

### Spike first

- [x] **P1** A UI spike at the opening, as `CLAUDE.md` describes (a static HTML page in the scratchpad with a
  switcher per choice, rendered to screenshots with Playwright's Chromium), settles: how worktree and branch titles
  stand out from the repo's tint and the cards under them; the second line's order and what's cut first when the
  sidebar is narrow; the PR badge's look per review state; the compaction tick; and how a gone worktree looks. The
  maintainer picks; the choices go in the Log.

### Two-line cards

- [x] **P2** A running session's card has two lines: its label, then its branch (or *detached*), its context bar with
  the %, and the age of its light (as today: the time since the light last changed). The cost leaves the card and
  stays in the session pane's header with the context, as today. A card's worktree folder name is dropped when the
  card sits under that worktree's own title.
- [x] **P3** A card with no usage yet (before the first reply) or a closed card (Reopen) keeps two lines: label, then
  branch and age. A gone folder still says so first on the second line (sprint 1.5, P5).

### Titles and missing worktrees

- [x] **P4** Worktree and branch titles (the repo's own folder row and each worktree row) stand out from the repo's
  tint and from the cards under them, per the spike's choice (a band of the repo's hue behind each title), and stay
  readable when collapsed with their group light. Canopy has one theme, dark; the planned "both themes" is dropped
  (maintainer, 2026-12-08).
- [x] **P5** A worktree whose folder is gone is marked as missing per the spike's choice (not only greyed and
  italic): a missing mark on its title, its tooltip saying the folder is gone and how to clear it (Hide), and no + (its
  name needs the room; Log, 2026-12-08). A repo whose folder is gone gets the same treatment.

### Pull request badge

- [x] **P6** The Claude adapter reads the status line's `pr` (`number`, `url`, `review_state`, `kind`), which Claude
  Code documents as mirroring the PR badge in its footer, and passes it on with the session's usage; it is absent
  until a PR is found, and goes away when the PR merges or closes. ADR 0011 is amended to name the field.
- [x] **P7** A session with an open PR shows a badge on its card's first line (`#<number>`, coloured by review state:
  draft, pending, approved, changes requested; `!` and the number for a GitLab merge request), with the state in its
  tooltip. A click opens the PR in the browser through a `CanopyApi` call that names the session; main opens the URL
  it holds, only `http` and `https` (as ADR 0019), never one the window sends.
- [x] **P8** `pnpm e1 checks` gains `statusline-pr` (sprint 2.7 retro): run in a checkout whose branch has an open PR
  (the harness's own by default, `E1_PR_DIR` to point elsewhere), the status line carries the `pr.number` and
  `pr.url` that `gh pr view` gives, before the first turn; a WARN, not a FAIL, when `gh` finds no PR or isn't signed
  in.

### Compaction point

- [x] **P9** The adapter derives each session's compaction point from each status line report (opening trial, Log):
  the auto-compact window is `total_input_tokens` × 100 / `used_percentage`, and the point is 33k tokens below it,
  as a % of it; a `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` in Canopy's own environment lowers it. It comes with the
  session's usage, from the first reply, for any model or window; nothing is saved. ADR 0011 is amended to name
  `total_input_tokens`.
- [x] **P10** The card's and header's context bar show a tick at that point, and their tooltip says the % is of
  Claude Code's auto-compact window and that the session compacts at about the tick. The bar's levels (high,
  critical) are read against the tick, not against 100%.
- [x] **P11** `pnpm e1 checks` gains `autocompact-point`: a session with a small auto-compact window
  (`CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000`, about 2¢) reads a filler file a turn until it compacts on its own; the
  check asserts that `PreCompact` (`trigger: auto`) came after the last report below the derived point and before a
  request that would have crossed it (the last report's tokens plus one file), and that the window derived from the
  reports is the one set.

### Docs

- [x] **P12** `docs/guide.md` describes the card, the PR badge, the compaction tick and a missing worktree;
  `pnpm screenshots` is rerun and the README's images updated.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR (`pnpm ci:local` before marking it ready)
- [x] Unit: the second line's parts (P2, P3), dropping the folder name under its own worktree title; the status
  line's `pr` parsed (present, absent, GitLab `mr`, unknown state); the compaction point derived from reports cut from
  the trial's runs (100k, 150k and a 1M model's default window), with and without the override, and a report with
  no % yet; the bar's level against the tick
- [x] Unit: the PR call in main opens only the URL it holds for that session, and only `http`/`https`
- [x] e2e: a card shows two lines; a session whose fake status line carries `pr` shows the badge and its tooltip,
  and a click reaches the stubbed opener with that URL; a gone worktree shows its missing mark; the fake `claude`'s
  `pr` sequence comes from the opening trial's real run (cited in its comments)
- [x] `pnpm e1 checks --only statusline-pr,autocompact-point` passes; `pnpm e1 analyze` on a saved run keeps its
  verdict if `state.ts` changes (`CLAUDE.md`)

### Manual verification
- [ ] The maintainer's own sidebar: titles stand out from the tint in a repo with several worktrees (the screenshot's
  case), cards read as two lines, and a switch to another session and back keeps them so
- [ ] A real session that opens a PR (`gh pr create` in a throwaway repo) shows the badge within one reply, its
  state follows a review, a click opens the PR, and it goes once the PR is merged or closed
- [x] A long real session compacts near the tick (the opening trial and `autocompact-point` stand for it; maintainer)
- [ ] A worktree removed with `git worktree remove` outside Canopy shows as missing at a glance

## Parallel work

Six worktrees were cut from `main` at `85fe6e0` on 2026-12-08 (maintainer). **Merge order:** T1-10
(`task-t1-10-permission-light`), T2-18 (`task-t2-18-cost-after-resume`), then this sprint, then 5.2
start-from-plan, then 5.3 workflow-plugin; 2.13 chrome-spike merges at any time. The maintainer merges.
**Changed** (maintainer, via 5.3's message, 2026-12-08): 5.3 closes now and merges ahead of this sprint (PR #30);
`main` comes in after it lands, then `pnpm ci:local`.

- **Before `/sprint-close` marks the PR ready,** T1-10 and T2-18 have merged
  (`gh pr list --state merged --head <branch>`). If not, the sprint closes and the PR stays a draft, waiting. After
  each one merges, `main` comes in (a merge) and `pnpm ci:local` runs again. T1-10 changes `state.ts`, which this
  sprint's compaction point sits beside.
- **This sprint owns:** the Claude adapter's `index.ts` and `statusline.ts` (`pr`, `PreCompact`); the sidebar's
  session rows in `App.tsx`; `e2e/fake-agent/` (its `pr` and `PreCompact` sequences); `tools/screenshots/` and
  `docs/images/` (only this sprint reruns the screenshots); ADR 0011's amendment.
- **Shared:** `src/shared/api.ts`, `src/preload/` and `src/main/index.ts` get this sprint's calls in a block of its own
  at the end; 5.2 and 5.3 add theirs, and the second of them to merge keeps both. In e1's `checks.ts` and
  `scenarios.ts`, `statusline-pr` and `autocompact-point` go in a block of their own, after T1-10's and T2-18's.
  `docs/guide.md` gets its own section.
- **Stays out of:** `state.ts` (T1-10's; this sprint records the compaction point in `index.ts`), the Settings files
  (5.2, then 5.3) and the Plans view (5.2).
- **5.3 in this sprint's files** (5.3's message, 2026-12-08): the Claude adapter's `index.ts` stores
  `workflowPlugin` from `prepare` and passes it to `claudeArgs` as a 5th argument in `launch` when
  `launchOptions.workflow === true`; `hooks.ts`'s `claudeArgs` adds `--plugin-dir`; e1's `checks.ts` and
  `checks-run.ts` gain `plugin-loads` and `plugin-survives` after `permission-order`; `api.ts`, preload and
  `main/index.ts` each a 5.3 block at the end. The merge keeps both sides. In `checks-run.ts`, 5.3's drivers are a
  `PLUGIN_DRIVES` object declared above `DRIVES` and spread into it (declared after, it hit a temporal dead zone);
  the spread stays beside this sprint's drivers. 5.3 also adds a `runDir` getter on `Driver` and a comma list for
  `--only` in `run.ts`.
- **Other sprints' tests this one reshapes:** the sidebar's session rows, which `e2e/canopy.spec.ts` and other e2e
  tests click; this sprint rewrites those. 5.2's `e2e/plans.spec.ts` updates its selectors after this merges.
- **5.2 also adds to the adapter** (5.2's message, 2026-12-08): a `ready` block in `src/main/agents/adapter.ts` and
  `claude/index.ts`, and a `ready-after-trust` scenario in e1's `checks.ts`, each in a block of its own. This sprint
  merges first; 5.2 keeps both.
- **Running the app:** only with a temporary `CANOPY_USER_DATA_DIR`, `CANOPY_HIDE_WINDOW=1` and no
  `ELECTRON_RENDERER_URL`; never `pnpm dev` (`CLAUDE.md`).

## Open questions

- **An override in the user's settings files** (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` or `autoCompactWindow` in their
  `env`) isn't seen: ADR 0011 names only `statusLine`. A window set there still shows right, as it's derived from the
  reports; only a lowered % isn't. → T2-26 (close).
- **The branch on the card** repeats the title of the worktree it sits under; the maintainer asked for it on the
  card. The spike can show it both ways. → Settled by the spike: hidden when it's the title's (maintainer).

## Log

- 2026-12-08 — planned; seed: the maintainer's feedback in a planning session (Seed). From Claude Code's docs, read
  during planning: the status line's `pr` mirrors the footer's PR badge; `used_percentage` is of the auto-compact
  window, which compacts before 100%; `PreCompact` carries `trigger` and no token counts. The PR badge and the
  compaction tick were folded in here rather than kept as tasks (maintainer).
- 2026-12-08 — the maintainer's screenshot (P1's seed): in a repo with three worktrees, each title (`⑂ main`,
  `⑂ sprint-1.6-lights-…`) is in the same colour and nearly the same size as the cards' labels, on the sidebar's own
  background, with only the cards' lighter panels between them, so the eye finds the cards and not the groups. Each
  card's second line repeats the title's branch and then the worktree's folder (`sprint-1.6-lights-agents · c…`),
  which is cut off before the age shows (P2).
- 2026-12-08 — opened (planned 2026-12-08), in its own worktree. Re-checked with the maintainer: the Plan stands,
  with `state.ts` left to T1-10 (the compaction point lives in the adapter's `index.ts`). The `pr` trial runs on this
  sprint's own draft PR; the compaction trial runs now, before the spike. No saved E1 run has caught an automatic
  compaction or a `pr` field. Claude Code's docs, as read today: `used_percentage` is of the auto-compact window
  (since 2.1.336); `CLAUDE_CODE_AUTO_COMPACT_WINDOW` sets that window (100000 tokens or more), and
  `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` the % of it where compaction triggers; a 1M model compacts at about 367K of a
  400K window (about 92%); `PreCompact` carries `trigger` (`manual`, `auto`) and no token counts.
- 2026-12-08 — **`pr` trial** (2.1.339, this sprint's draft PR #29; `pnpm e1 checks --only pr`, which this sprint
  adds): `pr` came in the status line 1.6 s after start, before any turn, as `{"number": 29, "url": "…/pull/29",
  "review_state": "draft"}`, with no `kind` (GitHub), and stayed through the reply. One turn, under a cent.
- 2026-12-08 — **compaction trial** (2.1.339, Haiku 5.5, whose `context_window_size` is 1000000;
  `pnpm e1 checks --only autocompact`, a filler file read a turn). `used_percentage` is `total_input_tokens` over the
  set window, as documented. With `CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000` (12k-token files) the last report before
  `PreCompact` (`trigger: auto`) was 65540 tokens (66%), and the request it stopped would have held about 77.5k. With
  150000 (4k-token files) it was 115792 (77%), the next about 119.9k. Both fit compaction at the window less about 33k
  tokens (67k, 117k), as the docs' 367K of 400K does; neither fits a fixed % (92% would be 92k and 138k). It fires
  mid-turn, before the request that would cross, so the last report before it sits up to one tool result early.
  After it: `SessionStart` (`source: compact`), a report at 0, then the next with the summary (55k and 49k). The two
  runs cost 4¢. **P9 changed** (maintainer): the point is derived from each report (window − 33k) rather than learned
  from a session's compactions, so the question of remembering it went; P11 and the tests follow.
- 2026-12-08 — T1-10 merged (#28); `main` came in. The trial commit had broken `pnpm check`: `checks.test.ts` wants a
  fixture per scenario. The `pr` run and a third compaction run (100000 again, 4k-token files, the scenario's
  default; it now marks the window) were cut into `checks.fixture.json`, keeping only the fields the checks will read.
  That run's last report before `PreCompact` was 66245 tokens and the next request about 70.3k, which narrows the
  buffer below the window to between 29.7k and 33.8k.

- 2026-12-08 — **P1 spike** (a static page with a switcher per choice, six comparison sheets rendered with
  Playwright's cached Chromium; never merged). The maintainer picked:
  - **Titles:** a band of the repo's hue behind each worktree title, bold and bright, the ⑂ in the hue; cards on the
    panel under it (over a bold title with a hairline, an uppercase section label, and today's).
  - **Second line:** the branch on the left, cut first when narrow; the context bar, its % and the age pinned right,
    so they line up down the list (over branch · bar · age, and bar first).
  - **Branch:** hidden when it's the branch of the title the card sits under; shown when it differs.
  - **PR badge:** an outline pill with a dot in the review state's colour (grey draft, yellow pending, green
    approved, red changes requested), `#<n>` or `!<n>` for a GitLab merge request (over a pill filled by state,
    whose red competes with the needs-you light, and coloured text).
  - **Tick:** a thin bright line across the bar. The card's bar grows from 40 to 56 px, now that the cost has left
    the card, so a tick at 83–92% reads apart from the bar's end.
  - **Gone worktree:** ⚠, the title struck through in a warning tint, and a *folder gone* chip; its tooltip says how
    to clear it (over a dashed warning box with a help line, and today's).
  - P4's "in both themes" is dropped: Canopy has only a dark theme.

- 2026-12-08 — T2-18 (#27) and 2.13 (#31) merged; `main` came in twice, the roadmap's Changelog the only conflict
  each time. `pnpm ci:local` green after T2-18's (530 unit, 21 e2e); 2.13 brought only Markdown.
- 2026-12-08 — **P6, P9:** `statusline.ts` reads `pr` (`pullRequestFrom`, its URL checked with ADR 0019's
  `browserUrl`) and derives the compaction point (`compactPercent`, the window less `AUTOCOMPACT_BUFFER_TOKENS`, an
  override from the launch environment lowering it). Both come with `SessionUsage`. The PR's URL goes to main as a
  third argument of `SessionEvents.usage`, never into `SessionUsage`, so it never reaches the window. The watcher
  keeps the last point through the report at 0 after a compaction. A default-window report from T1-12's run (39247
  tokens at 10%) puts the point at 91.6%, as the docs' 367K of 400K does. The bar's levels against the point are a
  translation of today's 75% and 90%: yellow from 80% of the way to it, red from 95%. ADR 0011 amended.
- 2026-12-08 — **P2–P5, P10:** the cards, the titles' band, the gone mark and the tick, as the spike chose. Each
  card is a stretched select button under its content, so the PR badge and Stop, Reopen and × are buttons of their
  own beside it, never inside it. Where a session runs in full (branch, folder, age) moved to the card's tooltip;
  the e2e tests that read it from the second line now read the tooltip. **Deviation from P5:** a gone worktree's +
  is gone, not disabled: with ⚠ and the chip, a narrow sidebar cut its name to two letters. The fake `claude` gains
  `pr` and `nopr`, and the screenshots show a PR badge, a bar past its tick and a gone worktree. `pnpm check` and
  `pnpm e2e` green (546 unit, 21 e2e).
- 2026-12-08 — **P8, P11:** `statusline-pr` and `autocompact-point` in `checks.ts`, after `permission-order`.
  `pnpm e1 analyze` on the two opening trial runs (the same drivers, unchanged since) passes both: `pr` 428 ms after
  ready, the window 100371 from 66245 tokens at 66%, the compaction in the turn that reached the tick at 67.1%. A
  `review_state` other than gh's is a WARN, since only `draft` has been measured. The check keeps its own copy of
  the 33k buffer (plain Node can't load `statusline.ts`'s extensionless imports); a unit test keeps it equal to the
  adapter's. This sprint doesn't touch `state.ts`, so the analyze half of that Testing line holds as is.
- 2026-12-08 — **P7:** an e2e test of the card (`session cards: …`): its two lines, the tick where a 1M model's
  session compacts (91.6%) with 81% yellow against it, a fake `pr` badge with its review state, and a click that
  reaches the stubbed `shell.openExternal` with the GitHub URL, then a GitLab `!7`'s; the URL is never in the
  window's page. The gone worktree's mark is in the found-worktrees test.
- 2026-12-08 — **P12:** the guide gains *A session's card* (its two lines, the badge and its colours, a click to the
  browser), the tick and the bar's levels under *Usage*, and the gone worktree's ⚠ and chip; a session's "row" is
  its "card" throughout, and the README's list says so too. It says the badge comes when Claude Code finds a PR, as
  its footer does, and not how: the trials didn't measure what it asks. The screenshots are step 3's: nothing has
  changed on screen since.

## Close

- **Outcome:** each session is a two-line card (label, PR badge and actions; its branch when it isn't the title's, its
  context bar with a tick at the compaction point, its age), the cost only in the pane's header; worktree titles on a
  band of the repo's hue; a gone worktree or repo with ⚠, a struck name and a *folder gone* chip. The Claude adapter
  reads the status line's `pr` and derives the compaction point from each report (`statusline.ts`); main keeps the
  PR's URL and opens it on `openPullRequest` (`pull-requests.ts`). `pnpm e1 checks` gains `statusline-pr` and
  `autocompact-point`. The guide and README describe it. PR #29.
- **Tests:** `pnpm ci:local` passed on 2026-12-08 (550 unit, 22 e2e); `statusline-pr` and `autocompact-point` pass on
  the opening trials' runs (`pnpm e1 analyze`). CI on the PR: [#29](https://github.com/eyalalon171/canopy/pull/29),
  [run](https://github.com/eyalalon171/canopy/actions/runs/48092012090) passed on Ubuntu and macOS. Marked ready
  before 5.3 (#30) merged (maintainer): if #30 lands first, `main` comes in and CI runs again before the merge.
- **Manual verification:** the compaction near the tick stands on the trial and `autocompact-point` (maintainer).
  The titles in the maintainer's own sidebar, a real PR's badge, and a worktree removed by hand are checked on `main`
  after the merge: T2-25.
- **ADRs written:** none new; ADR 0011 amended (`total_input_tokens` and the override, `pr` with its URL kept in main,
  the tick and the bar's levels against it, the PR badge).
- **Retro:**
  - *Surprises:* the opening trial's commit added the `pr` and `autocompact` scenarios without fixtures, so
    `pnpm check` failed until a fix commit, and a rerun spent 2¢ more. Compaction sits about 33k tokens below the
    window rather than at a fixed %, so the tick is derived from each report and nothing is remembered. 5.3 moved
    ahead of this sprint in the merge order mid-sprint. Plain Node can't load the adapter's `statusline.ts` from the
    harness, so the check copies the 33k and a unit test keeps the two equal.
  - *Durable:* none chosen at the close.
- **Deferred:** the manual checks of the titles, a real PR's badge and a worktree removed by hand → T2-25. A lowered
  compaction % set in the user's settings files' `env` isn't seen (ADR 0011 names only `statusLine` there) → T2-26.
- **Deviations:**
  ```yaml
  - action: add
    target: roadmap Phase 2 Tasks
    change: T2-25 run 2.11's manual checks on main after its merge
    rationale: the maintainer checks them in daily use, as T2-19 and T2-20 did for 2.9 and 2.10
  - action: add
    target: roadmap Phase 2 Tasks
    change: T2-26 see a CLAUDE_AUTOCOMPACT_PCT_OVERRIDE set in the user's settings files' env
    rationale: the sprint's open question; reading it needs an ADR 0011 amendment (maintainer)
  - action: reshape
    target: sprint 2.11, P5
    change: a gone worktree's + is gone, not disabled
    rationale: with ⚠ and the chip, a narrow sidebar cut its name to two letters
  ```
- **Next hint:** 2.12 artifacts can start: its badge sits beside the PR badge on the card's first line.

---
sprint: "4.4"
phase: 4
title: CI diet — one run of each test where it counts, deterministic, with nothing run twice
status: done
planned: 2026-12-13
opened: 2026-12-13
closed: 2026-12-13
branch: sprint-4.4-ci-diet
base: origin/main
depends_on: []
touches:
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - scripts/ci-report.ts
  - scripts/ci-report.test.ts
  - scripts/ci-linux/Dockerfile
  - playwright.config.ts
  - e2e/app.ts
  - e2e/artifacts.spec.ts
  - e2e/batch-coordination.spec.ts
  - e2e/batch.spec.ts
  - e2e/canopy-session.spec.ts
  - e2e/canopy.spec.ts
  - e2e/coordinated-start.spec.ts
  - e2e/docked-asks.spec.ts
  - e2e/fake-agent/claude
  - e2e/fake-agent/gh
  - e2e/fake-agent/inbox.ts
  - e2e/fake-agent/mcp-call.ts
  - e2e/issues.spec.ts
  - e2e/lights-agents.spec.ts
  - e2e/linked-repo.spec.ts
  - e2e/messages.spec.ts
  - e2e/modes.spec.ts
  - e2e/plans.spec.ts
  - e2e/session-actions.spec.ts
  - e2e/session-api.spec.ts
  - e2e/session-names.spec.ts
  - e2e/session-tabs.spec.ts
  - e2e/setup-trust.spec.ts
  - e2e/sidebar-width.spec.ts
  - e2e/startup.spec.ts
  - e2e/terminal-links.spec.ts
  - e2e/trust-prompt.spec.ts
  - e2e/usage.spec.ts
  - e2e/workflow-plugin.spec.ts
  - e2e/wrap.spec.ts
  - package.json
  - CLAUDE.md
  - docs/workflow.md
  - CONTRIBUTING.md
issues: []
---

# Sprint 4.4 — CI diet — one run of each test where it counts, deterministic, with nothing run twice

- **Phase:** 4 — Public release
- **Artifact:** a gate and a release that run each test once where it counts: the local `pnpm ci:report` before a
  merge and the tag's Release run, and nothing on GitHub that re-checks a tree the gate already checked. An e2e suite
  that runs in parallel, has no fixed sleeps or timing races, and lists each test's time.
- **Goal:** the time from a batch's last *ready* to its merge, and from a release's go to its draft, spent only on
  runs that can find something new, with every red run real.
- **Seed:** the maintainer's interview of 2026-12-13, after v0.5.0's release (T4-16): the same commit's e2e suite ran
  three times that evening (the Release dry run, CI's macOS e2e, the tag's run). Two tests that pass locally failed on
  GitHub's slower runners: the plans race test, red in every nightly run since at least 2026-12-13 without anyone
  noticing (T4-29), and the semi-auto test, which met a race in the batch service (T5-95).

## Decisions (maintainer, 2026-12-13)

1. **A release is the tag's run alone.** No dry run before the tag. When the tag's run fails, the draft isn't made.
   Fix it, move the tag and run again.
2. **The full e2e suite runs in the local gate and the release run only.** CI's nightly macOS e2e and its on-demand
   e2e go.
3. **No retries.** A test that fails while the code is right gets a row and a fix. A pass on retry would hide it.
4. **Faster:** parallel e2e workers, no `pnpm check` run again on a tree it already passed on, the gate's Linux check
   in a native arm64 container, and a Markdown-only change that skips `ci:report` on its own.
5. **A push to `main` runs nothing on GitHub when the gate already checked its tree.** A direct push that wasn't
   gated still runs CI's Ubuntu check.
6. **The tests reviewed:** each test timed against a budget, fewer app launches, checks moved down to unit tests where
   no value crosses, and waits rather than timers.

## Plan

- [ ] **P1 The release is the tag's run.** `release.yml` drops its `workflow_dispatch` dry run. A `v*` tag's run
  checks, builds, runs `e2e:packaged` once per OS and drafts the release. `CLAUDE.md` (*Toolchain*) and the release
  steps no longer ask for a dry run or CI's macOS e2e before a tag, and say how a failed tag run is redone: fix on
  `main`, then `git tag -f` and `git push -f` the tag. Checked: the workflow has no dispatch trigger, and a throwaway
  tag on a test branch makes a draft, which is then deleted.
- [x] **P2 CI keeps no macOS e2e of its own.** `ci.yml` loses the nightly schedule, the `changed` job and the macOS
  `e2e` job, along with its dispatch input. A contributor's PR from a fork still gets the Ubuntu check, and its
  `macos-e2e` label still runs the suite on macOS. Checked: `ci.yml` has no `schedule`, and a dispatch runs only
  `check`.
- [ ] **P3 A push to `main` whose tree the gate checked runs nothing.** CI's `check` job on a push first looks for a
  `ci:local (Linux)` success status on any commit with the same tree (the train's car heads, or a gated PR's head,
  through `gh api`). If one exists, it says so and stops; otherwise it runs. Checked: after a train's merge the push's
  run ends in seconds, naming the gated commit; a direct Markdown push to `main` runs `pnpm check`.
- [x] **P4 The gate's Linux check runs natively.** `ci:report`'s `--linux-platform` defaults to `arm64` on Apple
  silicon, and stays `amd64` elsewhere. Checked: the Linux part of a train gate takes under half its time before
  (4m30s on 2026-12-13), and the release run's AppImage job still covers x64.
- [ ] **P5 A Markdown-only change needs no `ci:report`.** `ci:report` (and `--train`) compares the head's tree with
  the last tree it posted success for on that branch, or with `origin/main` for a train's car. When only `*.md` files
  differ, it runs `pnpm check` alone and posts both statuses as passed, saying why. Checked by `ci-report.test.ts`,
  and once on a docs-only branch: about 1 min, not 12.
- [x] **P6 No check run twice on one tree.** `ci:report`'s macOS part runs `pnpm e2e` after its own `pnpm check` in
  the clone, and skips the clone's second `check` that `ci:local` would run. The workers' and the lead's `pnpm check`
  stay. Checked: the gate's log shows one `pnpm check` per platform.
- [x] **P7 Every test timed.** `pnpm e2e` writes each test's time to a report, and so does Vitest for unit tests over
  1 s, sorted slowest first. A budget is written in `CLAUDE.md`: 8 s for an e2e test, 1 s for a unit test. Each test
  over budget is fixed in this sprint, or gets a line in *Log* saying why it needs the time. Checked: the report
  exists, and no unexplained test is over budget.
- [x] **P8 Waits, not timers.** Every fixed sleep in `e2e/` and the fake `claude` (`waitForTimeout`, `setTimeout` and
  `sleep` used to wait for something) becomes a wait for the state, with a bounded timeout, except a sleep that *makes*
  a race happen (a slow `git`, a late hook), which stays and says so. Each test that waits for a passing moment waits
  for the state that lasts. Checked: a grep for those calls lists only the commented race-makers, and the suite passes
  three times in a row at `workers: 1` and at the new worker count.
- [x] **P9 Fewer app launches.** *Dropped (maintainer, 2026-12-13): a launch costs about 0.4 s, so sharing them
  would save seconds and couple tests; the measurement is in Log.* Specs whose tests only read the window share one launched Canopy per file
  (`test.describe.serial` with a `beforeAll` launch), and a test that changes state keeps its own. Checked: the
  number of launches per run, written in the report, drops, and the suite's time with it.
- [x] **P10 Checks moved down.** Each e2e test whose assertions only check logic that main or the renderer already
  unit-tests, with no value crossing from main to the window and back, becomes a unit test or is dropped, listed in
  *Log*. `CLAUDE.md`'s crossing rule decides: a test of a value that crosses stays e2e. Checked: the list in *Log*,
  with the unit test that covers each.
- [x] **P11 Parallel e2e workers.** `playwright.config.ts` runs 2 to 4 workers, picked by measuring the suite at 1,
  2, 3 and 4. Anything the specs share is made per-worker first: temp folders, `/tmp` socket names, `canopy-e1/`
  repos and ports. Checked: the suite passes three times in a row at that count on this Mac, and once through
  `ci:report`. Its time is written in *Close*, against about 6 min at `workers: 1` on 2026-12-13.
- [x] **P12 The no-retry rule, written.** `playwright.config.ts` keeps `retries: 0`. `CLAUDE.md` says a test that
  fails while the code is right is a flake: it gets a row and a fix (a wait for the state, or a race made certain),
  and a fix's test is run with the fix out, as for any fix.

## Testing

### Automated tests
- [x] `pnpm check` passes
- [x] `scripts/ci-report.test.ts`: the default Linux platform (P4), a Markdown-only head that skips the run with both
  statuses posted (P5), and one `check` per platform (P6)
- [x] The e2e suite passes three times in a row at the chosen worker count (P8, P11)
- [ ] The gate (`pnpm ci:report`) on the sprint's head, timed before and after

### Manual verification
- [ ] After this sprint's own merge, the push's CI run on `main` stops at once, naming the gated tree (P3)
- [ ] The next release (T4-16's next) is one tag run, with no dry run (P1)

## Parallel work

In the lead's batch of 2026-12-13 (Session 1), on Canopy's worktree and branch `sprint-4.4-ci-diet`, cut from
`origin/main` at `a41369c`.

- **Owns:** `.github/workflows/ci.yml` and `release.yml`, `scripts/ci-report.ts` and its test, `scripts/ci-linux/`,
  `playwright.config.ts`, everything under `e2e/` (specs, `app.ts`, the fake `claude`), `package.json`, `CLAUDE.md`,
  `docs/workflow.md` and `CONTRIBUTING.md`. No other branch in the batch edits them, except T5-90, which adds one new
  spec file of its own.
- **Beside it:** T5-95 (`src/main/batch/service.ts`, a unit test only: the semi-auto race that makes
  `e2e/modes.spec.ts` flaky), T5-87 and T5-88 (`src/main/asks/remove-worktree.ts`), T5-66 (`tools/e1-harness`),
  T5-90 (`SettingsView.tsx` plus a new e2e spec) and T5-86 (`src/main/api/batch-tools.ts`). It stays out of all of
  them.
- **Merge order:** last of the code branches, before the lead's `plan-*` branch. Declared with `merge_after`: after
  T5-95 (the three-in-a-row runs of P8 and P11 need its fix) and after T5-90 (its new spec must fit the per-worker
  isolation of P11). `e2e/app.ts`'s exported launch helpers keep working for a spec written against `main`'s; T5-90's
  spec is `e2e/settings-setup-refresh.spec.ts` (Session 1, 2026-12-13), written against `main`'s helpers and editing
  no other e2e file. When T5-90 is ready, this branch checks that it fits, merging T5-90's branch in only if it needs a
  change.
- **Tests the others' work drives:** T5-90's new spec (above) is the only e2e file another branch adds. T5-95's fix
  is what `e2e/modes.spec.ts` needs to pass three times in a row; until it is on `main`, a red `modes.spec.ts` in a
  measured run is T5-95's race, read from its trace, not this sprint's.
- **The gate:** the lead runs the train's gate with this branch's `scripts/ci-report.ts` (maintainer's choice,
  2026-12-13), so `--train` and `--only linux` keep working. That run is the *after* timing of P4 and P11; the
  *before* is the 4m30s Linux part of 2026-12-13's train gate. This branch never runs `pnpm ci:report` or
  `pnpm ci:local`: its close is `pnpm check`, the full `pnpm e2e` at the chosen worker count, a push, and `gate`
  `kind: check` on the pushed head.
- **On GitHub:** P1's throwaway tag and draft release, and any workflow dispatch, wait for the maintainer's yes, asked
  before each.
- **The machine:** every `pnpm check`, `test`, `typecheck`, `lint`, `e2e`, `build`, `dist`, `vitest` run and built-app
  launch goes through `lockf -k /tmp/canopy-batch-5.lock <command>`, one at a time; a timing failure is reproduced with
  a forced order, never by load. This is the only worker that runs the full `pnpm e2e`. The code-only steps (P1–P6,
  P12) come first, while the small branches finish; the measured e2e runs (P7–P11) after, each through the lock.
- **The roadmap:** no row and no Changelog here. The row text, the Changelog line, the follow-ups and the manual check
  (for T4-30) go to Session 1 in the end message.

## Open questions

- P3: `gh api` from a runner needs only the default `GITHUB_TOKEN` with `statuses: read`; check that the token can
  read statuses a person posted.
- P11: whether the fake `claude`'s sockets and the hook sockets under each data folder clash across workers.

## Log

- 2026-12-13 — planned; seed: the maintainer's CI interview after v0.5.0's dry runs (T4-16, T4-29, T5-95)
- 2026-12-13 — opened (planned 2026-12-13), in the lead's batch of 2026-12-13 (Session 1); `merge_after` T5-95 and
  T5-90 declared. Read at the opening: `ci.yml`, `release.yml`, `scripts/ci-report.ts` (`MAC_STEPS`, `macRun`,
  `parseArgs`), `scripts/ci-linux/Dockerfile`, `playwright.config.ts`, `e2e/app.ts`. Two findings for the work:
  - **P6:** the gate's macOS part already runs `pnpm check` then `pnpm e2e` in the clone (`MAC_STEPS`), not
    `pnpm ci:local`, so it checks once per platform today. P6 is a test that keeps it so, and the words that say
    otherwise (the header comment, `CLAUDE.md`'s "runs `pnpm ci:local` in a throwaway clone").
  - **P3:** a train posts its statuses to the cars' heads, and none of them has `main`'s tree after the merge (the
    lead's `plan-*` head rides last, but its own tree lacks the cars'); a single PR's head has it only when `main`
    hadn't moved. So the gate names the tree it checked in each status's description, and CI on a push reads the
    `ci:local (Linux)` statuses of the commits the push brought in and skips when a success names the pushed tree.
    P5 reads the same description for "the last tree it posted success for".
- 2026-12-13 — the code-only steps written; `pnpm check` passed (114 files, 1427 tests):
  - **P1:** `release.yml` runs on a `v*` tag only: no `workflow_dispatch`, no tag guards, no `CSC_FOR_PULL_REQUEST`.
    `CLAUDE.md` and ADR 0016 (amended, dated) say a release is the tag's run and how a failed one is redone. Its
    throwaway-tag check waits for the maintainer's yes, so the box stays open.
  - **P2:** `ci.yml` has no `schedule`, no `changed` job and no dispatch input; its `e2e` job runs only on a fork's PR
    labelled `macos-e2e`, and a dispatch runs only `check`.
  - **P3:** `ci.yml`'s `check` on a push lists the pushed commits (`compare/<before>...<after>`) and reads each one's
    statuses; a `ci:local (Linux)` success whose description has `tree <the head's tree, 12 digits>` stops the job
    before checkout. The open question settled: the repo is public, so its statuses are readable with the job's
    `statuses: read` token; checked with `gh api` on #143's head, whose two statuses list as the step reads them. Its
    box waits for this sprint's own merge (the manual check).
  - **P4:** `parseArgs` takes the machine's arch: arm64 on Apple silicon, amd64 elsewhere; `--linux-platform` still
    picks. Its timing is the lead's train gate.
  - **P5:** `ci:report` reads, for a branch, up to 20 of its commits' statuses for the newest one both passed on (by
    the tree its description names), else where it left `origin/main`; a train compares with `origin/main`. When
    `markdownOnly` holds (every path `*.md`, none under `src/`, `e2e/`, `tools/` or `scripts/`, whose tests read
    Markdown as data), macOS's install and `pnpm check` alone run, posted as both statuses with `Markdown only since
    <base>`; `--full` runs everything. A dry run on a throwaway repo's docs-only branch shows it. Its timing on a real
    docs-only branch waits for the next one, so the box stays open.
  - **P6:** the macOS status is named for what it runs, `pnpm check and pnpm e2e`, and a test keeps one `pnpm check`
    per platform.
  - **P12:** `retries: 0` written in `playwright.config.ts`, and the no-retry rule in `CLAUDE.md` (*Toolchain*) and
    `CONTRIBUTING.md`.
  - **The close for a branch outside a batch** now runs `pnpm ci:report` on the Markdown close too (`docs/workflow.md`
    → *sprint-close*): its quick path posts the close's tree, which the merge's push to `main` finds (P3).
- 2026-12-13 — the maintainer: this branch may edit outside its boundary, and the merge is coordinated with the lead
  (Session 1 told). T5-95's head (d2fde2d) merged in, cleanly, for the three-in-a-row runs.
- 2026-12-13 — the baseline, at `workers: 1` on `main`'s suite plus P7's report: 75 passed in 6.6 min (393 s of
  tests), 90 launches of Canopy, 10 tests over 8 s. At 4 workers, unchanged: 75 passed in 2.0 min, so nothing the specs
  share clashed (each makes its own `mkdtemp` folder; hook sockets are under each data folder; the fake's inbox is
  `/tmp/cc-socks/<its pid>.sock`). Unit tests (`pnpm test:timings`): 46 of 1427 over 1 s, 22 of them in
  `src/main/batch/service.test.ts`.
- 2026-12-13 — P8: main's 10 s reads (the batch check, the focused plan read) take `CANOPY_E2E_READ_MS`, ignored when
  packaged, and every batch spec plus the two found-worktree specs launch with 1 s (`SHORT_READS`): the 12 s and 3 s
  waits that showed a read starts no session wait for two reads (2.5 s), and the waits for a check take a second.
  `batch-coordination` 31 s → 11 s, the lead-on-main test 31 s → 13 s, `session-names`' found worktree 14.5 s → 5 s,
  the batch gate test 11 s → 6 s. Every other fixed wait is tagged as *a window that must pass* (a light that stays,
  a message not delivered, a prompt typed and never sent: no state says "nothing came") or *a race-maker* (main's
  registry read sees one state before the next; four of them), and the fake's sleeps are its measured gaps, said in
  its header. A grep (`grep -B1 'waitForTimeout(' e2e/*.spec.ts`) shows each with its tag.
- 2026-12-13 — P11, the suite after P8, measured once at each count: 5.5 min at 1 worker, 2.8 at 2, 1.9 at 3, 1.5 at 4,
  all 75 passing. Chosen: 4 here, 2 on GitHub's runners (`CI`), where T4-29's and T5-95's races showed under load;
  `ci:report`'s scrubbed environment has no `CI`, so the gate runs at 4.
- 2026-12-13 — P8 and P11's three in a row at 4 workers: 75 passed each time, in 93 s, 91 s and 90 s. The three at
  `workers: 1` were stopped at the maintainer's word ("we know already that it sucks"): the measured run at 1 worker
  above passed, and the gate runs at 4.
- 2026-12-13 — P7, the tests still over budget at 1 worker (7 e2e), each a story of many steps with no fixed wait left
  but the tagged ones:
  - `canopy.spec.ts:115` (13.9 s): 116 steps across lights, switching, stop, quit and a restart; three race-makers of
    600 ms. Splitting it would add launches, not save time.
  - `batch.spec.ts:339` (12.7 s) and `batch-coordination.spec.ts:121` (11.0 s): a whole batch from start to merge,
    with real git worktrees, a train built and merged.
  - `canopy.spec.ts:1166` (10.8 s): four git changes, each seen at the window's next 3 s changes read
    (`CHANGES_POLL_MS`, the renderer's own): a follow-up could give the window a test's shorter read.
  - `plans.spec.ts:244` (10.3 s): starts in new worktrees with a setup script, 55 steps.
  - `messages.spec.ts:65` (8.9 s) and `session-api.spec.ts:59` (8.8 s): many sessions and their messages, 93 and 60
    steps.
  The 46 unit tests over 1 s are real-git tests (`CLAUDE.md`: test against the real tool), each running dozens of git
  commands in throwaway repos; none waits on a timer.
- 2026-12-13 — the maintainer's answers: P9 dropped; P1's throwaway tag not pushed (the next real release is its
  check); T5-66's line added to `CLAUDE.md` (*Toolchain*: after a `gh` or `glab` upgrade, `pnpm e1 checks --only
  issues,gh-telemetry`).
- 2026-12-13 — P9: a launch costs about 0.4 s (the first-run tests, which only launch, take 0.5 s), so the 90 launches
  are about 36 s of a serial run and 9 s at 4 workers; 22 of them are `canopy.spec.ts`'s, mostly its restarts. Sharing
  launches in the few specs that only read the window would save a few seconds and couple their tests' state, so it is
  put to the maintainer at the close instead of done.
- 2026-12-13 — P10: one e2e test moved down. `sidebar-width.spec.ts`'s *a stored width that does not check out is read
  as 240* crosses nothing (the window's own `localStorage`), and `src/renderer/src/sidebar-width.test.ts` covers it
  (*reads a value out of range as 240, not clamped*); the spec's other test keeps a width across a restart, which
  covers the wiring. The other short tests read what main sends (settings, usage, the login shell's PATH), and the
  long ones are stories that cross main and the window throughout.
- 2026-12-13 — T5-90's spec, `e2e/settings-setup-refresh.spec.ts`, read: its own `mkdtemp` folder (`cnp-refresh-*`), no
  fixed wait, only `launchCanopy`. It fits the per-worker isolation unchanged, so T5-90's branch isn't merged in; run
  at 4 workers in a shared clone of this head with 9e7a9ed merged (below).
- 2026-12-13 — closed: `pnpm check` and the full `pnpm e2e` at 4 workers on the head, then pushed and reported with
  `gate` `kind: check`; the row text, Changelog line, follow-ups and manual check sent to Session 1.

## Close

- **Outcome:** each test runs once where it counts. A release is the tag's run alone (`release.yml` has no dry run;
  ADR 0016 amended). CI has no nightly or on-demand e2e; its Ubuntu check on a push to `main` stops when a
  `ci:local (Linux)` success on a pushed commit names the pushed tree, which every gate status now does. `ci:report`
  runs its Linux check natively on Apple silicon, runs `pnpm check` alone for a Markdown-only change (posting both
  statuses), and names the macOS run for what it is. The e2e suite runs 4 workers here and 2 on GitHub's runners,
  1.5 min where `main`'s took 6.6 at one worker; main's 10 s reads are shortened for the specs that wait them out,
  every other fixed wait says what it is, and every test is timed against a budget (8 s e2e, 1 s unit). No retries.
  Open: P1's tag run, P3's first push after the merge and P5's timing on a real docs-only branch are the batch's
  manual checks; P4's and P11's gate timing is the lead's train gate.
- **Tests:** `pnpm check` (114 files, 1428 tests); `pnpm e2e` three times in a row at 4 workers (75 passed, 90–93 s
  each), and once with T5-90's spec merged in a throwaway clone (76 passed, 1.6 min). The gate is the lead's
  `pnpm ci:report --train`, run with this branch's script.
- **Manual verification:** in the batch's manual-check row (T4-30): the push after the train's merge stops at once,
  naming the gated tree (P3); the next release is one tag run (P1); the next Markdown-only `ci:report` takes about a
  minute (P5).
- **Decisions recorded:** ADR 0016 amended (a release is the tag's run; `CANOPY_E2E_READ_MS` dev-only). The rules in
  `CLAUDE.md` (*Toolchain*), `docs/workflow.md` (*sprint-close*) and `CONTRIBUTING.md`.
- **Retro:**
  - The baseline run settled P11 before any change: the specs already kept their folders and sockets their own, so
    4 workers passed at once, and the parallel workers were most of the gain (6.6 min → 2.0).
  - Most fixed waits weren't waits for a state but windows that must pass, so P8's rule became "say which"; the real
    time was in main's 10 s reads, a source change outside the boundary, which the maintainer allowed mid-sprint.
  - P9's premise didn't survive measuring: a launch is 0.4 s.

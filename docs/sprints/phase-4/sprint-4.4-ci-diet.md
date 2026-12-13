---
sprint: "4.4"
phase: 4
title: CI diet — one run of each test where it counts, deterministic, with nothing run twice
status: planned
planned: 2026-12-13
opened:
closed:
branch: sprint-4.4-ci-diet
base:
depends_on: []
touches:
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - scripts/ci-report.ts
  - scripts/ci-report.test.ts
  - scripts/ci-linux/
  - playwright.config.ts
  - e2e/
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
- [ ] **P2 CI keeps no macOS e2e of its own.** `ci.yml` loses the nightly schedule, the `changed` job and the macOS
  `e2e` job, along with its dispatch input. A contributor's PR from a fork still gets the Ubuntu check, and its
  `macos-e2e` label still runs the suite on macOS. Checked: `ci.yml` has no `schedule`, and a dispatch runs only
  `check`.
- [ ] **P3 A push to `main` whose tree the gate checked runs nothing.** CI's `check` job on a push first looks for a
  `ci:local (Linux)` success status on any commit with the same tree (the train's car heads, or a gated PR's head,
  through `gh api`). If one exists, it says so and stops; otherwise it runs. Checked: after a train's merge the push's
  run ends in seconds, naming the gated commit; a direct Markdown push to `main` runs `pnpm check`.
- [ ] **P4 The gate's Linux check runs natively.** `ci:report`'s `--linux-platform` defaults to `arm64` on Apple
  silicon, and stays `amd64` elsewhere. Checked: the Linux part of a train gate takes under half its time before
  (4m30s on 2026-12-13), and the release run's AppImage job still covers x64.
- [ ] **P5 A Markdown-only change needs no `ci:report`.** `ci:report` (and `--train`) compares the head's tree with
  the last tree it posted success for on that branch, or with `origin/main` for a train's car. When only `*.md` files
  differ, it runs `pnpm check` alone and posts both statuses as passed, saying why. Checked by `ci-report.test.ts`,
  and once on a docs-only branch: about 1 min, not 12.
- [ ] **P6 No check run twice on one tree.** `ci:report`'s macOS part runs `pnpm e2e` after its own `pnpm check` in
  the clone, and skips the clone's second `check` that `ci:local` would run. The workers' and the lead's `pnpm check`
  stay. Checked: the gate's log shows one `pnpm check` per platform.
- [ ] **P7 Every test timed.** `pnpm e2e` writes each test's time to a report, and so does Vitest for unit tests over
  1 s, sorted slowest first. A budget is written in `CLAUDE.md`: 8 s for an e2e test, 1 s for a unit test. Each test
  over budget is fixed in this sprint, or gets a line in *Log* saying why it needs the time. Checked: the report
  exists, and no unexplained test is over budget.
- [ ] **P8 Waits, not timers.** Every fixed sleep in `e2e/` and the fake `claude` (`waitForTimeout`, `setTimeout` and
  `sleep` used to wait for something) becomes a wait for the state, with a bounded timeout, except a sleep that *makes*
  a race happen (a slow `git`, a late hook), which stays and says so. Each test that waits for a passing moment waits
  for the state that lasts. Checked: a grep for those calls lists only the commented race-makers, and the suite passes
  three times in a row at `workers: 1` and at the new worker count.
- [ ] **P9 Fewer app launches.** Specs whose tests only read the window share one launched Canopy per file
  (`test.describe.serial` with a `beforeAll` launch), and a test that changes state keeps its own. Checked: the
  number of launches per run, written in the report, drops, and the suite's time with it.
- [ ] **P10 Checks moved down.** Each e2e test whose assertions only check logic that main or the renderer already
  unit-tests, with no value crossing from main to the window and back, becomes a unit test or is dropped, listed in
  *Log*. `CLAUDE.md`'s crossing rule decides: a test of a value that crosses stays e2e. Checked: the list in *Log*,
  with the unit test that covers each.
- [ ] **P11 Parallel e2e workers.** `playwright.config.ts` runs 2 to 4 workers, picked by measuring the suite at 1,
  2, 3 and 4. Anything the specs share is made per-worker first: temp folders, `/tmp` socket names, `canopy-e1/`
  repos and ports. Checked: the suite passes three times in a row at that count on this Mac, and once through
  `ci:report`. Its time is written in *Close*, against about 6 min at `workers: 1` on 2026-12-13.
- [ ] **P12 The no-retry rule, written.** `playwright.config.ts` keeps `retries: 0`. `CLAUDE.md` says a test that
  fails while the code is right is a flake: it gets a row and a fix (a wait for the state, or a race made certain),
  and a fix's test is run with the fix out, as for any fix.

## Testing

### Automated tests
- [ ] `pnpm check` passes
- [ ] `scripts/ci-report.test.ts`: the default Linux platform (P4), a Markdown-only head that skips the run with both
  statuses posted (P5), and one `check` per platform (P6)
- [ ] The e2e suite passes three times in a row at the chosen worker count (P8, P11)
- [ ] The gate (`pnpm ci:report`) on the sprint's head, timed before and after

### Manual verification
- [ ] After this sprint's own merge, the push's CI run on `main` stops at once, naming the gated tree (P3)
- [ ] The next release (T4-16's next) is one tag run, with no dry run (P1)

## Parallel work

It touches `e2e/` broadly (P7–P11), so a sprint in the same batch that edits e2e specs conflicts with it. It runs
best alone in its batch, or beside work that doesn't touch `e2e/`: T5-95 changes `src/main/batch/service.ts` and its
own spec's assertions only.

## Open questions

- P3: `gh api` from a runner needs only the default `GITHUB_TOKEN` with `statuses: read`; check that the token can
  read statuses a person posted.
- P11: whether the fake `claude`'s sockets and the hook sockets under each data folder clash across workers.

## Log

- 2026-12-13 — planned; seed: the maintainer's CI interview after v0.5.0's dry runs (T4-16, T4-29, T5-95)

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **Decisions recorded:**
- **Retro:**

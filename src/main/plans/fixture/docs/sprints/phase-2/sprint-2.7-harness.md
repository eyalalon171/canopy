---
sprint: "2.7"
phase: 2
title: Harness checks for every measured signal
status: closed
planned:
opened: 2026-12-06
closed: 2026-12-06
branch: sprint-2.7-harness
base: main
depends_on: []
touches:
  - tools/e1-harness/
  - src/main/agents/claude/
  - e2e/
  - docs/adr/0003-per-session-hook-injection.md
  - docs/adr/0010-reopening-sessions.md
  - docs/adr/0011-usage-from-the-status-line.md
  - CLAUDE.md
  - docs/roadmap.md
issues: []
---

# Sprint 2.7 — Harness checks for every measured signal

- **Phase:** 2 — Workspace
- **Artifact:** `pnpm e1 checks`, a command in the E1 harness that re-measures, against the real `claude`, every
  Claude Code behaviour Canopy depends on beyond E1's original transitions. It writes a `checks.md` with PASS or FAIL
  per check, and the README's regression section runs it after each Claude Code upgrade, beside `run` and `merge`.
  And a session that is compacting shows *working*.
- **Goal:** a Claude Code upgrade that changes a signal Canopy relies on fails a check, instead of a light or a
  reopen quietly going wrong in the maintainer's hands.
- **Seed:** T1-7 (`--resume`, `/resume`, `/clear` and the status line's JSON in the harness) and T2-1 (trial
  `/compact`). Widened at opening to the ADR 0003 amendments, which were each measured once and never re-checked
  (maintainer, 2026-12-06).

## Plan

Each check runs one short session (Haiku, as E1 does) in a stable folder under `canopy-e1/`, with hooks passed by
`--settings` and the registry read for `status` and `sessionId` only (ADR 0003). "Within 2 s" is E1's criterion.

- [x] **P1** `pnpm e1 checks` runs every check and `pnpm e1 checks --only <name>` runs one. A run writes
  `events.jsonl`, `registry.jsonl` (`status` and `sessionId`), `statusline.jsonl` and `checks.md` to its run folder:
  a row per check with its source (ADR and sprint), what was expected, what was measured, and PASS or FAIL. A failed
  check's last screen goes to `failures.txt`. The command exits 1 on any FAIL, and `pnpm e1 analyze <run dir>`
  re-scores a checks run from its saved files. E1's `run` and its verdict are unchanged.
- [x] **P2** Reopening (ADR 0010, sprint 1.5):
  - `resume-keeps-id`: after a prompt and `/exit`, `--resume <id>` sends `SessionStart` with `source: resume` and
    that id, and a prompt's hooks and the registry's `sessionId` carry it too;
  - `resume-unknown-id`: `--resume` with an id that has no conversation exits with code 1, sending `SessionEnd` and no
    `SessionStart`;
  - `resume-twice`: a second `--resume <id>` while the first still runs reaches a ready prompt with no warning, and
    both registry entries carry the same `sessionId`.
- [x] **P3** In-session switches (ADR 0003, amended in 2.1):
  - `clear-switches`: `/clear` sends `SessionEnd` with `reason: clear` for the old id and `SessionStart` with
    `source: clear` and a new id (in either order: hooks are async, Log), and the registry's `sessionId` changes to
    it; a later `/exit` still ends the session;
  - `resume-in-session`: `/resume <id>` of an earlier conversation sends `SessionEnd` with `reason: resume` and
    `SessionStart` with `source: resume` and that id, in either order, and the registry follows;
  - `compact-keeps-id`: `/compact` keeps the id and sends no `SessionEnd`: `PreCompact` (`trigger: manual`), then
    `SessionStart` with `source: compact` and the same id (planning trial, Log).
- [x] **P4** The status line (ADR 0011, sprint 2.1), from a `statusLine` passed with `--settings` that forwards its
  JSON:
  - `statusline-shape`: before the first reply `cost.total_cost_usd` is 0 and `context_window.used_percentage` is
    null (`rate_limits` now come before it too: recorded, not checked, Log); within 2 s of the reply's `Stop` a report
    has `used_percentage` a number and a cost above 0; `rate_limits.five_hour` and `seven_day` each have
    `used_percentage` and `resets_at`. `rate_limits` missing is a WARN, not a FAIL: it comes only for subscribers;
  - `statusline-replaces`: the folder's own `.claude/settings.json` `statusLine` never runs when one comes in
    `--settings`;
  - `statusline-refresh`: with `refreshInterval: 5`, an idle session re-sends its last `rate_limits` unchanged (no
    tokens while idle).
- [x] **P5** The ADR 0003 amendments:
  - `background`: a `sleep` run in the background ends the turn with a `Stop` that lists it in `background_tasks`
    and a registry `status` of `shell`; when it ends, a `UserPromptSubmit` whose prompt is a `<task-notification>`
    arrives, and the next `Stop` lists nothing (sprint 1.2);
  - `esc-on-dialog`: Esc on a permission prompt, and Esc on a question, fire no hook, and the registry goes
    `waiting` → `idle` within 2 s (sprint 1.2);
  - `approved-slow-tool`: approving a 10 s command turns the registry `waiting` → `busy` within 2 s of the approval,
    and `PostToolUse` arrives only when the command ends (sprint 2.4, T1-8);
  - `flags-and-hooks`: launched with `--bare` or `--safe-mode`, no `SessionStart` arrives; with `--restricted` or
    `--setting-sources user`, it does (sprint 2.4, `src/main/agents/claude/args.ts`). No prompts, no tokens.
- [x] **P6** The checks about the light (`compact-keeps-id`, `background`, `esc-on-dialog`, `approved-slow-tool`)
  also replay their hooks and registry reads through Canopy's own rule (`state.ts`, which the harness already
  re-exports) and check the lights it goes through: *working* then *finished* for `/compact` (P8), *background* then
  *finished*, *needs you* then not, *needs you* then *working*. A FAIL here means Claude Code is unchanged but the rule no longer handles it.
- [x] **P7** Docs: the harness README describes `checks` and its files, and its regression section says to run
  `pnpm e1 run --rounds 2 --sessions 2`, `pnpm e1 merge` and `pnpm e1 checks` after each upgrade. ADRs 0003, 0010
  and 0011 name `pnpm e1 checks` in their Consequences. ADR 0003, amended, records `/compact` as measured, that a
  real exit's `reason` isn't always `other` (`/exit` sends `prompt_input_exit`), and that a switch's hooks can
  arrive in either order.
  `CLAUDE.md`'s Toolchain says to run the three after a Claude Code upgrade. T1-7 and T2-1 🟢.

- [x] **P8** A session that is compacting shows *working* (blue), as during a turn (maintainer, 2026-12-06):
  - a manual `/compact` turns the light *working* within 2 s of `PreCompact`, and it leaves *working* within 2 s of
    the compaction ending (`SessionStart` with `source: compact`, the registry `busy` → `idle`), to *finished* or
    *idle* by Canopy's usual "has the user seen it" flag;
  - an automatic compaction during a turn keeps *working* until the turn's own `Stop`: a `SessionStart` with
    `source: compact` must not end a turn that is still running;
  - `PreCompact` joins the hooks Canopy passes (`hooks.ts`); the rule change is in `state.ts` and ADR 0003 is
    amended. Whether an automatic compaction can be triggered cheaply for a trial is found out first (CLAUDE.md:
    a new signal gets a one-session trial before it drives a light); if it can't, the rule is built so that either
    order of its hooks keeps *working* until `Stop`, and the Log says so;
  - the e2e fake `claude` replays the measured `/compact` sequence (planning trial, Log), and an e2e test checks the
    light goes blue during it and back after.

## Testing

### Automated tests
- [x] `pnpm check` passes locally and in CI on the sprint PR
- [x] Each check's scoring is unit-tested (`tools/e1-harness/src/*.test.ts`) against events and registry reads cut
  from the sprint's first real run: a passing case, and a failing one that names what differed
- [x] P6's replay is unit-tested with the same fixtures, including a case where the rule ends on the wrong light
- [x] `state.ts` unit tests for P8: manual `/compact` goes *working* then ends; an automatic one mid-turn stays
  *working* until `Stop`; a `/compact` while *background* doesn't lose the background work
- [x] The e2e test for P8 passes in `pnpm ci:local`
- [x] The state rule changed, so `pnpm e1 analyze` on a saved E1 run (copied into this worktree) gives the same
  verdict (CLAUDE.md)
- [x] `pnpm e1 analyze` on a saved checks run gives the same `checks.md`, and on a saved E1 run the same verdict as
  before

### Manual verification
- [x] Trial first (CLAUDE.md): each check runs alone with `--only` and passes before the full run
- [x] Claude runs `pnpm e1 checks` against `claude` 2.1.337: every check PASS (or WARN as P4 allows), with its time and
  rough token cost in the Log
- [x] Claude runs `pnpm e1 run --rounds 2 --sessions 2` and `pnpm e1 merge`: the `command+registry` rows stay PASS, so
  the regression section's three commands are proven together
- [x] The maintainer reads one run's `checks.md` and can tell what each check measured and why Canopy cares
- [x] P8 in the built app, hidden window, temporary data folder, fake `claude`: screenshots of the light during and
  after a `/compact`, switching to another session and back meanwhile; and the same with the real `claude` (Log)
- [ ] *Deferred → T2-10.* The maintainer runs a `/compact` in a real session and sees blue until it ends (after the merge: their Canopy
  runs from the main checkout)

## Parallel work

Runs beside 2.5 git history (`canopy-2.5`) and 2.6 look (`canopy-2.6`), each in its own worktree. 2.6 changes how
the light is drawn (`src/renderer/src/Light.tsx`); this sprint changes only which state it shows, in the Claude
adapter (`src/main/agents/claude/`), plus the fake `claude` and one e2e test for P8. Otherwise it stays in
`tools/e1-harness/` and docs. If a check fails because other Canopy code is wrong, this sprint stops and asks rather
than fixing it here. Shared files: `docs/roadmap.md` (only 2.7's row, T1-7 and T2-1) and `CLAUDE.md` (one Toolchain
line). It never runs the app, so it uses no port and no app instance, and it leaves alone the maintainer's own
Canopy, which runs with `pnpm dev` from the main checkout (rule from 2.5, 2026-12-06): never `pnpm dev`, and if the
app is ever launched, only with `CANOPY_USER_DATA_DIR` set to a temporary folder and `CANOPY_HIDE_WINDOW=1`. Nothing
is written in the main checkout: the saved E1 run there is copied into this worktree's `tools/e1-harness/runs/`
before re-scoring, since `pnpm e1 analyze` writes `verdict.md` into the run folder. Its `claude` sessions run in
`$TMPDIR/canopy-e1/<check>` with their own socket per harness process; Canopy only reads registry entries for its
own sessions, so a running Canopy in another worktree doesn't see them.

## Log

- 2026-12-06 — opened; seed: T1-7, T2-1 (roadmap Phase 1 and 2 Tasks). Scope widened to every measured signal, as a
  separate `pnpm e1 checks` (maintainer).
- 2026-12-06 — **`/compact` trial** while planning (T2-1), Claude Code 2.1.337, Haiku, one session with the harness's
  command hooks plus `PreCompact`, registry read every 200 ms. A prompt, `/compact`, a second prompt, `/exit`:
  - `/compact` keeps the id and sends no `SessionEnd`, as ADR 0003 assumed: `PreCompact` (`trigger: manual`) 0.4 s
    after typing it, then `SessionStart` with `source: compact` and the same id 2.1 s later. No `UserPromptSubmit`
    or `Stop`. The registry went `busy` → `idle` across the compaction, keeping the id.
  - The next prompt's hooks and the registry kept the same id.
  - `/exit`'s `SessionEnd` has `reason: prompt_input_exit`. ADR 0003's 2.1 amendment calls a real exit's reason
    `other`. The rule treats every reason but `resume` and `clear` as an exit, so nothing breaks; the checks record
    the reasons, and P7 corrects the wording.
  - So no change is needed to follow the conversation. But the light stays *idle* while the registry says `busy`
    (about 2 s here, longer on a big conversation): no `UserPromptSubmit` comes, and the rule reads the registry only
    while a turn is open. A `/compact` during a background shell also drops *background* to *idle*.
- 2026-12-06 — decided (maintainer): a session that is compacting shows *working*, as during a turn → P8.
- 2026-12-06 — P1–P6 built: `pnpm e1 checks` (`tools/e1-harness/src/checks.ts` scores, `checks-run.ts` drives).
  Six scenarios run at once, each tagging its hooks and status line through `emit.ts <scenario>`; the registry is
  read for `status` and `sessionId`. Each scenario was trialled alone with `--only` first, on Claude Code 2.1.337 and
  Haiku. What they found:
  - **`flags`** (no tokens): as in 2.4. The check now also requires each flagged session to have started (a registry
    entry with its id), so a `--bare` that never launched can't pass by sending nothing.
  - **`dialogs`**, **`background`**, **`resume`**: as measured in 1.2, 1.5 and 2.4. Esc ends *needs you* in
    136–263 ms; an approved 10 s command turns *working* in 167 ms, `PostToolUse` 10.8 s later.
  - **`statusline`**: two changes since 2.1. **The plan's limits now come before the first reply**, in the second
    report at start (ADR 0011 says there are none until a reply). And **a report can come mid-turn with a cost but no
    context yet**, 0.1 s before `Stop`; the next, 0.6 s after it, has both. Neither changes what Canopy shows (limits
    show when they come; the context bar waits for a number), so `statusline-shape` checks what Canopy relies on: a
    report with both within 2 s of `Stop`. The limits' presence before a reply is recorded, not checked.
  - **`switch`**: `/resume` and `/clear` as in 2.1; `/compact` as in the planning trial (5.8 s this time). Its
    light failed as expected before P8: *finished* → *idle*, never *working*.
  - **The first full run** (all six at once) failed `clear-switches`: the new conversation's `SessionStart` arrived
    45 ms *before* the old one's `SessionEnd`. Command hooks are async, so either order happens. The adapter already
    copes (it switches on the `SessionStart`, then ignores the old id's hooks); a unit test now covers the reversed
    order, and the two switch checks accept either.
- 2026-12-06 — P8 built: `PreCompact` is one of Canopy's hooks and turns the light *working* (*background* stays
  *background*); a `SessionStart` with `source: compact` changes nothing; a manual compaction ends when the registry
  goes `busy` → `idle`. ADR 0003 amended. The fake `claude` has `compact` (1.5 s); the switching e2e test checks the
  light goes blue and back. **E1:** the saved run (copied from the main checkout) re-scored with the new rule gives a
  verdict identical to `HEAD`'s rule's. The file saved with the run differs in P3a only (measured, no pass/fail): it
  predates 2.4's rule change, which improved P3a (sprint 2.4 Log).
- 2026-12-06 — **automatic compaction trial**, one session with `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=1`, two prompts:
  each prompt's `UserPromptSubmit` was followed 50 ms later by `PreCompact` with `trigger: auto`, then the turn's
  normal `Stop`. No compaction happened (no `SessionStart` with `source: compact`): two short messages are too little
  to compact. So the in-turn `PreCompact` arrives while the light is already *working* and the turn's `Stop` ends it,
  as the rule expects. A full automatic compaction couldn't be produced cheaply; that a `SessionStart` (`compact`)
  mid-turn keeps *working*, in either order, rests on unit tests.
- 2026-12-06 — **full runs**, Claude Code 2.1.337, Haiku: `pnpm e1 checks` 13/13 PASS in 32 s (about a dozen short
  turns and one compaction); `pnpm e1 run --rounds 2 --sessions 2` every `command+registry` row PASS in 39 s;
  `pnpm e1 merge` PASS. `pnpm ci:local`: 348 unit tests, 13 e2e tests pass (the first e2e run failed on a usage
  assertion of mine that the fake `claude` doesn't support and nothing measured; removed).
- 2026-12-06 — **P8 in the built app**, hidden window, temporary app data:
  - with the fake `claude`: blue during `/compact` in the row, header and tab, still blue after switching to the
    other session and back, then *idle*. Compacted while looking at another session, it ends *finished* (green) and
    turns *idle* once looked at, as a turn does;
  - with the real `claude` (Haiku, a throwaway repo, one prompt): blue 0.4 s after `/compact` while Claude Code showed
    "Compacting conversation…", *idle* at 6.0 s. So Canopy's own hook settings and forwarder deliver `PreCompact`.
- 2026-12-06 — **`main` merged in** after 2.5 and 2.6 merged (only `docs/roadmap.md` conflicted: both sides kept).
  Main brought 2.6's rule to launch Canopy without `ELECTRON_RENDERER_URL`, and it showed a slip here: this session
  runs inside the maintainer's `pnpm dev` Canopy, so the variable was set, and before the merge this branch's
  `pnpm e2e` and both scratch looks at P8 loaded the running Canopy's page from its dev server instead of the build's.
  Nothing of the maintainer's was touched (temporary app data, hidden window, pages only read), and the light's state
  came from this build's main process, where the rule runs. All of it was run again on the merged branch:
  `pnpm ci:local` passes (379 unit tests, 14 e2e tests, now with the build's own page); the looks, under
  `env -u ELECTRON_RENDERER_URL`, gave the same results: with the fake `claude` blue during `/compact` (and after
  switching away and back), *finished* if compacted while away; with the real `claude` blue 0.4 s after `/compact`,
  *idle* at 5.2 s, on the build's own window.

## Close

- **Outcome:** `pnpm e1 checks` re-measures, against the real `claude`, every Claude Code behaviour Canopy depends on
  beyond E1's transitions. It runs 13 checks in six scenarios at once, in about 30 s of short Haiku turns:
  `--resume`, `/resume`, `/clear`, `/compact`, the status line, background work, Esc on a dialog, an approved slow
  command, and the flags that skip hooks. It writes `checks.md` with what each measured, and the light-related checks
  replay through Canopy's own rule. The harness README, `CLAUDE.md` and CONTRIBUTING say to run `run`, `merge` and
  `checks` after each Claude Code upgrade. And a compacting session now shows *working* (P8). Branch
  `sprint-2.7-harness`; the main files are `tools/e1-harness/src/checks.ts`, `tools/e1-harness/src/checks-run.ts` and
  `src/main/agents/claude/state.ts`.
- **Tests:** `pnpm ci:local` passes on the branch with `main` merged in: 379 unit tests, 14 e2e tests (the switching
  test gained `/compact`). On Claude
  Code 2.1.337: `pnpm e1 checks` 13/13 PASS, `pnpm e1 run --rounds 2 --sessions 2` every `command+registry` row PASS,
  `pnpm e1 merge` PASS. The saved E1 run re-scored with the new rule: the same verdict as with `HEAD`'s rule. CI on
  [PR #16](https://github.com/eyalalon171/canopy/pull/16) passed on macOS and Ubuntu
  ([run 47645661377](https://github.com/eyalalon171/canopy/actions/runs/47645661377)), with `main` merged in.
- **Manual verification:** the maintainer read a run's `checks.md` and found it clear. Checked by Claude in the
  hidden built app with temporary app data, again after merging `main` with the build's own page (Log): the `/compact` light with the fake `claude` (switching away and back),
  then with the real `claude` (blue 0.4 s after `/compact`, *idle* at 6 s). Deferred: the maintainer's own `/compact`
  after the merge → T2-10.
- **ADRs written:** none. Amended: 0003 (a compacting session shows *working*; a real exit's `reason`; a switch's
  hooks in either order). Noted: 0010 and 0011 (`pnpm e1 checks` re-checks them; 0011 also what it found about the
  status line).
- **Retro:**
  - **Surprises:** none picked at the close; the Log records what the checks found: the status line had changed
    since 2.1, and a switch's hooks can arrive in either order, which only the first parallel run showed.
  - **Durable** (both applied in this close, `CLAUDE.md`):
    - once a sprint depends on what a trial measured, it adds a check to `pnpm e1 checks` in that same sprint;
    - a fixture cut from a real run keeps only the fields the code reads, since hook payloads and status line JSON
      carry local paths.
- **Deferred:** the maintainer's `/compact` in a real session after the merge → T2-10. A full automatic compaction
  couldn't be trialled cheaply (Log); unit tests cover it, and `compact-keeps-id` re-checks the manual one.
- **Deviations:**
  ```yaml
  - action: reshape
    target: 2.7 harness
    change: 🟢; T1-7 and T2-1 🟢; a compacting session shows working (P8, added at opening)
    rationale: the plan's eight items are done; P8 came from the planning trial
  - action: add
    target: Phase 2 Tasks
    change: T2-10 run a /compact in a real session after the merge and see blue until it ends
    rationale: the maintainer's Canopy runs from the main checkout, so their check waits for the merge
  ```
- **Next hint:** after a Claude Code upgrade, run the three E1 commands before anything else; 2.5 and 2.6 go on in
  their worktrees.

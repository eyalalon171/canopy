---
sprint: "2.7"
phase: 2
title: Harness checks for every measured signal
status: in-progress
planned:
opened: 2026-12-06
closed:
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

- [ ] **P1** `pnpm e1 checks` runs every check and `pnpm e1 checks --only <name>` runs one. A run writes
  `events.jsonl`, `registry.jsonl` (`status` and `sessionId`), `statusline.jsonl` and `checks.md` to its run folder:
  a row per check with its source (ADR and sprint), what was expected, what was measured, and PASS or FAIL. A failed
  check's last screen goes to `failures.txt`. The command exits 1 on any FAIL, and `pnpm e1 analyze <run dir>`
  re-scores a checks run from its saved files. E1's `run` and its verdict are unchanged.
- [ ] **P2** Reopening (ADR 0010, sprint 1.5):
  - `resume-keeps-id`: after a prompt and `/exit`, `--resume <id>` sends `SessionStart` with `source: resume` and
    that id, and a prompt's hooks and the registry's `sessionId` carry it too;
  - `resume-unknown-id`: `--resume` with an id that has no conversation exits with code 1, sending `SessionEnd` and no
    `SessionStart`;
  - `resume-twice`: a second `--resume <id>` while the first still runs reaches a ready prompt with no warning, and
    both registry entries carry the same `sessionId`.
- [ ] **P3** In-session switches (ADR 0003, amended in 2.1):
  - `clear-switches`: `/clear` sends `SessionEnd` with `reason: clear` for the old id, then `SessionStart` with
    `source: clear` and a new id, and the registry's `sessionId` changes to it;
  - `resume-in-session`: `/resume <id>` of an earlier conversation sends `SessionEnd` with `reason: resume`, then
    `SessionStart` with `source: resume` and that id, and the registry follows;
  - `compact-keeps-id`: `/compact` keeps the id and sends no `SessionEnd`: `PreCompact` (`trigger: manual`), then
    `SessionStart` with `source: compact` and the same id (planning trial, Log).
- [ ] **P4** The status line (ADR 0011, sprint 2.1), from a `statusLine` passed with `--settings` that forwards its
  JSON:
  - `statusline-shape`: before the first reply `cost.total_cost_usd` is 0, `context_window.used_percentage` is null
    and `rate_limits` is absent; after it `used_percentage` is a number, the cost is above 0, and
    `rate_limits.five_hour` and `seven_day` each have `used_percentage` and `resets_at`. `rate_limits` missing after
    a reply is a WARN, not a FAIL: it comes only for subscribers;
  - `statusline-replaces`: the folder's own `.claude/settings.json` `statusLine` never runs when one comes in
    `--settings`;
  - `statusline-refresh`: with `refreshInterval: 5`, an idle session re-sends its last `rate_limits` unchanged (no
    tokens while idle).
- [ ] **P5** The ADR 0003 amendments:
  - `background`: a `sleep` run in the background ends the turn with a `Stop` that lists it in `background_tasks`
    and a registry `status` of `shell`; when it ends, a `UserPromptSubmit` whose prompt is a `<task-notification>`
    arrives, and the next `Stop` lists nothing (sprint 1.2);
  - `esc-on-dialog`: Esc on a permission prompt, and Esc on a question, fire no hook, and the registry goes
    `waiting` → `idle` within 2 s (sprint 1.2);
  - `approved-slow-tool`: approving a 10 s command turns the registry `waiting` → `busy` within 2 s of the approval,
    and `PostToolUse` arrives only when the command ends (sprint 2.4, T1-8);
  - `flags-and-hooks`: launched with `--bare` or `--safe-mode`, no `SessionStart` arrives; with `--restricted` or
    `--setting-sources user`, it does (sprint 2.4, `src/main/agents/claude/args.ts`). No prompts, no tokens.
- [ ] **P6** The checks about the light (`compact-keeps-id`, `background`, `esc-on-dialog`, `approved-slow-tool`)
  also replay their hooks and registry reads through Canopy's own rule (`state.ts`, which the harness already
  re-exports) and check the lights it goes through: *working* then *finished* for `/compact` (P8), *background* then
  *finished*, *needs you* then not, *needs you* then *working*. A FAIL here means Claude Code is unchanged but the rule no longer handles it.
- [ ] **P7** Docs: the harness README describes `checks` and its files, and its regression section says to run
  `pnpm e1 run --rounds 2 --sessions 2`, `pnpm e1 merge` and `pnpm e1 checks` after each upgrade. ADRs 0003, 0010
  and 0011 name `pnpm e1 checks` in their Consequences. ADR 0003's 2.1 amendment records `/compact` as measured, and
  that a real exit's `reason` isn't always `other` (`/exit` sends `prompt_input_exit`).
  `CLAUDE.md`'s Toolchain says to run the three after a Claude Code upgrade. T1-7 and T2-1 🟢.

- [ ] **P8** A session that is compacting shows *working* (blue), as during a turn (maintainer, 2026-12-06):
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
- [ ] `pnpm check` passes locally and in CI on the sprint PR
- [ ] Each check's scoring is unit-tested (`tools/e1-harness/src/*.test.ts`) against events and registry reads cut
  from the sprint's first real run: a passing case, and a failing one that names what differed
- [ ] P6's replay is unit-tested with the same fixtures, including a case where the rule ends on the wrong light
- [ ] `state.ts` unit tests for P8: manual `/compact` goes *working* then ends; an automatic one mid-turn stays
  *working* until `Stop`; a `/compact` while *background* doesn't lose the background work
- [ ] The e2e test for P8 passes in `pnpm ci:local`
- [ ] The state rule changed, so `pnpm e1 analyze` on a saved E1 run (copied into this worktree) gives the same
  verdict (CLAUDE.md)
- [ ] `pnpm e1 analyze` on a saved checks run gives the same `checks.md`, and on a saved E1 run the same verdict as
  before

### Manual verification
- [ ] Trial first (CLAUDE.md): each check runs alone with `--only` and passes before the full run
- [ ] Claude runs `pnpm e1 checks` against `claude` 2.1.337: every check PASS (or WARN as P4 allows), with its time and
  rough token cost in the Log
- [ ] Claude runs `pnpm e1 run --rounds 2 --sessions 2` and `pnpm e1 merge`: the `command+registry` rows stay PASS, so
  the regression section's three commands are proven together
- [ ] The maintainer reads one run's `checks.md` and can tell what each check measured and why Canopy cares
- [ ] P8 in the built app, hidden window, temporary data folder, fake `claude`: screenshots of the light during and
  after a `/compact`, switching to another session and back meanwhile; then the maintainer runs a `/compact` in a
  real session and sees blue until it ends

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

## Close

- **Outcome:**
- **Tests:**
- **Manual verification:**
- **ADRs written:**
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
